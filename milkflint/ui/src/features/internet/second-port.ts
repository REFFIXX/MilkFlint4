// A LAN port as a second internet line: it leaves the home network, gets a
// connection of its own in the firewall's internet zone, and comes last in
// Multi-WAN's policy, so it takes over when the main line stops answering.
// The Multi-WAN part is the one of the USB modem and Internet over Wi-Fi.
import { type Change, list, type Section, str } from '@/lib/api/uci';
import { type Backup, backupChanges, withoutBackup } from '../modem/model';

/** Its interface. Not `wanb`: that is the example in mwan3's own config, which shares the traffic instead of waiting. */
export const SECOND = 'wan2';
/** Higher than the WAN's (0): its route is used when Multi-WAN says so, or when the main one is gone. */
const BASE_METRIC = 10;

export interface SecondPortConfigs {
  network: readonly Section[];
  firewall: readonly Section[];
  mwan3: readonly Section[];
}
export type SecondPortResult = { ok: true; changes: Change[] } | { ok: false; error: string };

const isInterface = (s: Section): boolean => s['.type'] === 'interface';
const isBridge = (s: Section): boolean => s['.type'] === 'device' && str(s, 'type') === 'bridge';
const onPort = (device: string | undefined, port: string): boolean => device === port || device?.startsWith(`${port}.`) === true;

/** The port that is the backup line now. */
export function secondPort(network: readonly Section[]): string | undefined {
  return str(
    network.find((s) => isInterface(s) && s['.name'] === SECOND),
    'device',
  );
}

export function secondPortChanges(c: SecondPortConfigs, board: readonly string[], port: string): SecondPortResult {
  const no = (error: string): SecondPortResult => ({ ok: false, error });
  if (!board.includes(port)) return no('That port is not on this router.');
  const wan = c.network.find((s) => isInterface(s) && s['.name'] === 'wan');
  if (wan === undefined || str(wan, 'proto') === 'none' || (str(wan, 'device') ?? '') === '') {
    return no('There is no internet port to back up in Access Point mode.');
  }
  if (c.network.some((s) => isInterface(s) && s['.name'] === SECOND)) {
    return no(`There is a second internet connection already (${SECOND}). Take that one back first.`);
  }
  const taken = c.network.find((s) => isInterface(s) && onPort(str(s, 'device'), port));
  if (taken !== undefined) {
    return no(`The connection “${taken['.name']}” already uses that port. Move or delete it on Network Devices first.`);
  }
  if (c.network.some((s) => s['.type'] === 'bridge-vlan' && list(s, 'ports').some((p) => onPort(p.split(':')[0], port)))) {
    return no('A VLAN set up by hand on the bridge uses that port. Take it out there first.');
  }
  const zones = c.firewall.filter((s) => s['.type'] === 'zone');
  const zone = zones.find((s) => str(s, 'name') === 'wan') ?? zones.find((s) => list(s, 'network').includes('wan'));
  if (zone === undefined) return no('The firewall has no internet (wan) zone, so the second line would not be protected.');

  const home = c.network.find((s) => isBridge(s) && str(s, 'name') === 'br-lan');
  if (home === undefined) return no('The LAN bridge is missing, so this port was left as it is.');
  if (list(home, 'ports').every((p) => onPort(p, port))) {
    return no('That is the only port of your home network. Take another one.');
  }
  const changes: Change[] = [];
  // out of every bridge: a provider's line must not end up in the home network
  for (const bridge of c.network.filter(isBridge)) {
    const ports = list(bridge, 'ports');
    const kept = ports.filter((p) => !onPort(p, port));
    if (kept.length === ports.length) continue;
    const section = bridge['.name'];
    if (kept.length > 0) changes.push({ op: 'set', config: 'network', section, values: { ports: kept } });
    else {
      changes.push({ op: 'set', config: 'network', section, values: { bridge_empty: '1' } });
      changes.push({ op: 'unset', config: 'network', section, options: ['ports'] });
    }
  }
  const metrics = c.network
    .filter(isInterface)
    .map((s) => Number(str(s, 'metric') ?? '0'))
    .filter(Number.isFinite);
  changes.push({
    op: 'add',
    config: 'network',
    type: 'interface',
    name: SECOND,
    // Multi-WAN backs up IPv4 only
    values: { proto: 'dhcp', device: port, metric: String(Math.max(BASE_METRIC, ...metrics.map((n) => n + 10))) },
  });
  const networks = list(zone, 'network');
  if (!networks.includes(SECOND)) {
    changes.push({ op: 'set', config: 'firewall', section: zone['.name'], values: { network: [...networks, SECOND] } });
  }
  const line: Backup = { uplink: SECOND, what: 'the second line', member: 'port_backup', policy: 'wan_port' };
  const backup = backupChanges(c.mwan3, line);
  return backup.ok ? { ok: true, changes: [...changes, ...backup.changes] } : backup;
}

/** The port back in the home network, and nothing of the second line left. */
export function removeSecondPortChanges(c: SecondPortConfigs): Change[] {
  const port = secondPort(c.network);
  const changes: Change[] = [];
  if (c.network.some((s) => isInterface(s) && s['.name'] === SECOND)) {
    changes.push({ op: 'delete', config: 'network', section: SECOND });
  }
  const home = c.network.find((s) => isBridge(s) && str(s, 'name') === 'br-lan');
  const used = c.network.some((s) => isBridge(s) && list(s, 'ports').includes(port ?? ''));
  if (port !== undefined && home !== undefined && !used) {
    changes.push({ op: 'set', config: 'network', section: home['.name'], values: { ports: [...list(home, 'ports'), port] } });
  }
  for (const z of c.firewall) {
    const networks = list(z, 'network');
    if (z['.type'] !== 'zone' || !networks.includes(SECOND)) continue;
    changes.push({
      op: 'set',
      config: 'firewall',
      section: z['.name'],
      values: { network: networks.filter((n) => n !== SECOND) },
    });
  }
  return [...changes, ...withoutBackup(c.mwan3, (n) => n === SECOND)];
}
