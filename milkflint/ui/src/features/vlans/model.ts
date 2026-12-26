// VLAN networks & physical port / Wi-Fi binding model for MilkFlint4.
// Each custom VLAN uses a dedicated Linux bridge (br-vlan<vid>) with:
//   - untagged access ports directly in `ports` (e.g. `lan4`)
//   - optional 802.1Q tagged trunk ports as `<port>.<vid>` (e.g. `lan3.44`)
// This stays 100% compatible with netifd, br-lan, Guest Wi-Fi, Mode switch,
// Internet move-port, Dashboard port status, and LuCI without enabling
// br-lan vlan_filtering behind other features' backs.
import {
  type BuiltinPort,
  inSubnet,
  intToIp,
  ipToInt,
  type NetworkDevice,
  type NetworkInterface,
  prefixLength,
} from '@/lib/api/network';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { BOARD_PORTS, boardPort, FLINT4_PORTS, linkSpeed, portList, ratedMbit, fastest } from '../dashboard/ports';
import {
  deviceDnsChanges,
  dnsServerRuleChanges,
  isDnsOption,
  LAN_SERVER_RULE,
  readDeviceDns,
  splitAddresses,
} from '../dns/device-dns';
import { addIntercept, interceptOn, isInterceptSection } from '../dns/intercept';
import { wanPort } from '../internet/model';

export type VlanKind = 'main' | 'guest' | 'custom' | 'external';
export type PortBindMode = 'off' | 'untagged' | 'tagged';

export interface PhysicalPortInfo {
  device: string;
  label: string;
  casePort: number;
  maxMbit: number | undefined;
  linkMbit: number | undefined;
  carrier: boolean;
  /** the internet port, or one that carries a connection of its own (a second internet line): not for a bridge */
  isWan: boolean;
}

export interface WifiSsidGroup {
  /** Stable unique key distinguishing two AP groups that share the same SSID name on different networks. */
  key: string;
  ssid: string;
  /** Every non-mesh AP wifi-iface section sharing this SSID. */
  sections: string[];
  /** Bands this SSID currently runs on (e.g. ['2g', '5g']). */
  bands: string[];
  /** Network(s) currently attached to this SSID. */
  networks: string[];
  /** True when at least one member wifi-iface is enabled. */
  enabled: boolean;
}

export interface VlanNetwork {
  /** UCI interface name: 'lan', 'guest', 'vlan44', etc. */
  id: string;
  label: string;
  /** Logical VLAN ID (1 for main LAN, 2–4094 for custom VLANs, null when unset on external/guest). */
  vid: number | null;
  kind: VlanKind;
  ifaceSection: string;
  /** UCI network proto ('static', 'dhcp', etc.). */
  proto: string;
  bridgeName: string;
  bridgeSection: string | undefined;
  dhcpSection: string | undefined;
  metaSection: string | undefined;
  zoneName: string | undefined;
  zoneSection: string | undefined;
  ipaddr: string;
  netmask: string;
  prefix: number;
  dhcpEnabled: boolean;
  start: string;
  limit: string;
  leasetime: string;
  dnsServers: string;
  /** Plain physical devices bound untagged to this bridge (e.g. ['lan3', 'lan4']). */
  untaggedPorts: string[];
  /** Tagged 802.1Q trunk ports bound to this bridge (e.g. ['lan2'] for `lan2.44`). */
  taggedPorts: string[];
  /** Bound Wi-Fi SSIDs (matched by wifi-iface `network`). */
  ssids: string[];
  internetAccess: boolean;
  isolateFromLans: boolean;
  blockRouterAdmin: boolean;
  blockWanSubnet: boolean;
}

export interface VlanDraft {
  isNew: boolean;
  id: string;
  label: string;
  vid: string;
  ipaddr: string;
  netmask: string;
  dhcpEnabled: boolean;
  start: string;
  limit: string;
  leasetime: string;
  dnsServers: string;
  untaggedPorts: string[];
  taggedPorts: string[];
  ssids: string[];
  internetAccess: boolean;
  isolateFromLans: boolean;
  blockRouterAdmin: boolean;
  blockWanSubnet: boolean;
}

export interface VlanState {
  wanPort: string;
  wanDevice: string;
  wanZone: string;
  dnsIntercept: boolean;
  ports: PhysicalPortInfo[];
  ssids: WifiSsidGroup[];
  networks: VlanNetwork[];
  /** Live IPv4 subnets from non-LAN interfaces (e.g. WAN) for overlap checks. */
  wanSubnets: readonly { name: string; ip: string; prefix: number }[];
  /** Raw UCI configs kept for computing minimal atomic Change[] diffs. */
  networkSections: readonly Section[];
  dhcpSections: readonly Section[];
  firewallSections: readonly Section[];
  wirelessSections: readonly Section[];
  milkflintSections: readonly Section[];
  sqmSections: readonly Section[];
}

export interface RawVlanInputs {
  network: readonly Section[];
  dhcp: readonly Section[];
  firewall: readonly Section[];
  wireless: readonly Section[];
  milkflint: readonly Section[];
  sqm?: readonly Section[];
  devices: Readonly<Record<string, NetworkDevice>>;
  interfaces: readonly NetworkInterface[];
  builtin: readonly BuiltinPort[];
}

const GUEST_RE = /^guest\d*$/;
const CUSTOM_VLAN_RE = /^vlan(\d{1,4})$/;
const BLOCK_WAN_RULE_PREFIX = 'milkflint_vlan_nowan_';
const DHCP_RULE_PREFIX = 'milkflint_vlan_dhcp_';
const DNS_RULE_PREFIX = 'milkflint_vlan_dns_';
/** Lets a VLAN reach its DNS servers on another of the router's networks, and nothing else there. */
const DNS_SERVER_RULE_PREFIX = 'milkflint_vlan_dnssrv_';
const FWD_WAN_PREFIX = 'milkflint_vlan_wan_';
const FWD_LAN_PREFIX = 'milkflint_vlan_lan_';
const DNS_INT_PREFIX = 'milkflint_dns_intercept_';

const RESERVED_IFACES = new Set(['loopback', 'wan', 'wan6', 'wan_6']);
const SKIP_PROTO = new Set([
  'wireguard',
  'amneziawg',
  'tailscale',
  'dhcp',
  'dhcpv6',
  'pppoe',
  'wwan',
  'qmi',
  'mbim',
  'ncm',
  'none',
]);

export function netmaskToPrefix(mask: string): number {
  const n = prefixLength(mask);
  return n >= 1 && n <= 30 ? n : 24;
}

export function prefixToNetmask(prefix: number): string {
  const p = Math.max(0, Math.min(32, Math.round(prefix)));
  return intToIp(p === 0 ? 0 : (2 ** 32 - 2 ** (32 - p)) >>> 0);
}

