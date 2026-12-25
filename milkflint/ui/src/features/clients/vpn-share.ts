// Whether one device goes through the VPN (Send Through a VPN), and the
// change that puts it in or takes it out.
import type { ClientForm } from '../vpn-client/model';

type Form = Pick<ClientForm, 'enabled' | 'who' | 'macs' | 'guests' | 'vlans'>;

/** `zone`: where the device is (lan, guest, a VLAN's zone). */
export function throughVpn(f: Form, mac: string, zone: string | undefined): boolean {
  if (!f.enabled) return false;
  if (zone !== undefined && zone !== 'lan') return f.guests.some((g) => g === zone) || (f.vlans ?? []).includes(zone);
  const listed = f.macs.includes(mac);
  return f.who === 'all' || (f.who === 'only' && listed) || (f.who === 'except' && !listed);
}

/**
 * The form with this device in or out. Undefined: not something a single
 * device can change (the VPN is off, a whole network goes through it, or it
 * would leave the VPN with nobody).
 */
export function withVpn<T extends Form>(f: T, mac: string, zone: string | undefined, on: boolean): T | undefined {
  if (!f.enabled || (zone !== undefined && zone !== 'lan')) return undefined;
  if (throughVpn(f, mac, zone) === on) return f;
  const without = f.macs.filter((m) => m !== mac);
  if (on) {
    // out of the exceptions; the last exception gone, everyone uses it
    if (f.who === 'except') return without.length > 0 ? { ...f, macs: without } : { ...f, who: 'all', macs: [] };
    return { ...f, who: 'only', macs: f.who === 'only' ? [...f.macs, mac] : [mac] };
  }
  if (f.who === 'all') return { ...f, who: 'except', macs: [mac] };
  if (f.who === 'except') return { ...f, macs: [...f.macs, mac] };
  if (without.length > 0) return { ...f, macs: without };
  return f.guests.length > 0 || (f.vlans ?? []).length > 0 ? { ...f, who: 'none', macs: [] } : undefined;
}
