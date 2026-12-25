import { EthernetPortIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-devices',
  title: 'Interfaces & Devices',
  description: 'Interfaces, physical & virtual devices, custom MAC addresses, MTU, VLANs, and bridges.',
  icon: EthernetPortIcon,
  group: 'advanced',
  order: 18,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkDevicesPage,
  ),
} satisfies Feature;
