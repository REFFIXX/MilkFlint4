// The names that a person gave to networks, for the pages that show OpenWrt's own names. Those names
// stay: the firewall, DHCP, Wi-Fi and other packages refer to a network by them.
import { type Section, str } from '@/lib/api/uci';
import { guestLabels, isGuestNetwork } from '../wifi-guest/guest';

/** guest2 and its bridge br-guest2 → "Guests", vlan44 and br-vlan44 → "Homelab". */
export function networkNames(network: readonly Section[], milkflint: readonly Section[]): Record<string, string> {
  const guests = guestLabels(milkflint);
  const names: Record<string, string> = {};
  for (const s of network) {
    const id = s['.name'];
    if (s['.type'] !== 'interface') continue;
    const name = isGuestNetwork(id)
      ? guests[id]
      : str(
          milkflint.find((m) => m['.type'] === 'vlan' && m['.name'] === id),
          'label',
        )?.trim();
    if (name === undefined || name === '') continue;
    names[id] = name;
    const device = str(s, 'device');
    if (device?.startsWith('br-') === true) names[device] = name;
  }
  return names;
}
