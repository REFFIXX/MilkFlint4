// The Internet page's settings and the UCI changes that make them: the WAN
// interface, the provider's VLAN as an 802.1q device, wan6 under PPPoE, and
// Smart Queue's queue, which goes where PPPoE's packets can be read.
import { ipToInt, isValidUnicastMac, normalizeMac } from '@/lib/api/network';
import { type Change, list, type Section, str } from '@/lib/api/uci';
import { linkSpeed, speedText } from '../dashboard/ports';
import { isPppoeDevice, pppoeDevice, queueMove } from '../sqm/model';
import { type ClientIdMode, fromStored, toStored } from './client-id';

export interface InternetForm {
  proto: string;
  username: string;
  password: string;
  ipaddr: string;
  netmask: string;
  gateway: string;
  /** Static IP only: the provider's DNS servers. Everything else: the DNS page. */
  staticDns: string;
  ipv6: boolean;
  wan6Exists: boolean;
  /** wan6's device: '@wan' follows wan's connection (PPPoE's link), anything else is a port. */
  wan6Device: string;
  /** The WAN port, under any VLAN. */
  port: string;
  /** The provider's VLAN ID, '' for none. */
  vlan: string;
  /** The 802.1q device section the VLAN is, when it has one. */
  vlanSection: string | undefined;
  clientIdMode: ClientIdMode;
  clientId: string;
  /** Optional cloned/custom MAC address on the WAN device (`network.@device[].macaddr`). */
  macaddr?: string | undefined;
  /** Optional WAN MTU (`576`-`9000`, `''` for link default). */
  mtu?: string | undefined;
  /** Optional DHCP hostname sent to ISP (`network.wan.hostname`). */
  dhcpHostname?: string | undefined;
  /** Existing `config device` section matching `port` (when not using an 802.1q section). */
  devSection?: string | undefined;
  /** Whether a legacy `network.wan.macaddr` option was present and needs cleanup when changed. */
  legacyWanMac?: boolean | undefined;
  /** Whether a legacy `network.wan.mtu` option was present and needs cleanup when changed. */
  legacyWanMtu?: boolean | undefined;
  /** Smart Queue's queue for the internet, as sqm has it (../sqm/model.ts); undefined: none, or no sqm */
  sqmQueue: Section | undefined;
}

/**
 * wan's device as a port and a VLAN ID: an 802.1q device section by that
 * name (LuCI's way, and this page's), or a name like eth1.911, which netifd
 * makes into a VLAN device by itself.
 */
export function wanPort(sections: Section[], device: string): Pick<InternetForm, 'port' | 'vlan' | 'vlanSection'> {
  const vlanDev = sections.find((s) => s['.type'] === 'device' && str(s, 'type') === '8021q' && str(s, 'name') === device);
  if (vlanDev !== undefined)
    return { port: str(vlanDev, 'ifname') ?? device, vlan: str(vlanDev, 'vid') ?? '', vlanSection: vlanDev['.name'] };
  const m = /^(.+)\.(\d+)$/.exec(device);
  return m?.[1] !== undefined && m[2] !== undefined
    ? { port: m[1], vlan: m[2], vlanSection: undefined }
    : { port: device, vlan: '', vlanSection: undefined };
}

export interface WanLink {
  /** "10 Gbit/s", when the port reported a real speed. */
  speed: string | undefined;
  /** "Full duplex" or "Half duplex". */
  duplex: string | undefined;
  /**
   * The WAN session is up and the port was seen, but it reported no speed.
   * A hard wedge of the 10G WAN chip looks like this and needs a power cycle.
   */
  wedged: boolean;
}

/**
 * The speed the WAN Ethernet port negotiated. PPPoE's session device has no
 * speed of its own; the figure comes from the port underneath it.
 */
