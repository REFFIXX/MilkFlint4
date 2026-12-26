import { SlidersHorizontalIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'tuning',
  title: 'Performance Tuning',
  description: 'Flow offloading, packet steering, the CPU speed policy, and the fan. No Wireless Ethernet Dispatch.',
  icon: SlidersHorizontalIcon,
  group: 'advanced',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.TuningPage,
  ),
} satisfies Feature;
