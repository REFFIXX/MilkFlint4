import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { runBrowser } from './browser.ts';
import { startDocker } from './docker.ts';
import { runPackets } from './packets.ts';
import type { Router } from './router.ts';
import { connect, control, vmDir } from './vm.ts';

const help = `pnpm lab doctor | image list|info|pull --run ID|import FILE|select SHA
pnpm lab up|status|open|dev|ssh|logs|restart|reset|down [--instance NAME]
  up/reset [--fixture clean|family|configured]
pnpm lab test [all|smoke|pages|device-control|port-forwards|packets|dns|vpn-client|sqm|usb-share|fresh|upgrade]
  [--ui development|packaged] [--headed] [--mobile] [--keep-on-failure]
  [--instance NAME] to use an existing VM instead of a new disposable one
pnpm lab test packets --backend docker`;
const root = process.env['MILKFLINT_LAB_HOME'] ?? join(homedir(), '.cache/milkflint-lab');
function foreground(program: string, ...args: string[]): void {
  const r = spawnSync(program, args, { stdio: 'inherit' });
  if (r.error !== undefined) throw r.error;
  if (r.status !== 0) process.exitCode = 1;
}
function doctor(): void {
  const checks = [
    ['Node ^24.11', process.versions.node.startsWith('24.') && Number(process.versions.node.split('.')[1]) >= 11],
    ['Chromium', existsSync(chromium.executablePath())],
    ['VM image', spawnSync('python3', ['-B', vmDir + 'images.py', 'info']).status === 0],
    ...['python3', 'ssh', 'ssh-keygen', process.env['QEMU'] ?? 'qemu-system-x86_64'].map(
      (bin) => [bin, spawnSync('which', [bin]).status === 0] as const,
    ),
  ] as const;
  for (const [item, ok] of checks) console.log(ok ? 'ok' : 'missing', item);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  for (const bin of ['gh', 'docker'])
    console.log(bin, '(optional)', spawnSync('which', [bin]).status === 0 ? 'available' : 'missing');
}
async function vite(router: Router, interactive: boolean) {
  process.env['MILKFLINT_VM'] = router.url;
  const server = await createServer({ server: { host: '127.0.0.1', port: interactive ? 5288 : 0 }, logLevel: 'error' });
  await server.listen();
  const address = server.httpServer?.address();
  if (address === undefined || address === null || typeof address === 'string') {
    await server.close();
    throw new Error('Missing Vite listener');
  }
  router.url = `http://127.0.0.1:${address.port}`;
  return server;
}
async function main(): Promise<void> {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'image') {
    foreground('python3', '-B', vmDir + 'images.py', ...args);
    return;
  }
  if (action === 'doctor') {
    doctor();
    return;
  }
  if (action === undefined || action === '--help') {
    console.log(help);
    return;
  }
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      instance: { type: 'string' },
      fixture: { type: 'string' },
      headed: { type: 'boolean' },
      mobile: { type: 'boolean' },
      ui: { type: 'string', default: 'packaged' },
      backend: { type: 'string', default: 'vm' },
      'keep-on-failure': { type: 'boolean' },
      old: { type: 'string' },
    },
  });
  const name = values.instance ?? 'local';
  if (positionals.length > (action === 'test' ? 1 : 0)) throw new Error(help);
  if (['up', 'down', 'status', 'reset', 'restart'].includes(action)) {
    const state = await control(action, name, values.fixture);
    console.log(name, state.running ? 'running' : 'stopped', state.directory);
    if (state.running) {
      console.log(state.firmware, state.accel, state.fixture, 'ready in', state.seconds, 's', state.url + '/milkflint/');
      console.log(
        'Image',
        state.image,
        'Checkout',
        spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(),
      );
      if (process.stdout.isTTY) console.log('Local root password:', state.password);
    }
    return;
  }
  if (action === 'ssh' || action === 'logs') {
    foreground('python3', '-B', vmDir + 'lab.py', action, name);
    return;
  }
  if (action === 'open') {
    const current = await connect(name);
    console.log(current.url + '/milkflint/');
    if (process.stdout.isTTY) console.log('Sign in as root with password', current.password);
    foreground(process.platform === 'darwin' ? 'open' : 'xdg-open', current.url + '/milkflint/');
    return;
  }
  if (action === 'dev') {
    const router = await connect(name);
    const server = await vite(router, true);
    server.printUrls();
    console.log('Development UI with VM', name, router.url + '/milkflint/');
    return;
  }
  if (action !== 'test') throw new Error(help);
  const scenario = positionals[0] ?? 'all';
  if (!['packaged', 'development'].includes(values.ui) || !['vm', 'docker'].includes(values.backend)) throw new Error(help);
  if (values.backend === 'docker' && (scenario !== 'packets' || values.instance !== undefined || values.ui !== 'packaged'))
    throw new Error('Docker supports test packets only');
  const id = 'test-' + randomUUID().slice(0, 12);
  const out = join(root, 'reports', id);
  mkdirSync(out, { recursive: true, mode: 0o700 });
  console.log('Report:', out);
  if (scenario === 'fresh' || scenario === 'upgrade') {
    if (values.instance !== undefined || values.ui !== 'packaged') throw new Error('Lifecycle tests require a new packaged VM');
    foreground(
      'python3',
      '-B',
      vmDir + 'lifecycle.py',
      scenario,
      '--out',
      out,
      ...(values.old === undefined ? [] : ['--old', values.old]),
    );
    return;
  }
  const service = ['dns', 'vpn-client', 'sqm', 'usb-share'].includes(scenario);
  if (service && (values.instance !== undefined || values.ui !== 'packaged' || values.fixture !== undefined))
    throw new Error('Service scenarios require disposable family VMs');
  if (!service && !['all', 'packets', 'pages', 'device-control', 'port-forwards', 'smoke'].includes(scenario))
    throw new Error(help);
  const disposable = values.instance === undefined && values.backend === 'vm';
  const instance = values.instance ?? id;
  const report = {
    scenario,
    instance,
    backend: values.backend,
    ui: values.ui,
    arch: process.arch,
    firmware: '',
    image: '',
    passed: [] as string[],
    success: false,
  };
  let server: Awaited<ReturnType<typeof vite>> | undefined;
  let docker: Awaited<ReturnType<typeof startDocker>> | undefined;
  try {
    let router: Router;
    if (values.backend === 'docker') {
      docker = await startDocker();
      router = docker;
    } else {
      const state = await control(disposable ? 'up' : 'status', instance, values.fixture);
      report.firmware = state.firmware ?? '';
      report.image = state.image ?? '';
      console.log('VM', instance, report.firmware, values.ui);
      router = await connect(instance);
      if (values.ui === 'development') server = await vite(router, false);
    }
    for (const test of scenario === 'all' ? ['packets', 'pages', 'port-forwards', 'device-control'] : [scenario]) {
      if (service) {
        // Use the release gate's guest checks. Never run setup or disk format against an interactive VM.
        for (const phase of ['on', 'check']) {
          const result =
            await router.exec(`cd /tmp/vm && . ./lib.sh && feature=${scenario} && . ./features/${scenario}.sh || exit 2
${phase} || exit 1
exit "$failed"`);
          const passed = result.stdout.split('\n').filter((line) => line.startsWith('ok - ')).length;
          console.log(test, phase, passed, 'checks');
          if (result.code !== 0 || (phase === 'check' && passed === 0)) throw new Error(`${scenario} ${phase} failed`);
          if (phase === 'on') await router.restart();
        }
      } else if (test === 'packets') await runPackets(router);
      else
        await runBrowser(router, {
          scenario: test,
          headed: values.headed ?? false,
          mobile: values.mobile ?? false,
          out: join(out, test),
        });
      report.passed.push(test);
      console.log('Passed', test);
    }
    report.success = true;
  } finally {
    await server?.close();
    await docker?.close();
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
    if (disposable) {
      if (!report.success && values['keep-on-failure'] === true) console.log('Retained VM:', instance);
      else await control('destroy', instance);
    }
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
