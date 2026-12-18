import { HardDriveIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'usb-share',
  title: 'USB sharing',
  description: 'See USB disks, share a folder, and turn on DLNA for TVs. Each one stays off until you turn it on.',
  icon: HardDriveIcon,
  group: 'system',
  order: 36,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.UsbSharePage,
  ),
} satisfies Feature;