export function wanLink(
  wan: { up?: boolean | undefined; device?: string | undefined; l3_device?: string | undefined } | undefined,
  devices: Readonly<Record<string, { speed?: string | undefined; carrier?: boolean | undefined } | undefined>>,
): WanLink {
  const names: string[] = [];
  for (const raw of [wan?.device, wan?.l3_device]) {
    if (raw === undefined || raw === '' || raw.startsWith('pppoe-')) continue;
    names.push(raw);
    const base = raw.split('.')[0];
    if (base !== undefined && base !== '' && base !== raw) names.push(base);
  }
  let seen = false;
  let parsed: { mbit: number; half: boolean } | undefined;
  for (const name of names) {
    const device = devices[name];
    if (device === undefined) continue;
    seen = true;
    if (device.carrier === false) continue;
    const speed = linkSpeed(device.speed);
    if (speed !== undefined) {
      parsed = speed;
      break;
    }
  }
  return {
    speed: parsed === undefined ? undefined : speedText(parsed.mbit),
    duplex: parsed === undefined ? undefined : parsed.half ? 'Half duplex' : 'Full duplex',
    wedged: wan?.up === true && seen && parsed === undefined,
  };
}

export function clientIdForm(raw: string): Pick<InternetForm, 'clientIdMode' | 'clientId'> {
  const { mode, value } = fromStored(raw);
  return { clientIdMode: mode, clientId: value };
}

const isIp = (v: string): boolean => ipToInt(v) !== undefined;

const HOSTNAME = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

export function validate(f: InternetForm): Partial<Record<keyof InternetForm, string>> {
  const e: Partial<Record<keyof InternetForm, string>> = {};
  if (f.proto === 'pppoe' && f.username === '') e.username = 'Your provider gives you this.';
  if (f.proto === 'static') {
    if (!isIp(f.ipaddr)) e.ipaddr = 'Enter an IPv4 address, e.g. 203.0.113.10.';
    if (!isIp(f.netmask)) e.netmask = 'Enter a netmask, e.g. 255.255.255.0.';
    if (!isIp(f.gateway)) e.gateway = 'Enter the gateway your provider gave you.';
  }
  if (f.proto === 'static') {
    const servers = f.staticDns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length === 0 || !servers.every(isIp)) e.staticDns = 'Enter one or more IPv4 addresses, separated by commas.';
  }
  if (f.vlan !== '' && !(/^\d{1,4}$/.test(f.vlan) && Number(f.vlan) >= 1 && Number(f.vlan) <= 4094)) {
    e.vlan = 'A number from 1 to 4094.';
  }
  if (f.proto === 'dhcp' && toStored(f.clientIdMode, f.clientId) === undefined) {
    e.clientId = f.clientIdMode === 'hex' ? 'Pairs of hex digits, e.g. 61:62:63 or 616263.' : 'Too long: 255 bytes at most.';
  }
  const mac = (f.macaddr ?? '').trim();
  if (mac !== '' && !isValidUnicastMac(mac)) {
    e.macaddr = 'Enter a unicast MAC address like aa:bb:cc:dd:ee:ff, or leave blank for hardware default.';
  }
  const mtu = (f.mtu ?? '').trim();
  if (mtu !== '' && !(/^\d{3,4}$/.test(mtu) && Number(mtu) >= 576 && Number(mtu) <= 9000)) {
    e.mtu = 'Enter a whole number from 576 to 9000, or leave blank for default.';
  }
  const host = (f.dhcpHostname ?? '').trim();
  if (f.proto === 'dhcp' && host !== '' && !HOSTNAME.test(host)) {
    e.dhcpHostname = 'Use letters, digits, hyphens, and dots only.';
  }
  return e;
}

