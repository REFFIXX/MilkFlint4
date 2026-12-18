import { AppWindowIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'luci-access',
  title: 'LuCI access',
  description: 'Open the full LuCI interface for third-party packages. Off until you turn it on.',
  icon: AppWindowIcon,
  group: 'advanced',
  order: 30,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LuciAccessPage,
  ),
} satisfies Feature;
