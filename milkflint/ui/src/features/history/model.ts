// What the History page says about a step. Plain data, so the tests check it.
import { LOCALE } from '@/lib/locale';
import type { SectionChange, Step } from './api';

/** The settings files that people know under another name. */
const NAMES: Record<string, string> = {
  network: 'Network',
  wireless: 'Wi-Fi',
  firewall: 'Firewall',
  dhcp: 'DHCP and DNS',
  system: 'System',
  uhttpd: 'Web page of the router',
  dropbear: 'SSH',
  sqm: 'Smart Queue',
  mwan3: 'Multi-WAN',
  banip: 'banIP',
  samba4: 'USB sharing',
  fstab: 'USB disks',
  minidlna: 'Media for TVs',
  ddns: 'Dynamic DNS',
  upnpd: 'UPnP',
  usteer: 'Wi-Fi roaming',
  tailscale: 'Tailscale',
  adguardhome: 'AdGuard Home',
  milkflint: 'MilkFlint',
};

export function configName(config: string): string {
  return NAMES[config] ?? config;
}

/** "Network, Firewall and 2 more" */
export function configsText(configs: readonly string[]): string {
  const names = configs.map(configName);
  if (names.length > 3) return new Intl.ListFormat(LOCALE).format([...names.slice(0, 2), `${String(names.length - 2)} more`]);
  return new Intl.ListFormat(LOCALE).format(names);
}

/** Who made a step. `title` gives a page's title, or undefined when it is not one of ours. */
export function stepTitle(step: Pick<Step, 'page'>, title: (id: string) => string | undefined): string {
  if (step.page === 'history') return 'Went back in time';
  if (step.page === 'undo') return 'Undone by the router';
  return title(step.page) ?? 'Changed outside this page';
}

/** Steps by day, in the order they came. */
export function byDay<T extends Pick<Step, 'at'>>(steps: readonly T[], now: Date): { day: string; steps: T[] }[] {
  const days: { day: string; steps: T[] }[] = [];
  const today = now.toDateString();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString();
  for (const step of steps) {
    const at = new Date(step.at * 1000);
    const text = at.toDateString();
    const day =
      text === today
        ? 'Today'
        : text === yesterday
          ? 'Yesterday'
          : at.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
    const last = days.at(-1);
    if (last?.day === day) last.steps.push(step);
    else days.push({ day, steps: [step] });
  }
  return days;
}

export function optionText(o: SectionChange['options'][number]): string {
  if (o.secret) return 'changed (not shown)';
  if (o.from === null) return o.to ?? '';
  if (o.to === null) return `was ${o.from}`;
  return `${o.from} → ${o.to}`;
}
