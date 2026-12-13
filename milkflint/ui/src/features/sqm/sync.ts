// sqm-scripts stays disabled until a queue is actually on. Writing
// sqm.*.enabled=1 does not start it: the Smart Queue page, Guest Wi-Fi,
// the VPN client, and Internet (when it moves the queue onto PPPoE) all
// call this after the config is committed.
import { z } from 'zod';
import type { ApplyOptions } from '@/hooks/use-apply';
import type { Change } from '@/lib/api/uci';
import { call } from '@/lib/ubus';

export function touchesSqm(changes: readonly Change[]): boolean {
  return changes.some((c) => c.config === 'sqm');
}

/** Enable and restart sqm when any queue is on; stop and disable it when none are. */
export function syncSmartQueue(): Promise<void> {
  return call('milkflint.sqm', 'sync', {}, z.object({ enabled: z.boolean() })).then(() => undefined);
}

/** The follow-up a save needs when it wrote a queue, and nothing when it did not. */
export function afterSqm(changes: readonly Change[]): (() => Promise<void>) | undefined {
  return touchesSqm(changes) ? syncSmartQueue : undefined;
}

/** Apply options that sync Smart Queue only when this save wrote a queue. */
export function withSqmSync(changes: readonly Change[], options: ApplyOptions = {}): ApplyOptions {
  const after = afterSqm(changes);
  return after === undefined ? options : { ...options, after };
}
