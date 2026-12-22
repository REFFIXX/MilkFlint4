import { ScrollTextIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'firewall-log',
  title: 'Firewall Log',
  description: 'Connections the firewall dropped, from the internet.',
  icon: ScrollTextIcon,
  group: 'security',
  order: 12,
  inMenu: false,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.FirewallLogPage,
  ),
} satisfies Feature;
