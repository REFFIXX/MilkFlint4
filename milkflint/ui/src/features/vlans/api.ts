import { getBuiltinPorts, getDevices, getInterfaces, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { getConfig } from '@/lib/api/uci';
import { FLINT4_PORTS } from '../dashboard/ports';
import { parseVlanState, type VlanState } from './model';

export async function loadVlans(): Promise<VlanState> {
  const [network, dhcp, firewall, wireless, milkflint, sqm, devices, interfaces, builtin] = await Promise.all([
    getConfig('network'),
    getConfig('dhcp').catch(() => []),
    getConfig('firewall').catch(() => []),
    getConfig('wireless').catch(() => []),
    getConfig('milkflint').catch(() => []),
    getConfig('sqm').catch(() => []),
    getDevices().catch((): Record<string, NetworkDevice> => ({})),
    getInterfaces().catch((): NetworkInterface[] => []),
    getBuiltinPorts().catch(() => [...FLINT4_PORTS]),
  ]);
  return parseVlanState({ network, dhcp, firewall, wireless, milkflint, sqm, devices, interfaces, builtin });
}
