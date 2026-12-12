import { AppWindowIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'luci-access',
  title: 'ACCESS Luci',
  description: 'Open the full LuCI interface for third-party packages. Off until you turn it on.',
  icon: AppWindowIcon,
  group: 'security',
  // Immediately after Firewall (order 10) in the sidebar.
  order: 15,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LuciAccessPage,
  ),
} satisfies Feature;
