import { HardDriveIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'usb-share',
  title: 'USB sharing',
  description: 'See USB disks and share a folder on the network. Off until you turn it on.',
  icon: HardDriveIcon,
  group: 'system',
  order: 35,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.UsbSharePage,
  ),
} satisfies Feature;
