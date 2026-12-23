import { UsersIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-guest',
  title: 'Guest & IoT Wi-Fi',
  description: 'Separate networks for visitors and smart-home (IoT) devices: internet access, isolated from your devices.',
  icon: UsersIcon,
  group: 'wifi',
  order: 20,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.GuestWifiPage,
  ),
} satisfies Feature;
