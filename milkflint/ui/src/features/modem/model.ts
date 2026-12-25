// A USB modem or tethered phone as the backup connection: one network
// interface called `modem`, in the firewall's internet zone, and the last
// choice in the Multi-WAN policy that ordinary traffic uses. Nothing of the
// main connection is rewritten, apart from switching on its health check
// when Multi-WAN did not have one.
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import type { ModemDevice } from './api';

export const MODEM = 'modem';
/** Higher than the WAN's metric, so the modem's route is only used when the WAN's is gone. */
const BASE_METRIC = 20;
/** mwan3 leaves out members above this. */
const MWAN3_MAX_METRIC = 256;
const TRACK_IPS = ['1.1.1.1', '9.9.9.9'];

export interface ModemConfigs {
  network: readonly Section[];
  firewall: readonly Section[];
  mwan3: readonly Section[];
}

export type ModemProto = ModemDevice['proto'];
export type ModemAuth = 'none' | 'pap' | 'chap';

export interface ModemDraft {
  proto: ModemProto;
  /** what goes in `network.modem.device`: a network device, or the control device to dial through */
  device: string;
  apn: string;
  pin: string;
  auth: ModemAuth;
  username: string;
  password: string;
  /** MBIM only: umbim refuses a network that isn't the SIM's own unless told otherwise */
  roaming: boolean;
  /** Multi-WAN switches to it when the main connection stops answering */
  failover: boolean;
}

export type ModemResult = { ok: true; changes: Change[] } | { ok: false; error: string };

export function isDialled(proto: ModemProto): boolean {
  return proto !== 'dhcp';
}

/** The device option for a modem that is connected now. */
export function deviceOf(d: ModemDevice): string {
  return isDialled(d.proto) ? d.control : d.netdev;
}

/** The interface that gets the IPv4 address. The QMI and MBIM scripts put it on a child, `modem_4`. */
export function uplinkOf(proto: ModemProto): string {
  return isDialled(proto) ? `${MODEM}_4` : MODEM;
}

function isUplink(name: string | undefined): boolean {
  return name === MODEM || name === `${MODEM}_4`;
}

export function modemSection(network: readonly Section[]): Section | undefined {
  return network.find((s) => s['.type'] === 'interface' && s['.name'] === MODEM);
}

function protoOf(s: Section | undefined): ModemProto | undefined {
  const proto = str(s, 'proto');
  return proto === 'dhcp' || proto === 'qmi' || proto === 'mbim' ? proto : undefined;
}

/** Whether Multi-WAN has the modem as a member of a policy. */
export function isBackup(mwan3: readonly Section[]): boolean {
  const members = mwan3.filter((s) => s['.type'] === 'member' && isUplink(str(s, 'interface'))).map((s) => s['.name']);
  return mwan3.some((s) => s['.type'] === 'policy' && list(s, 'use_member').some((m) => members.includes(m)));
}

/** The modem as it is set up now, or undefined. */
export function savedModem(configs: ModemConfigs): ModemDraft | undefined {
  const s = modemSection(configs.network);
  const proto = protoOf(s);
  if (s === undefined || proto === undefined) return undefined;
  const auth = str(s, 'auth');
  return {
    proto,
    device: str(s, 'device') ?? '',
    apn: str(s, 'apn') ?? '',
    pin: str(s, 'pincode') ?? '',
    auth: auth === 'pap' || auth === 'chap' ? auth : 'none',
    username: str(s, 'username') ?? '',
    password: str(s, 'password') ?? '',
    roaming: bool(s, 'allow_roaming'),
    failover: isBackup(configs.mwan3),
  };
}

/** The form for a modem that is connected now; what was typed before stays when it only moved. */
export function draftFor(d: ModemDevice, saved?: ModemDraft): ModemDraft {
  const base: ModemDraft = saved ?? {
    proto: d.proto,
    device: '',
    apn: '',
    pin: '',
    auth: 'none',
    username: '',
    password: '',
    roaming: false,
    failover: true,
  };
  return { ...base, proto: d.proto, device: deviceOf(d) };
}

/** Another interface that already uses this modem, set up by hand. */
export function usedBy(network: readonly Section[], d: ModemDevice): string | undefined {
  return network.find(
    (s) =>
      s['.type'] === 'interface' && s['.name'] !== MODEM && [d.netdev, d.control].some((x) => x !== '' && x === str(s, 'device')),
  )?.['.name'];
}

