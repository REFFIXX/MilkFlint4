import { WaypointsIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'burrow-vpn',
  title: 'Burrow VPN',
  description: 'Provider-based WireGuard tunnels, routing, and kill switch.',
  icon: WaypointsIcon,
  group: 'vpn',
  order: 30,
  routerOnly: true,
  needs: { package: 'burrow' },
  page: lazyPage(
    () => import('./page'),
    (m) => m.BurrowVpnPage,
  ),
} satisfies Feature;
