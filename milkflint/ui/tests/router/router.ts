// A MilkFlint4 router with a home network and an internet, in a container:
// milkflint/router-tests/home-network has the map. OpenWrt's own netifd,
// fw4, rpcd and uhttpd run in it, with our plugins.
//
// The page's own code reads from it and saves to it. Only the way there is
// different: `docker exec` takes the page's requests to the router's /ubus.
// So a test can save what a person would, and then look at what happens to the
// packets of a device.
//
// To add a test, make a file next to this one:
//
//   const router = await startRouter(['upnp']); // the feature's folder in milkflint-ui/files/features
//
//   test('the phone is offline', async () => {
//     await router.save(changes);               // what the page gives to useApply
//     await until('the phone is offline', () => !router.online('phone'));
//     assert.ok(router.online('laptop'));       // so the internet itself still works
//   });
//
// A file has one router, and its tests run in order. The container goes away
// when the file ends. A package that the feature needs goes in the `network`
// stage of milkflint/router-tests/Dockerfile.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { applyWithRollback, type Change, confirm, firewallError, stage } from '@/lib/api/uci';
import { setSessionId } from '@/lib/ubus';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const IMAGE = 'milkflint-router-tests-network';

export type Device = 'phone' | 'laptop';
export const MAC: Record<Device, string> = { phone: '02:00:00:00:00:01', laptop: '02:00:00:00:00:02' };

export interface Router {
  /** Runs a command on the router, and gives what it printed. Throws when it fails. */
  sh: (command: string) => string;
  /** Saves as a page does (hooks/use-apply.ts), and waits until the firewall has reloaded if its settings changed. */
  save: (changes: readonly Change[]) => Promise<void>;
  /** The address that a web server on the internet sees when the device opens a page. Undefined: it cannot open it. */
  addressOf: (device: Device) => string | undefined;
  /** Whether the device can open a page on the internet now. */
  online: (device: Device) => boolean;
  /** A power cut: /etc stays, and all else starts again. */
  restart: () => Promise<void>;
}

/** Tries again until it is true, for what the router does by itself after a change. */
export async function until(what: string, isTrue: () => boolean, seconds = 20): Promise<void> {
  const end = Date.now() + seconds * 1000;
  while (!isTrue()) {
    if (Date.now() > end) throw new Error(`After ${seconds} seconds, still not: ${what}`);
    await sleep(250);
  }
}

/** Starts a router with the services of these features. */
export async function startRouter(features: readonly string[]): Promise<Router> {
  const tests = `${repo}milkflint/router-tests`;
  execFileSync('docker', ['build', '-q', '-t', IMAGE, '--target', 'network', '-f', `${tests}/Dockerfile`, tests], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  // The rights are for the namespaces, the firewall and OpenWrt's own services. Never --privileged:
  // it gives the container the disks of this computer.
  const box = execFileSync(
    'docker',
    [
      ...['run', '-d', '--rm', '--network', 'none', '--cap-add', 'NET_ADMIN', '--cap-add', 'SYS_ADMIN'],
      ...['--security-opt', 'apparmor=unconfined', '--security-opt', 'seccomp=unconfined', '--tmpfs', '/tmp'],
      ...['-e', `FEATURES=${features.join(' ')}`],
      ...['-v', `${tests}:/tests:ro`, '-v', `${repo}package/milkflint/milkflint-ui/files:/milkflint:ro`],
      IMAGE,
    ],
    { encoding: 'utf8' },
  ).trim();
  process.once('exit', () => spawnSync('docker', ['rm', '-f', box]));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(1));

  const run = (command: string, input = ''): { ok: boolean; out: string } => {
    const r = spawnSync('docker', ['exec', '-i', box, 'ash', '-c', command], { input, encoding: 'utf8' });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const sh = (command: string): string => {
    const r = run(command);
    if (!r.ok) throw new Error(`${command}\n${r.out}`);
    return r.out;
  };
  const addressOf = (device: Device): string | undefined => {
    const r = run(`ip netns exec ${device} uclient-fetch -q -T 2 -O - http://198.51.100.80/cgi-bin/address`);
    return r.ok ? r.out.trim() : undefined;
  };

  globalThis.fetch = (_url, init) => {
    const body = typeof init?.body === 'string' ? init.body : '';
    const r = run('cat >/tmp/request && uclient-fetch -q -O - --post-file=/tmp/request http://127.0.0.1/ubus', body);
    return r.ok ? Promise.resolve(new Response(r.out)) : Promise.reject(new Error(r.out));
  };
  const login = z.object({ ubus_rpc_session: z.string() });
  const ready = async (): Promise<void> => {
    await until('OpenWrt has started', () => run('logread | grep -q "init complete"').ok, 60);
    setSessionId(login.parse(JSON.parse(sh(`ubus call session login '{"username":"root","password":""}'`))).ubus_rpc_session);
  };
  await ready();

  return {
    sh,
    addressOf,
    online: (device) => addressOf(device) !== undefined,
    save: async (changes) => {
      await stage(changes);
      // A reload of the firewall removes this rule.
      sh('nft add rule inet fw4 forward counter comment before-save');
      if (!(await applyWithRollback(60))) throw new Error('The router had nothing to change.');
      const fault = await firewallError();
      if (fault !== undefined) throw new Error(`The firewall cannot load this: ${fault}`);
      await confirm();
      if (!changes.some((c) => c.config === 'firewall')) return;
      await until('the firewall has reloaded', () => !run('nft list chain inet fw4 forward | grep before-save').ok);
      // fw4 has this lock until its include scripts are done too.
      sh('flock /var/run/fw4.lock true');
    },
    restart: async () => {
      execFileSync('docker', ['restart', '-t', '0', box], { stdio: 'ignore' });
      await ready();
    },
  };
}
