import { z } from 'zod';
import { type DevicePort, getDevice } from '@/lib/device';
import { call } from '@/lib/ubus';

const address = z.object({ address: z.string(), mask: z.number() });

const interfaceSchema = z.object({
  interface: z.string(),
  up: z.boolean(),
  pending: z.boolean().optional(),
  available: z.boolean().optional(),
  uptime: z.number().optional(),
  l3_device: z.string().optional(),
  device: z.string().optional(),
  proto: z.string(),
  'ipv4-address': z.array(address).optional(),
  'ipv6-address': z.array(address).optional(),
  'ipv6-prefix': z.array(address.loose()).optional(),
  'ipv6-prefix-assignment': z.array(address.loose()).optional(),
  route: z.array(z.object({ target: z.string(), mask: z.number(), nexthop: z.string() }).loose()).optional(),
  'dns-server': z.array(z.string()).optional(),
  errors: z.array(z.object({ code: z.string() }).loose()).optional(),
});
export type NetworkInterface = z.output<typeof interfaceSchema>;

export function getInterfaces(): Promise<NetworkInterface[]> {
  return call('network.interface', 'dump', {}, z.object({ interface: z.array(interfaceSchema) })).then((r) => r.interface);
}

const deviceSchema = z.object({
  type: z.string().optional(),
  /** "dsa" for a switch port */
  devtype: z.string().optional(),
  /** the port a VLAN device sits on, e.g. lan2 for lan2.300 */
  parent: z.string().optional(),
  up: z.boolean().optional(),
  carrier: z.boolean().optional(),
  /** the link's speed and duplex, e.g. "1000F" (only while it has a link) */
  speed: z.string().optional(),
  /** the speeds the port can do, e.g. "2500baseT-F" */
  'link-supported': z.array(z.string()).optional(),
  macaddr: z.string().optional(),
  'bridge-members': z.array(z.string()).optional(),
  mtu: z.number().optional(),
  mtu6: z.number().optional(),
  ipv6: z.boolean().optional(),
  promisc: z.boolean().optional(),
  txqueuelen: z.number().optional(),
  statistics: z
    .object({
      rx_bytes: z.number(),
      tx_bytes: z.number(),
      rx_packets: z.number().optional(),
      tx_packets: z.number().optional(),
    })
    .loose()
    .optional(),
});
export type NetworkDevice = z.output<typeof deviceSchema>;

export function getDevices(): Promise<Record<string, NetworkDevice>> {
  return call('network.device', 'status', {}, z.record(z.string(), deviceSchema));
}

export type BuiltinPort = Pick<DevicePort, 'role' | 'device'> & Partial<Pick<DevicePort, 'label' | 'case' | 'max' | 'chip'>>;

/** The router's own Ethernet ports: "lan1"…, and the WAN port. Not those of an old switch, which have no device. */
export async function getBuiltinPorts(): Promise<BuiltinPort[]> {
  const device = await getDevice();
  return device.ports.filter((p) => p.kind !== 'switch' && p.present !== false);
}

const leaseSchema = z.object({
  hostname: z.string().optional(),
  macaddr: z.string(),
  ipaddr: z.string().optional(),
  expires: z.number().optional(),
});
export type Lease = z.output<typeof leaseSchema>;

const lease6Schema = z.object({
  hostname: z.string().optional(),
  macaddr: z.string().optional(),
  duid: z.string().optional(),
  ip6addr: z.string().optional(),
  expires: z.number().optional(),
});
export type Lease6 = z.output<typeof lease6Schema>;

const dhcpLeasesReply = z
  .object({
    dhcp_leases: z.array(leaseSchema).optional(),
    dhcp6_leases: z.array(lease6Schema).optional(),
  })
  .loose();

/** DHCPv4 leases (dnsmasq), with the hostnames devices sent. */
export function getLeases(): Promise<Lease[]> {
  return call('luci-rpc', 'getDHCPLeases', {}, dhcpLeasesReply).then((r) => r.dhcp_leases ?? []);
}

/** DHCPv6 / SLAAC-seen leases from the same luci-rpc call. */
export function getLeases6(): Promise<Lease6[]> {
  return call('luci-rpc', 'getDHCPLeases', {}, dhcpLeasesReply).then((r) => r.dhcp6_leases ?? []);
}

/** Both IPv4 and IPv6 leases in one round trip. */
export function getAllLeases(): Promise<{ v4: Lease[]; v6: Lease6[] }> {
  return call('luci-rpc', 'getDHCPLeases', {}, dhcpLeasesReply).then((r) => ({
    v4: r.dhcp_leases ?? [],
    v6: r.dhcp6_leases ?? [],
  }));
}

