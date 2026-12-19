// DHCP reservations from a GL.iNet or OpenWrt `etc/config/dhcp`, or a JSON
// list of { mac, ip, name }. A backup archive is refused: open it and pick
// the dhcp file. Sections without a valid MAC and IPv4 are skipped.
import { inSubnet, ipToInt, normalizeMac } from '@/lib/api/network';
import type { Change } from '@/lib/api/uci';

export interface ParsedHost {
  mac: string;
  ip: string;
  name: string;
}

export interface ExistingReservation {
  section: string;
  mac: string;
  ip: string | undefined;
  name: string;
}

export interface ImportRow {
  kind: 'new' | 'same' | 'conflict' | 'address';
  mac: string;
  ip: string;
  name: string;
  outside: boolean;
  section?: string;
}

export interface ParsedReservations {
  hosts: ParsedHost[];
  error?: string;
}

const ARCHIVE = 'This looks like a backup archive. Open it and choose etc/config/dhcp.';

function stripComment(value: string): string {
  let quote: string | undefined;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote !== undefined) {
      if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === '#') return value.slice(0, i).trim();
  }
  return value.trim();
}

function unquote(value: string): string {
  const text = stripComment(value);
  if ((text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"'))) return text.slice(1, -1);
  return text;
}

function hostOf(macRaw: string, ipRaw: string, name: string): ParsedHost | undefined {
  const mac = normalizeMac(macRaw);
  const ip = ipRaw.trim();
  if (mac === undefined || ipToInt(ip) === undefined) return undefined;
  return { mac, ip, name: name.trim() };
}

function parseUci(text: string): ParsedHost[] {
  const hosts: ParsedHost[] = [];
  let inHost = false;
  let macs: string[] = [];
  let ip = '';
  let name = '';
  const flush = (): void => {
    if (!inHost) return;
    const mac = macs.find((item) => normalizeMac(item) !== undefined);
    const row = mac === undefined ? undefined : hostOf(mac, ip, name);
    if (row !== undefined) hosts.push(row);
    macs = [];
    ip = '';
    name = '';
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const cfg = /^config\s+(\S+)/.exec(line);
    if (cfg !== null) {
      flush();
      inHost = cfg[1] === 'host';
      continue;
    }
    if (!inHost) continue;
    const opt = /^(?:option|list)\s+(\S+)\s+(.+)$/.exec(line);
    if (opt?.[1] === undefined || opt[2] === undefined) continue;
    const value = unquote(opt[2]);
    if (opt[1] === 'mac') macs.push(value);
    else if (opt[1] === 'ip') ip = value;
    else if ((opt[1] === 'name' || opt[1] === 'hostname') && name === '') name = value;
  }
  flush();
  return hosts;
}

function parseJson(text: string): ParsedReservations {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { hosts: [], error: 'This is not a DHCP config or a JSON list.' };
  }
  const rows = Array.isArray(data)
    ? data
    : data !== null && typeof data === 'object' && Array.isArray((data as { hosts?: unknown }).hosts)
      ? (data as { hosts: unknown[] }).hosts
      : undefined;
  if (rows === undefined) return { hosts: [], error: 'JSON should be a list of { mac, ip, name }.' };
  const hosts: ParsedHost[] = [];
  for (const row of rows) {
    if (row === null || typeof row !== 'object') continue;
    const record = row as { mac?: unknown; ip?: unknown; name?: unknown; hostname?: unknown };
    const name = typeof record.name === 'string' ? record.name : typeof record.hostname === 'string' ? record.hostname : '';
    const host =
      typeof record.mac === 'string' && typeof record.ip === 'string' ? hostOf(record.mac, record.ip, name) : undefined;
    if (host !== undefined) hosts.push(host);
  }
  return { hosts };
}

export function parseReservationText(text: string): ParsedReservations {
  if (text.includes('\0') || (text.charCodeAt(0) === 0x1f && text.charCodeAt(1) === 0x8b)) return { hosts: [], error: ARCHIVE };
  const trimmed = text.trim();
  if (trimmed === '') return { hosts: [], error: 'The file is empty.' };
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return parseJson(trimmed);
  if (!/\bconfig\s+host\b/.test(trimmed))
    return { hosts: [], error: 'No DHCP host sections in this file. Open the backup and choose etc/config/dhcp.' };
  return { hosts: parseUci(trimmed) };
}

function deduped(hosts: readonly ParsedHost[]): ParsedHost[] {
  const byMac = new Map<string, ParsedHost>();
  for (const host of hosts) byMac.set(host.mac, host);
  return [...byMac.values()];
}

export function planImport(
  hosts: readonly ParsedHost[],
  existing: readonly ExistingReservation[],
  routerIp: string,
  prefix: number,
): ImportRow[] {
  const byMac = new Map(existing.map((row) => [row.mac.toLowerCase(), row]));
  const byIp = new Map(existing.flatMap((row) => (row.ip === undefined || row.ip === '' ? [] : [[row.ip, row] as const])));
  const claimedInFile = new Map<string, string>();
  const knowLan = ipToInt(routerIp) !== undefined && prefix >= 1 && prefix <= 30;
  return deduped(hosts).map((host) => {
    const outside = knowLan && !inSubnet(host.ip, routerIp, prefix);
    const sameMac = byMac.get(host.mac);
    if (sameMac !== undefined) {
      const same = (sameMac.ip ?? '') === host.ip && sameMac.name === host.name;
      claimedInFile.set(host.ip, host.mac);
      return {
        kind: same ? 'same' : 'conflict',
        mac: host.mac,
        ip: host.ip,
        name: host.name,
        outside,
        section: sameMac.section,
      };
    }
    const taken = byIp.get(host.ip);
    if (taken !== undefined && taken.mac.toLowerCase() !== host.mac)
      return { kind: 'address', mac: host.mac, ip: host.ip, name: host.name, outside, section: taken.section };
    const prior = claimedInFile.get(host.ip);
    if (prior !== undefined && prior !== host.mac)
      return { kind: 'address', mac: host.mac, ip: host.ip, name: host.name, outside };
    claimedInFile.set(host.ip, host.mac);
    return { kind: 'new', mac: host.mac, ip: host.ip, name: host.name, outside };
  });
}

/** New reservations, plus conflicts when `replace` is on. An address already used by another device is left alone. */
export function importChanges(rows: readonly ImportRow[], replace: boolean): Change[] {
  const changes: Change[] = [];
  for (const row of rows) {
    if (row.kind === 'same' || row.kind === 'address') continue;
    if (row.kind === 'conflict' && !replace) continue;
    const values: Record<string, string> = { mac: row.mac, ip: row.ip, dns: '1', ...(row.name === '' ? {} : { name: row.name }) };
    if (row.kind === 'new' || row.section === undefined) {
      changes.push({ op: 'add', config: 'dhcp', type: 'host', values });
      continue;
    }
    changes.push({ op: 'set', config: 'dhcp', section: row.section, values });
    if (row.name === '') changes.push({ op: 'unset', config: 'dhcp', section: row.section, options: ['name'] });
  }
  return changes;
}
