import { ActivityIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-diagnostics',
  title: 'Network Diagnostics',
  description: 'Ping, traceroute, DNS, route lookup, WAN health, and neighbours.',
  icon: ActivityIcon,
  group: 'speed',
  order: 40,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkDiagnosticsPage,
  ),
} satisfies Feature;
