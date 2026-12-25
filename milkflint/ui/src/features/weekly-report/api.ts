import { z } from 'zod';
import { call } from '@/lib/ubus';

const week = z.object({
  start: z.number(),
  /** when the router began to count, later than start in the first week */
  since: z.number(),
  end: z.number(),
  down: z.number(),
  up: z.number(),
  devices: z.array(z.object({ mac: z.string(), down: z.number(), up: z.number() })),
  outages: z.array(z.object({ start: z.number(), end: z.number().nullish() })),
  offline: z.number(),
  new_devices: z.array(z.object({ mac: z.string(), name: z.string(), at: z.number() })),
  firewall: z.number(),
  attackers: z.number(),
  dns: z.number(),
  dns_blocked: z.number(),
  radar: z.number(),
  weak: z.array(z.object({ mac: z.string(), signal: z.number() })),
  quality: z.object({ ms: z.number().nullable(), lost: z.number() }).nullable(),
});
export type Week = z.output<typeof week>;

const report = z.object({ enabled: z.boolean(), now: z.number(), week: week.nullable(), reports: z.array(week) });
export type WeeklyReport = z.output<typeof report>;

export function getWeeklyReport(): Promise<WeeklyReport> {
  return call('milkflint.watch', 'report', {}, report);
}

const done = z.object({ ok: z.boolean().optional(), error: z.string().optional() });

export async function setWeeklyReport(enabled: boolean): Promise<void> {
  const r = await call('milkflint.watch', 'set', { enabled }, done);
  if (r.ok !== true) throw new Error(r.error ?? 'The router could not save this.');
}

export async function clearWeeklyReport(): Promise<void> {
  const r = await call('milkflint.watch', 'clear', {}, done);
  if (r.ok !== true) throw new Error('The router could not delete the reports.');
}
