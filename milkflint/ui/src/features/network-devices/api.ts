import { z } from 'zod';
import { getDevices, getInterfaces, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { getConfig, type Section } from '@/lib/api/uci';
import { call } from '@/lib/ubus';
import { networkNames } from './names';

export interface NetworkDevicesData {
  sections: Section[];
  devices: Record<string, NetworkDevice>;
  interfaces: NetworkInterface[];
  /** What the person calls a network, by interface and by bridge: guest2 and br-guest2 are "Guests". */
  names: Record<string, string>;
}

export async function loadNetworkDevicesData(): Promise<NetworkDevicesData> {
  const [sections, devices, interfaces, milkflint] = await Promise.all([
    getConfig('network'),
    getDevices().catch((): Record<string, NetworkDevice> => ({})),
    getInterfaces().catch((): NetworkInterface[] => []),
    getConfig('milkflint').catch((): Section[] => []),
  ]);
  return { sections, devices, interfaces, names: networkNames(sections, milkflint) };
}

export type NetIfaceOp = 'up' | 'down' | 'renew' | 'restart';

const actionReply = z.object({ ok: z.boolean(), error: z.string().optional() }).loose();

export async function runInterfaceAction(name: string, op: NetIfaceOp): Promise<void> {
  const r = await call('milkflint.netiface', 'action', { name, op }, actionReply);
  if (!r.ok) throw new Error(r.error ?? `Interface ${name} action "${op}" failed.`);
}