export function subnetsOverlap(ipA: string, prefixA: number, ipB: string, prefixB: number): boolean {
  const a = ipToInt(ipA);
  const b = ipToInt(ipB);
  if (a === undefined || b === undefined) return false;
  const block = 2 ** (32 - Math.min(prefixA, prefixB));
  return Math.floor(a / block) === Math.floor(b / block);
}

function isValidHostIp(ip: string, prefix: number): boolean {
  const n = ipToInt(ip);
  if (n === undefined) return false;
  const size = 2 ** (32 - prefix);
  return n % size !== 0 && n % size !== size - 1;
}

function findZoneForIface(firewall: readonly Section[], iface: string): Section | undefined {
  return firewall.find((s) => s['.type'] === 'zone' && list(s, 'network').includes(iface));
}

function findWanZone(firewall: readonly Section[]): string {
  const z = firewall.find((s) => s['.type'] === 'zone' && list(s, 'network').includes('wan'));
  return str(z, 'name') ?? 'wan';
}

function findBridgeSection(network: readonly Section[], device: string): Section | undefined {
  return network.find((s) => s['.type'] === 'device' && str(s, 'type') === 'bridge' && str(s, 'name') === device);
}

function parseBridgeMembers(
  rawPorts: readonly string[],
  vid: number | null,
  knownPorts: ReadonlySet<string>,
): {
  untagged: string[];
  tagged: string[];
} {
  const untagged: string[] = [];
  const tagged: string[] = [];
  for (const entry of rawPorts) {
    const dot = /^([a-zA-Z0-9_-]+)\.(\d{1,4})$/.exec(entry);
    if (dot?.[1] !== undefined && dot[2] !== undefined) {
      const base = dot[1];
      const tag = Number(dot[2]);
      if (knownPorts.has(base) && (vid === null || tag === vid) && !tagged.includes(base)) {
        tagged.push(base);
      }
      continue;
    }
    if (knownPorts.has(entry) && !untagged.includes(entry)) untagged.push(entry);
  }
  return { untagged, tagged };
}

function bandOfRadio(wireless: readonly Section[], radioName: string | undefined): string {
  if (radioName === undefined) return '';
  const r = wireless.find((s) => s['.type'] === 'wifi-device' && s['.name'] === radioName);
  const b = str(r, 'band');
  return b === '2g' ? '2.4G' : b === '5g' ? '5G' : b === '6g' ? '6G' : (b ?? '');
}

function isContiguousMask(maskInt: number): boolean {
  if (maskInt === 0) return false;
  const inv = ~maskInt >>> 0;
  return ((inv + 1) & inv) === 0;
}