export function toChanges(f: InternetForm, before: InternetForm): Change[] {
  const values: Record<string, string | string[]> = { proto: f.proto };
  const unset: string[] = [];
  if (f.proto === 'pppoe') {
    values['username'] = f.username;
    values['password'] = f.password;
  } else unset.push('username', 'password');
  if (f.proto === 'static') {
    values['ipaddr'] = f.ipaddr;
    values['netmask'] = f.netmask;
    values['gateway'] = f.gateway;
  } else unset.push('ipaddr', 'netmask', 'gateway');

  // with DHCP or PPPoE the provider's DNS servers are used, unless the DNS page chooses others
  if (f.proto === 'static') {
    values['dns'] = f.staticDns.split(/[\s,]+/).filter((s) => s !== '');
    values['peerdns'] = '0';
  } else unset.push('dns', 'peerdns');

  // only when it was edited: a value OpenWrt can't use stays as it was until then
  if (f.clientId !== before.clientId || f.clientIdMode !== before.clientIdMode) {
    const clientid = toStored(f.clientIdMode, f.clientId);
    if (clientid === '') unset.push('clientid');
    else if (clientid !== undefined) {
      values['clientid'] = clientid;
      // 25.12's sendclientid can swap it for a generated ID; unset means "auto", which sends this one
      unset.push('sendclientid');
    }
  }

  const host = (f.dhcpHostname ?? '').trim();
  const beforeHost = (before.dhcpHostname ?? '').trim();
  if (f.proto === 'dhcp' && host !== beforeHost) {
    if (host === '') unset.push('hostname');
    else values['hostname'] = host;
  }

  const macRaw = (f.macaddr ?? '').trim();
  const mac = macRaw === '' ? '' : (normalizeMac(macRaw) ?? macRaw);
  const beforeMacRaw = (before.macaddr ?? '').trim();
  const beforeMac = beforeMacRaw === '' ? '' : (normalizeMac(beforeMacRaw) ?? beforeMacRaw);
  const mtu = (f.mtu ?? '').trim();
  const beforeMtu = (before.mtu ?? '').trim();
  const macChanged = mac !== beforeMac;
  const mtuChanged = mtu !== beforeMtu;
  if (f.legacyWanMac === true && (macChanged || mac !== '')) {
    unset.push('macaddr');
  }
  if (f.legacyWanMtu === true && (mtuChanged || mtu !== '')) {
    unset.push('mtu');
  }

  const changes: Change[] = [];
  // The provider's VLAN: an 802.1q device on the WAN port, which wan (and a
  // wan6 on the port) then uses; none puts them back on the port itself.
  const device = f.vlan === '' ? f.port : `${f.port}.${f.vlan}`;
  if (f.vlan !== before.vlan) {
    if (f.vlan !== '') {
      const vlanDev: Record<string, string> = {
        type: '8021q',
        ifname: f.port,
        vid: f.vlan,
        name: device,
        ...(mac !== '' ? { macaddr: mac } : {}),
        ...(mtu !== '' ? { mtu } : {}),
      };
      changes.push(
        before.vlanSection !== undefined
          ? { op: 'set', config: 'network', section: before.vlanSection, values: vlanDev }
          : { op: 'add', config: 'network', type: 'device', name: 'wan_vlan', values: vlanDev },
      );
      if (before.vlanSection !== undefined) {
        const unsetDev = [
          ...(mac === '' && beforeMac !== '' ? ['macaddr'] : []),
          ...(mtu === '' && beforeMtu !== '' ? ['mtu'] : []),
        ];
        if (unsetDev.length > 0) changes.push({ op: 'unset', config: 'network', section: before.vlanSection, options: unsetDev });
      }
      // Move a custom MAC/MTU off the base port onto the VLAN device so a later Reset clears it completely.
      if (before.vlan === '' && before.devSection !== undefined) {
        const moveOff = [
          ...(mac !== '' && beforeMac !== '' ? ['macaddr'] : []),
          ...(mtu !== '' && beforeMtu !== '' ? ['mtu'] : []),
        ];
        if (moveOff.length > 0) changes.push({ op: 'unset', config: 'network', section: before.devSection, options: moveOff });
      }
    } else if (before.vlanSection !== undefined) {
      changes.push({ op: 'delete', config: 'network', section: before.vlanSection });
    }
    values['device'] = device;
  }

  // PPPoE's IPv6 as OpenWrt sets it up: the link asks for IPv6 (ipv6 1, not
  // auto, which would add an interface of its own), and wan6 runs DHCPv6 on
  // it (@wan), so the IPv6 switch, the IPv6 page and every status read wan6.
  // Leaving PPPoE puts wan6 back on the port, as OpenWrt has it for DHCP.
  let wan6Device = f.wan6Device;
  if (f.proto === 'pppoe') {
    values['ipv6'] = f.ipv6 ? '1' : '0';
    wan6Device = '@wan';
  } else {
    unset.push('ipv6');
    if (before.proto === 'pppoe' || wan6Device !== '@wan') wan6Device = device;
  }

  changes.push(
    { op: 'set', config: 'network', section: 'wan', values },
    { op: 'unset', config: 'network', section: 'wan', options: unset },
  );
  if (f.wan6Exists) {
    const wan6: Record<string, string> = {};
    if (wan6Device !== before.wan6Device) wan6['device'] = wan6Device;
    if (f.ipv6 !== before.ipv6) wan6['disabled'] = f.ipv6 ? '0' : '1';
    if (Object.keys(wan6).length > 0) changes.push({ op: 'set', config: 'network', section: 'wan6', values: wan6 });
  } else if (f.ipv6) {
    changes.push({ op: 'add', config: 'network', type: 'interface', name: 'wan6', values: { device: '@wan', proto: 'dhcpv6' } });
  }

  // Apply WAN MAC/MTU override to its `config device` section when VLAN didn't just write it (or VLAN was cleared).
  const restoringBase = f.vlan !== before.vlan && f.vlan === '';
  const needsBaseDeviceUpdate =
    (f.vlan === before.vlan || f.vlan === '') &&
    (macChanged || mtuChanged || (f.legacyWanMac === true && mac !== '') || (restoringBase && (mac !== '' || mtu !== '')));
  if (needsBaseDeviceUpdate) {
    const targetSec = f.vlan !== '' ? f.vlanSection : before.devSection;
    if (targetSec !== undefined) {
      const setDev: Record<string, string> = {};
      const unsetDev: string[] = [];
      if (mac !== '') {
        if (macChanged || f.legacyWanMac === true || restoringBase) setDev['macaddr'] = mac;
      } else if (beforeMac !== '') {
        unsetDev.push('macaddr');
      }
      if (mtu !== '') {
        if (mtuChanged || f.legacyWanMtu === true || restoringBase) setDev['mtu'] = mtu;
      } else if (beforeMtu !== '') {
        unsetDev.push('mtu');
      }
      if (Object.keys(setDev).length > 0) changes.push({ op: 'set', config: 'network', section: targetSec, values: setDev });
      if (unsetDev.length > 0) changes.push({ op: 'unset', config: 'network', section: targetSec, options: unsetDev });
    } else if (mac !== '' || mtu !== '') {
      const devValues: Record<string, string> = {
        ...(f.vlan !== '' ? { type: '8021q', ifname: f.port, vid: f.vlan, name: device } : { name: device }),
        ...(mac !== '' ? { macaddr: mac } : {}),
        ...(mtu !== '' ? { mtu } : {}),
      };
      const secName = f.vlan !== '' ? 'wan_vlan' : `${f.port.replace(/[^a-zA-Z0-9_]/g, '_')}_dev`;
      changes.push({ op: 'add', config: 'network', type: 'device', name: secName, values: devValues });
    }
  }

  const queue = before.sqmQueue;
  const to = sqmQueueTo(f, before);
  if (queue !== undefined && to !== undefined)
    changes.push({ op: 'set', config: 'sqm', section: queue['.name'], values: queueMove(queue, to) });
  return changes;
}

