import type { ReactElement } from 'react';
import { GuestWifiPage } from '../wifi-guest/page';

export function IotWifiPage(): ReactElement {
  return <GuestWifiPage scope="iot" />;
}
