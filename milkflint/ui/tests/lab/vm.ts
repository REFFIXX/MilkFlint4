import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import { network } from './network.ts';
import type { Router } from './router.ts';

export const vmDir = fileURLToPath(new URL('../../../vm-tests/', import.meta.url));
const run = promisify(execFile);
const state = z.object({
  running: z.boolean(),
  name: z.string(),
  directory: z.string(),
  url: z.string(),
  password: z.string().optional(),
  firmware: z.string().optional(),
  accel: z.string().optional(),
  fixture: z.string().optional(),
  seconds: z.number().optional(),
  image: z.string().optional(),
});
const result = z.object({ code: z.number(), stdout: z.string(), stderr: z.string() });

async function invoke(action: string, name: string, args: string[]): Promise<string> {
  try {
    return (await run('python3', ['-B', vmDir + 'lab.py', action, name, ...args], { timeout: 540000 })).stdout;
  } catch (e) {
    const error = z.object({ stderr: z.string() }).safeParse(e);
    throw new Error(error.success && error.data.stderr.trim() !== '' ? error.data.stderr.trim() : 'VM controller failed', {
      cause: e,
    });
  }
}

export async function control(action: string, name: string, fixture?: string): Promise<z.infer<typeof state>> {
  const output = await invoke(action, name, fixture === undefined ? [] : ['--fixture', fixture]);
  return state.parse(JSON.parse(output.trim() === '' ? await invoke('status', name, []) : output));
}

export async function connect(name: string): Promise<Router> {
  const current = await control('status', name);
  if (!current.running || current.password === undefined) throw new Error('Start the VM with pnpm lab up');
  const exec: Router['exec'] = async (command) => result.parse(JSON.parse(await invoke('exec', name, ['--command', command])));
  return {
    backend: 'vm',
    url: current.url,
    password: current.password,
    exec,
    ...network('vm', exec),
    restart: async () => {
      await control('restart', name);
    },
  };
}
