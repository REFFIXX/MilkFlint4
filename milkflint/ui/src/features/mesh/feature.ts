import { WaypointsIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'mesh',
  title: 'Mesh',
  description: 'Access points around your main router, by cable or over Wi-Fi (802.11s, mesh11sd).',
  icon: WaypointsIcon,
  group: 'wifi',
  order: 30,
  needs: { wifi: true },
  page: lazyPage(
    () => import('./page'),
    (m) => m.MeshPage,
  ),
} satisfies Feature;
