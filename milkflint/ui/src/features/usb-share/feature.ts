import { HardDriveIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'usb-share',
  title: 'USB Sharing',
  description: 'Share folders on a USB disk with computers, phones and TVs. Nothing is shared until you add it.',
  icon: HardDriveIcon,
  group: 'system',
  order: 36,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.UsbSharePage,
  ),
} satisfies Feature;
