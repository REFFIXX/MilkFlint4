import { LayersIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'vlans',
  title: 'VLANs & Ports',
  description: 'Isolate networks with VLANs and assign physical LAN ports and Wi-Fi SSIDs.',
  icon: LayersIcon,
  group: 'network',
  order: 9,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.VlansPage,
  ),
} satisfies Feature;
