// Shared Home setup/conflict loader (called once by DashboardPage).
import { z } from 'zod';
import { getConfig } from '@/lib/api/uci';
import { call } from '@/lib/ubus';
import { zoneChosen } from '../time/zone';

const luciStatusSchema = z.object({
  enabled: z.boolean(),
  until: z.number().nullable().optional(),
});

export interface HomeHealthState {
  wifiAllOff: boolean;
  timeChosen: boolean;
  luciOn: boolean;
  sqmMultiGig: boolean;
  sqmWithMwan3: boolean;
}

export async function loadHomeHealthState(): Promise<HomeHealthState> {
  const [wireless, system, sqm, mwan3, luci] = await Promise.all([
    getConfig('wireless').catch(() => []),
    getConfig('system').catch(() => []),
    getConfig('sqm').catch(() => []),
    getConfig('mwan3').catch(() => []),
    call('milkflint.luci', 'status', {}, luciStatusSchema).catch(() => ({ enabled: false })),
  ]);
  const ifaces = wireless.filter((s) => s['.type'] === 'wifi-iface');
  const devices = wireless.filter((s) => s['.type'] === 'wifi-device');
  const wifiAllOff =
    (ifaces.length > 0 && ifaces.every((s) => s['disabled'] === '1')) ||
    (devices.length > 0 && devices.every((s) => s['disabled'] === '1'));
  const enabledQueues = sqm.filter((s) => s['.type'] === 'queue' && s['enabled'] === '1');
  const sqmMultiGig = enabledQueues.some((q) => {
    const dl = Number(q['download'] ?? 0);
    const ul = Number(q['upload'] ?? 0);
    return dl > 1_500_000 || ul > 1_500_000;
  });
  const mwan3On = mwan3.some((s) => s['.type'] === 'interface' && s['enabled'] === '1');
  return {
    wifiAllOff,
    timeChosen: zoneChosen(system.find((s) => s['.type'] === 'system')),
    luciOn: luci.enabled,
    sqmMultiGig,
    sqmWithMwan3: enabledQueues.length > 0 && mwan3On,
  };
}
