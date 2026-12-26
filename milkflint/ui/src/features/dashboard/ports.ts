// The router's Ethernet ports, for Home's widget: which have a link and at
// what speed, the networks each carries, and its traffic now. The ports are
// the board's own list (as LuCI's port status reads it), else the switch's
// ports and the WAN port; their state is netifd's. Plain data, so the tests
// check it.
import type { BuiltinPort, NetworkDevice, NetworkInterface } from '@/lib/api/network';

export interface Port {
  device: string;
  /** "WAN", "LAN 1"… */
  label: string;
  wan: boolean;
  /** A cable is in and the link is up. */
  link: boolean;
  /** The link's speed, Mbit/s; undefined without a link (or when the port can't say). */
  mbit: number | undefined;
  /** A half-duplex link: usually a cable or device fault. */
  half: boolean;
  /** The fastest the port can go, Mbit/s. */
  maxMbit: number | undefined;
  /** The networks it carries, as the pages name them ("Internet", "LAN", "guest"); none for a port that isn't used. */
  networks: string[];
  /** Its traffic now, bit/s, as the household sees it: towards the devices (from the internet, on the WAN port), and back. */
  down: number | undefined;
  up: number | undefined;
}

/** "1000F" (netifd's) as Mbit/s and duplex; undefined for anything else. */
export function linkSpeed(speed: string | undefined): { mbit: number; half: boolean } | undefined {
  const m = /^(\d+)([FH])$/.exec(speed ?? '');
  if (m === null || Number(m[1]) <= 0) return undefined;
  return { mbit: Number(m[1]), half: m[2] === 'H' };
}

/** The fastest of a port's speeds ("2500baseT-F", "1000baseT-F"…), Mbit/s. */
export function fastest(supported: readonly string[] | undefined): number | undefined {
  const all = (supported ?? []).flatMap((s) => {
    const m = /^(\d+)base/.exec(s);
    return m === null ? [] : [Number(m[1])];
  });
  return all.length === 0 ? undefined : Math.max(...all);
}

/** "1 Gbit/s", "2.5 Gbit/s", "100 Mbit/s" */
export function speedText(mbit: number): string {
  return mbit >= 1000 ? `${String(mbit / 1000)} Gbit/s` : `${String(mbit)} Mbit/s`;
}

/** One Flint 4 socket, numbered the way the case and the GL.iNet UI number it. */
export interface BoardPort {
  /** 1–10, matching PORT 01 … PORT 10. */
  casePort: number;
  /** The name on that socket. */
  face: string;
  /** The Linux netdev. Port 02’s is `wan`, so there is no `lan1`. */
  device: string;
  /** Rated speed, Mbit/s. */
  mbit: number;
  /** Which silicon the socket hangs off. */
  chip: 'phy' | 'motorcomm' | 'soc';
}

/**
 * Case order. Port 02 is the 10G copper socket on its own PHY. The Motorcomm
 * YT9224 holds the SFP+ and the four 2.5G sockets. The MT7988’s built-in
 * switch holds the four 1G sockets.
 */
export const BOARD_PORTS: readonly BoardPort[] = [
  { casePort: 1, face: 'SFP+', device: 'sfp', mbit: 10000, chip: 'motorcomm' },
  { casePort: 2, face: 'WAN/LAN 1', device: 'wan', mbit: 10000, chip: 'phy' },
  { casePort: 3, face: 'WAN/LAN 2', device: 'lan2', mbit: 2500, chip: 'motorcomm' },
  { casePort: 4, face: 'LAN 3', device: 'lan3', mbit: 2500, chip: 'motorcomm' },
  { casePort: 5, face: 'LAN 4', device: 'lan4', mbit: 2500, chip: 'motorcomm' },
  { casePort: 6, face: 'LAN 5', device: 'lan5', mbit: 2500, chip: 'motorcomm' },
  { casePort: 7, face: 'LAN 6', device: 'lan6', mbit: 1000, chip: 'soc' },
  { casePort: 8, face: 'LAN 7', device: 'lan7', mbit: 1000, chip: 'soc' },
  { casePort: 9, face: 'LAN 8', device: 'lan8', mbit: 1000, chip: 'soc' },
  { casePort: 10, face: 'LAN 9', device: 'lan9', mbit: 1000, chip: 'soc' },
];

const BOARD_BY_DEVICE = new Map(BOARD_PORTS.map((port) => [port.device, port]));

/** The Flint 4 socket with this Linux name, when it is one. */
export function boardPort(device: string): BoardPort | undefined {
  return BOARD_BY_DEVICE.get(device);
}

/** Rated speed of a GL-BE14000 port when the driver does not advertise one, Mbit/s. */
export const BOARD_RATED: Record<string, number> = Object.fromEntries(BOARD_PORTS.map((port) => [port.device, port.mbit]));

/** Which chip a Flint 4 socket belongs to, in the words the Internet page uses. */
export function chipText(chip: BoardPort['chip']): string {
  if (chip === 'phy') return 'Own 10G PHY';
  if (chip === 'motorcomm') return 'Motorcomm switch';
  return 'Built-in switch';
}