export function validateModem(d: ModemDraft): Partial<Record<keyof ModemDraft, string>> {
  const e: Partial<Record<keyof ModemDraft, string>> = {};
  if (d.device === '') e.device = 'The modem has no control port. Unplug it, and plug it in again.';
  if (!isDialled(d.proto)) return e;
  if (!/^[A-Za-z0-9.-]{1,100}$/.test(d.apn.trim())) {
    e.apn = 'Enter the APN from your mobile provider: letters, digits, dots, and hyphens.';
  }
  if (d.pin !== '' && !/^\d{4,8}$/.test(d.pin)) e.pin = 'A SIM PIN has 4 to 8 digits.';
  if (d.auth !== 'none' && d.username.trim() === '') e.username = 'Enter the username from your mobile provider.';
  return e;
}

/** Options this page writes. Any other option of the section stays. */
const OPTIONS = [
  'proto',
  'device',
  'metric',
  'apn',
  'pincode',
  'auth',
  'username',
  'password',
  'pdptype',
  'allow_roaming',
  'allow_partner',
] as const;

function networkChanges(network: readonly Section[], d: ModemDraft): Change[] {
  const existing = modemSection(network);
  const others = network
    .filter((s) => s['.type'] === 'interface' && s['.name'] !== MODEM)
    .map((s) => Number(str(s, 'metric') ?? '0'))
    .filter((n) => Number.isFinite(n));
  const values: Partial<Record<(typeof OPTIONS)[number], string>> = {
    proto: d.proto,
    device: d.device,
    metric: String(Math.max(BASE_METRIC, ...others.map((n) => n + 10))),
  };
  if (isDialled(d.proto)) {
    values.apn = d.apn.trim();
    // Multi-WAN backs up IPv4 only, so the modem does not ask for IPv6
    values.pdptype = d.proto === 'qmi' ? 'ip' : 'ipv4';
    if (d.pin !== '') values.pincode = d.pin;
    if (d.auth !== 'none') {
      values.auth = d.auth;
      values.username = d.username.trim();
      if (d.password !== '') values.password = d.password;
    }
    if (d.proto === 'mbim' && d.roaming) {
      values.allow_roaming = '1';
      values.allow_partner = '1';
    }
  }
  if (existing === undefined) return [{ op: 'add', config: 'network', type: 'interface', name: MODEM, values }];
  const unset = OPTIONS.filter((o) => values[o] === undefined && existing[o] !== undefined);
  return [
    { op: 'set', config: 'network', section: MODEM, values },
    ...(unset.length === 0 ? [] : [{ op: 'unset' as const, config: 'network', section: MODEM, options: unset }]),
  ];
}

function internetZone(firewall: readonly Section[]): Section | undefined {
  const zones = firewall.filter((s) => s['.type'] === 'zone');
  return zones.find((s) => str(s, 'name') === 'wan') ?? zones.find((s) => list(s, 'network').includes('wan'));
}

/** A name no section of the config has yet; UCI and mwan3 allow 15 characters. */
function freeName(sections: readonly Section[], wanted: string): string {
  const names = new Set(sections.map((s) => s['.name']));
  if (!names.has(wanted)) return wanted;
  for (let i = 2; ; i++) {
    const name = `${wanted.slice(0, 12)}_${String(i)}`;
    if (!names.has(name)) return name;
  }
}

/** The IPv4 rule that decides for traffic no earlier rule names. mwan3 takes the first match. */
function catchAll(mwan3: readonly Section[]): Section | undefined {
  return mwan3.find(
    (s) =>
      s['.type'] === 'rule' &&
      str(s, 'family') !== 'ipv6' &&
      ['', '0.0.0.0/0'].includes(str(s, 'dest_ip') ?? '') &&
      ['', 'all'].includes(str(s, 'proto') ?? '') &&
      ['src_ip', 'src_port', 'dest_port', 'src_iface', 'ipset'].every((o) => (str(s, o) ?? '') === ''),
  );
}

function trackedValues(ips: string[]): Record<string, string | string[]> {
  return { enabled: '1', family: 'ipv4', track_ip: ips, reliability: '1' };
}

