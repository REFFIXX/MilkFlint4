// The icon that a person picks for a device: a device_icon section of
// milkflint's config. Without one, a device has the icon of its connection.
import {
  BotIcon,
  CarIcon,
  CctvIcon,
  CpuIcon,
  Gamepad2Icon,
  HardDriveIcon,
  HeadphonesIcon,
  LaptopIcon,
  LightbulbIcon,
  type LucideIcon,
  MonitorIcon,
  PlugIcon,
  PrinterIcon,
  ProjectorIcon,
  RefrigeratorIcon,
  RouterIcon,
  ServerIcon,
  SmartphoneIcon,
  SpeakerIcon,
  TabletIcon,
  ThermometerIcon,
  TvIcon,
  WashingMachineIcon,
  WatchIcon,
} from 'lucide-react';
import { type Change, type Section, str } from '@/lib/api/uci';
import { macKey } from './first-seen';

/** By what is saved. The order is the order of the list. */
export const DEVICE_ICONS: Readonly<Record<string, { label: string; icon: LucideIcon }>> = {
  phone: { label: 'Phone', icon: SmartphoneIcon },
  tablet: { label: 'Tablet', icon: TabletIcon },
  laptop: { label: 'Laptop', icon: LaptopIcon },
  computer: { label: 'Computer', icon: MonitorIcon },
  tv: { label: 'TV', icon: TvIcon },
  console: { label: 'Game console', icon: Gamepad2Icon },
  speaker: { label: 'Speaker', icon: SpeakerIcon },
  headphones: { label: 'Headphones', icon: HeadphonesIcon },
  watch: { label: 'Watch', icon: WatchIcon },
  projector: { label: 'Projector', icon: ProjectorIcon },
  printer: { label: 'Printer', icon: PrinterIcon },
  nas: { label: 'Network storage', icon: HardDriveIcon },
  server: { label: 'Server', icon: ServerIcon },
  router: { label: 'Router or access point', icon: RouterIcon },
  camera: { label: 'Camera', icon: CctvIcon },
  light: { label: 'Light', icon: LightbulbIcon },
  plug: { label: 'Smart plug', icon: PlugIcon },
  thermostat: { label: 'Thermostat', icon: ThermometerIcon },
  vacuum: { label: 'Robot', icon: BotIcon },
  washer: { label: 'Washing machine', icon: WashingMachineIcon },
  fridge: { label: 'Fridge', icon: RefrigeratorIcon },
  car: { label: 'Car', icon: CarIcon },
  board: { label: 'Small computer', icon: CpuIcon },
};

/** The picked icons, by MAC address. */
export function iconsOf(milkflint: readonly Section[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of milkflint) {
    const mac = s['.type'] === 'device_icon' ? str(s, 'mac') : undefined;
    const icon = str(s, 'icon');
    if (mac !== undefined && icon !== undefined) out.set(macKey(mac), icon);
  }
  return out;
}

/** From the icon it has now to `icon`; empty: the icon of its connection. */
export function iconChanges(mac: string, now: string | undefined, icon: string): Change[] {
  if ((now ?? '') === icon) return [];
  const name = `icon_${mac.toLowerCase().replaceAll(':', '')}`;
  if (icon === '') return [{ op: 'delete', config: 'milkflint', section: name }];
  const values = { mac: mac.toLowerCase(), icon };
  return [
    now === undefined
      ? { op: 'add', config: 'milkflint', type: 'device_icon', name, values }
      : { op: 'set', config: 'milkflint', section: name, values },
  ];
}
