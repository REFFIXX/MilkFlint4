import { AppWindowIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'luci-access',
  title: 'LuCI Access',
  description: 'Native LuCI and third-party LuCI app launcher.',
  icon: AppWindowIcon,
  group: 'advanced',
  order: 30,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LuciAccessPage,
  ),
} satisfies Feature;