/** Interface name -> its IPv4 address with prefix, e.g. "192.168.1.1/24". */
export function ipv4(iface: NetworkInterface | undefined): string | undefined {
  const a = iface?.['ipv4-address']?.[0];
  return a === undefined ? undefined : `${a.address}/${String(a.mask)}`;
}

const neighborSchema = z.object({
  /** Empty for a device that a port hears and that has not talked to the router itself. */
  ip: z.string(),
  mac: z.string(),
  dev: z.string(),
  state: z.number(),
  port: z.string().optional(),
  wireless: z.boolean().optional(),
  bridge: z.boolean().optional(),
});
export type Neighbor = z.output<typeof neighborSchema>;

/** IPv4 neighbours from the kernel, with their reachability state. */
export function getNeighbors(): Promise<Neighbor[]> {
  return call('milkflint', 'neighbors', {}, z.object({ neighbors: z.array(neighborSchema) })).then((r) => r.neighbors);
}

// Linux NUD_* states. STALE is an idle device the kernel still knows how to
// reach: wired clients sit here between packets and are online. PERMANENT is
// a static neighbour. FAILED and INCOMPLETE are not.
const NUD_REACHABLE = 0x02;
const NUD_STALE = 0x04;
const NUD_DELAY = 0x08;
const NUD_PROBE = 0x10;
const NUD_PERMANENT = 0x80;

export function isReachable(n: Neighbor): boolean {
  return (n.state & (NUD_REACHABLE | NUD_STALE | NUD_DELAY | NUD_PROBE | NUD_PERMANENT)) !== 0;
}

/**
 * Whether a kernel neighbour should count as an online wired device.
 * A disconnected Wi-Fi client can leave a stale ARP entry on br-lan for
 * minutes after leaving hostapd: if the bridge FDB still points at a wireless
 * port, or has already flushed that MAC from a populated bridge, don't report
 * it as wired.
 */
export function isWiredReachable(n: Neighbor): boolean {
  if (!isReachable(n)) return false;
  if (n.wireless === true) return false;
  if (n.bridge === true && n.port === undefined) return false;
  return true;
}

/** The internet-facing interfaces. Every other interface with an address is a local network. */
export function isUplinkInterface(name: string): boolean {
  return (
    name === 'wan' ||
    name === 'wan6' ||
    name.startsWith('wan_') ||
    name === 'modem' ||
    // the address of a QMI or MBIM modem is on a child interface
    name === 'modem_4' ||
    name === 'modem_6' ||
    name === 'wwan' ||
    name === 'loopback' ||
    name === 'lo'
  );
}

export interface Ipv4Subnet {
  /** Interface section this address belongs to: lan, guest, iot. */
  name: string;
  address: string;
  mask: number;
  /** The bridge or port it is on. */
  device?: string | undefined;
}

/**
 * IPv4 subnets the router itself is on, other than the internet side.
 * A /25 guest VLAN counts; a /32 tunnel address does not (it has no hosts).
 */
export function localIpv4Subnets(
  interfaces: readonly (Pick<NetworkInterface, 'interface' | 'ipv4-address'> & { device?: string | undefined })[],
): Ipv4Subnet[] {
  const out: Ipv4Subnet[] = [];
  for (const i of interfaces) {
    if (isUplinkInterface(i.interface)) continue;
    for (const a of i['ipv4-address'] ?? []) {
      if (a.mask < 1 || a.mask > 30) continue;
      out.push({ name: i.interface, address: a.address, mask: a.mask, device: i.device });
    }
  }
  return out;
}

/** Whether `ip` is a usable host address in any of `subnets`. */
export function inAnySubnet(ip: string, subnets: readonly Ipv4Subnet[]): boolean {
  return subnets.some((s) => inSubnet(ip, s.address, s.mask));
}

/** The most specific local subnet `ip` sits in, when it sits in one. */
export function subnetOf(ip: string, subnets: readonly Ipv4Subnet[]): Ipv4Subnet | undefined {
  let best: Ipv4Subnet | undefined;
  for (const s of subnets) {
    if (!inSubnet(ip, s.address, s.mask)) continue;
    if (best === undefined || s.mask > best.mask) best = s;
  }
  return best;
}

const hintSchema = z.object({
  name: z.string().optional(),
  ipaddrs: z.array(z.string()).optional(),
  ip6addrs: z.array(z.string()).optional(),
});
export type HostHint = z.output<typeof hintSchema>;

