import { PackageIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'packages',
  title: 'Software & packages',
  description: 'Search, install, and remove non-core apk packages safely. Pinned core packages stay locked.',
  icon: PackageIcon,
  group: 'advanced',
  order: 25,
  page: lazyPage(
    () => import('./page'),
    (m) => m.PackagesPage,
  ),
} satisfies Feature;
