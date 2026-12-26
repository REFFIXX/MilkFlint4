import { CpuIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-driver',
  title: 'Wi-Fi Driver',
  description: 'How the Wi-Fi driver shares the air between devices: airtime, wake times, spatial reuse and more.',
  icon: CpuIcon,
  group: 'advanced',
  order: 20,
  needs: { wifi: true },
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiDriverPage,
  ),
} satisfies Feature;
