// One device's speed limit: a device_limit section of milkflint's config,
// which features/device-limits on the router turns into tc filters.
import { type Change, type Section, str } from '@/lib/api/uci';

export interface Limit {
  /** Mbit/s as typed; empty: no limit */
  down: string;
  up: string;
}

export const limitSection = (mac: string): string => `limit_${mac.toLowerCase().replaceAll(':', '')}`;

const mbit = (kbit: string | undefined): string => {
  const n = Number(kbit ?? '0');
  return Number.isFinite(n) && n > 0 ? String(n / 1000) : '';
};

export function limitOf(milkflint: readonly Section[], mac: string): Limit {
  const s = milkflint.find((x) => x['.type'] === 'device_limit' && x['.name'] === limitSection(mac));
  return { down: mbit(str(s, 'down')), up: mbit(str(s, 'up')) };
}

/** Why a speed can't be a limit; empty is fine. */
export function limitError(v: string): string | undefined {
  if (v === '') return undefined;
  if (!/^\d+(\.\d+)?$/.test(v)) return 'A number in Mbit/s, or empty.';
  const n = Number(v);
  return n < 0.1 || n > 10_000 ? 'From 0.1 to 10000 Mbit/s, or empty.' : undefined;
}

export function limitChanges(milkflint: readonly Section[], mac: string, limit: Limit): Change[] {
  const name = limitSection(mac);
  const exists = milkflint.some((x) => x['.name'] === name);
  if (limit.down === '' && limit.up === '') return exists ? [{ op: 'delete', config: 'milkflint', section: name }] : [];
  const kbit = (v: string): string => String(Math.round(Number(v === '' ? '0' : v) * 1000));
  const values = { mac: mac.toLowerCase(), down: kbit(limit.down), up: kbit(limit.up) };
  return [
    exists
      ? { op: 'set', config: 'milkflint', section: name, values }
      : { op: 'add', config: 'milkflint', type: 'device_limit', name, values },
  ];
}
