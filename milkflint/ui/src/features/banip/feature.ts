import { ShieldXIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'banip',
  title: 'banIP',
  description: 'IP blocklists and threat filtering.',
  icon: ShieldXIcon,
  group: 'security',
  order: 50,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.BanipPage,
  ),
} satisfies Feature;
