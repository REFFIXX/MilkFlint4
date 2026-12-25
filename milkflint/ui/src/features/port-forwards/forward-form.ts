// The port forward editor's form: what it holds for a forward, and the changes a save makes.
import type { Change } from '@/lib/api/uci';
import { type FirewallData, unreservedDevice, zoneForIp } from '../firewall/api';
import { editSection, isDmz, isLocalName, lanZone, type Redirect, wanZone } from '../firewall/model';

export const ROUTER = '@router';

export type Proto = 'tcp udp' | 'tcp' | 'udp';
export interface ForwardForm {
  name: string;
  proto: Proto;
  extPort: string;
  /** a device's IPv4 address, or ROUTER */
  ip: string;
  /** typing an address instead of picking a device */
  manual: boolean;
  intPort: string;
  srcIp: string;
  reflection: boolean;
  dmz: boolean;
  dmzConfirmed: boolean;
  /** ticked: forward to the router's own services anyway (servicesReached) */
  routerConfirmed: boolean;
  src: string;
  /** reserve the device's address (when it has none) */
  reserve: boolean;
}

export function toProto(p: readonly string[]): Proto {
  if (p.length === 1 && (p[0] === 'tcp' || p[0] === 'udp')) return p[0];
  return 'tcp udp';
}

export function formOf(r: Redirect | undefined, data: FirewallData): ForwardForm {
  const src = wanZone(data.cfg)?.name ?? 'wan';
  if (r === undefined) {
    return {
      name: '',
      proto: 'tcp udp',
      extPort: '',
      ip: '',
      manual: false,
      intPort: '',
      srcIp: '',
      reflection: true,
      dmz: false,
      dmzConfirmed: false,
      routerConfirmed: false,
      src,
      reserve: true,
    };
  }
  const ip = r.destIp ?? ROUTER;
  return {
    name: r.name ?? '',
    proto: toProto(r.proto),
    extPort: r.srcDport ?? '',
    ip,
    manual: ip !== ROUTER && !data.devices.some((d) => d.ip === ip),
    intPort: r.destPort ?? r.srcDport ?? '',
    srcIp: r.srcIp.join(' '),
    reflection: r.reflection,
    dmz: isDmz(r),
    dmzConfirmed: isDmz(r),
    routerConfirmed: false,
    src: r.src ?? src,
    reserve: true,
  };
}

export function forwardChanges(f: ForwardForm, original: Redirect | undefined, data: FirewallData): Change[] {
  const toRouter = f.ip === ROUTER;
  const section = original === undefined ? undefined : data.sections.find((s) => s['.name'] === original.section);
  const changes = editSection('redirect', section, {
    name: f.name.trim(),
    src: f.src,
    dest: toRouter ? undefined : (zoneForIp(data, f.ip) ?? lanZone(data.cfg)?.name ?? 'lan'),
    target: 'DNAT',
    proto: f.dmz ? 'all' : f.proto,
    src_dport: f.dmz ? undefined : f.extPort,
    dest_ip: toRouter ? undefined : f.ip,
    dest_port: f.dmz ? undefined : f.intPort === '' ? f.extPort : f.intPort,
    // one address or network: fw4 takes no list here, unlike in rules
    src_ip: f.srcIp.trim() === '' ? undefined : f.srcIp.trim(),
    reflection: f.reflection ? undefined : '0',
  });
  const device = toRouter ? undefined : unreservedDevice(data, f.ip);
  if (f.reserve && device !== undefined) {
    // as the Clients page reserves an address
    changes.push(
      device.host === undefined
        ? {
            op: 'add',
            config: 'dhcp',
            type: 'host',
            values: {
              mac: device.mac,
              ip: f.ip,
              dns: '1',
              ...(device.name === undefined || !isLocalName(device.name) ? {} : { name: device.name }),
            },
          }
        : { op: 'set', config: 'dhcp', section: device.host, values: { ip: f.ip } },
    );
  }
  return changes;
}