/** Put the modem last in the policy ordinary traffic uses. */
function backupChanges(mwan3: readonly Section[], proto: ModemProto): ModemResult {
  const uplink = uplinkOf(proto);
  const changes: Change[] = [];
  const iface = (name: string): Section | undefined => mwan3.find((s) => s['.type'] === 'interface' && s['.name'] === name);

  // The main connection: without a health check it always counts as up, and
  // while it is switched off here the modem would be the first choice.
  const wan = iface('wan');
  if (wan === undefined) {
    changes.push({ op: 'add', config: 'mwan3', type: 'interface', name: 'wan', values: trackedValues(TRACK_IPS) });
  } else if (list(wan, 'track_ip').length === 0) {
    changes.push({ op: 'set', config: 'mwan3', section: 'wan', values: trackedValues(TRACK_IPS) });
  } else if (!bool(wan, 'enabled')) {
    changes.push({ op: 'set', config: 'mwan3', section: 'wan', values: { enabled: '1' } });
  }

  // The modem. It is checked less often than the WAN: each check is mobile data.
  if (iface(uplink) === undefined) {
    changes.push({
      op: 'add',
      config: 'mwan3',
      type: 'interface',
      name: uplink,
      values: { ...trackedValues(TRACK_IPS), interval: '30', down: '3', up: '3' },
    });
  } else {
    changes.push({ op: 'set', config: 'mwan3', section: uplink, values: { enabled: '1' } });
  }
  // the kind of modem changed, and with it the interface that has the address
  const stale = uplink === MODEM ? `${MODEM}_4` : MODEM;
  if (iface(stale) !== undefined) changes.push({ op: 'delete', config: 'mwan3', section: stale });
  const members = mwan3.filter((s) => s['.type'] === 'member');
  for (const m of members) {
    if (str(m, 'interface') === stale) {
      changes.push({ op: 'set', config: 'mwan3', section: m['.name'], values: { interface: uplink } });
    }
  }

  const rule = catchAll(mwan3);
  const policyName = str(rule, 'use_policy');
  if (policyName === 'unreachable' || policyName === 'blackhole') {
    return {
      ok: false,
      error: `The Multi-WAN rule ${rule?.['.name'] ?? ''} blocks all other traffic, so there is nothing to back up. Change that rule first.`,
    };
  }
  const policy = mwan3.find((s) => s['.type'] === 'policy' && s['.name'] === policyName);
  const used = list(policy, 'use_member').flatMap((name) => members.filter((m) => m['.name'] === name));
  // a copy: list() hands out the config's own array
  const next = [...list(policy, 'use_member')];

  // the policy needs the main connection too, or the modem is all it has
  const isMain = (m: Section): boolean => {
    const name = str(m, 'interface') ?? '';
    if (isUplink(name)) return false;
    if (name === 'wan') return true;
    const s = iface(name);
    return s !== undefined && bool(s, 'enabled') && str(s, 'family') !== 'ipv6';
  };
  const metrics = used.filter((m) => !isUplink(str(m, 'interface'))).map((m) => Number(str(m, 'metric') ?? '1'));
  if (!used.some(isMain)) {
    const name = freeName(mwan3, 'wan_main');
    changes.push({
      op: 'add',
      config: 'mwan3',
      type: 'member',
      name,
      values: { interface: 'wan', metric: '1', weight: '1' },
    });
    next.push(name);
    metrics.push(1);
  }
  const metric = Math.max(...metrics) + 1;
  if (!(metric <= MWAN3_MAX_METRIC)) {
    return {
      ok: false,
      error: `The Multi-WAN policy ${policyName ?? ''} has a member with metric ${String(metric - 1)}. Lower it, so the modem can come after it.`,
    };
  }
  const own = used.find((m) => isUplink(str(m, 'interface')));
  if (own === undefined) {
    const name = freeName(mwan3, 'modem_backup');
    changes.push({
      op: 'add',
      config: 'mwan3',
      type: 'member',
      name,
      values: { interface: uplink, metric: String(metric), weight: '1' },
    });
    next.push(name);
  }

  if (policy === undefined) {
    const name = freeName(mwan3, 'wan_modem');
    changes.push({
      op: 'add',
      config: 'mwan3',
      type: 'policy',
      name,
      values: { use_member: next, last_resort: 'default' },
    });
    changes.push(
      rule === undefined
        ? {
            op: 'add',
            config: 'mwan3',
            type: 'rule',
            name: freeName(mwan3, 'default_rule_v4'),
            values: { family: 'ipv4', dest_ip: '0.0.0.0/0', use_policy: name },
          }
        : { op: 'set', config: 'mwan3', section: rule['.name'], values: { use_policy: name } },
    );
  } else if (next.length !== list(policy, 'use_member').length) {
    changes.push({ op: 'set', config: 'mwan3', section: policy['.name'], values: { use_member: next } });
  }
  return { ok: true, changes };
}

/**
 * Take the modem out of Multi-WAN. A policy that had nothing else goes too,
 * with its rules: an empty policy would block their traffic.
 */
