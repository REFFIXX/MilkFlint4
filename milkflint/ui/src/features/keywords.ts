// Other words people use for what each page does, so the menu's search finds
// "QoS" on Smart Queue and "SSID" on Networks & Radios. Lower case. Pages out
// of the menu aren't searched: their words go on the tab or card they became
// (sections.ts).
import type { FeatureId } from './ids';

export const keywords: Partial<Readonly<Record<FeatureId, string>>> = {
  dashboard: 'overview status dashboard home',
  internet:
    'wan pppoe dhcp vlan provider isp connection link speed duplex 10g phy sfp port lan move wan port wan/lan1 case motorcomm usb modem phone iphone tether 4g 5g lte sim apn mobile backup wwan hotspot repeater extender client wireless wisp travel hotel',
  dns: 'resolver nameserver doh dot quad9 cloudflare pi-hole encrypted',
  mode: 'access point ap bridge router mode',
  wifi: 'wireless ssid password network name channel band 2.4 5 ghz radio country transmit power dfs',
  'wifi-guest': 'guest visitors qr isolation vlan id trunk tagged',
  'wifi-iot': 'iot smart home plugs bulbs cameras hubs 2.4 ghz isolation qr vlan id trunk tagged',
  'wifi-roaming': 'smooth roaming handoff access point fast transition 802.11r 802.11k 802.11v usteer mobility domain steering',
  'wifi-health': 'wifi health signal weak clients snr roaming steering disconnects link quality mesh radios',
  mesh: 'mesh 802.11s mesh11sd backhaul portal peer access point',
  'wifi-scan': 'scan neighbors neighbours nearby interference channel survey radar dfs weather',
  clients:
    'devices dhcp leases reserve block rename hostname mac first seen speed vlan lan mesh node place import reservations icon',
  'device-control':
    'parental controls kids children family bedtime schedule pause internet block screen time minutes budget safesearch youtube',
  lan: 'lan dhcp range subnet router address ip leases connections conntrack slaac',
  vlans:
    'vlan vlans port binding ports switch tagged untagged trunk access bridge iot guest homelab isolate block wan subnet 802.1q',
  ipv6: 'ipv6 slaac dhcpv6 prefix delegation ula',
  'network-devices': 'interfaces devices mac address macaddr clone override mtu vlan 802.1q bridge ports stp promisc',
  'static-routes': 'static routes routing gateway cidr table metric onlink',
  'remote-access': 'wireguard vpn server preshared key psk phone laptop away from home',
  'vpn-client': 'wireguard amneziawg amnezia vpn client provider privacy disguise censorship blocked',
  'weekly-report': 'weekly report week summary usage outages downtime blocked threats history',
  'network-quality': 'ping jitter loss latency monitor quality',
  'network-diagnostics':
    'diagnostics ping traceroute nslookup dns lookup route table arp ndp neighbour neighbor wan health iperf iperf3 speed test',
  notifications:
    'notifications ntfy alert phone public ip address change outage down attack firmware event interface down device joined webhook push',
  'burrow-vpn': 'burrow vpn wireguard mullvad proton nord rotation kill switch provider',
  tailscale: 'tailscale tailnet vpn wireguard login sign in remote mesh subnet',
  cloudflared: 'cloudflare tunnel cloudflared argo zero trust token remote access expose cgnat',
  'test-bench': 'test speed devices together benchmark',
  'data-statistics': 'bandwidth usage traffic data totals nlbwmon history 24 hours',
  sqm: 'qos sqm cake bufferbloat shaping latency speed limit',
  firewall: 'rules ports zones nat block forward allow drop reject preview exposure',
  'firewall-log': 'firewall log dropped blocked probes wan watch geoip country flag abuseipdb',
  packages: 'software packages apk opkg install remove search update pinned locked kmod theme keep restore after upgrade',
  'luci-access': 'luci access cgi third-party adblock lean darkmoon advanced launcher timer language translation',
  terminal: 'terminal shell console command line ssh ash root cli busybox',
  'content-filtering':
    'content filter filtering parental controls categories adult gambling malware social media games youtube tiktok roblox safesearch blocklist allowlist doh dot bypass exception private dns 853',
  adguardhome: 'ads adblock filtering dns blocklist trackers live query log',
  banip: 'blocklist ban ip country asn threats allow only inbound maxmind license key wireguard',
  upnp: 'upnp nat-pmp pcp ipv6 pinholes ports games console',
  'port-forwards': 'port forward nat dmz open ports games console camera server',
  'dynamic-dns': 'dynamic dns dyndns ddns hostname domain cloudflare ddclient WAN changing address selfhosting',
  'wifi-driver':
    'airtime fairness twt target wake time spatial reuse bss color colour mu edca mu-mimo mimo ofdma muru downlink uplink multicast dscp qos map beamforming driver',
  tuning:
    'zram swap compressed memory ram low flow offload packet steering rps cpu governor performance schedutil fan cooling temperature noise rpm',
  'usb-share': 'usb disk samba smb share mount storage dlna minidlna tizen tv media',
  'system-overview': 'hardware model firmware memory storage about',
  startup: 'init services init.d rc.local boot enable disable start stop restart reload daemon',
  'admin-password': 'root login sign in password ssh luci https certificate tls ssl router access',
  upgrade: 'firmware update sysupgrade flash image',
  time: 'hostname name time zone ntp clock',
  'lcd-setup': 'lcd panel display splash slideshow screen front idle clock schedule on off dwell weather language',
  schedules: 'cron crontab reboot restart schedule wifi off command job timer',
  themes: 'theme appearance look colour color colours colors palette dark light mode honey plain custom accent contrast',
  logs: 'syslog kernel log crash kfence debug',
  'why-slow': 'slow internet lag buffering speed problem bad wifi troubleshoot help doctor',
  history: 'undo changes log restore previous version go back rollback who changed',
  'backup-reset': 'backup restore factory reset restart reboot sysupgrade.conf keep files folders scripts root snapshot',
};
