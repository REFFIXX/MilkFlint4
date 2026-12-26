// The Flint 4's ports, from the file its image has.
import { readFileSync } from 'node:fs';
import type { BuiltinPort } from '@/lib/api/network';

const file = new URL('../../../package/milkflint/milkflint-ui/files/boards/glinet,gl-be14000.json', import.meta.url);
const own = JSON.parse(readFileSync(file, 'utf8')) as { ports: Omit<BuiltinPort, 'role'>[] };

export const flint4Ports: readonly BuiltinPort[] = own.ports.map((p) => ({ ...p, role: p.device === 'wan' ? 'wan' : 'lan' }));
export const flint4Devices: readonly string[] = flint4Ports.map((p) => p.device);
