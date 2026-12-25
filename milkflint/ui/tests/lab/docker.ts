// PR 90's OpenWrt container. It exposes no host ports and only supports
// packet tests. A container restart preserves /etc and recreates /tmp.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { network } from './network.ts';
import type { CommandResult, Router } from './router.ts';

export async function startDocker(): Promise<Router & { close(): Promise<void> }> {
  const repo = fileURLToPath(new URL('../../../../', import.meta.url));
  const image = execFileSync('docker', ['build', '-q', '--target', 'network', '-'], {
    input: readFileSync(`${repo}milkflint/router-tests/Dockerfile`),
    encoding: 'utf8',
  }).trim();
  // Unshare namespaces and mount the guest's own root while installing
  // the package. No access to host devices or the Docker socket.
  const box = execFileSync(
    'docker',
    [
      'run',
      '-d',
      '--network',
      'none',
      '--cap-add',
      'NET_ADMIN',
      '--cap-add',
      'SYS_ADMIN',
      '--security-opt',
      'apparmor=unconfined',
      '--security-opt',
      'seccomp=unconfined',
      '--tmpfs',
      '/tmp',
      '-v',
      `${repo}:/repo:ro`,
      image,
    ],
    { encoding: 'utf8' },
  ).trim();
  const remove = (): void => {
    execFileSync('docker', ['rm', '-f', box], { stdio: 'ignore' });
  };
  const interrupt = (): never => process.exit(1);
  process.once('exit', remove);
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  const close = (): Promise<void> => {
    remove();
    process.off('exit', remove);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    return Promise.resolve();
  };
  const exec = (command: string): Promise<CommandResult> => {
    const r = spawnSync('docker', ['exec', box, 'ash', '-c', command], { encoding: 'utf8', timeout: 60_000 });
    if (r.error !== undefined) throw r.error;
    if (r.status === null) throw new Error('docker exec interrupted');
    return Promise.resolve({ code: r.status, stdout: r.stdout, stderr: r.stderr });
  };
  const ready = async (): Promise<void> => {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      if (
        (
          await exec(
            'logread | grep -q "init complete" && ip netns exec laptop uclient-fetch -q -T 2 -O - http://198.51.100.80/cgi-bin/address',
          )
        ).code === 0
      )
        return;
      if (execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', box], { encoding: 'utf8' }).trim() !== 'true') break;
      await delay(500);
    }
    const logs = spawnSync('docker', ['logs', '--tail', '20', box], { encoding: 'utf8' });
    throw new Error(`OpenWrt failed to boot: ${logs.stdout}${logs.stderr}`);
  };
  try {
    await ready();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    backend: 'docker',
    url: '',
    password: '',
    exec,
    close,
    ...network('docker', exec),
    restart: async () => {
      execFileSync('docker', ['restart', '-t', '0', box]);
      await ready();
    },
  };
}
