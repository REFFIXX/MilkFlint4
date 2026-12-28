import { HeartPulseIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-health',
  title: 'Wi-Fi Health',
  description: 'Link quality, weak devices, roaming, steering, mesh, and recent disconnects.',
  icon: HeartPulseIcon,
  group: 'wifi',
  order: 35,
  needs: { wifi: true },
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiHealthPage,
  ),
} satisfies Feature;
