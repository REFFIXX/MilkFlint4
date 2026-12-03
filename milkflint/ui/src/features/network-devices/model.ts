import { ipToInt, isValidUnicastMac, normalizeMac, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';

export type NetDevTab = 'devices' | 'interfaces';

export const NETDEV_TABS: readonly { id: NetDevTab; label: string }[] = [
  { id: 'devices', label: 'Devices' },
  { id: 'interfaces', label: 'Interfaces' },
];

export type DeviceKind = 'device' | 'bridge' | '8021q' | '8021ad' | 'macvlan';

export interface DeviceRow {
  name: string;
  uciSection: string | undefined;
  uciType: DeviceKind;
  ifname: string;
  vid: string;
  mode: string;
  ports: string[];
  stp: boolean;
  igmpSnooping: boolean;
  bridgeEmpty: boolean;
  configuredMac: string;
  liveMac: string | undefined;
  mtu: string;
  mtu6: string;
  ipv6: boolean | undefined;
  promisc: boolean;
  txqueuelen: string;
  up: boolean;
  carrier: boolean;
  speed: string | undefined;
  rxBytes: number;
  txBytes: number;
  livePresent: boolean;
}

export interface DeviceDraft {
  isNew: boolean;
  uciSection: string | undefined;
  name: string;
  uciType: DeviceKind;
  ifname: string;
  vid: string;
  mode: string;
  ports: string;
  stp: boolean;
  igmpSnooping: boolean;
  bridgeEmpty: boolean;
  macaddr: string;
  mtu: string;
  mtu6: string;
  ipv6: 'default' | '1' | '0';
  promisc: boolean;
  txqueuelen: string;
}

export interface InterfaceRow {
  name: string;
  proto: string;
  device: string;
  auto: boolean;
  defaultroute: boolean;
  peerdns: boolean;
  metric: string;
  mtu: string;
  macaddr: string;
  ipaddr: string;
  netmask: string;
  gateway: string;
  dns: string;
  up: boolean;
  pending: boolean;
  uptime: number | undefined;
  addresses: string[];
  protected: boolean;
}

export interface InterfaceDraft {
  isNew: boolean;
  name: string;
  proto: string;
  device: string;
  auto: boolean;
  defaultroute: boolean;
  peerdns: boolean;
  metric: string;
  mtu: string;
  macaddr: string;
  ipaddr: string;
  netmask: string;
  gateway: string;
  dns: string;
}

const KNOWN_DEVICE_TYPES = new Set<string>(['bridge', '8021q', '8021ad', 'macvlan']);
const IFACE_NAME_RE = /^[a-zA-Z0-9_]{1,15}$/;
const DEV_NAME_RE = /^[a-zA-Z0-9_.@-]{1,32}$/;

function parseDeviceKind(raw: string | undefined): DeviceKind {
  return raw !== undefined && KNOWN_DEVICE_TYPES.has(raw) ? (raw as DeviceKind) : 'device';
}

export function deviceKindLabel(kind: DeviceKind, devType?: string): string {
  switch (kind) {
    case 'bridge':
      return 'Bridge';
    case '8021q':
      return 'VLAN (802.1q)';
    case '8021ad':
      return 'VLAN (802.1ad)';
    case 'macvlan':
      return 'MACVLAN';
    case 'device':
    default:
      return devType === 'dsa' ? 'Switch port' : 'Ethernet';
  }
}

export function mergeDevices(sections: readonly Section[], live: Record<string, NetworkDevice>): DeviceRow[] {
  const byName = new Map<string, Section>();
  for (const s of sections) {
    if (s['.type'] !== 'device') continue;
    const name = str(s, 'name');
    if (name !== undefined && name !== '' && !byName.has(name)) byName.set(name, s);
  }
  const names = new Set<string>([...byName.keys(), ...Object.keys(live)]);
  names.delete('lo');

  const rows: DeviceRow[] = [];
  for (const name of names) {
    const sec = byName.get(name);
    const l = live[name];
    const kind = parseDeviceKind(str(sec, 'type') ?? l?.type);
    const ports = sec !== undefined ? list(sec, 'ports') : (l?.['bridge-members'] ?? []);
    const liveIpv6 = l?.ipv6;
    const uciIpv6 = str(sec, 'ipv6');
    const ipv6 = uciIpv6 === '1' ? true : uciIpv6 === '0' ? false : liveIpv6;
    rows.push({
      name,
      uciSection: sec?.['.name'],
      uciType: kind,
      ifname: str(sec, 'ifname') ?? '',
      vid: str(sec, 'vid') ?? '',
      mode: str(sec, 'mode') ?? 'vepa',
      ports,
      stp: bool(sec, 'stp'),
      igmpSnooping: bool(sec, 'igmp_snooping'),
      bridgeEmpty: bool(sec, 'bridge_empty'),
      configuredMac: str(sec, 'macaddr') ?? '',
      liveMac: l?.macaddr,
      mtu: str(sec, 'mtu') ?? (l?.mtu !== undefined ? String(l.mtu) : ''),
      mtu6: str(sec, 'mtu6') ?? (l?.mtu6 !== undefined ? String(l.mtu6) : ''),
      ipv6,
      promisc: bool(sec, 'promisc') || l?.promisc === true,
      txqueuelen: str(sec, 'txqueuelen') ?? (l?.txqueuelen !== undefined ? String(l.txqueuelen) : ''),
      up: l?.up === true,
      carrier: l?.carrier === true,
      speed: l?.speed,
      rxBytes: l?.statistics?.rx_bytes ?? 0,
      txBytes: l?.statistics?.tx_bytes ?? 0,
      livePresent: l !== undefined,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export function deviceDraftFromRow(row: DeviceRow): DeviceDraft {
  return {
    isNew: false,
    uciSection: row.uciSection,
    name: row.name,
    uciType: row.uciType,
    ifname: row.ifname,
    vid: row.vid,
    mode: row.mode,
    ports: row.ports.join(' '),
    stp: row.stp,
    igmpSnooping: row.igmpSnooping,
    bridgeEmpty: row.bridgeEmpty,
    macaddr: row.configuredMac,
    mtu: row.uciSection !== undefined ? row.mtu : '',
    mtu6: row.uciSection !== undefined ? row.mtu6 : '',
    ipv6: row.uciSection === undefined ? 'default' : row.ipv6 === true ? '1' : row.ipv6 === false ? '0' : 'default',
    promisc: row.promisc,
    txqueuelen: row.uciSection !== undefined ? row.txqueuelen : '',
  };
}

export function newDeviceDraft(): DeviceDraft {
  return {
    isNew: true,
    uciSection: undefined,
    name: '',
    uciType: '8021q',
    ifname: 'wan',
    vid: '100',
    mode: 'vepa',
    ports: '',
    stp: false,
    igmpSnooping: false,
    bridgeEmpty: false,
    macaddr: '',
    mtu: '',
    mtu6: '',
    ipv6: 'default',
    promisc: false,
    txqueuelen: '',
  };
}

export function validateDevice(d: DeviceDraft, existingNames: ReadonlySet<string>): Partial<Record<keyof DeviceDraft, string>> {
  const e: Partial<Record<keyof DeviceDraft, string>> = {};
  const name = d.name.trim();
  if (!DEV_NAME_RE.test(name)) e.name = 'Use 1–32 letters, numbers, dots, underscores, or hyphens.';
  else if (d.isNew && existingNames.has(name)) e.name = 'A device with that name already exists.';
  if (d.uciType === '8021q' || d.uciType === '8021ad') {
    if (d.ifname.trim() === '') e.ifname = 'Select or enter a base physical device (e.g. wan or eth1).';
    if (!/^\d{1,4}$/.test(d.vid.trim()) || Number(d.vid.trim()) < 1 || Number(d.vid.trim()) > 4094) {
      e.vid = 'Enter a VLAN ID from 1 to 4094.';
    }
  } else if (d.uciType === 'macvlan' && d.ifname.trim() === '') {
    e.ifname = 'Enter a base device (e.g. wan).';
  }
  const mac = d.macaddr.trim();
  if (mac !== '' && !isValidUnicastMac(mac)) {
    e.macaddr = 'Enter a valid unicast MAC like aa:bb:cc:dd:ee:ff, or leave blank for hardware default.';
  }
  const mtu = d.mtu.trim();
  if (mtu !== '' && (!/^\d+$/.test(mtu) || Number(mtu) < 576 || Number(mtu) > 9000)) {
    e.mtu = 'Enter 576–9000, or leave blank for default.';
  }
  const mtu6 = d.mtu6.trim();
  if (mtu6 !== '' && (!/^\d+$/.test(mtu6) || Number(mtu6) < 1280 || Number(mtu6) > 9000)) {
    e.mtu6 = 'Enter 1280–9000, or leave blank for default.';
  }
  const txq = d.txqueuelen.trim();
  if (txq !== '' && (!/^\d+$/.test(txq) || Number(txq) < 1 || Number(txq) > 100000)) {
    e.txqueuelen = 'Enter 1–100000, or leave blank for default.';
  }
  return e;
}

export function deviceToChanges(d: DeviceDraft, existing: Section | undefined): Change[] {
  const name = d.name.trim();
  const values: Record<string, string | string[]> = { name };
  const unset: string[] = [];

  if (d.uciType !== 'device') values['type'] = d.uciType;
  else if (existing !== undefined && str(existing, 'type') !== undefined) unset.push('type');

  if (d.uciType === '8021q' || d.uciType === '8021ad') {
    values['ifname'] = d.ifname.trim();
    values['vid'] = d.vid.trim();
  } else if (d.uciType === 'macvlan') {
    const mode = d.mode.trim();
    values['ifname'] = d.ifname.trim();
    values['mode'] = mode === '' ? 'vepa' : mode;
  } else if (d.uciType === 'bridge') {
    const ports = d.ports.split(/[\s,]+/).filter((p) => p !== '');
    if (ports.length > 0) values['ports'] = ports;
    else if (existing !== undefined) unset.push('ports');
    if (d.stp) values['stp'] = '1';
    else if (existing !== undefined) unset.push('stp');
    if (d.igmpSnooping) values['igmp_snooping'] = '1';
    else if (existing !== undefined) unset.push('igmp_snooping');
    if (d.bridgeEmpty) values['bridge_empty'] = '1';
    else if (existing !== undefined) unset.push('bridge_empty');
  }

  const mac = d.macaddr.trim();
  if (mac !== '') values['macaddr'] = normalizeMac(mac) ?? mac;
  else if (existing !== undefined) unset.push('macaddr');

  const mtu = d.mtu.trim();
  if (mtu !== '') values['mtu'] = mtu;
  else if (existing !== undefined) unset.push('mtu');

  const mtu6 = d.mtu6.trim();
  if (mtu6 !== '') values['mtu6'] = mtu6;
  else if (existing !== undefined) unset.push('mtu6');

  if (d.ipv6 !== 'default') values['ipv6'] = d.ipv6;
  else if (existing !== undefined) unset.push('ipv6');

  if (d.promisc) values['promisc'] = '1';
  else if (existing !== undefined) unset.push('promisc');

  const txq = d.txqueuelen.trim();
  if (txq !== '') values['txqueuelen'] = txq;
  else if (existing !== undefined) unset.push('txqueuelen');

  if (existing === undefined) {
    return [{ op: 'add', config: 'network', type: 'device', values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'network', section: existing['.name'], values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'network', section: existing['.name'], options: unset });
  return changes;
}

export function deleteDeviceChanges(sectionName: string): Change[] {
  return [{ op: 'delete', config: 'network', section: sectionName }];
}

export function mergeInterfaces(sections: readonly Section[], live: readonly NetworkInterface[]): InterfaceRow[] {
  const liveByName = new Map(live.map((i) => [i.interface, i]));
  const rows: InterfaceRow[] = [];
  for (const s of sections) {
    if (s['.type'] !== 'interface') continue;
    const name = s['.name'];
    const l = liveByName.get(name);
    const v4 = (l?.['ipv4-address'] ?? []).map((a) => `${a.address}/${String(a.mask)}`);
    const v6 = (l?.['ipv6-address'] ?? []).map((a) => `${a.address}/${String(a.mask)}`);
    rows.push({
      name,
      proto: str(s, 'proto') ?? 'none',
      device: str(s, 'device') ?? str(s, 'ifname') ?? '',
      auto: bool(s, 'auto', true),
      defaultroute: bool(s, 'defaultroute', true),
      peerdns: bool(s, 'peerdns', true),
      metric: str(s, 'metric') ?? '',
      mtu: str(s, 'mtu') ?? '',
      macaddr: str(s, 'macaddr') ?? '',
      ipaddr: str(s, 'ipaddr') ?? '',
      netmask: str(s, 'netmask') ?? '255.255.255.0',
      gateway: str(s, 'gateway') ?? '',
      dns: list(s, 'dns').join(', '),
      up: l?.up === true,
      pending: l?.pending === true,
      uptime: l?.uptime,
      addresses: [...v4, ...v6],
      protected: name === 'loopback' || name === 'lan',
    });
  }
  return rows;
}

export function interfaceDraftFromRow(row: InterfaceRow): InterfaceDraft {
  return {
    isNew: false,
    name: row.name,
    proto: row.proto,
    device: row.device,
    auto: row.auto,
    defaultroute: row.defaultroute,
    peerdns: row.peerdns,
    metric: row.metric,
    mtu: row.mtu,
    macaddr: row.macaddr,
    ipaddr: row.ipaddr,
    netmask: row.netmask,
    gateway: row.gateway,
    dns: row.dns,
  };
}

export function newInterfaceDraft(): InterfaceDraft {
  return {
    isNew: true,
    name: '',
    proto: 'dhcp',
    device: '',
    auto: true,
    defaultroute: true,
    peerdns: true,
    metric: '',
    mtu: '',
    macaddr: '',
    ipaddr: '',
    netmask: '255.255.255.0',
    gateway: '',
    dns: '',
  };
}

const isIp = (v: string): boolean => ipToInt(v.trim()) !== undefined;

export function validateInterface(
  d: InterfaceDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof InterfaceDraft, string>> {
  const e: Partial<Record<keyof InterfaceDraft, string>> = {};
  const name = d.name.trim();
  if (!IFACE_NAME_RE.test(name)) e.name = 'Use 1–15 letters, digits, or underscores (no spaces).';
  else if (d.isNew && existingNames.has(name)) e.name = 'An interface with this name already exists.';
  if (d.proto === 'static') {
    if (!isIp(d.ipaddr)) e.ipaddr = 'Enter a valid IPv4 address.';
    if (d.netmask.trim() !== '' && !isIp(d.netmask)) e.netmask = 'Enter a valid netmask, e.g. 255.255.255.0.';
    if (d.gateway.trim() !== '' && !isIp(d.gateway)) e.gateway = 'Enter a valid gateway IPv4 address.';
    const servers = d.dns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length > 0 && !servers.every(isIp)) e.dns = 'Separate valid IPv4 addresses with commas or spaces.';
  }
  const mac = d.macaddr.trim();
  if (mac !== '' && !isValidUnicastMac(mac)) e.macaddr = 'Enter a valid unicast MAC or leave blank.';
  const mtu = d.mtu.trim();
  if (mtu !== '' && (!/^\d+$/.test(mtu) || Number(mtu) < 576 || Number(mtu) > 9000)) e.mtu = 'Enter 576–9000.';
  const metric = d.metric.trim();
  if (metric !== '' && (!/^\d+$/.test(metric) || Number(metric) > 65535)) e.metric = 'Enter 0–65535.';
  return e;
}

export function interfaceToChanges(d: InterfaceDraft, existing: Section | undefined): Change[] {
  const name = d.name.trim();
  const values: Record<string, string | string[]> = {
    proto: d.proto,
    auto: d.auto ? '1' : '0',
    defaultroute: d.defaultroute ? '1' : '0',
    peerdns: d.peerdns ? '1' : '0',
  };
  const unset: string[] = [];
  const dev = d.device.trim();
  if (dev !== '') values['device'] = dev;
  else if (existing !== undefined) unset.push('device');

  if (d.proto === 'static') {
    values['ipaddr'] = d.ipaddr.trim();
    if (d.netmask.trim() !== '') values['netmask'] = d.netmask.trim();
    else if (existing !== undefined) unset.push('netmask');
    if (d.gateway.trim() !== '') values['gateway'] = d.gateway.trim();
    else if (existing !== undefined) unset.push('gateway');
    const servers = d.dns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length > 0) values['dns'] = servers;
    else if (existing !== undefined) unset.push('dns');
  } else if (existing !== undefined) {
    unset.push('ipaddr', 'netmask', 'gateway', 'dns');
  }

  const mac = d.macaddr.trim();
  if (mac !== '') values['macaddr'] = normalizeMac(mac) ?? mac;
  else if (existing !== undefined) unset.push('macaddr');

  const mtu = d.mtu.trim();
  if (mtu !== '') values['mtu'] = mtu;
  else if (existing !== undefined) unset.push('mtu');

  const metric = d.metric.trim();
  if (metric !== '') values['metric'] = metric;
  else if (existing !== undefined) unset.push('metric');

  if (existing === undefined) {
    return [{ op: 'add', config: 'network', type: 'interface', name, values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'network', section: existing['.name'], values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'network', section: existing['.name'], options: unset });
  return changes;
}

export function deleteInterfaceChanges(name: string): Change[] {
  return [{ op: 'delete', config: 'network', section: name }];
}