/**
 * Where Smart Queue's queue goes with these changes; undefined: it stays.
 * It goes with PPPoE: onto the session's own device, where CAKE reads the
 * packets inside it (on the port it sees only PPPoE frames), and back onto
 * the port without it. A queue on any other device stays.
 */
export function sqmQueueTo(f: InternetForm, before: InternetForm): string | undefined {
  if (before.sqmQueue === undefined) return undefined;
  const on = str(before.sqmQueue, 'interface');
  const wasDevice = before.vlan === '' ? before.port : `${before.port}.${before.vlan}`;
  const nextDevice = f.vlan === '' ? f.port : `${f.port}.${f.vlan}`;
  if (f.proto === 'pppoe') {
    if (before.proto === 'pppoe') return undefined;
    return on === before.port || on === wasDevice ? pppoeDevice('wan') : undefined;
  }
  if (before.proto === 'pppoe') {
    return isPppoeDevice(on) ? f.port : undefined;
  }
  if (nextDevice !== wasDevice && on === wasDevice) {
    return nextDevice;
  }
  return undefined;
}

export type PortRoleResult = { ok: true; changes: Change[] } | { ok: false; error: string };

/**
 * Make `nextPort` the internet port and put the previous physical port into
 * the LAN bridge. VLAN stays: `wan.100` becomes `lan3.100`. wan6 on `@wan`
 * is left alone; a wan6 that named the old port follows the new one.
 * Smart Queue is not rewritten here.
 */