/** MAC -> names and addresses the router knows (neighbours, leases, /etc/ethers). */
export function getHostHints(): Promise<Record<string, HostHint>> {
  return call('luci-rpc', 'getHostHints', {}, z.record(z.string(), hintSchema));
}

/** A hint's name without the local domain: "iPhone.lan" -> "iPhone". */
export function hintName(h: HostHint | undefined): string | undefined {
  const name = h?.name?.split('.')[0];
  return name === '' ? undefined : name;
}

/**
 * A MAC the device made up rather than its maker's (the locally administered
 * bit): phones' and laptops' private Wi-Fi addresses, which say nothing about
 * who made the device.
 */
export function isPrivateMac(mac: string): boolean {
  const first = parseInt(mac.slice(0, 2), 16);
  return !Number.isNaN(first) && (first & 0x02) !== 0;
}

/** Global IPv6 addresses: not link-local (fe80::/10) or unique local (fc00::/7). */
export function globalIpv6(addrs: readonly string[] | undefined): string[] {
  return (addrs ?? []).filter((a) => !/^f[cde]/i.test(a));
}

/**
 * The router's IPv6 on the internet side, from its interfaces (wan6, PPPoE's
 * wan_6, and wan itself): the global address it was given, if any, and the
 * range (prefix) delegated to it for the devices behind it. Many providers
 * give only the range; each is "address/length".
 */
export function wanIpv6(interfaces: readonly (NetworkInterface | undefined)[]): {
  address: string | undefined;
  range: string | undefined;
} {
  const v6 = interfaces.filter((i) => i !== undefined);
  const address = v6.flatMap((i) => i['ipv6-address'] ?? []).find((a) => globalIpv6([a.address]).length > 0);
  const range = v6.flatMap((i) => i['ipv6-prefix'] ?? [])[0];
  return {
    address: address === undefined ? undefined : `${address.address}/${String(address.mask)}`,
    range: range === undefined ? undefined : `${range.address}/${String(range.mask)}`,
  };
}

/** The interfaces wanIpv6 reads, out of netifd's list. */
export function wanInterfaces(interfaces: readonly NetworkInterface[]): NetworkInterface[] {
  return ['wan6', 'wan_6', 'wan'].flatMap((name) => interfaces.filter((i) => i.interface === name));
}

/** "192.168.1.1" + "255.255.255.0" or "24" -> prefix length. */
export function prefixLength(netmask: string | undefined): number {
  if (netmask === undefined) return 24;
  if (/^\d+$/.test(netmask)) return Number(netmask);
  return netmask
    .split('.')
    .map(
      (o) =>
        Number(o)
          .toString(2)
          .split('')
          .filter((b) => b === '1').length,
    )
    .reduce((a, b) => a + b, 0);
}

export function ipToInt(ip: string): number | undefined {
  const parts = ip.split('.');
  if (parts.length !== 4) return undefined;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return undefined;
    const v = Number(p);
    if (v > 255) return undefined;
    n = n * 256 + v;
  }
  return n;
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => String(Math.floor(n / 2 ** s) % 256)).join('.');
}

/** Whether `ip` is a usable host address in the subnet of `routerIp`/`prefix`. */
export function inSubnet(ip: string, routerIp: string, prefix: number): boolean {
  const a = ipToInt(ip);
  const r = ipToInt(routerIp);
  if (a === undefined || r === undefined) return false;
  const size = 2 ** (32 - prefix);
  const base = Math.floor(r / size) * size;
  return a > base && a < base + size - 1;
}

/** Normalize AA:BB:CC:DD:EE:FF or AA-BB-CC-DD-EE-FF into lowercase colon-separated MAC; undefined if malformed. */
export function normalizeMac(raw: string): string | undefined {
  const cleaned = raw.trim().replaceAll('-', ':');
  if (!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(cleaned)) return undefined;
  return cleaned.toLowerCase();
}

/** Valid unicast, non-zero, non-broadcast MAC address. */
export function isValidUnicastMac(raw: string): boolean {
  const mac = normalizeMac(raw);
  if (mac === undefined || mac === '00:00:00:00:00:00' || mac === 'ff:ff:ff:ff:ff:ff') return false;
  const firstOctet = parseInt(mac.slice(0, 2), 16);
  return (firstOctet & 0x01) === 0;
}

/** Generate a random locally administered unicast MAC address (02:xx:xx:xx:xx:xx). */
export function randomLocalMac(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  bytes[0] = ((bytes[0] ?? 0) & 0xfe) | 0x02;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(':');
}
