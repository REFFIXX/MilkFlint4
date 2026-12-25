import { z } from 'zod';
import { type Change, bool, getConfig, str } from '@/lib/api/uci';
import { call, exec } from '@/lib/ubus';

export interface FirewallLogSettings {
  enabled: boolean;
  mode: 'verdict' | 'probe';
  ipv6: boolean;
  other: boolean;
  /** Download the country database by itself, about once a month. */
  geoAuto: boolean;
}

const statusSchema = z.object({
  installed: z.boolean(),
  rules: z.boolean(),
  zone_found: z.boolean(),
  port_count: z.number(),
  geoip: z.boolean(),
  geo_reason: z.string(),
  geo_stale: z.boolean(),
  update_state: z.string(),
  update_message: z.string(),
  has_key: z.boolean(),
  zones: z.boolean(),
});

export type FirewallLogStatus = z.output<typeof statusSchema>;

const rowSchema = z.object({
  time: z.string(),
  verdict: z.enum(['blocked', 'allowed', 'other', 'probe']),
  source: z.string(),
  destination: z.string(),
  port: z.number(),
  protocol: z.string(),
  country: z.string(),
  country_code: z.string(),
});

export type FirewallLogRow = z.output<typeof rowSchema>;

const eventsSchema = z.object({
  total: z.number(),
  rows: z.array(rowSchema),
  geoip: z.boolean(),
});

export interface EventQuery {
  verdict: 'all' | 'blocked' | 'allowed' | 'other' | 'probe';
  protocol: 'all' | 'tcp' | 'udp' | 'icmp';
  search: string;
}

export async function loadLogSettings(): Promise<FirewallLogSettings | null> {
  const [watch, milkflint] = await Promise.all([
    getConfig('infra-port-watch').catch((): never[] => []),
    getConfig('milkflint').catch((): never[] => []),
  ]);
  const s = watch.find((x) => x['.name'] === 'main');
  if (s === undefined) return null;
  const mode = str(s, 'mode');
  return {
    enabled: bool(s, 'enabled'),
    mode: mode === 'probe' ? 'probe' : 'verdict',
    ipv6: bool(s, 'ipv6', true),
    other: bool(s, 'log_other_ports'),
    geoAuto: bool(
      milkflint.find((x) => x['.name'] === 'geoip'),
      'auto',
      true,
    ),
  };
}

export function loadLogStatus(): Promise<FirewallLogStatus> {
  return call('milkflint.firewalllog', 'status', {}, statusSchema);
}

export function loadLogEvents(query: EventQuery): Promise<z.output<typeof eventsSchema>> {
  return call('milkflint.firewalllog', 'events', { ...query, limit: 50 }, eventsSchema);
}

export function syncLog(): Promise<void> {
  return call('milkflint.firewalllog', 'sync', {}, z.object({ enabled: z.boolean() })).then(() => undefined);
}

export function updateGeo(): Promise<void> {
  return exec('milkflint.firewalllog', 'geoip');
}

/** Save a MaxMind license key on the router, or clear it when `key` is empty. The key is not returned. */
export function setMaxMindKey(key: string): Promise<boolean> {
  return call('milkflint.firewalllog', 'set_key', { key }, z.object({ ok: z.boolean(), error: z.string().optional() })).then(
    (result) => result.ok,
  );
}

export function toChanges(f: FirewallLogSettings): Change[] {
  return [
    {
      op: 'set',
      config: 'infra-port-watch',
      section: 'main',
      values: {
        enabled: f.enabled ? '1' : '0',
        mode: f.mode,
        ipv6: f.ipv6 ? '1' : '0',
        log_other_ports: f.other ? '1' : '0',
      },
    },
    { op: 'set', config: 'milkflint', section: 'geoip', values: { auto: f.geoAuto ? '1' : '0' } },
  ];
}