export function portRoleChanges(
  sections: readonly Section[],
  /** the router's own ports */
  board: readonly string[],
  nextPort: string,
  liveMac?: string,
): PortRoleResult {
  if (!board.includes(nextPort)) return { ok: false, error: 'That port is not on this board.' };
  const wan = sections.find((s) => s['.type'] === 'interface' && s['.name'] === 'wan');
  if (wan === undefined) return { ok: false, error: 'The WAN interface is missing.' };
  const currentDevice = str(wan, 'device') ?? 'wan';
  const current = wanPort([...sections], currentDevice);
  if (current.port === nextPort) return { ok: true, changes: [] };
  const taken = sections.find(
    (s) =>
      s['.type'] === 'interface' &&
      !['wan', 'wan6'].includes(s['.name']) &&
      (str(s, 'device') === nextPort || str(s, 'device')?.startsWith(`${nextPort}.`) === true),
  );
  if (taken !== undefined)
    return {
      ok: false,
      error: `The connection “${taken['.name']}” already uses that port. Move or delete it on Network Devices first.`,
    };
  const bridge = sections.find((s) => s['.type'] === 'device' && str(s, 'type') === 'bridge' && str(s, 'name') === 'br-lan');
  if (bridge === undefined) return { ok: false, error: 'The LAN bridge is missing, so this port was left as it is.' };
  const ports = list(bridge, 'ports').filter((port) => port !== nextPort && !port.startsWith(`${nextPort}.`));
  if (current.port !== '' && !ports.includes(current.port)) ports.push(current.port);
  const nextDevice = current.vlan === '' ? nextPort : `${nextPort}.${current.vlan}`;
  const changes: Change[] = [
    { op: 'set', config: 'network', section: bridge['.name'], values: { ports } },
    { op: 'set', config: 'network', section: 'wan', values: { device: nextDevice } },
  ];
  // If the chosen port (or a tagged trunk `<port>.<vid>` on it) was bound to a
  // custom VLAN or guest bridge (e.g. br-vlan44), remove it so a port moved to
  // WAN is never left bridged into an internal network.
  for (const other of sections) {
    if (other['.type'] !== 'device' || str(other, 'type') !== 'bridge' || other['.name'] === bridge['.name']) continue;
    const otherPorts = list(other, 'ports');
    const remaining = otherPorts.filter((port) => port !== nextPort && !port.startsWith(`${nextPort}.`));
    if (remaining.length === otherPorts.length) continue;
    changes.push(
      remaining.length > 0
        ? { op: 'set', config: 'network', section: other['.name'], values: { ports: remaining } }
        : { op: 'set', config: 'network', section: other['.name'], values: { bridge_empty: '1' } },
    );
    if (remaining.length === 0) {
      changes.push({ op: 'unset', config: 'network', section: other['.name'], options: ['ports'] });
    }
  }
  if (current.vlan !== '' && current.vlanSection !== undefined) {
    changes.push({
      op: 'set',
      config: 'network',
      section: current.vlanSection,
      values: { type: '8021q', ifname: nextPort, vid: current.vlan, name: nextDevice },
    });
  }
  const wan6 = sections.find((s) => s['.type'] === 'interface' && s['.name'] === 'wan6');
  const wan6Device = str(wan6, 'device');
  if (
    wan6 !== undefined &&
    wan6Device !== undefined &&
    wan6Device !== '@wan' &&
    (wan6Device === currentDevice || wan6Device === current.port)
  ) {
    changes.push({ op: 'set', config: 'network', section: 'wan6', values: { device: nextDevice } });
  }
  // A cloned MAC or a set MTU on the base port follows the internet role, or
  // the provider sees the new port's own address and the old MTU stays on a
  // port that is now LAN. A VLAN device keeps its own values (its port name
  // changes above), while any base-port override moves onto the new base port.
  const fromDev = sections.find(
    (s) =>
      s['.type'] === 'device' && (str(s, 'name') === current.port || (current.vlan === '' && str(s, 'name') === currentDevice)),
  );
  if (fromDev !== undefined) {
    const mac = current.vlan === '' ? str(fromDev, 'macaddr') : undefined;
    const mtu = str(fromDev, 'mtu');
    const baseMac = current.vlan !== '' ? str(fromDev, 'macaddr') : undefined;
    if (mac !== undefined || mtu !== undefined || baseMac !== undefined) {
      const nextDev = sections.find((s) => s['.type'] === 'device' && str(s, 'name') === nextPort);
      const values: Record<string, string> = {
        ...(mac === undefined ? {} : { macaddr: mac }),
        ...(baseMac === undefined ? {} : { macaddr: baseMac }),
        ...(mtu === undefined ? {} : { mtu }),
      };
      changes.push(
        nextDev === undefined
          ? {
              op: 'add',
              config: 'network',
              type: 'device',
              name: `${nextPort.replace(/[^a-zA-Z0-9_]/g, '_')}_dev`,
              values: { name: nextPort, ...values },
            }
          : { op: 'set', config: 'network', section: nextDev['.name'], values },
      );
      const unset = [...(mac !== undefined || baseMac !== undefined ? ['macaddr'] : []), ...(mtu === undefined ? [] : ['mtu'])];
      changes.push({ op: 'unset', config: 'network', section: fromDev['.name'], options: unset });
    }
  }
  // Fresh boards give each port its own hardware MAC. The provider often
  // still expects the address it already saw, so keep that MAC on the
  // internet device. OpenWrt stores that override on the device, which is
  // also where this page reads a custom MAC.
  const vlanDev = current.vlanSection === undefined ? undefined : sections.find((s) => s['.name'] === current.vlanSection);
  const storedMac = str(wan, 'macaddr') ?? str(vlanDev, 'macaddr') ?? str(fromDev, 'macaddr');
  const mac = storedMac === undefined ? normalizeMac(liveMac ?? '') : undefined;
  if (mac !== undefined && isValidUnicastMac(mac)) {
    if (current.vlan !== '' && current.vlanSection !== undefined) {
      const vlanChange = changes.find((change) => change.op === 'set' && change.section === current.vlanSection);
      if (vlanChange?.op === 'set') vlanChange.values['macaddr'] = mac;
    } else if (current.vlan !== '') {
      const existingVlan = sections.find((s) => s['.type'] === 'device' && str(s, 'name') === nextDevice);
      if (existingVlan !== undefined) {
        changes.push({ op: 'set', config: 'network', section: existingVlan['.name'], values: { macaddr: mac } });
      } else {
        changes.push({
          op: 'add',
          config: 'network',
          type: 'device',
          name: 'wan_vlan',
          values: { type: '8021q', ifname: nextPort, vid: current.vlan, name: nextDevice, macaddr: mac },
        });
      }
    } else {
      const added = changes.find(
        (change) => change.op === 'add' && change.type === 'device' && change.values['name'] === nextPort,
      );
      if (added?.op === 'add') added.values['macaddr'] = mac;
      else {
        const nextDev = sections.find((s) => s['.type'] === 'device' && str(s, 'name') === nextPort);
        const pending =
          nextDev === undefined
            ? undefined
            : changes.find((change) => change.op === 'set' && change.section === nextDev['.name']);
        if (pending?.op === 'set') pending.values['macaddr'] = mac;
        else if (nextDev !== undefined) {
          changes.push({ op: 'set', config: 'network', section: nextDev['.name'], values: { macaddr: mac } });
        } else {
          changes.push({
            op: 'add',
            config: 'network',
            type: 'device',
            name: `${nextPort.replace(/[^a-zA-Z0-9_]/g, '_')}_dev`,
            values: { name: nextPort, macaddr: mac },
          });
        }
      }
    }
  }
  return { ok: true, changes };
}

/**
 * Smart Queue follows the internet port when the queue is on the old WAN
 * device. A PPPoE queue stays on the session. A queue on any other device stays.
 */
export function sqmFollowPort(sections: readonly Section[], queue: Section | undefined, nextPort: string): Change | undefined {
  if (queue === undefined) return undefined;
  const on = str(queue, 'interface');
  if (on === undefined || isPppoeDevice(on)) return undefined;
  const wan = sections.find((s) => s['.type'] === 'interface' && s['.name'] === 'wan');
  if (wan === undefined) return undefined;
  const currentDevice = str(wan, 'device') ?? 'wan';
  const current = wanPort([...sections], currentDevice);
  if (current.port === nextPort) return undefined;
  const vlanDevice = current.vlan === '' ? current.port : `${current.port}.${current.vlan}`;
  const nextDevice = current.vlan === '' ? nextPort : `${nextPort}.${current.vlan}`;
  const to = on === current.port ? nextPort : on === currentDevice || on === vlanDevice ? nextDevice : undefined;
  if (to === undefined || to === on) return undefined;
  return { op: 'set', config: 'sqm', section: queue['.name'], values: queueMove(queue, to) };
}
