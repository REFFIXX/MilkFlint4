import { z } from 'zod';
import { getInterfaces, type NetworkInterface } from '@/lib/api/network';
import { getConfig } from '@/lib/api/uci';
import { call } from '@/lib/ubus';
import { controlMwan3, type Mwan3ServiceState, readMwan3Config, readMwan3Service } from '../mwan3/api';
import type { ModemConfigs } from './model';

const statusSchema = z.object({
  devices: z.array(
    z.object({
      /** the kernel's network device: usb0, eth3, wwan0 */
      netdev: z.string(),
      proto: z.enum(['dhcp', 'qmi', 'mbim']),
      /** /dev/cdc-wdm0 for a modem that has to be dialled, '' otherwise */
      control: z.string(),
      maker: z.string(),
      product: z.string(),
      usb_id: z.string(),
    }),
  ),
  iphone: z.boolean(),
  dialers: z.object({ qmi: z.boolean(), mbim: z.boolean() }),
});
export type ModemStatus = z.output<typeof statusSchema>;
export type ModemDevice = ModemStatus['devices'][number];

export interface ModemData {
  status: ModemStatus;
  configs: ModemConfigs;
  interfaces: NetworkInterface[];
  service: Mwan3ServiceState;
}

export async function loadConfigs(): Promise<ModemConfigs> {
  const [network, firewall, mwan3] = await Promise.all([getConfig('network'), getConfig('firewall'), readMwan3Config()]);
  return { network, firewall, mwan3 };
}

export async function loadModem(): Promise<ModemData> {
  const [status, configs, interfaces, service] = await Promise.all([
    call('milkflint.modem', 'status', {}, statusSchema),
    loadConfigs(),
    getInterfaces(),
    readMwan3Service(),
  ]);
  return { status, configs, interfaces, service };
}

/**
 * Multi-WAN is off until someone needs it. Once it runs, saving its config
 * makes procd reload it, so there is nothing to do here.
 */
export async function ensureMwan3Running(): Promise<void> {
  const service = await readMwan3Service();
  if (!service.enabled || !service.running) await controlMwan3('enable');
}
