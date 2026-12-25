// Parts of a page the menu's search opens directly: a tab, or a card the page
// scrolls to, at #/<page>/<id>. Each page reads that id from its address
// (lib/router's tabFrom, or its own effect for a card). Keywords as in
// keywords.ts: other words for what it is, lower case.
import type { FeatureId } from './ids';

export interface Section {
  page: FeatureId;
  /** What follows the page's id in the address. */
  id: string;
  title: string;
  keywords: string;
}

export const sections: readonly Section[] = [
  // Nearby networks' tabs (wifi-scan/page.tsx)
  { page: 'wifi-scan', id: 'radar', title: 'Radar Scan', keywords: 'radar dfs weather channel check listen 5 ghz' },
  // Logs' tabs (logs/page.tsx)
  { page: 'logs', id: 'system', title: 'System Log', keywords: 'syslog logread messages events' },
  { page: 'logs', id: 'kernel', title: 'Kernel Log', keywords: 'dmesg kernel driver' },
  { page: 'logs', id: 'wifi', title: 'Wi-Fi Log', keywords: 'wireless hostapd connects disconnects roaming' },
  { page: 'logs', id: 'radar', title: 'Radar Log', keywords: 'radar dfs weather channel check' },
  { page: 'logs', id: 'debug', title: 'Debug Log', keywords: 'debug counters snapshot dropout' },
  { page: 'logs', id: 'dns', title: 'DNS Log', keywords: 'dns slow lookups queries' },
  { page: 'logs', id: 'banip', title: 'banIP Log', keywords: 'banip blocked blocks' },
  {
    page: 'logs',
    id: 'firewall',
    title: 'Firewall Log',
    keywords: 'firewall dropped probes blocked wan geoip country flag abuseipdb',
  },
  { page: 'logs', id: 'crash', title: 'Crash Reports', keywords: 'crash crashes oops panic kfence memory errors' },
  // banIP's tabs (banip/page.tsx)
  { page: 'banip', id: 'lists', title: 'Your Lists', keywords: 'allowlist blocklist allow block own addresses' },
  { page: 'banip', id: 'activity', title: 'Activity', keywords: 'blocked hits recent attacks' },
  // Firewall's tabs (firewall/page.tsx)
  { page: 'firewall', id: 'zones', title: 'Zones', keywords: 'zone lan wan guest forwarding masquerade' },
  // cards a page scrolls to (admin-password/page.tsx)
  { page: 'admin-password', id: 'https', title: 'HTTPS', keywords: 'https certificate tls ssl redirect secure' },
  { page: 'admin-password', id: 'ssh', title: 'SSH', keywords: 'ssh dropbear port password auth gateway keys' },
  {
    page: 'admin-password',
    id: 'ssh-keys',
    title: 'SSH Keys',
    keywords: 'ssh keys authorized_keys dropbear public key fingerprint',
  },
  // Startup's tabs (startup/page.tsx)
  { page: 'startup', id: 'services', title: 'Services', keywords: 'init.d enable disable start stop restart reload boot' },
  { page: 'startup', id: 'local', title: 'Local Startup', keywords: 'rc.local boot script commands shell' },
  // Interfaces & Devices tabs (network-devices/page.tsx)
  { page: 'network-devices', id: 'devices', title: 'Network Devices', keywords: 'mac address clone override mtu vlan bridge' },
  {
    page: 'network-devices',
    id: 'interfaces',
    title: 'Logical Interfaces',
    keywords: 'interface up down restart dhcp static proto',
  },
  {
    page: 'system-overview',
    id: 'packages',
    title: 'Installed Packages',
    keywords: 'software packages apk opkg installed versions',
  },
  {
    page: 'system-overview',
    id: 'processes',
    title: 'Processes',
    keywords: 'processes top pid cpu memory kill terminate signal',
  },
];