/** The board's ports when the router does not return its own list. SFP+ is LAN. */
export const FLINT4_PORTS: readonly BuiltinPort[] = [
  { role: 'wan', device: 'wan' },
  { role: 'lan', device: 'sfp' },
  { role: 'lan', device: 'lan2' },
  { role: 'lan', device: 'lan3' },
  { role: 'lan', device: 'lan4' },
  { role: 'lan', device: 'lan5' },
  { role: 'lan', device: 'lan6' },
  { role: 'lan', device: 'lan7' },
  { role: 'lan', device: 'lan8' },
  { role: 'lan', device: 'lan9' },
];

/** Advertised speed wins. The board table fills in only when the port says nothing. */
export function ratedMbit(device: string, advertised: number | undefined): number | undefined {
  return advertised ?? BOARD_RATED[device];
}

/** The case name for a Flint 4 socket. Elsewhere, "WAN" for the internet port, "LAN 2" for lan2, else the device's own name. */
export function portLabel(p: BuiltinPort): string {
  const face = boardPort(p.device)?.face;
  if (face !== undefined) return face;
  if (p.role === 'wan') return 'WAN';
  const lan = /^lan(\d+)$/.exec(p.device);
  return lan === null ? p.device : `LAN ${lan[1] ?? ''}`;
}

const NETWORK_NAMES: Record<string, string> = { wan: 'Internet', wan6: 'Internet', wan_6: 'Internet', lan: 'LAN' };

/**
 * The port the WAN's traffic is counted on: for a VLAN WAN (lan2.300), its
 * parent port (netifd's `parent` on an 8021q/8021ad device, else the name
 * before the dot). Hardware flow offload keeps forwarded traffic on that port,
 * not on the VLAN device. If the port carries other networks too, their
 * traffic is counted as well. Undefined when there is no WAN device.
 */
export function wanPortDevice(
  device: string | undefined,
  devices: Readonly<Record<string, { type?: string | undefined; parent?: string | undefined }>>,
): string | undefined {
  if (device === undefined) return undefined;
  const d = devices[device];
  if ((d?.type === '8021q' || d?.type === '8021ad') && d.parent !== undefined) return d.parent;
  return device.split('.')[0] ?? device;
}

/**
 * The networks a port carries: an interface on the port itself, on one of its
 * VLANs (eth1.911), or on a bridge it's in (br-lan). In the pages' words, each once.
 */
export function portNetworks(
  device: string,
  interfaces: readonly NetworkInterface[],
  devices: Readonly<Record<string, NetworkDevice>>,
): string[] {
  const onPort = (dev: string | undefined): boolean => dev === device || (dev?.startsWith(`${device}.`) ?? false);
  const names = interfaces
    .filter((i) => i.interface !== 'loopback')
    .filter((i) => onPort(i.device) || (devices[i.device ?? '']?.['bridge-members'] ?? []).some(onPort))
    .map((i) => NETWORK_NAMES[i.interface] ?? i.interface);
  return [...new Set(names)];
}

/**
 * The ports to show: the board's list when the router gives it, else the
 * switch's ports (devtype dsa) and the WAN interface's port. The WAN port
 * first, then the rest in the board's order.
 */
export function portList(
  builtin: readonly BuiltinPort[] | undefined,
  devices: Readonly<Record<string, NetworkDevice>>,
  wan: NetworkInterface | undefined,
): BuiltinPort[] {
  let list: BuiltinPort[];
  if (builtin !== undefined && builtin.length > 0) list = [...builtin];
  else {
    const wanPort = wanPortDevice(wan?.device, devices);
    const switchPorts = Object.entries(devices)
      .filter(([name, d]) => d.devtype === 'dsa' && name !== wanPort)
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    list = [
      ...(wanPort !== undefined && devices[wanPort] !== undefined ? [{ role: 'wan', device: wanPort }] : []),
      ...switchPorts.map((device) => ({ role: 'lan', device })),
    ];
  }
  // board.json keeps the factory roles. The internet port is whichever
  // device wan uses now, including after that role has moved.
  const live = wanPortDevice(wan?.device, devices);
  if (live !== undefined && list.some((p) => p.device === live)) {
    list = list.map((p) => ({
      device: p.device,
      role: p.device === live ? 'wan' : p.role === 'wan' ? 'lan' : p.role,
    }));
  }
  return [...list.filter((p) => p.role === 'wan'), ...list.filter((p) => p.role !== 'wan')];
}

/** Each port's state now. `rate` is the device's rx or tx since the last sample, bit/s. */
export function portsOf(
  list: readonly BuiltinPort[],
  devices: Readonly<Record<string, NetworkDevice>>,
  interfaces: readonly NetworkInterface[],
  rate: (device: string, dir: 'rx' | 'tx') => number | undefined,
): Port[] {
  return list.map((p): Port => {
    const d = devices[p.device];
    const link = d?.carrier === true;
    const speed = link ? linkSpeed(d.speed) : undefined;
    const wan = p.role === 'wan';
    return {
      device: p.device,
      label: portLabel(p),
      wan,
      link,
      mbit: speed?.mbit,
      half: speed?.half ?? false,
      maxMbit: ratedMbit(p.device, fastest(d?.['link-supported'])),
      networks: portNetworks(p.device, interfaces, devices),
      // the WAN port receives what the household downloads; a LAN port sends it to the devices
      down: rate(p.device, wan ? 'rx' : 'tx'),
      up: rate(p.device, wan ? 'tx' : 'rx'),
    };
  });
}