function isPrivateIp(ip: string): boolean {
  const n = ipToInt(ip);
  if (n === undefined) return false;
  const a = n >>> 24;
  const b = (n >>> 16) & 255;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function groupSsids(wireless: readonly Section[]): WifiSsidGroup[] {
  const map = new Map<string, WifiSsidGroup>();
  for (const s of wireless) {
    if (s['.type'] !== 'wifi-iface') continue;
    const mode = str(s, 'mode') ?? 'ap';
    if (mode !== 'ap') continue;
    const ssid = str(s, 'ssid');
    if (ssid === undefined || ssid === '') continue;
    const band = bandOfRadio(wireless, str(s, 'device'));
    const nets = list(s, 'network');
    const isEnabled = !bool(s, 'disabled');
    // Group by SSID + sorted network set so two APs sharing an SSID name on
    // different networks are never silently merged and moved together.
    const key = `${ssid}::${[...nets].sort().join(',')}`;
    const existing = map.get(key);
    if (existing === undefined) {
      map.set(key, {
        key,
        ssid,
        sections: [s['.name']],
        bands: band === '' ? [] : [band],
        networks: [...nets],
        enabled: isEnabled,
      });
    } else {
      existing.sections.push(s['.name']);
      if (isEnabled) existing.enabled = true;
      if (band !== '' && !existing.bands.includes(band)) existing.bands.push(band);
    }
  }
  return [...map.values()];
}

function hasRule(firewall: readonly Section[], zoneName: string, matchFn: (r: Section) => boolean): boolean {
  return firewall.some((s) => s['.type'] === 'rule' && str(s, 'src') === zoneName && bool(s, 'enabled', true) && matchFn(s));
}

function parseBlockWanRule(firewall: readonly Section[], zoneName: string, ifaceId: string, wanZone: string): boolean {
  const byName = firewall.find((s) => s['.type'] === 'rule' && s['.name'] === `${BLOCK_WAN_RULE_PREFIX}${ifaceId}`);
  if (byName !== undefined) return bool(byName, 'enabled', true);
  return hasRule(firewall, zoneName, (r) => {
    const target = str(r, 'target');
    const dest = str(r, 'dest');
    const destIps = list(r, 'dest_ip');
    return (
      (target === 'REJECT' || target === 'DROP') &&
      dest === wanZone &&
      destIps.includes('10.0.0.0/8') &&
      destIps.includes('172.16.0.0/12') &&
      destIps.includes('192.168.0.0/16')
    );
  });
}

function inferKind(id: string): VlanKind {
  if (id === 'lan') return 'main';
  if (GUEST_RE.test(id)) return 'guest';
  if (CUSTOM_VLAN_RE.test(id)) return 'custom';
  return 'external';
}

function inferLabel(id: string, kind: VlanKind, meta: Section | undefined): string {
  const stored = str(meta, 'label');
  if (stored !== undefined && stored.trim() !== '') return stored.trim();
  if (kind === 'main') return 'Main Network';
  if (str(meta, 'kind') === 'devices') return 'Smart home';
  if (id === 'guest') return 'Guest Network';
  const mGuest = /^guest(\d+)$/.exec(id);
  if (mGuest?.[1] !== undefined) return `Guest Network ${mGuest[1]}`;
  const mVlan = CUSTOM_VLAN_RE.exec(id);
  if (mVlan?.[1] !== undefined) return `VLAN ${mVlan[1]}`;
  return id;
}

function inferVid(id: string, kind: VlanKind, meta: Section | undefined): number | null {
  if (kind === 'main') return 1;
  const stored = str(meta, 'vid');
  if (stored !== undefined && /^\d{1,4}$/.test(stored)) {
    const n = Number(stored);
    if (n >= 2 && n <= 4094) return n;
  }
  const mVlan = CUSTOM_VLAN_RE.exec(id);
  if (mVlan?.[1] !== undefined) {
    const n = Number(mVlan[1]);
    if (n >= 2 && n <= 4094) return n;
  }
  return null;
}

export function parseVlanState(input: RawVlanInputs): VlanState {
  const wanIface = input.network.find((s) => s['.type'] === 'interface' && s['.name'] === 'wan');
  const wanDevice = str(wanIface, 'device') ?? 'wan';
  const liveWan = wanPort([...input.network], wanDevice);
  const wanLiveObj = input.interfaces.find((i) => i.interface === 'wan');
  const board = input.builtin.length > 0 ? input.builtin : FLINT4_PORTS;
  const rawList = portList(board, input.devices, wanLiveObj);

  const ownLine = new Set(
    input.network.filter((s) => s['.type'] === 'interface' && !bool(s, 'disabled')).map((s) => str(s, 'device') ?? ''),
  );
  const ports: PhysicalPortInfo[] = rawList
    .map((p): PhysicalPortInfo => {
      const dev = input.devices[p.device];
      const face = boardPort(p.device);
      const speed = dev?.carrier === true ? linkSpeed(dev.speed) : undefined;
      return {
        device: p.device,
        label: face?.face ?? (p.device === liveWan.port ? 'WAN' : p.device.toUpperCase()),
        casePort: face?.casePort ?? 100,
        maxMbit: ratedMbit(p.device, fastest(dev?.['link-supported'])),
        linkMbit: speed?.mbit,
        carrier: dev?.carrier === true,
        isWan: p.device === liveWan.port || ownLine.has(p.device),
      };
    })
    .sort((a, b) => a.casePort - b.casePort);

  // Ensure every GL-BE14000 board port appears even if ubus devices missed one in mock/early boot.
  if (ports.length === 0) {
    for (const bp of BOARD_PORTS) {
      ports.push({
        device: bp.device,
        label: bp.face,
        casePort: bp.casePort,
        maxMbit: bp.mbit,
        linkMbit: undefined,
        carrier: false,
        isWan: bp.device === liveWan.port || ownLine.has(bp.device),
      });
    }
  }

  const knownPorts = new Set(ports.map((p) => p.device));
  const ssids = groupSsids(input.wireless);
  const wanZone = findWanZone(input.firewall);
  const networks: VlanNetwork[] = [];

  for (const s of input.network) {
    if (s['.type'] !== 'interface') continue;
    const id = s['.name'];
    if (RESERVED_IFACES.has(id)) continue;
    const proto = str(s, 'proto') ?? 'static';
    if (id !== 'lan' && SKIP_PROTO.has(proto)) continue;
    const device = str(s, 'device') ?? '';
    const bridge = device !== '' ? findBridgeSection(input.network, device) : undefined;
    const kind = inferKind(id);
    if (kind === 'external' && bridge === undefined) continue;

    const meta = input.milkflint.find((m) => m['.name'] === id);
    const vid = inferVid(id, kind, meta);
    const label = inferLabel(id, kind, meta);
    const dhcp = input.dhcp.find((d) => d['.type'] === 'dhcp' && str(d, 'interface') === id);
    const zone = findZoneForIface(input.firewall, id);
    const zoneName = str(zone, 'name') ?? (kind === 'main' ? 'lan' : undefined);

    const rawIp = list(s, 'ipaddr')[0] ?? str(s, 'ipaddr') ?? (kind === 'main' ? '192.168.1.1' : '');
    const [ipPart, cidrPart] = rawIp.split('/');
    const netmaskRaw = str(s, 'netmask');
    const prefix =
      cidrPart !== undefined && /^\d{1,2}$/.test(cidrPart) ? Number(cidrPart) : netmaskToPrefix(netmaskRaw ?? '255.255.255.0');
    const netmask = netmaskRaw ?? prefixToNetmask(prefix);

    const rawMembers = bridge !== undefined ? list(bridge, 'ports') : [];
    const { untagged, tagged } = parseBridgeMembers(rawMembers, vid, knownPorts);
    const boundSsids = ssids.filter((g) => g.networks.includes(id)).map((g) => g.ssid);

    const internetAccess =
      kind === 'main' ||
      zoneName === undefined ||
      input.firewall.some(
        (f) =>
          f['.type'] === 'forwarding' && str(f, 'src') === zoneName && str(f, 'dest') === wanZone && bool(f, 'enabled', true),
      );
    const forwardsToLan =
      kind !== 'main' &&
      zoneName !== undefined &&
      input.firewall.some(
        (f) => f['.type'] === 'forwarding' && str(f, 'src') === zoneName && str(f, 'dest') === 'lan' && bool(f, 'enabled', true),
      );
    const globalForwardReject = str(
      input.firewall.find((f) => f['.type'] === 'defaults'),
      'forward',
    );
    const isolateFromLans =
      kind !== 'main' &&
      !forwardsToLan &&
      (str(zone, 'forward') === 'REJECT' || str(zone, 'forward') === 'DROP' || globalForwardReject !== 'ACCEPT');
    const blockRouterAdmin = kind !== 'main' && (str(zone, 'input') === 'REJECT' || str(zone, 'input') === 'DROP');
    const blockWanSubnet = kind !== 'main' && zoneName !== undefined && parseBlockWanRule(input.firewall, zoneName, id, wanZone);

    networks.push({
      id,
      label,
      vid,
      kind,
      ifaceSection: s['.name'],
      proto,
      bridgeName: device !== '' ? device : `br-${id}`,
      bridgeSection: bridge?.['.name'],
      dhcpSection: dhcp?.['.name'],
      metaSection: meta?.['.name'],
      zoneName,
      zoneSection: zone?.['.name'],
      ipaddr: ipPart ?? '',
      netmask,
      prefix,
      dhcpEnabled: dhcp !== undefined && !bool(dhcp, 'ignore') && str(dhcp, 'dhcpv4') !== 'disabled',
      start: str(dhcp, 'start') ?? '100',
      limit: str(dhcp, 'limit') ?? '150',
      leasetime: str(dhcp, 'leasetime') ?? '12h',
      dnsServers: list(dhcp, 'dhcp_option')
        .flatMap((option) => /^\s*(?:6|option:dns-server)\s*,(.*)$/i.exec(option)?.[1]?.split(/[\s,]+/) ?? [])
        .filter((ip) => ip !== '')
        .join(', '),
      untaggedPorts: untagged.filter((p) => p !== liveWan.port),
      taggedPorts: tagged.filter((p) => p !== liveWan.port),
      ssids: boundSsids,
      internetAccess,
      isolateFromLans,
      blockRouterAdmin,
      blockWanSubnet,
    });
  }

  networks.sort((a, b) => {
    if (a.kind === 'main') return -1;
    if (b.kind === 'main') return 1;
    if (a.vid !== null && b.vid !== null) return a.vid - b.vid;
    if (a.vid !== null) return -1;
    if (b.vid !== null) return 1;
    return a.id.localeCompare(b.id);
  });

  const wanSubnets: { name: string; ip: string; prefix: number }[] = [];
  for (const iface of input.interfaces) {
    if (iface.interface === 'loopback' || networks.some((n) => n.id === iface.interface)) continue;
    for (const addr of iface['ipv4-address'] ?? []) {
      if (addr.address !== '' && addr.mask >= 8 && addr.mask <= 30) {
        wanSubnets.push({ name: iface.interface, ip: addr.address, prefix: addr.mask });
      }
    }
  }

  return {
    wanPort: liveWan.port,
    wanDevice,
    wanZone,
    dnsIntercept: interceptOn(input.firewall),
    ports,
    ssids,
    networks,
    wanSubnets,
    networkSections: input.network,
    dhcpSections: input.dhcp,
    firewallSections: input.firewall,
    wirelessSections: input.wireless,
    milkflintSections: input.milkflint,
    sqmSections: input.sqm ?? [],
  };
}

export function nextFreeVlanId(networks: readonly VlanNetwork[]): number {
  const used = new Set(networks.map((n) => n.vid).filter((v): v is number => v !== null));
  for (const candidate of [10, 20, 30, 40, 50, 100]) {
    if (!used.has(candidate)) return candidate;
  }
  for (let v = 2; v <= 4094; v++) {
    if (!used.has(v)) return v;
  }
  return 10;
}

export function nextFreeSubnet(vid: number, networks: readonly VlanNetwork[]): string {
  if (vid >= 2 && vid <= 254) {
    const candidate = `192.168.${String(vid)}.1`;
    if (networks.every((n) => n.ipaddr === '' || !subnetsOverlap(candidate, 24, n.ipaddr, n.prefix))) return candidate;
  }
  for (let third = 10; third <= 250; third++) {
    const candidate = `192.168.${String(third)}.1`;
    if (networks.every((n) => n.ipaddr === '' || !subnetsOverlap(candidate, 24, n.ipaddr, n.prefix))) return candidate;
  }
  for (let second = 20; second <= 250; second++) {
    const candidate = `10.${String(second)}.0.1`;
    if (networks.every((n) => n.ipaddr === '' || !subnetsOverlap(candidate, 24, n.ipaddr, n.prefix))) return candidate;
  }
  return '10.44.0.1';
}

export function newVlanDraft(state: VlanState): VlanDraft {
  const vid = nextFreeVlanId(state.networks);
  return {
    isNew: true,
    id: `vlan${String(vid)}`,
    label: `VLAN ${String(vid)}`,
    vid: String(vid),
    ipaddr: nextFreeSubnet(vid, state.networks),
    netmask: '255.255.255.0',
    dhcpEnabled: true,
    start: '100',
    limit: '150',
    leasetime: '12h',
    dnsServers: '',
    untaggedPorts: [],
    taggedPorts: [],
    ssids: [],
    internetAccess: true,
    isolateFromLans: true,
    blockRouterAdmin: true,
    blockWanSubnet: true,
  };
}

export function draftFromVlan(net: VlanNetwork, state?: VlanState): VlanDraft {
  const ssids = state === undefined ? [...net.ssids] : state.ssids.filter((g) => g.networks.includes(net.id)).map((g) => g.key);
  return {
    isNew: false,
    id: net.id,
    label: net.label,
    vid: net.vid === null ? '' : String(net.vid),
    ipaddr: net.ipaddr,
    netmask: net.netmask,
    dhcpEnabled: net.dhcpEnabled,
    start: net.start,
    limit: net.limit,
    leasetime: net.leasetime,
    dnsServers: net.dnsServers,
    untaggedPorts: [...net.untaggedPorts],
    taggedPorts: [...net.taggedPorts],
    ssids,
    internetAccess: net.internetAccess,
    isolateFromLans: net.isolateFromLans,
    blockRouterAdmin: net.blockRouterAdmin,
    blockWanSubnet: net.blockWanSubnet,
  };
}

export function validateVlanDraft(d: VlanDraft, state: VlanState): Partial<Record<keyof VlanDraft, string>> {
  const errors: Partial<Record<keyof VlanDraft, string>> = {};
  const current = d.isNew ? undefined : state.networks.find((n) => n.id === d.id);
  const isMain = current?.kind === 'main';

  if (d.label.trim() === '') errors.label = 'Enter a name for this network.';
  else if (d.label.trim().length > 48) errors.label = 'Use 48 characters or fewer.';

  const reservedTags = new Set<number>();
  for (const sec of state.networkSections) {
    if (sec['.type'] !== 'device' || str(sec, 'type') !== 'bridge') continue;
    const owner = state.networks.find((n) => n.bridgeSection === sec['.name']);
    if (owner?.id === d.id) continue;
    for (const entry of list(sec, 'ports')) {
      const m = /\.(\d{1,4})$/.exec(entry);
      if (m?.[1] !== undefined) reservedTags.add(Number(m[1]));
    }
  }

  if (!isMain) {
    const vidRaw = d.vid.trim();
    const shouldCheckVid = d.isNew || vidRaw !== '' || current?.kind === 'custom';
    if (shouldCheckVid) {
      if (!/^[1-9]\d{0,3}$/.test(vidRaw) || Number(vidRaw) < 2 || Number(vidRaw) > 4094) {
        errors.vid = 'Enter a VLAN ID from 2 to 4094 (no leading zeros).';
      } else {
        const vidNum = Number(vidRaw);
        const dup = state.networks.find((n) => n.id !== d.id && n.vid === vidNum);
        if (dup !== undefined) errors.vid = `VLAN ${String(vidNum)} is already used by ${dup.label}.`;
        else if (reservedTags.has(vidNum)) errors.vid = `VLAN ${String(vidNum)} is already tagged on another bridge.`;
        if (
          d.isNew &&
          (state.networks.some((n) => n.id === `vlan${String(vidNum)}`) ||
            state.networkSections.some((s) => s['.type'] === 'interface' && s['.name'] === `vlan${String(vidNum)}`))
        ) {
          errors.vid = `Interface vlan${String(vidNum)} already exists.`;
        }
      }
    }
  }

  const mask = d.netmask.trim();
  const maskInt = ipToInt(mask);
  const prefix = maskInt === undefined ? -1 : prefixLength(mask);
  const skipAddressing = isMain && current.proto !== 'static';
  if (!skipAddressing) {
    if (maskInt === undefined || !isContiguousMask(maskInt) || prefix < 8 || prefix > 30) {
      errors.netmask = 'Enter a valid contiguous subnet mask (e.g. 255.255.255.0).';
    }
    const ip = d.ipaddr.trim();
    if (ipToInt(ip) === undefined) {
      errors.ipaddr = 'Enter a valid IPv4 gateway address (e.g. 192.168.44.1).';
    } else if (!isPrivateIp(ip)) {
      errors.ipaddr = 'Use a private IPv4 address (10.x, 172.16–31.x, or 192.168.x).';
    } else if (prefix >= 8 && prefix <= 30 && !isValidHostIp(ip, prefix)) {
      errors.ipaddr = 'Cannot use the network or broadcast address.';
    } else if (prefix >= 8 && prefix <= 30) {
      const clash = state.networks.find(
        (n) => n.id !== d.id && n.ipaddr !== '' && subnetsOverlap(ip, prefix, n.ipaddr, n.prefix),
      );
      if (clash !== undefined) {
        errors.ipaddr = `Overlaps with ${clash.label} (${clash.ipaddr}/${String(clash.prefix)}).`;
      } else {
        const wanClashNet = state.wanSubnets.find((w) => subnetsOverlap(ip, prefix, w.ip, w.prefix));
        if (wanClashNet !== undefined) {
          errors.ipaddr = `Overlaps with ${wanClashNet.name} (${wanClashNet.ip}/${String(wanClashNet.prefix)}).`;
        }
      }
    }
  }

  if (d.dhcpEnabled) {
    const startRaw = d.start.trim();
    const limitRaw = d.limit.trim();
    const startNum = Number(startRaw);
    const limitNum = Number(limitRaw);
    if (!/^\d+$/.test(startRaw) || startNum < 2) errors.start = 'Start from 2 or higher.';
    if (!/^\d+$/.test(limitRaw) || limitNum < 1) errors.limit = 'At least 1 address.';
    if (errors.start === undefined && errors.limit === undefined && prefix >= 8 && prefix <= 30) {
      const size = 2 ** (32 - prefix);
      if (startNum + limitNum > size - 1) {
        errors.limit = `Exceeds /${String(prefix)} subnet (${String(Math.max(1, size - 2))} usable hosts).`;
      }
    }
    const servers = splitAddresses(d.dnsServers);
    if (servers.some((ip) => ipToInt(ip) === undefined))
      errors.dnsServers = 'Enter IPv4 addresses separated by commas or spaces.';
    else if (isMain && servers.includes(d.ipaddr.trim()))
      errors.dnsServers = 'That is this router. Leave the field empty to use it.';
  }

  const wanClash = [...d.untaggedPorts, ...d.taggedPorts].find((p) =>
    state.ports.some((port) => port.device === p && port.isWan),
  );
  if (wanClash !== undefined) {
    errors.untaggedPorts = `${wanClash} is in use for an internet connection.`;
  }

  return errors;
}

/** Build minimal UCI changes to update bridge `ports` for a single network. */
function setBridgePortsChange(
  networkSections: readonly Section[],
  bridgeName: string,
  bridgeSection: string | undefined,
  nextPorts: readonly string[],
): Change | undefined {
  const unique = [...new Set(nextPorts)];
  if (bridgeSection !== undefined) {
    const existing = networkSections.find((s) => s['.name'] === bridgeSection);
    const prev = existing === undefined ? [] : list(existing, 'ports');
    if (prev.length === unique.length && prev.every((p, i) => p === unique[i])) return undefined;
    if (unique.length === 0) return { op: 'unset', config: 'network', section: bridgeSection, options: ['ports'] };
    return { op: 'set', config: 'network', section: bridgeSection, values: { ports: unique } };
  }
  return {
    op: 'add',
    config: 'network',
    type: 'device',
    name: bridgeName.replace(/[^a-zA-Z0-9_]/g, '_'),
    values: { type: 'bridge', name: bridgeName, bridge_empty: '1', ...(unique.length > 0 ? { ports: unique } : {}) },
  };
}

function rawBridgePortsWithUpdated(
  net: VlanNetwork,
  networkSections: readonly Section[],
  untagged: readonly string[],
  tagged: readonly string[],
  vid: number | null,
): string[] {
  const existing =
    net.bridgeSection === undefined
      ? []
      : list(
          networkSections.find((s) => s['.name'] === net.bridgeSection),
          'ports',
        );
  const otherEntries = existing.filter((entry) => {
    const dot = /^([a-zA-Z0-9_-]+)\.(\d{1,4})$/.exec(entry);
    if (dot?.[1] !== undefined && dot[2] !== undefined) {
      return vid !== null && Number(dot[2]) !== vid;
    }
    return false;
  });
  const tagEntries = vid === null ? [] : tagged.map((p) => `${p}.${String(vid)}`);
  return [...new Set([...untagged, ...tagEntries, ...otherEntries])];
}

function applyPortAssignments(
  targetId: string,
  targetBridgeName: string,
  targetBridgeSection: string | undefined,
  targetVid: number | null,
  nextUntagged: readonly string[],
  nextTagged: readonly string[],
  state: VlanState,
): Change[] {
  const changes: Change[] = [];
  const cleanUntagged = nextUntagged.filter((p) => p !== state.wanPort);
  const cleanTagged = nextTagged.filter((p) => p !== state.wanPort && !cleanUntagged.includes(p));

  // Remove any newly claimed untagged ports from every other bridge so a physical port
  // only ever sits untagged in one LAN/VLAN bridge at a time.
  for (const net of state.networks) {
    if (net.id === targetId || net.bridgeSection === undefined) continue;
    const stillUntagged = net.untaggedPorts.filter((p) => !cleanUntagged.includes(p));
    if (stillUntagged.length !== net.untaggedPorts.length) {
      const nextRaw = rawBridgePortsWithUpdated(net, state.networkSections, stillUntagged, net.taggedPorts, net.vid);
      const c = setBridgePortsChange(state.networkSections, net.bridgeName, net.bridgeSection, nextRaw);
      if (c !== undefined) changes.push(c);
    }
  }

  const targetNet = state.networks.find((n) => n.id === targetId);
  const prevVid = targetNet?.vid ?? null;
  const rawTargetEntries =
    targetNet?.bridgeSection === undefined
      ? []
      : list(
          state.networkSections.find((s) => s['.name'] === targetNet.bridgeSection),
          'ports',
        );
  const existingOther = rawTargetEntries.filter((entry) => {
    const dot = /^([a-zA-Z0-9_-]+)\.(\d{1,4})$/.exec(entry);
    if (dot?.[1] === undefined || dot[2] === undefined) return false;
    const tag = Number(dot[2]);
    // Strip old VID entries when changing VID; keep non-matching VIDs intact.
    if (prevVid !== null && tag === prevVid) return false;
    if (targetVid === null) return true;
    return tag !== targetVid;
  });
  const tagEntries = targetVid === null ? [] : cleanTagged.map((p) => `${p}.${String(targetVid)}`);
  const merged = [...new Set([...cleanUntagged, ...tagEntries, ...existingOther])];
  const targetChange = setBridgePortsChange(state.networkSections, targetBridgeName, targetBridgeSection, merged);
  if (targetChange !== undefined) changes.push(targetChange);
  return changes;
}

function applySsidAssignments(targetId: string, desiredSsids: readonly string[], state: VlanState): Change[] {
  const changes: Change[] = [];
  const desired = new Set(desiredSsids);
  for (const group of state.ssids) {
    const wantsTarget = desired.has(group.key) || desired.has(group.ssid);
    for (const secName of group.sections) {
      const sec = state.wirelessSections.find((s) => s['.name'] === secName);
      if (sec === undefined) continue;
      const currentNets = list(sec, 'network');
      const hasTarget = currentNets.includes(targetId);
      if (wantsTarget && !hasTarget) {
        changes.push({ op: 'set', config: 'wireless', section: secName, values: { network: targetId } });
      } else if (!wantsTarget && hasTarget) {
        // Removing an SSID from this VLAN moves it safely back to main LAN so it isn't orphaned.
        const fallback = targetId === 'lan' ? undefined : 'lan';
        if (fallback !== undefined) {
          changes.push({ op: 'set', config: 'wireless', section: secName, values: { network: fallback } });
        }
      }
    }
  }
  return changes;
}

function ensureFirewallForVlan(d: VlanDraft, id: string, zoneName: string, state: VlanState): Change[] {
  const changes: Change[] = [];
  const existingZone = state.firewallSections.find((s) => s['.type'] === 'zone' && str(s, 'name') === zoneName);
  const existingNets = existingZone === undefined ? [] : list(existingZone, 'network');
  const inputPolicy = d.blockRouterAdmin ? 'REJECT' : 'ACCEPT';
  const forwardPolicy = d.isolateFromLans ? 'REJECT' : 'ACCEPT';
  const zoneValues: Record<string, string | string[]> = {
    name: zoneName,
    network: [...new Set([...existingNets, id])],
    input: inputPolicy,
    output: 'ACCEPT',
    forward: forwardPolicy,
  };
  if (existingZone === undefined) {
    changes.push({ op: 'add', config: 'firewall', type: 'zone', name: `zone_${id}`, values: zoneValues });
  } else {
    changes.push({ op: 'set', config: 'firewall', section: existingZone['.name'], values: zoneValues });
  }

  // WAN forwarding (Internet access)
  const wanFwdName = `${FWD_WAN_PREFIX}${id}`;
  const existingWanFwd = state.firewallSections.find(
    (s) =>
      s['.type'] === 'forwarding' &&
      (s['.name'] === wanFwdName || (str(s, 'src') === zoneName && str(s, 'dest') === state.wanZone)),
  );
  if (d.internetAccess) {
    if (existingWanFwd === undefined) {
      changes.push({
        op: 'add',
        config: 'firewall',
        type: 'forwarding',
        name: wanFwdName,
        values: { src: zoneName, dest: state.wanZone },
      });
    } else if (!bool(existingWanFwd, 'enabled', true)) {
      changes.push({ op: 'set', config: 'firewall', section: existingWanFwd['.name'], values: { enabled: '1' } });
    }
  } else if (existingWanFwd !== undefined) {
    changes.push({ op: 'delete', config: 'firewall', section: existingWanFwd['.name'] });
  }

  // LAN forwarding (when NOT isolated from other LANs)
  const lanFwdName = `${FWD_LAN_PREFIX}${id}`;
  const existingLanFwd = state.firewallSections.find(
    (s) => s['.type'] === 'forwarding' && (s['.name'] === lanFwdName || (str(s, 'src') === zoneName && str(s, 'dest') === 'lan')),
  );
  if (!d.isolateFromLans) {
    if (existingLanFwd === undefined) {
      changes.push({
        op: 'add',
        config: 'firewall',
        type: 'forwarding',
        name: lanFwdName,
        values: { src: zoneName, dest: 'lan' },
      });
    } else if (!bool(existingLanFwd, 'enabled', true)) {
      changes.push({ op: 'set', config: 'firewall', section: existingLanFwd['.name'], values: { enabled: '1' } });
    }
  } else if (existingLanFwd !== undefined) {
    changes.push({ op: 'delete', config: 'firewall', section: existingLanFwd['.name'] });
  }

  // DHCP & DNS rules when router admin access is blocked (reuse existing rules such as Guest Wi-Fi's guest_dhcp/guest_dns).
  const dhcpRuleName = `${DHCP_RULE_PREFIX}${id}`;
  const dnsRuleName = `${DNS_RULE_PREFIX}${id}`;
  const existingDhcp = state.firewallSections.find(
    (s) =>
      s['.type'] === 'rule' &&
      (s['.name'] === dhcpRuleName ||
        (str(s, 'src') === zoneName && /^67(?:-68)?$/.test(str(s, 'dest_port') ?? '') && str(s, 'target') === 'ACCEPT')),
  );
  const existingDns = state.firewallSections.find(
    (s) =>
      s['.type'] === 'rule' &&
      (s['.name'] === dnsRuleName ||
        (str(s, 'src') === zoneName &&
          str(s, 'dest') === undefined &&
          str(s, 'dest_port') === '53' &&
          str(s, 'target') === 'ACCEPT')),
  );
  if (d.blockRouterAdmin) {
    if (existingDhcp === undefined) {
      changes.push({
        op: 'add',
        config: 'firewall',
        type: 'rule',
        name: dhcpRuleName,
        values: { name: `Allow DHCP (${d.label.trim()})`, src: zoneName, proto: 'udp', dest_port: '67-68', target: 'ACCEPT' },
      });
    }
    if (existingDns === undefined) {
      changes.push({
        op: 'add',
        config: 'firewall',
        type: 'rule',
        name: dnsRuleName,
        values: { name: `Allow DNS (${d.label.trim()})`, src: zoneName, proto: 'tcp udp', dest_port: '53', target: 'ACCEPT' },
      });
    }
  } else {
    if (existingDhcp !== undefined) changes.push({ op: 'delete', config: 'firewall', section: existingDhcp['.name'] });
    if (existingDns !== undefined) changes.push({ op: 'delete', config: 'firewall', section: existingDns['.name'] });
  }

  // Block private WAN subnet (GL.iNet "Block WAN Subnet" parity)
  const blockRuleName = `${BLOCK_WAN_RULE_PREFIX}${id}`;
  const existingBlock = state.firewallSections.find((s) => s['.type'] === 'rule' && s['.name'] === blockRuleName);
  if (d.blockWanSubnet) {
    const vals: Record<string, string | string[]> = {
      name: `Block WAN subnet (${d.label.trim()})`,
      src: zoneName,
      dest: state.wanZone,
      dest_ip: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'],
      target: 'REJECT',
      enabled: '1',
    };
    if (existingBlock === undefined) {
      changes.push({ op: 'add', config: 'firewall', type: 'rule', name: blockRuleName, values: vals });
    } else {
      changes.push({ op: 'set', config: 'firewall', section: blockRuleName, values: vals });
    }
  } else if (existingBlock !== undefined) {
    changes.push({ op: 'delete', config: 'firewall', section: blockRuleName });
  }

  // The firewall keeps this VLAN away from the other networks, so a DNS server there needs its own rule.
  const serverRuleName = `${DNS_SERVER_RULE_PREFIX}${id}`;
  changes.push(
    ...dnsServerRuleChanges(
      { section: serverRuleName, label: d.label.trim(), zone: zoneName },
      d.dhcpEnabled
        ? splitAddresses(d.dnsServers).filter((ip) => !inSubnet(ip, d.ipaddr.trim(), prefixLength(d.netmask.trim())))
        : [],
      state.networks
        .filter((n) => n.id !== id && n.ipaddr !== '')
        .map((n) => ({ name: n.id, address: n.ipaddr, mask: prefixLength(n.netmask) })),
      state.firewallSections.find((s) => s['.name'] === serverRuleName),
    ),
  );

  // Mirror DNS intercept redirect if the user enabled DNS interception on the DNS page.
  // Not for a network with its own DNS server: the redirect would send its lookups back to the router.
  const intName = `${DNS_INT_PREFIX}${id}`;
  const hasIntercept = state.firewallSections.some((s) => s['.name'] === intName);
  const ownDns = d.dhcpEnabled && splitAddresses(d.dnsServers).some((ip) => ip !== d.ipaddr.trim());
  const hadOwnDns = (state.networks.find((n) => n.id === d.id)?.dnsServers ?? '') !== '';
  if (ownDns) {
    if (hasIntercept) changes.push({ op: 'delete', config: 'firewall', section: intName });
  } else if ((d.isNew || hadOwnDns) && state.dnsIntercept && (id === 'guest' || id === 'guest2' || id === 'guest3')) {
    if (!hasIntercept) changes.push(addIntercept(id));
  } else if ((d.isNew || hadOwnDns) && state.dnsIntercept) {
    if (!hasIntercept) {
      changes.push({
        op: 'add',
        config: 'firewall',
        type: 'redirect',
        name: intName,
        values: {
          name: `Intercept DNS ${d.label.trim()} (MilkFlint)`,
          src: zoneName,
          src_dport: '53',
          proto: 'tcp udp',
          target: 'DNAT',
          family: 'any',
        },
      });
    }
  }

  return changes;
}

/**
 * The DNS servers of the main network, saved as the DNS page does (Your devices' DNS server):
 * IPv6 devices must not go around the server, the firewall lets the network reach it on another
 * network, and nothing sends its lookups back to the router.
 */
function mainDnsChanges(d: VlanDraft, state: VlanState, dhcpName: string, dhcp: Section | undefined, zone: string): Change[] {
  const changes: Change[] = [];
  const before = readDeviceDns(dhcp);
  const servers = splitAddresses(d.dnsServers);
  if ([...new Set(servers)].join() !== splitAddresses(before.ipv4).join()) {
    const own = servers.length > 0 || before.ipv6 !== '';
    changes.push(...deviceDnsChanges(dhcpName, dhcp, { own, ipv4: servers.join(','), ipv6: before.ipv6 }));
    if (own)
      for (const s of state.firewallSections)
        if (isInterceptSection(s['.name'])) changes.push({ op: 'delete', config: 'firewall', section: s['.name'] });
  }
  changes.push(
    ...dnsServerRuleChanges(
      { section: LAN_SERVER_RULE, label: 'Home network', zone },
      servers.filter((ip) => !inSubnet(ip, d.ipaddr.trim(), prefixLength(d.netmask.trim()))),
      state.networks
        .filter((n) => n.id !== d.id && n.ipaddr !== '')
        .map((n) => ({ name: n.id, address: n.ipaddr, mask: prefixLength(n.netmask) })),
      state.firewallSections.find((s) => s['.name'] === LAN_SERVER_RULE),
    ),
  );
  return changes;
}

export function saveVlanChanges(d: VlanDraft, state: VlanState): Change[] {
  const changes: Change[] = [];
  const current = d.isNew ? undefined : state.networks.find((n) => n.id === d.id);
  const vidNum = d.vid.trim() !== '' && /^\d+$/.test(d.vid.trim()) ? Number(d.vid.trim()) : null;
  const id = d.isNew && vidNum !== null ? `vlan${String(vidNum)}` : d.id;
  const isMain = current?.kind === 'main';
  const bridgeName = current?.bridgeName ?? `br-${id}`;
  const bridgeSection = current?.bridgeSection;

  // 1. Physical port assignments (creates br-vlan<vid> when new)
  changes.push(...applyPortAssignments(id, bridgeName, bridgeSection, vidNum, d.untaggedPorts, d.taggedPorts, state));

  // 2. Network interface (never overwrite AP mode DHCP client addressing on Main Network)
  if (!isMain || current.proto === 'static') {
    const ifaceValues: Record<string, string> = {
      proto: 'static',
      device: bridgeName,
      ipaddr: d.ipaddr.trim(),
      netmask: d.netmask.trim(),
    };
    if (d.isNew) {
      changes.push({ op: 'add', config: 'network', type: 'interface', name: id, values: ifaceValues });
    } else {
      changes.push({ op: 'set', config: 'network', section: id, values: ifaceValues });
    }
  }

  // 3. DHCP pool
  const dhcpValues: Record<string, string | string[]> = {
    interface: id,
    start: d.start.trim() === '' ? '100' : d.start.trim(),
    limit: d.limit.trim() === '' ? '150' : d.limit.trim(),
    leasetime: d.leasetime.trim() === '' ? '12h' : d.leasetime.trim(),
    ignore: d.dhcpEnabled ? '0' : '1',
    // without it, dnsmasq hands out no addresses
    ...(d.dhcpEnabled && { dhcpv4: 'server' }),
  };
  const existingDhcp =
    current?.dhcpSection === undefined
      ? undefined
      : state.dhcpSections.find((section) => section['.name'] === current.dhcpSection);
  // The main network's are in mainDnsChanges. With DHCP off, the dialog does not show the servers,
  // so what is saved stays.
  const editsDns = !isMain && d.dhcpEnabled;
  const savedOptions = list(existingDhcp, 'dhcp_option');
  const dhcpOptions = editsDns ? savedOptions.filter((option) => !isDnsOption(option)) : savedOptions;
  const dnsServers = editsDns ? splitAddresses(d.dnsServers) : [];
  if (dnsServers.length > 0) dhcpOptions.push(`6,${[...new Set(dnsServers)].join(',')}`);
  if (dhcpOptions.length > 0) dhcpValues['dhcp_option'] = dhcpOptions;
  if (current?.dhcpSection !== undefined) {
    changes.push({ op: 'set', config: 'dhcp', section: current.dhcpSection, values: dhcpValues });
    if (dhcpOptions.length === 0 && list(existingDhcp, 'dhcp_option').length > 0) {
      changes.push({ op: 'unset', config: 'dhcp', section: current.dhcpSection, options: ['dhcp_option'] });
    }
  } else {
    changes.push({ op: 'add', config: 'dhcp', type: 'dhcp', name: id, values: dhcpValues });
  }

  if (isMain && d.dhcpEnabled)
    changes.push(...mainDnsChanges(d, state, current.dhcpSection ?? id, existingDhcp, current.zoneName ?? 'lan'));

  // 4. Wi-Fi SSID bindings
  changes.push(...applySsidAssignments(id, d.ssids, state));

  // 5. Metadata (label & vid) for non-main networks — keep guest_network type for Guest Wi-Fi compatibility.
  if (!isMain) {
    const metaValues: Record<string, string> = { label: d.label.trim() };
    if (vidNum !== null) metaValues['vid'] = String(vidNum);
    if (current?.metaSection !== undefined) {
      changes.push({ op: 'set', config: 'milkflint', section: current.metaSection, values: metaValues });
    } else {
      changes.push({
        op: 'add',
        config: 'milkflint',
        type: current?.kind === 'guest' ? 'guest_network' : 'vlan',
        name: id,
        values: metaValues,
      });
    }
    const zoneName = current?.zoneName ?? id;
    changes.push(...ensureFirewallForVlan(d, id, zoneName, state));
  }

  return changes;
}

/** Quick single-port untagged bind/move from the card grid. */
export function movePortToVlanChanges(port: string, targetId: string, state: VlanState): Change[] {
  if (port === state.wanPort) return [];
  const target = state.networks.find((n) => n.id === targetId);
  if (target === undefined) return [];
  const alreadyHere = target.untaggedPorts.includes(port);
  const nextUntagged = alreadyHere ? target.untaggedPorts.filter((p) => p !== port) : [...target.untaggedPorts, port];
  if (alreadyHere && target.kind !== 'main') {
    // Unbinding an untagged port from a non-main VLAN returns it to Main Network (`lan`).
    const main = state.networks.find((n) => n.kind === 'main');
    if (main !== undefined) {
      return applyPortAssignments(
        main.id,
        main.bridgeName,
        main.bridgeSection,
        main.vid,
        [...main.untaggedPorts, port],
        main.taggedPorts,
        state,
      );
    }
  }
  return applyPortAssignments(
    target.id,
    target.bridgeName,
    target.bridgeSection,
    target.vid,
    nextUntagged,
    target.taggedPorts,
    state,
  );
}

/** Quick single-SSID bind/move from the card grid. Accepts either group.key or plain SSID. */
export function moveSsidToVlanChanges(ssidOrKey: string, targetId: string, state: VlanState): Change[] {
  const group = state.ssids.find((g) => g.key === ssidOrKey) ?? state.ssids.find((g) => g.ssid === ssidOrKey);
  if (group === undefined) return [];
  const alreadyHere = group.networks.includes(targetId);
  const nextNet = alreadyHere && targetId !== 'lan' ? 'lan' : targetId;
  return group.sections.map((secName) => ({
    op: 'set',
    config: 'wireless',
    section: secName,
    values: { network: nextNet },
  }));
}

/** Delete a custom VLAN safely: return its physical ports and Wi-Fi SSIDs to Main Network (`lan`). */
export function deleteVlanChanges(net: VlanNetwork, state: VlanState): Change[] {
  if (net.kind === 'main' || net.kind === 'guest') return [];
  const changes: Change[] = [];
  const main = state.networks.find((n) => n.kind === 'main');

  // Return untagged ports to br-lan while preserving any existing tagged entries on br-lan.
  if (main !== undefined && net.untaggedPorts.length > 0) {
    const existingRaw =
      main.bridgeSection === undefined
        ? []
        : list(
            state.networkSections.find((s) => s['.name'] === main.bridgeSection),
            'ports',
          );
    const returned = [...new Set([...existingRaw, ...net.untaggedPorts])];
    const c = setBridgePortsChange(state.networkSections, main.bridgeName, main.bridgeSection, returned);
    if (c !== undefined) changes.push(c);
  }

  // Return bound Wi-Fi SSIDs to lan.
  for (const s of state.wirelessSections) {
    if (s['.type'] === 'wifi-iface' && list(s, 'network').includes(net.id)) {
      changes.push({ op: 'set', config: 'wireless', section: s['.name'], values: { network: 'lan' } });
    }
  }

  // Delete interface, bridge device, DHCP pool, firewall rules/zone/forwardings/redirects, and metadata.
  changes.push({ op: 'delete', config: 'network', section: net.ifaceSection });
  if (net.bridgeSection !== undefined && net.bridgeName !== 'br-lan') {
    changes.push({ op: 'delete', config: 'network', section: net.bridgeSection });
  }
  if (net.dhcpSection !== undefined) changes.push({ op: 'delete', config: 'dhcp', section: net.dhcpSection });
  if (net.metaSection !== undefined) changes.push({ op: 'delete', config: 'milkflint', section: net.metaSection });

  const zoneName = net.zoneName;
  if (zoneName !== undefined && zoneName !== 'lan' && zoneName !== state.wanZone) {
    const zoneSec =
      net.zoneSection === undefined ? undefined : state.firewallSections.find((s) => s['.name'] === net.zoneSection);
    const zoneNets = zoneSec === undefined ? [] : list(zoneSec, 'network');
    const otherZoneNets = zoneNets.filter((n) => n !== net.id);
    if (zoneSec !== undefined && otherZoneNets.length > 0) {
      // Another interface shares this firewall zone: detach only this VLAN instead of deleting the zone.
      changes.push({ op: 'set', config: 'firewall', section: zoneSec['.name'], values: { network: otherZoneNets } });
    } else {
      for (const f of state.firewallSections) {
        if (f['.type'] === 'forwarding' && (str(f, 'src') === zoneName || str(f, 'dest') === zoneName)) {
          changes.push({ op: 'delete', config: 'firewall', section: f['.name'] });
        } else if (f['.type'] === 'rule' && (str(f, 'src') === zoneName || str(f, 'dest') === zoneName)) {
          changes.push({ op: 'delete', config: 'firewall', section: f['.name'] });
        } else if (f['.type'] === 'redirect' && (str(f, 'src') === zoneName || str(f, 'dest') === zoneName)) {
          changes.push({ op: 'delete', config: 'firewall', section: f['.name'] });
        }
      }
      if (net.zoneSection !== undefined) {
        changes.push({ op: 'delete', config: 'firewall', section: net.zoneSection });
      }
    }
  }

  return changes;
}
