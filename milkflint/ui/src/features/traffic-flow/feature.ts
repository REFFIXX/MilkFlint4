import { GlobeIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'traffic-flow',
  title: 'Live Traffic',
  description: 'World flows, device streams, ports, and blocked probes.',
  icon: GlobeIcon,
  group: 'speed',
  order: 15,
  page: lazyPage(
    () => import('./page'),
    (m) => m.TrafficFlowPage,
  ),
} satisfies Feature;
