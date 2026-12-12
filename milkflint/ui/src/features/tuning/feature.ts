import { SlidersHorizontalIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'tuning',
  title: 'Performance tuning',
  description: 'Flow offloading, packet steering and the CPU speed policy. No Wireless Ethernet Dispatch.',
  icon: SlidersHorizontalIcon,
  group: 'advanced',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.TuningPage,
  ),
} satisfies Feature;