function withoutBackup(mwan3: readonly Section[]): Change[] {
  const changes: Change[] = [];
  const gone = new Set(mwan3.filter((s) => s['.type'] === 'member' && isUplink(str(s, 'interface'))).map((s) => s['.name']));
  for (const p of mwan3) {
    if (p['.type'] !== 'policy') continue;
    const members = list(p, 'use_member');
    const kept = members.filter((m) => !gone.has(m));
    if (kept.length === members.length) continue;
    if (kept.length > 0) {
      changes.push({ op: 'set', config: 'mwan3', section: p['.name'], values: { use_member: kept } });
      continue;
    }
    for (const r of mwan3) {
      if (r['.type'] === 'rule' && str(r, 'use_policy') === p['.name']) {
        changes.push({ op: 'delete', config: 'mwan3', section: r['.name'] });
      }
    }
    changes.push({ op: 'delete', config: 'mwan3', section: p['.name'] });
  }
  for (const name of gone) changes.push({ op: 'delete', config: 'mwan3', section: name });
  for (const s of mwan3) {
    if (s['.type'] === 'interface' && isUplink(s['.name'])) {
      changes.push({ op: 'delete', config: 'mwan3', section: s['.name'] });
    }
  }
  return changes;
}

/** Everything that sets the modem up, or changes it. */
export function modemChanges(configs: ModemConfigs, d: ModemDraft): ModemResult {
  const existing = modemSection(configs.network);
  if (existing !== undefined && protoOf(existing) === undefined) {
    return {
      ok: false,
      error: `An interface called ${MODEM} with the protocol ${str(existing, 'proto') ?? 'none'} is already there. Rename or remove it first.`,
    };
  }
  const zone = internetZone(configs.firewall);
  if (zone === undefined) {
    return { ok: false, error: 'The firewall has no internet (wan) zone, so the modem would not be protected.' };
  }
  const backup = d.failover
    ? backupChanges(configs.mwan3, d.proto)
    : { ok: true as const, changes: withoutBackup(configs.mwan3) };
  if (!backup.ok) return backup;
  const networks = list(zone, 'network');
  return {
    ok: true,
    changes: [
      ...networkChanges(configs.network, d),
      ...(networks.includes(MODEM)
        ? []
        : [{ op: 'set' as const, config: 'firewall', section: zone['.name'], values: { network: [...networks, MODEM] } }]),
      ...backup.changes,
    ],
  };
}

export function removeModemChanges(configs: ModemConfigs): Change[] {
  const changes: Change[] = [];
  for (const z of configs.firewall) {
    if (z['.type'] !== 'zone' || !list(z, 'network').includes(MODEM)) continue;
    const kept = list(z, 'network').filter((n) => n !== MODEM);
    changes.push(
      kept.length > 0
        ? { op: 'set', config: 'firewall', section: z['.name'], values: { network: kept } }
        : { op: 'unset', config: 'firewall', section: z['.name'], options: ['network'] },
    );
  }
  changes.push(...withoutBackup(configs.mwan3));
  if (modemSection(configs.network) !== undefined) {
    changes.push({ op: 'delete', config: 'network', section: MODEM });
  }
  return changes;
}

/** Why a dialled modem is not connected, from the codes uqmi's and umbim's scripts report. */
const ERRORS: Record<string, string> = {
  NO_APN: 'No APN is set.',
  NO_DEVICE: 'The router can’t find the modem’s control port. Plug it in again.',
  NO_IFACE: 'The router can’t find the modem’s network port. Plug it in again.',
  NO_IFNAME: 'The router can’t find the modem’s network port. Plug it in again.',
  PIN_FAILED:
    'The SIM needs a PIN, or refused the one that is set. Check it before you try again: a SIM locks after three wrong PINs.',
  PIN_NOT_SPECIFIED: 'The SIM needs its PIN.',
  PIN_STATUS_FAILED: 'The modem can’t read the SIM. Check that it is in the right way.',
  PIN_TRIES_BELOW_LIMIT: 'A wrong SIM PIN was used before, so the router stopped trying. Unlock the SIM in a phone first.',
  PUK_NEEDED: 'The SIM is locked. Unlock it in a phone with its PUK code.',
  SIM_NOT_INITIALIZED: 'The SIM did not start. Check that it is in the right way.',
  SIM_ILLEGAL_STATE: 'The SIM did not start. Check that it is in the right way.',
  NO_SUBSCRIBER: 'The modem can’t read the SIM.',
  NETWORK_REGISTRATION_FAILED: 'No mobile network accepted the SIM. Check the signal.',
  NO_REGISTRATION: 'No mobile network accepted the SIM. Check the signal, or allow roaming.',
  ATTACH_FAILED: 'The mobile network refused the connection.',
  CALL_FAILED: 'The mobile network refused the connection. Check the APN.',
  CONNECT_FAILED: 'The mobile network refused the connection. Check the APN.',
};

export function modemError(code: string | undefined): string | undefined {
  return code === undefined ? undefined : (ERRORS[code] ?? `The modem reported ${code}.`);
}
