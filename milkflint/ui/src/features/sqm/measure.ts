// Measuring the line on the router (features/sqm/bin/line-speed there), and
// the limits it suggests.
import { z } from 'zod';
import { call } from '@/lib/ubus';

const result = z.object({
  phase: z.enum(['down', 'up', 'done', 'failed']),
  /** when that phase began, by the router's clock */
  at: z.number(),
  /** kbit/s on the internet port */
  down: z.number().optional(),
  up: z.number().optional(),
  /** ping with the line quiet, and with it full in each direction */
  idle_ms: z.number().nullish(),
  down_ms: z.number().nullish(),
  up_ms: z.number().nullish(),
  error: z.string().optional(),
});
export type Measured = z.output<typeof result>;

export function getMeasured(): Promise<Measured | null> {
  return call('milkflint.sqm', 'measured', {}, z.object({ result: result.nullable() })).then((r) => r.result);
}

export function startMeasure(): Promise<void> {
  return call('milkflint.sqm', 'measure', {}, z.object({ ok: z.boolean() })).then(() => undefined);
}

/** 90% of a measured speed, in the page's Mbit/s: whole from 20 up, one decimal below. */
export function suggested(kbit: number): string {
  const mbit = (kbit * 0.9) / 1000;
  return mbit >= 20 ? String(Math.floor(mbit)) : String(Math.max(0.1, Math.floor(mbit * 10) / 10));
}

/** How much longer an answer takes with the line full, in ms: the worse direction. Undefined: not measured. */
export function addedDelay(m: Measured): number | undefined {
  const busy = [m.down_ms, m.up_ms].filter((v) => typeof v === 'number');
  if (typeof m.idle_ms !== 'number' || busy.length === 0) return undefined;
  return Math.max(0, Math.round(Math.max(...busy) - m.idle_ms));
}

/** Whether Smart Queue is worth it on this line, in words. */
export function advice(m: Measured): string {
  const added = addedDelay(m);
  if (added === undefined) return 'The router could not measure the delay, only the speeds.';
  if (added >= 30) return `With the line full, everything waits ${String(added)} ms longer. Smart Queue fixes that.`;
  if (added >= 5) return `With the line full, everything waits ${String(added)} ms longer. Smart Queue makes that shorter.`;
  return 'The delay stays short with the line full. You can leave Smart Queue off.';
}

export function measureError(code: string | undefined): string {
  return code === 'offline'
    ? 'The router has no internet connection now.'
    : 'The router could not reach the speed test. Try again in a minute.';
}
