#!/usr/bin/env node
/**
 * Simulated OpenWrt 25.x ubus/uhttpd for local MilkFlint UI testing.
 * Serves JSON-RPC at /ubus with wireless, usteer, mesh11sd, milkflint.*, and
 * enough system/network stubs so every sidebar page can load.
 *
 *   node scripts/mock-openwrt-ubus.mjs
 *   MILKFLINT_VM=http://127.0.0.1:8088 pnpm exec vite
 */
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { randomBytes } from 'node:crypto';

const PORT = Number(process.env.MOCK_UBUS_PORT ?? 8088);
const NOW = () => Math.floor(Date.now() / 1000);

/** @type {Record<string, Record<string, Record<string, unknown>>>} */
const configs = {
  wireless: {
    radio0: {
      '.type': 'wifi-device',
      '.name': 'radio0',
      '.index': 0,
      type: 'mac80211',
      channel: '1',
      band: '2g',
      path: 'simulated/phy0',
      htmode: 'HE20',
      country: 'US',
      disabled: '0',
    },
    radio1: {
      '.type': 'wifi-device',
      '.name': 'radio1',
      '.index': 1,
      type: 'mac80211',
      channel: '36',
      band: '5g',
      path: 'simulated/phy1',
      htmode: 'HE80',
      country: 'US',
      disabled: '0',
    },
    radio2: {
      '.type': 'wifi-device',
      '.name': 'radio2',
      '.index': 2,
      type: 'mac80211',
      channel: '37',
      band: '6g',
      path: 'simulated/phy2',
      htmode: 'EHT160',
      country: 'US',
      disabled: '0',
    },
    wifinet0: {
      '.type': 'wifi-iface',
      '.name': 'wifinet0',
      '.index': 3,
      device: 'radio0',
      mode: 'ap',
      network: 'lan',
      ssid: 'MilkFlint',
      encryption: 'sae-mixed',
      key: 'milkflint-demo',
      ieee80211r: '0',
      ieee80211k: '0',
      bss_transition: '0',
    },
    wifinet1: {
      '.type': 'wifi-iface',
      '.name': 'wifinet1',
      '.index': 4,
      device: 'radio1',
      mode: 'ap',
      network: 'lan',
      ssid: 'MilkFlint',
      encryption: 'sae-mixed',
      key: 'milkflint-demo',
      ieee80211r: '0',
      ieee80211k: '0',
      bss_transition: '0',
    },
    wifinet2: {
      '.type': 'wifi-iface',
      '.name': 'wifinet2',
      '.index': 5,
      device: 'radio2',
      mode: 'ap',
      network: 'lan',
      ssid: 'MilkFlint',
      encryption: 'sae',
      key: 'milkflint-demo',
      ieee80211r: '0',
      ieee80211k: '0',
      bss_transition: '0',
    },
  },
  usteer: {
    '@usteer[0]': {
      '.type': 'usteer',
      '.name': '@usteer[0]',
      '.index': 0,
      enabled: '0',
    },
  },
  mesh11sd: {
    setup: {
      '.type': 'mesh11sd',
      '.name': 'setup',
      '.index': 0,
      enabled: '1',
      auto_config: '0',
      portal_detect: '1',
      auto_mesh_id: 'MilkFlintLab',
      auto_mesh_band: '2g',
      mesh_gate_base_ssid: 'MilkFlint',
      mesh_gate_encryption: '4',
      ssid_suffix_enable: '1',
      mesh_gate_enable: '1',
    },
  },
  milkflint: {
    defaults: { '.type': 'defaults', '.name': 'defaults', '.index': 0 },
    mesh: { '.type': 'mesh', '.name': 'mesh', '.index': 1, role: 'main-auto' },
    mode: { '.type': 'mode', '.name': 'mode', '.index': 2, mode: 'router' },
    datastats: { '.type': 'datastats', '.name': 'datastats', '.index': 3, enabled: '1', history: '0' },
    roaming: { '.type': 'roaming', '.name': 'roaming', '.index': 4, apply_all: '1' },
    steering: { '.type': 'steering', '.name': 'steering', '.index': 5, layout: 'auto', rss: '1' },
    wifi: { '.type': 'wifi', '.name': 'wifi', '.index': 6 },
    banip: { '.type': 'banip', '.name': 'banip', '.index': 7, wg_through: '0', country_mode: 'block', country_source: 'ipdeny' },
  },
  network: {
    loopback: {
      '.type': 'interface',
      '.name': 'loopback',
      '.index': 0,
      device: 'lo',
      proto: 'static',
      ipaddr: '127.0.0.1',
      netmask: '255.0.0.0',
    },
    lan: {
      '.type': 'interface',
      '.name': 'lan',
      '.index': 1,
      device: 'br-lan',
      proto: 'static',
      ipaddr: '192.168.1.1',
      netmask: '255.255.255.0',
      ip6assign: '60',
    },
    wan: {
      '.type': 'interface',
      '.name': 'wan',
      '.index': 2,
      device: 'wan',
      proto: 'dhcp',
    },
    wan6: {
      '.type': 'interface',
      '.name': 'wan6',
      '.index': 3,
      device: 'wan',
      proto: 'dhcpv6',
    },
    cfg_dev_lan: {
      '.type': 'device',
      '.name': 'cfg_dev_lan',
      '.index': 4,
      name: 'br-lan',
      type: 'bridge',
      ports: ['lan2', 'lan3', 'lan4', 'lan5', 'lan6', 'lan7', 'lan8', 'lan9', 'sfp'],
    },
    wan_dev: {
      '.type': 'device',
      '.name': 'wan_dev',
      '.index': 5,
      name: 'wan',
      mtu: '1500',
    },
    route_corp: {
      '.type': 'route',
      '.name': 'route_corp',
      '.index': 6,
      interface: 'lan',
      target: '10.42.0.0/16',
      gateway: '192.168.1.254',
      metric: '10',
    },
    route6_vpn: {
      '.type': 'route6',
      '.name': 'route6_vpn',
      '.index': 7,
      interface: 'wan6',
      target: 'fd10::/48',
      gateway: 'fe80::1',
    },
  },
  dhcp: {
    lan: {
      '.type': 'dhcp',
      '.name': 'lan',
      '.index': 0,
      interface: 'lan',
      start: '100',
      limit: '150',
      leasetime: '12h',
    },
    dnsmasq: {
      '.type': 'dnsmasq',
      '.name': 'dnsmasq',
      '.index': 1,
      rebind_protection: '1',
    },
  },
  firewall: {
    defaults: {
      '.type': 'defaults',
      '.name': 'defaults',
      '.index': 0,
      syn_flood: '1',
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
      flow_offloading: '1',
      flow_offloading_hw: '1',
      flow_offloading_bridge: '0',
    },
    lan: {
      '.type': 'zone',
      '.name': 'lan',
      '.index': 1,
      name: 'lan',
      network: 'lan',
      input: 'ACCEPT',
      output: 'ACCEPT',
      forward: 'ACCEPT',
    },
    wan: {
      '.type': 'zone',
      '.name': 'wan',
      '.index': 2,
      name: 'wan',
      network: ['wan', 'wan6'],
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
      masq: '1',
    },
    lan_wan: { '.type': 'forwarding', '.name': 'lan_wan', '.index': 3, src: 'lan', dest: 'wan' },
  },
  sqm: {
    wan: {
      '.type': 'queue',
      '.name': 'wan',
      '.index': 0,
      enabled: '1',
      interface: 'wan',
      download: '900000',
      upload: '90000',
      qdisc: 'cake',
      script: 'piece_of_cake.qos',
      linklayer: 'ethernet',
      overhead: '44',
      iqdisc_opts: 'nat dual-dsthost ingress',
      eqdisc_opts: 'nat dual-srchost',
    },
  },
  system: {
    '@system[0]': {
      '.type': 'system',
      '.name': '@system[0]',
      '.index': 0,
      hostname: 'MilkFlint-Sim',
      timezone: 'UTC',
    },
  },
  luci: {},
  dropbear: {
    main: { '.type': 'dropbear', '.name': 'main', '.index': 0, Port: '22', PasswordAuth: 'on' },
  },
  upnpd: {
    config: { '.type': 'upnpd', '.name': 'config', '.index': 0, enabled: '0' },
  },
  uhttpd: {
    main: {
      '.type': 'uhttpd',
      '.name': 'main',
      '.index': 0,
      listen_http: '0.0.0.0:80',
      listen_https: '0.0.0.0:443',
      redirect_https: '0',
      home: '/www',
      rfc1918_filter: '1',
    },
  },
  banip: {
    global: { '.type': 'banip', '.name': 'global', '.index': 0, ban_enabled: '0' },
  },
  adguardhome: {
    config: { '.type': 'adguardhome', '.name': 'config', '.index': 0, enabled: '0' },
  },
  'infra-port-watch': {
    main: {
      '.type': 'main',
      '.name': 'main',
      '.index': 0,
      enabled: '0',
      mode: 'verdict',
      ipv6: '1',
      log_other_ports: '0',
    },
  },
  glinet_panel: {
    panel: {
      '.type': 'panel',
      '.name': 'panel',
      '.index': 0,
      brightness: '100',
      auto_lock: '5',
      idle_mode: 'on',
      background: '7',
      list_opacity: '85',
      scroll: '1',
      pages: ['traffic', 'wifi', 'clients', 'system'],
    },
  },
  mwan3: {
    globals: { '.type': 'globals', '.name': 'globals', '.index': 0, mmx_mask: '0x3F00' },
    wan: {
      '.type': 'interface',
      '.name': 'wan',
      '.index': 1,
      enabled: '1',
      family: 'ipv4',
      track_ip: ['1.1.1.1', '1.0.0.1'],
      reliability: '1',
      count: '1',
      timeout: '4',
      interval: '10',
      down: '5',
      up: '5',
      initial_state: 'online',
    },
    wanb: {
      '.type': 'interface',
      '.name': 'wanb',
      '.index': 2,
      enabled: '1',
      family: 'ipv4',
      track_ip: ['9.9.9.9'],
      reliability: '1',
      count: '1',
      timeout: '4',
      interval: '10',
      down: '5',
      up: '5',
      initial_state: 'online',
    },
    wan_m1_w3: { '.type': 'member', '.name': 'wan_m1_w3', '.index': 3, interface: 'wan', metric: '1', weight: '3' },
    wanb_m2_w2: { '.type': 'member', '.name': 'wanb_m2_w2', '.index': 4, interface: 'wanb', metric: '2', weight: '2' },
    wan_failover: {
      '.type': 'policy',
      '.name': 'wan_failover',
      '.index': 5,
      use_member: ['wan_m1_w3', 'wanb_m2_w2'],
      last_resort: 'unreachable',
    },
    https: {
      '.type': 'rule',
      '.name': 'https',
      '.index': 6,
      proto: 'tcp',
      dest_port: '443',
      sticky: '1',
      timeout: '600',
      use_policy: 'wan_failover',
    },
    default_rule_v4: {
      '.type': 'rule',
      '.name': 'default_rule_v4',
      '.index': 7,
      family: 'ipv4',
      dest_ip: '0.0.0.0/0',
      use_policy: 'wan_failover',
    },
  },
};

/** @type {Record<string, Record<string, Record<string, unknown>>>} */
const staged = {};
const sessions = new Set();
let usteerRunning = false;
let meshRunning = false;
let homeWidgets = null;
let themeSettings = { theme: 'monokai-milk', custom: [] };
let cpuTick = 0;
let luciLanguage = 'auto';
const packagesBack = {
  enabled: true,
  added: [
    { name: 'tcpdump', file: false },
    { name: 'luci-theme-vantage', file: false },
    { name: 'tachyon', file: true },
  ],
  pending: [],
  failed: [{ name: 'tachyon', reason: 'file' }],
};
let luciOn = false;
let luciUntil = null;
let tailscaleOn = false;
const tunnel = { installed: false, enabled: false, token: false };
let adguardOn = false;
let lcdMode = 'on';
let tuningSteering = '1';
let tuningFan = [60, 80, 110];
let iperfOn = false;
let tuningGovernor = 'schedutil';
let benchState = null;
let notifyState = {
  enabled: false,
  server: 'https://ntfy.sh',
  topic: '',
  token_set: false,
  new_device: true,
  interface_down: true,
};

function ok(data) {
  return [0, data ?? {}];
}

function sessionId() {
  return randomBytes(16).toString('hex');
}

function deepClone(v) {
  return structuredClone(v);
}

function ensureConfig(name) {
  configs[name] ??= {};
  return configs[name];
}

function applyStaged(config) {
  const changes = staged[config];
  if (!changes) return;
  const cfg = ensureConfig(config);
  for (const [section, ops] of Object.entries(changes)) {
    if (ops.__delete) {
      delete cfg[section];
      continue;
    }
    if (ops.__add) {
      cfg[section] = {
        '.type': ops.__add.type,
        '.name': section,
        '.index': Object.keys(cfg).length,
        ...ops.__add.values,
      };
      continue;
    }
    cfg[section] ??= { '.type': section, '.name': section, '.index': Object.keys(cfg).length };
    for (const [k, v] of Object.entries(ops.values ?? {})) cfg[section][k] = v;
    for (const opt of ops.unset ?? []) delete cfg[section][opt];
  }
  delete staged[config];
  if (config === 'usteer') {
    const last = Object.values(cfg).at(-1);
    usteerRunning = last?.enabled === '1' || last?.enabled === true;
  }
  if (config === 'mesh11sd') {
    meshRunning = cfg.setup?.enabled !== '0' && cfg.setup?.auto_config !== '0';
  }
}

function statsPayload() {
  cpuTick += 1;
  const base = 8_000_000 + cpuTick * 50_000;
  const idle = Math.floor(base * 0.82);
  return {
    cpu: [
      { name: 'cpu', total: base, idle, softirq: Math.floor(base * 0.04) },
      { name: 'cpu0', total: Math.floor(base / 4), idle: Math.floor(idle / 4), softirq: 1000 },
      { name: 'cpu1', total: Math.floor(base / 4), idle: Math.floor(idle / 4), softirq: 800 },
      { name: 'cpu2', total: Math.floor(base / 4), idle: Math.floor(idle / 4), softirq: 900 },
      { name: 'cpu3', total: Math.floor(base / 4), idle: Math.floor(idle / 4), softirq: 700 },
    ],
    temperatures: [
      { name: 'cpu-thermal', celsius: 54 + (cpuTick % 5) },
      { name: 'sim-phy0', celsius: 62, wiphy: 'phy0' },
      { name: 'sim-phy1', celsius: 58, wiphy: 'phy1' },
      { name: 'sim-eth1', celsius: 49, port: 'eth1' },
    ],
    conntrack: { count: 420 + (cpuTick % 40), max: 65536 },
  };
}

function interfaceDump() {
  const wan = configs.network.wan ?? {};
  const wan6 = configs.network.wan6 ?? {};
  const wanDev = typeof wan.device === 'string' ? wan.device : 'wan';
  const wan6Dev = typeof wan6.device === 'string' ? wan6.device : wanDev;
  const wanProto = typeof wan.proto === 'string' ? wan.proto : 'dhcp';
  const wan6Off = wan6.disabled === '1' || wan6.disabled === true;
  const l3 = wanProto === 'pppoe' ? 'pppoe-wan' : wanDev;
  const dns = Array.isArray(wan.dns) ? wan.dns : ['1.1.1.1', '9.9.9.9'];
  const ip = typeof wan.ipaddr === 'string' ? wan.ipaddr : '203.0.113.47';
  const gw = typeof wan.gateway === 'string' ? wan.gateway : '203.0.113.1';
  return {
    interface: [
      {
        interface: 'loopback',
        up: true,
        proto: 'static',
        device: 'lo',
        l3_device: 'lo',
        'ipv4-address': [{ address: '127.0.0.1', mask: 8 }],
        route: [],
      },
      {
        interface: 'lan',
        up: true,
        uptime: 3600,
        proto: 'static',
        device: 'br-lan',
        l3_device: 'br-lan',
        'ipv4-address': [{ address: '192.168.1.1', mask: 24 }],
        'ipv6-address': [{ address: 'fd00:milk:flint::1', mask: 64 }],
        route: [],
        'dns-server': [],
      },
      {
        interface: 'wan',
        up: true,
        uptime: 3500,
        proto: wanProto,
        device: wanDev,
        l3_device: l3,
        'ipv4-address': [{ address: ip, mask: 24 }],
        route: [{ target: '0.0.0.0', mask: 0, nexthop: gw }],
        'dns-server': dns,
      },
      {
        interface: 'wan6',
        up: !wan6Off,
        uptime: wan6Off ? 0 : 3500,
        proto: 'dhcpv6',
        device: wan6Dev,
        l3_device: wan6Dev,
        'ipv6-address': wan6Off ? [] : [{ address: '2001:db8:47::2', mask: 64 }],
        'ipv6-prefix': wan6Off ? [] : [{ address: '2001:db8:47::', mask: 56 }],
        route: wan6Off ? [] : [{ target: '::', mask: 0, nexthop: 'fe80::1' }],
        'dns-server': wan6Off ? [] : ['2606:4700:4700::1111'],
      },
    ],
  };
}

function deviceStatus() {
  const ports = configs.network.cfg_dev_lan?.ports;
  const members = Array.isArray(ports) ? ports : [];
  const port = (speed, mac, carrier = true) => ({
    type: 'Network device',
    up: true,
    carrier,
    speed: carrier ? speed : '-1F',
    macaddr: mac,
    statistics: { rx_bytes: carrier ? 1e8 : 0, tx_bytes: carrier ? 2e7 : 0 },
  });
  return {
    lo: { type: 'Network device', up: true, statistics: { rx_bytes: 0, tx_bytes: 0 } },
    wan: {
      type: 'Network device',
      up: true,
      carrier: true,
      speed: '10000F',
      macaddr: '94:83:c4:00:11:22',
      'link-supported': ['1000baseT-F', '2500baseT-F', '10000baseT-F'],
      statistics: { rx_bytes: 8e9, tx_bytes: 1e9, rx_packets: 4e6, tx_packets: 9e5 },
    },
    sfp: port('10000F', '94:83:c4:00:11:23', false),
    lan2: port('2500F', '94:83:c4:00:11:24', false),
    lan3: port('2500F', '94:83:c4:00:11:25', true),
    lan4: port('2500F', '94:83:c4:00:11:26', false),
    lan5: port('2500F', '94:83:c4:00:11:27', false),
    lan6: port('1000F', '94:83:c4:00:11:28', false),
    lan7: port('1000F', '94:83:c4:00:11:29', false),
    lan8: port('1000F', '94:83:c4:00:11:2a', false),
    lan9: port('1000F', '94:83:c4:00:11:2b', false),
    'phy0-ap0': {
      type: 'Network device',
      up: true,
      carrier: true,
      statistics: { rx_bytes: 2e8, tx_bytes: 5e8 },
    },
    'phy1-ap0': {
      type: 'Network device',
      up: true,
      carrier: true,
      statistics: { rx_bytes: 4e8, tx_bytes: 9e8 },
    },
    'phy2-ap0': {
      type: 'Network device',
      up: true,
      carrier: true,
      statistics: { rx_bytes: 1e8, tx_bytes: 3e8 },
    },
    'br-lan': {
      type: 'Bridge',
      up: true,
      'bridge-members': [...members, 'phy0-ap0', 'phy1-ap0', 'phy2-ap0'],
      statistics: { rx_bytes: 3e9, tx_bytes: 6e9 },
    },
  };
}

function wirelessDevices() {
  const ap = (section, ifname, ssid) => ({
    section,
    ifname,
    config: { mode: 'ap', ssid, network: ['lan'], encryption: 'sae-mixed' },
  });
  return {
    radio0: {
      up: true,
      disabled: false,
      config: { band: '2g', channel: '1', htmode: 'HE20', country: 'US', txpower: '20' },
      iwinfo: { phy: 'phy0', htmodes: ['HT20', 'HE20'] },
      interfaces: [ap('wifinet0', 'phy0-ap0', 'MilkFlint')],
    },
    radio1: {
      up: true,
      disabled: false,
      config: { band: '5g', channel: '36', htmode: 'HE80', country: 'US', txpower: '23' },
      iwinfo: { phy: 'phy1', htmodes: ['VHT80', 'HE80'] },
      interfaces: [ap('wifinet1', 'phy1-ap0', 'MilkFlint')],
    },
    radio2: {
      up: true,
      disabled: false,
      config: { band: '6g', channel: '37', htmode: 'EHT160', country: 'US', txpower: '18' },
      iwinfo: { phy: 'phy2', htmodes: ['HE160', 'EHT160'] },
      interfaces: [ap('wifinet2', 'phy2-ap0', 'MilkFlint')],
    },
  };
}

function sensorHistory() {
  const names = ['cpu-thermal', 'sim-phy0', 'sim-phy1', 'sim-eth1'];
  const now = NOW();
  return {
    now,
    interval: 10,
    samples: Array.from({ length: 60 }, (_, i) => ({
      t: now - (59 - i) * 10,
      c: Object.fromEntries(names.map((n, k) => [n, 48 + k * 4 + Math.sin(i / 8) * 2])),
    })),
  };
}

function modeStatus() {
  return {
    now: NOW(),
    mode: 'router',
    handmade: false,
    switching: false,
    last: null,
    wan_port: 'eth1',
    lan: { proto: 'static', ipaddr: '192.168.1.1', netmask: '255.255.255.0', gateway: null, dns: [] },
    lan_now: { up: true, ipaddr: '192.168.1.1', prefix: 24, gateway: null, dns: [] },
    uplink: { up: true, ipaddr: '203.0.113.47', prefix: 24, gateway: '203.0.113.1', dns: ['1.1.1.1'] },
    router_address: '192.168.1.1',
    firewall_defaults: 'defaults',
    bridge_offload: false,
    bridge_offload_available: true,
  };
}

/** Soft stubs that still satisfy common zod status shapes. */
function milkflintStub(object, method, params = {}) {
  const key = `${object} ${method}`;
  switch (key) {
    case 'milkflint stats':
      return statsPayload();
    case 'milkflint.trafficflow snapshot': {
      const now = Math.floor(Date.now() / 1000);
      const wave = (amp, period, offset = 0) => Math.max(0, Math.round((Math.sin(now / period + offset) * 0.5 + 0.5) * amp));
      const downMbps = Number((285 + wave(165, 6, 0)).toFixed(1));
      const upMbps = Number((38 + wave(34, 8, 1.4)).toFixed(1));
      const snapshot = {
        ts: now,
        geoSource: 'dbip-lite',
        homeCc: 'DK',
        wan: { device: 'eth1', downMbps, upMbps, latencyMs: Number((8.4 + wave(4, 5, 0.7) * 0.6).toFixed(1)) },
        cpu: {
          total: 24 + wave(18, 7),
          cores: [28 + wave(22, 5, 0), 19 + wave(16, 6, 1), 22 + wave(14, 7, 2), 26 + wave(19, 4, 3)],
        },
        sqm: {
          enabled: true,
          delayMs: Number((1.8 + wave(24, 9) * 0.12).toFixed(2)),
          drops: 12 + wave(18, 12),
          backlogBytes: 4096 + wave(24000, 5),
          downMbps: 500,
          upMbps: 100,
        },
        offload: false,
        totalFlows: 142 + wave(38, 8),
        categories: {
          web: 64 + wave(16, 6),
          quic: 29 + wave(12, 7, 1),
          dns: 18 + wave(6, 5),
          gaming: 11 + wave(5, 9, 2),
          vpn: 9,
          other: 11,
        },
        countries: [
          { cc: 'US', country: 'United States', flows: 48 + wave(8, 7), bytes: 420_000_000 },
          { cc: 'DE', country: 'Germany', flows: 31 + wave(5, 6), bytes: 290_000_000 },
          { cc: 'NL', country: 'Netherlands', flows: 22 + wave(4, 8), bytes: 185_000_000 },
          { cc: 'GB', country: 'United Kingdom', flows: 18 + wave(4, 5), bytes: 140_000_000 },
          { cc: 'SE', country: 'Sweden', flows: 12 + wave(3, 9), bytes: 98_000_000 },
          { cc: 'JP', country: 'Japan', flows: 9 + wave(2, 6), bytes: 74_000_000 },
          { cc: 'SG', country: 'Singapore', flows: 7 + wave(2, 7), bytes: 51_000_000 },
          { cc: 'AU', country: 'Australia', flows: 5, bytes: 32_000_000 },
        ],
        asns: [
          { asn: '13335', org: 'Cloudflare, Inc.', flows: 44 + wave(6, 6), bytes: 340_000_000, cc: 'US' },
          { asn: '15169', org: 'Google LLC', flows: 28 + wave(4, 7), bytes: 265_000_000, cc: 'US' },
          { asn: '2906', org: 'Netflix Streaming', flows: 19, bytes: 480_000_000, cc: 'NL' },
          { asn: '32590', org: 'Valve Corporation', flows: 14, bytes: 210_000_000, cc: 'DE' },
          { asn: '54113', org: 'Fastly, Inc.', flows: 11, bytes: 120_000_000, cc: 'GB' },
          { asn: '16509', org: 'Amazon.com, Inc.', flows: 10, bytes: 95_000_000, cc: 'DE' },
          { asn: '20940', org: 'Akamai International', flows: 8, bytes: 78_000_000, cc: 'SE' },
          { asn: '24940', org: 'Hetzner Online GmbH', flows: 6, bytes: 45_000_000, cc: 'DE' },
        ],
        tcpPorts: [
          { port: 443, proto: 'tcp', service: 'HTTPS', flows: 68 + wave(12, 6), bytes: 680_000_000 },
          { port: 80, proto: 'tcp', service: 'HTTP', flows: 11, bytes: 14_000_000 },
          { port: 22, proto: 'tcp', service: 'SSH', flows: 4, bytes: 8_500_000 },
          { port: 853, proto: 'tcp', service: 'DoT', flows: 6, bytes: 1_200_000 },
          { port: 5223, proto: 'tcp', service: 'Push', flows: 3, bytes: 420_000 },
          { port: 993, proto: 'tcp', service: 'IMAPS', flows: 2, bytes: 2_300_000 },
        ],
        udpPorts: [
          { port: 443, proto: 'udp', service: 'QUIC', flows: 32 + wave(8, 7), bytes: 410_000_000 },
          { port: 51820, proto: 'udp', service: 'WireGuard', flows: 9, bytes: 240_000_000 },
          { port: 27015, proto: 'udp', service: 'Steam', flows: 8, bytes: 62_000_000 },
          { port: 53, proto: 'udp', service: 'DNS', flows: 14, bytes: 1_800_000 },
          { port: 3478, proto: 'udp', service: 'STUN', flows: 5, bytes: 9_400_000 },
          { port: 123, proto: 'udp', service: 'NTP', flows: 2, bytes: 48_000 },
        ],
        devices: [
          {
            ip: '192.168.1.120',
            mac: 'aa:bb:cc:11:22:01',
            name: 'living-room-tv',
            band: 'lan',
            flows: 24,
            rxBytes: 420_000_000,
            txBytes: 18_000_000,
            topService: 'QUIC',
          },
          {
            ip: '192.168.1.104',
            mac: 'aa:bb:cc:11:22:02',
            name: 'gaming-pc',
            band: 'lan',
            flows: 38,
            rxBytes: 260_000_000,
            txBytes: 44_000_000,
            topService: 'Steam',
          },
          {
            ip: '192.168.1.112',
            mac: 'aa:bb:cc:11:22:03',
            name: 'macbook-pro',
            band: '6g',
            flows: 34,
            rxBytes: 190_000_000,
            txBytes: 62_000_000,
            topService: 'HTTPS',
          },
          {
            ip: '192.168.1.118',
            mac: 'aa:bb:cc:11:22:04',
            name: 'iphone-16',
            band: '5g',
            flows: 21,
            rxBytes: 84_000_000,
            txBytes: 22_000_000,
            topService: 'QUIC',
          },
          {
            ip: '192.168.1.132',
            mac: 'aa:bb:cc:11:22:05',
            name: 'steam-deck',
            band: '5g',
            flows: 14,
            rxBytes: 64_000_000,
            txBytes: 9_500_000,
            topService: 'Steam',
          },
          {
            ip: '192.168.1.145',
            mac: 'aa:bb:cc:11:22:06',
            name: 'home-nas',
            band: 'lan',
            flows: 8,
            rxBytes: 48_000_000,
            txBytes: 150_000_000,
            topService: 'WireGuard',
          },
          {
            ip: '192.168.1.158',
            mac: 'aa:bb:cc:11:22:07',
            name: 'nest-hub',
            band: '2g',
            flows: 5,
            rxBytes: 3_200_000,
            txBytes: 940_000,
            topService: 'DNS',
          },
        ],
        flows: [
          {
            srcIp: '192.168.1.120',
            device: 'living-room-tv',
            band: 'lan',
            dstIp: '198.38.120.14',
            proto: 'udp',
            port: 443,
            service: 'QUIC',
            category: 'quic',
            state: '',
            bytesDown: 390_000_000,
            bytesUp: 11_000_000,
            cc: 'NL',
            country: 'Netherlands',
            asn: '2906',
            org: 'Netflix Streaming',
          },
          {
            srcIp: '192.168.1.104',
            device: 'gaming-pc',
            band: 'lan',
            dstIp: '155.133.248.36',
            proto: 'udp',
            port: 27015,
            service: 'Steam',
            category: 'gaming',
            state: '',
            bytesDown: 185_000_000,
            bytesUp: 24_000_000,
            cc: 'DE',
            country: 'Germany',
            asn: '32590',
            org: 'Valve Corporation',
          },
          {
            srcIp: '192.168.1.112',
            device: 'macbook-pro',
            band: '6g',
            dstIp: '104.18.32.47',
            proto: 'tcp',
            port: 443,
            service: 'HTTPS',
            category: 'web',
            state: 'ESTABLISHED',
            bytesDown: 96_000_000,
            bytesUp: 18_000_000,
            cc: 'US',
            country: 'United States',
            asn: '13335',
            org: 'Cloudflare, Inc.',
          },
          {
            srcIp: '192.168.1.118',
            device: 'iphone-16',
            band: '5g',
            dstIp: '142.250.185.78',
            proto: 'udp',
            port: 443,
            service: 'QUIC',
            category: 'quic',
            state: '',
            bytesDown: 64_000_000,
            bytesUp: 14_000_000,
            cc: 'US',
            country: 'United States',
            asn: '15169',
            org: 'Google LLC',
          },
          {
            srcIp: '192.168.1.145',
            device: 'home-nas',
            band: 'lan',
            dstIp: '94.130.180.12',
            proto: 'udp',
            port: 51820,
            service: 'WireGuard',
            category: 'vpn',
            state: '',
            bytesDown: 38_000_000,
            bytesUp: 120_000_000,
            cc: 'DE',
            country: 'Germany',
            asn: '24940',
            org: 'Hetzner Online GmbH',
          },
          {
            srcIp: '192.168.1.112',
            device: 'macbook-pro',
            band: '6g',
            dstIp: '151.101.130.132',
            proto: 'tcp',
            port: 443,
            service: 'HTTPS',
            category: 'web',
            state: 'ESTABLISHED',
            bytesDown: 48_000_000,
            bytesUp: 6_400_000,
            cc: 'GB',
            country: 'United Kingdom',
            asn: '54113',
            org: 'Fastly, Inc.',
          },
          {
            srcIp: '192.168.1.132',
            device: 'steam-deck',
            band: '5g',
            dstIp: '13.248.118.1',
            proto: 'tcp',
            port: 443,
            service: 'HTTPS',
            category: 'web',
            state: 'ESTABLISHED',
            bytesDown: 42_000_000,
            bytesUp: 4_100_000,
            cc: 'SE',
            country: 'Sweden',
            asn: '16509',
            org: 'Amazon.com, Inc.',
          },
          {
            srcIp: '192.168.1.112',
            device: 'macbook-pro',
            band: '6g',
            dstIp: '133.130.98.24',
            proto: 'tcp',
            port: 443,
            service: 'HTTPS',
            category: 'web',
            state: 'ESTABLISHED',
            bytesDown: 28_000_000,
            bytesUp: 3_900_000,
            cc: 'JP',
            country: 'Japan',
            asn: '13335',
            org: 'Cloudflare, Inc.',
          },
          {
            srcIp: '192.168.1.118',
            device: 'iphone-16',
            band: '5g',
            dstIp: '103.21.244.10',
            proto: 'tcp',
            port: 443,
            service: 'HTTPS',
            category: 'web',
            state: 'ESTABLISHED',
            bytesDown: 12_000_000,
            bytesUp: 2_800_000,
            cc: 'SG',
            country: 'Singapore',
            asn: '13335',
            org: 'Cloudflare, Inc.',
          },
          {
            srcIp: '192.168.1.158',
            device: 'nest-hub',
            band: '2g',
            dstIp: '1.1.1.1',
            proto: 'tcp',
            port: 853,
            service: 'DoT',
            category: 'dns',
            state: 'ESTABLISHED',
            bytesDown: 1_400_000,
            bytesUp: 620_000,
            cc: 'AU',
            country: 'Australia',
            asn: '13335',
            org: 'Cloudflare, Inc.',
          },
          {
            srcIp: '192.168.1.104',
            device: 'gaming-pc',
            band: 'lan',
            dstIp: '177.71.180.5',
            proto: 'udp',
            port: 3478,
            service: 'STUN',
            category: 'gaming',
            state: '',
            bytesDown: 6_200_000,
            bytesUp: 4_800_000,
            cc: 'BR',
            country: 'Brazil',
            asn: '16509',
            org: 'Amazon.com, Inc.',
          },
        ],
        probes: [
          {
            ip: '185.220.101.14',
            proto: 'tcp',
            port: 22,
            service: 'SSH',
            ts: now - 12,
            cc: 'RU',
            country: 'Russia',
            org: 'Unknown Scanner',
          },
          {
            ip: '45.148.10.22',
            proto: 'tcp',
            port: 5900,
            service: 'VNC',
            ts: now - 28,
            cc: 'CN',
            country: 'China',
            org: 'Cloud Host',
          },
          {
            ip: '194.26.29.104',
            proto: 'tcp',
            port: 3389,
            service: 'RDP',
            ts: now - 49,
            cc: 'BG',
            country: 'Bulgaria',
            org: 'Bulletproof Net',
          },
          {
            ip: '198.235.24.11',
            proto: 'udp',
            port: 5060,
            service: 'SIP',
            ts: now - 74,
            cc: 'US',
            country: 'United States',
            org: 'Research Scan',
          },
        ],
      };
      // the speed of each: its part of the line now, by its bytes
      const share = (rows, bytes) => {
        const sum = rows.reduce((n, r) => n + bytes(r), 0);
        return rows.map((r) => ({
          ...r,
          downBps: Math.round((downMbps * 1e6 * bytes(r)) / sum),
          upBps: Math.round((upMbps * 1e6 * bytes(r)) / sum),
        }));
      };
      return {
        ...snapshot,
        matchedFlows: snapshot.totalFlows,
        truncated: false,
        totalCountries: snapshot.countries.length,
        countries: share(snapshot.countries, (r) => r.bytes),
        asns: share(snapshot.asns, (r) => r.bytes),
        tcpPorts: share(snapshot.tcpPorts, (r) => r.bytes),
        udpPorts: share(snapshot.udpPorts, (r) => r.bytes),
        devices: share(snapshot.devices, (r) => r.rxBytes).map((r) => ({ ...r, id: r.mac })),
        flows: share(snapshot.flows, (r) => r.bytesDown).map((r) => ({
          ...r,
          inbound: false,
          deviceId: snapshot.devices.find((d) => d.ip === r.srcIp)?.mac ?? r.srcIp,
        })),
      };
    }
    case 'milkflint sqm_status':
      return {
        qdiscs: [
          {
            kind: 'cake',
            dev: 'ifb4eth1',
            handle: '1:',
            root: true,
            bytes: 12_000_000 + cpuTick * 80_000,
            packets: 90_000 + cpuTick * 40,
            drops: 2,
            backlog: 0,
            options: { bandwidth: 900_000_000, diffserv: 'diffserv3', overhead: 44 },
            tins: [
              { sent_bytes: 2e6, avg_delay_us: 120, base_delay_us: 40, drops: 0 },
              { sent_bytes: 8e6, avg_delay_us: 800, base_delay_us: 200, drops: 1 },
              { sent_bytes: 2e6, avg_delay_us: 400, base_delay_us: 100, drops: 1 },
            ],
          },
          {
            kind: 'cake',
            dev: 'eth1',
            handle: '2:',
            root: true,
            bytes: 1_500_000 + cpuTick * 20_000,
            packets: 20_000 + cpuTick * 10,
            drops: 0,
            backlog: 0,
            options: { bandwidth: 90_000_000, overhead: 44 },
            tins: [{ sent_bytes: 1.5e6, avg_delay_us: 300, base_delay_us: 80, drops: 0 }],
          },
        ],
        steering: { cpus: 4, napi: [0], rps: [0, 1, 2, 3] },
      };
    case 'milkflint pipeline':
      return {
        cpu: statsPayload().cpu,
        rss: {
          dev: 'eth1',
          rings: 4,
          table: [64, 64, 64, 64],
          hash: 'toeplitz',
        },
        rings: [0, 1, 2, 3].map((ring) => ({
          ring,
          irq: { irq: 100 + ring, cpus: [ring], count: 10_000 + cpuTick * 20 + ring },
          thread: {
            name: `napi/mtk_eth-${ring + 1}`,
            cpus: [ring],
            time: 5_000 + cpuTick * 10 + ring * 3,
            wait: 1000,
            runs: 200 + cpuTick,
          },
        })),
        tx: {
          irq: { irq: 99, cpus: [0], count: 8_000 + cpuTick * 5 },
          thread: { name: 'napi/mtk_eth-0', cpus: [0], time: 2_000 + cpuTick * 4, wait: 500, runs: 100 },
        },
        eth_threads: [],
        wifi: {
          irqs: [{ name: 'mt7996', irq: 200, cpus: [2], count: 50_000 + cpuTick * 30 }],
          threads: [
            { name: 'napi/phy0-0', cpus: [1], time: 3_000 + cpuTick * 6, wait: 800, runs: 150 },
            { name: 'napi/phy1-0', cpus: [2], time: 4_000 + cpuTick * 8, wait: 900, runs: 180 },
            { name: 'napi/phy2-0', cpus: [3], time: 2_500 + cpuTick * 5, wait: 700, runs: 120 },
            { name: 'mt76-tx', cpus: [1, 2, 3], time: 1_500 + cpuTick * 3, wait: 400, runs: 90 },
          ],
        },
        rps: [
          { dev: 'eth1', queues: [[0], [1], [2], [3]] },
          { dev: 'eth0', queues: [[0, 1, 2, 3]] },
        ],
        xps: [],
      };
    case 'milkflint neighbors':
      return { neighbors: [] };
    case 'milkflint.devices sync':
    case 'milkflint.devices get':
      return { now: NOW(), retain: 30 * 24 * 3600, devices: [] };
    case 'milkflint.lan connections':
      return {
        count: 12,
        max: 65_536,
        by_proto: [
          { proto: 'tcp', count: 8 },
          { proto: 'udp', count: 4 },
        ],
        hosts: [{ ip: '192.168.1.120', connections: 5, bytes: 48_000 }],
        connections: [
          {
            family: 'ipv4',
            proto: 'tcp',
            src: '192.168.1.120',
            dst: '1.1.1.1',
            sport: 54321,
            dport: 443,
            state: 'ESTABLISHED',
            packets: 120,
            bytes: 48_000,
          },
        ],
      };
    case 'milkflint.home get':
      return homeWidgets ? { widgets: homeWidgets } : {};
    case 'milkflint.home set':
      homeWidgets = params.widgets ?? null;
      return { saved: true };
    case 'milkflint.sensors history':
      return sensorHistory();
    case 'milkflint.mode status':
      return modeStatus();
    case 'milkflint.mode switch':
      return { started: true, at: NOW(), seconds: 30 };
    case 'milkflint.dns status':
      return { installed: true, running: true };
    case 'milkflint.adminpassword status':
      return { set: true };
    case 'milkflint.https status':
      return {
        tls: true,
        generator: true,
        own: true,
        cert: null,
        running: true,
        https: ['0.0.0.0:443'],
        redirect: false,
      };
    case 'milkflint.https renew':
      return { renewing: true };
    case 'milkflint.logs status':
      return { kinds: ['system', 'kernel', 'wifi'], sizes: {} };
    case 'milkflint.logs read':
      return { lines: ['sim: mock log line 1', 'sim: mock log line 2'], truncated: false };
    case 'milkflint.upgrade check':
      return { available: false, current: '25.12-SNAPSHOT', latest: null };
    case 'milkflint.themes get':
      return themeSettings;
    case 'milkflint.themes set':
      themeSettings = {
        theme: typeof params.theme === 'string' ? params.theme : themeSettings.theme,
        custom: Array.isArray(params.custom) ? params.custom : themeSettings.custom,
      };
      return { saved: true };
    case 'milkflint.startup list':
      return {
        services: [
          { name: 'firewall', start: 19, stop: 90, enabled: true, running: true },
          { name: 'network', start: 20, stop: 90, enabled: true, running: true },
          { name: 'dnsmasq', start: 19, stop: 110, enabled: true, running: true },
          { name: 'odhcpd', start: 35, stop: 85, enabled: true, running: true },
          { name: 'dropbear', start: 50, stop: 10, enabled: true, running: true },
          { name: 'uhttpd', start: 50, stop: 10, enabled: true, running: true },
          { name: 'rpcd', start: 12, stop: 89, enabled: true, running: true },
          { name: 'cron', start: 50, stop: 90, enabled: true, running: true },
        ],
      };
    case 'milkflint.startup action':
      return { ok: true, code: 0, running: params.action !== 'stop', enabled: params.action !== 'disable' };
    case 'milkflint.startup rc_local':
      return {
        data: '#!/bin/sh\n# Put your custom commands here that should be executed once\n# the system init finished. By default this file does nothing.\n\nexit 0\n',
      };
    case 'milkflint.startup set_rc_local':
      return { saved: true };
    case 'milkflint.ssh keys':
      return { text: '', tcp_ports: [22, 80, 443] };
    case 'milkflint.ssh set_keys':
      return { saved: true };
    case 'milkflint.adguardhome status':
      return {
        installed: true,
        enabled: adguardOn === true,
        configured: adguardOn === true,
        mode: 'router',
        running: adguardOn === true,
        state: adguardOn === true ? 'active' : 'off',
        version: '0.107.80-r1',
      };
    case 'milkflint.adguardhome insights':
      return { queries: [], top: [] };
    case 'milkflint.banip status':
      return {
        installed: true,
        enabled: false,
        mode: 'router',
        state: 'off',
        table: false,
        elements: 0,
        version: '1.9.1-r2',
        drops: { step: 300, end: NOW(), counted: [], logged: [], flood: [], hour: 0, day: 0, source: 'counters' },
        now: NOW(),
      };
    case 'milkflint.banip config':
      return {
        installed: true,
        enabled: false,
        mode: 'router',
        options: {},
        milkflint: Object.fromEntries(
          Object.entries(configs.milkflint.banip ?? {}).filter(([k, v]) => !k.startsWith('.') && typeof v === 'string'),
        ),
        custom: { state: 'builtin', loads: true, own: [] },
        catalogue: [],
        runtime: null,
        install: null,
        tools: { msmtp: false, conntrack: true, curl: true, wget: true },
        memory: { total_kb: 2_000_000, available_kb: 1_200_000 },
        cpus: 4,
      };
    case 'milkflint.banip list_get':
      return { entries: [], total: 0 };
    case 'milkflint.banip search':
      return { hits: [] };
    case 'milkflint.banip lookup':
      return { found: false };
    case 'milkflint.banip survey':
      return { entries: [], total: 0, offset: 0 };
    case 'milkflint.banip report':
      return { generated: NOW(), summary: {} };
    case 'milkflint.banip drops':
      return { entries: [], total: 0 };
    case 'milkflint.banip log':
      return { lines: [] };
    case 'milkflint.banip feed_test':
      return { ok: true, count: 0 };
    case 'milkflint.banip set': {
      const mf = params.milkflint ?? {};
      configs.milkflint.banip ??= { '.type': 'banip', '.name': 'banip', '.index': 7 };
      for (const [k, v] of Object.entries(mf)) configs.milkflint.banip[k] = v;
      return { ok: true };
    }
    case 'milkflint.banip mail_get':
      return { enabled: false };
    case 'usteer.get_clients':
      return {};
    case 'usteer.remote_info':
      return {};
    case 'milkflint.vpn status':
      return {
        installed: true,
        now: NOW(),
        interfaces: [],
        client: {
          enabled: false,
          kill_switch: true,
          connected: false,
          stale: false,
          handshake_age: null,
          profile: null,
          fallthrough: false,
        },
      };
    case 'milkflint.vpn profiles':
      return { active: null, profiles: [] };
    case 'milkflint.vpn set_profiles':
      return { active: params.active ?? null, profiles: params.profiles ?? [] };
    case 'milkflint.traffic periods':
      return { installed: true, enabled: true, periods: [] };
    case 'milkflint.traffic usage':
      return { columns: ['mac', 'ip', 'conns', 'rx_bytes', 'rx_pkts', 'tx_bytes', 'tx_pkts'], data: [] };
    case 'milkflint.traffic history': {
      const hours = Number(params.hours ?? 24);
      const span = hours === 1 || hours === 4 || hours === 8 || hours === 24 ? hours * 3600 : 24 * 3600;
      const now = NOW();
      return { enabled: false, now, interval: 300, since: now - span, samples: [] };
    }
    case 'milkflint.devicecontrol status':
      return {
        now: NOW(),
        offset: 0,
        paused: {},
        extra: {},
        ready: true,
        today: null,
        seen: {},
        clock: { ntp: true, synced: true, stratum: 2, at: NOW() - 60, uptime: 3600 },
        adguard: { installed: true, enabled: false, state: null },
      };
    case 'milkflint.netquality status': {
      const now = NOW();
      return {
        enabled: true,
        now,
        interval: 60,
        targets: {
          gateway: '203.0.113.1',
          internet: '1.1.1.1',
          dns_server: '1.1.1.1',
          dns_domain: 'example.com',
          dns_servers: [{ key: '1.1.1.1', host: '1.1.1.1', addr: '1.1.1.1' }],
          routes: [
            { key: 'uk', label: 'UK', host: 'london.example', addr: '198.51.100.10' },
            { key: 'eu', label: 'Europe', host: 'frankfurt.example', addr: '198.51.100.20' },
            { key: 'us', label: 'US', host: 'ashburn.example', addr: '198.51.100.30' },
          ],
        },
        gateway_answers: true,
        samples: Array.from({ length: 5 }, (_, i) => ({
          t: now - (4 - i) * 60,
          gateway: 2 + i * 0.2,
          internet: 12 + i,
          dns: 8 + i * 0.5,
          dns_servers: { '1.1.1.1': 8 + i * 0.5 },
          routes: { uk: 20 + i, eu: 28 + i, us: 90 + i },
        })),
      };
    }
    case 'milkflint.netquality history': {
      const now = NOW();
      const step = Number(params.step ?? 60);
      const span = Number(params.span ?? 3600);
      const start = now - span;
      const n = Math.min(60, Math.floor(span / step));
      return {
        now,
        start,
        step,
        days: 7,
        buckets: Array.from({ length: n }, (_, i) => ({
          i,
          internet: [12 + (i % 5), 40, 0, 10],
          dns: [8, 20, 0, 10],
          gateway: [2, 5, 0, 10],
          routes: { uk: [20, 50, 0, 5], eu: [28, 60, 0, 5], us: [90, 140, 0, 5] },
          dns_servers: { '1.1.1.1': [8, 20, 0, 10] },
        })),
      };
    }
    case 'milkflint.tuning fan':
      tuningFan = [Number(params.low), Number(params.medium), Number(params.high)];
      return { ok: true, fan: { temps: tuningFan, level: 1, rpm: 2140 } };
    case 'milkflint.tuning status':
    case 'milkflint.tuning apply':
      if (object === 'milkflint.tuning' && method === 'apply') {
        tuningSteering = String(params.steering ?? '1');
        tuningGovernor = String(params.governor ?? 'schedutil');
      }
      return {
        flow: params.flow !== undefined ? params.flow === true : true,
        flowHw: params.flowHw !== undefined ? params.flow === true && params.flowHw === true : false,
        flowActive: params.flow !== undefined ? params.flow === true : true,
        steering: tuningSteering,
        governor: tuningGovernor,
        governors: ['schedutil', 'performance', 'ondemand'],
        tcpCc: typeof params.tcpCc === 'string' && params.tcpCc !== '' ? params.tcpCc : 'cubic',
        tcpCcs: ['cubic', 'bbr'],
        conntrackMax:
          typeof params.conntrackSetting === 'string' && /^\d+$/.test(params.conntrackSetting)
            ? Number(params.conntrackSetting)
            : 65536,
        conntrackCount: 412,
        conntrackSetting: typeof params.conntrackSetting === 'string' ? params.conntrackSetting : '',
        sqmOn: Object.values(configs.sqm ?? {}).some((q) => q.enabled === '1' || q.enabled === true),
        fan: { temps: tuningFan, level: 1, rpm: 2140 },
      };
    case 'milkflint.wifiscan results':
      return {
        state: 'done',
        started: NOW() - 60,
        finished: NOW() - 50,
        now: NOW(),
        radios: [
          { phy: 'phy0', ifname: 'phy0-ap0', band: '2g', mhz: 2412, error: null, duration_ms: 2400 },
          { phy: 'phy1', ifname: 'phy1-ap0', band: '5g', mhz: 5180, error: null, duration_ms: 5100 },
        ],
        networks: [
          ['94:83:c4:11:22:33', 'MilkFlint', '2g', 1, 2412, -48],
          ['02:11:22:33:44:01', 'Neighbour', '2g', 1, 2412, -71],
          ['94:83:c4:11:22:34', 'MilkFlint', '5g', 36, 5180, -55],
          ['02:11:22:33:44:02', null, '5g', 100, 5500, -80],
        ].map(([bssid, ssid, band, channel, mhz, signal]) => ({
          bssid,
          ssid,
          band,
          channel,
          mhz,
          signal,
          width: 20,
          center: mhz,
          standard: 'ax',
          security: { privacy: true, rsn: { ciphers: ['ccmp'], akm: ['sae'], mfp: 'required' } },
          radio: 'phy0',
        })),
      };
    case 'milkflint.wifiscan start':
      return { started: true };
    case 'milkflint.radarscan status': {
      const now = Math.floor(Date.now() / 1000);
      // Demo last-scan payload: DFS NOP forced a move to channel 36 (forum B5050).
      return {
        state: 'done',
        alive: false,
        now,
        started: now - 900,
        ended: now - 60,
        seconds: 60,
        radio: 'radio1',
        phy: 'phy0',
        stopped: false,
        error: null,
        restored: true,
        channel_moved: { from: '100', to: '36' },
        blocks: [
          {
            freq: 5500,
            width: 80,
            center: 5530,
            channels: [100, 104, 108, 112],
            status: 'radar',
            started: now - 900,
            ended: now - 840,
            elapsed: 60,
            heard_after: 12,
            off_limits: [100, 104, 108, 112],
            reports: [],
          },
          {
            freq: 5580,
            width: 80,
            center: 5610,
            channels: [116, 120, 124, 128],
            status: 'clear',
            started: now - 840,
            ended: now - 780,
            elapsed: 60,
            off_limits: [],
            reports: [],
          },
        ],
      };
    }
    case 'milkflint.radarscan reports':
      return { reports: [] };
    case 'milkflint.radarscan stop':
      return { stopping: true };
    case 'milkflint.radarscan start':
      return { started: true };
    case 'milkflint.upnp mappings':
      return {
        running: true,
        mappings: [
          {
            proto: 'UDP',
            ext_port: 3074,
            int_addr: '192.168.1.50',
            int_port: 3074,
            desc: 'Xbox Live',
            expires: 3200,
            family: 'ipv4',
          },
          {
            proto: 'TCP',
            ext_port: 51413,
            int_addr: 'fd00::50',
            int_port: 51413,
            desc: 'PCP Pin',
            expires: 1800,
            family: 'ipv6',
            remote_addr: '2001:db8::1',
            uid: 12,
          },
        ],
      };
    case 'milkflint.mode status':
      return { mode: 'router' };
    case 'milkflint.dynamic_dns get':
      return {
        services: [
          {
            '.name': 'myddns',
            enabled: '0',
            service_name: 'cloudflare.com-v4',
            domain: 'home.example.com',
            username: 'user@example.com',
            password_set: true,
            interface: 'wan',
            use_ipv6: '0',
            ip_source: 'network',
            check_interval: '10',
            force_interval: '72',
          },
        ],
      };
    case 'milkflint.notifications get':
      return { ...notifyState };
    case 'milkflint.notifications set':
      notifyState = {
        enabled: params.enabled === true,
        server: typeof params.server === 'string' ? params.server : notifyState.server,
        topic: typeof params.topic === 'string' ? params.topic : notifyState.topic,
        token_set: params.token_set === true,
        new_device: params.new_device === true,
        interface_down: params.interface_down === true,
      };
      return { saved: true };
    case 'milkflint.notifications test': {
      const server = typeof params.server === 'string' && params.server.trim() !== '' ? params.server.trim() : notifyState.server;
      const topic = typeof params.topic === 'string' && params.topic.trim() !== '' ? params.topic.trim() : notifyState.topic;
      if (!/^https?:\/\/.+/.test(server) || !/^[A-Za-z0-9_-]{1,128}$/.test(topic))
        return { error: 'Enter a valid server URL and topic first.' };
      return { sent: true };
    }
    case 'milkflint.diagnostics iperf':
      return { installed: true, running: iperfOn };
    case 'milkflint.diagnostics iperf_set':
      iperfOn = params.enabled === true;
      return { installed: true, running: iperfOn };
    case 'milkflint.diagnostics overview':
      return {
        mode: 'router',
        wan: {
          iface: 'wan',
          up: true,
          proto: 'dhcp',
          device: 'wan',
          ipv4: '203.0.113.10',
          ipv6: '2001:db8::10',
          gateway4: '203.0.113.1',
          gateway6: 'fe80::1',
          uptime: 86400,
        },
        dns_servers: ['127.0.0.1', '1.1.1.1'],
        checks: {
          gateway: { target: '203.0.113.1', ok: true, rtt_ms: 1.4 },
          internet: { target: '1.1.1.1', ok: true, rtt_ms: 8.2 },
          dns: { host: 'one.one.one.one', ok: true, rtt_ms: 4.1, addresses: ['1.1.1.1', '1.0.0.1'] },
        },
        neighbors: [
          { ip: '192.168.1.50', mac: 'aa:bb:cc:11:22:33', dev: 'br-lan', family: 'ipv4', state: 'REACHABLE' },
          { ip: 'fd00::50', mac: 'aa:bb:cc:11:22:33', dev: 'br-lan', family: 'ipv6', state: 'STALE' },
        ],
        routes: {
          ipv4: ['default via 203.0.113.1 dev wan', '192.168.1.0/24 dev br-lan scope link'],
          ipv6: ['default via fe80::1 dev wan metric 512', 'fd00::/64 dev br-lan metric 1024'],
        },
      };
    case 'milkflint.diagnostics phy_health':
      return {
        ports: [
          {
            name: 'wan',
            link: true,
            speed_mbps: 10000,
            duplex: 'full',
            autoneg: true,
            carrier_changes: 2,
            rx_errors: 0,
            tx_errors: 0,
            rx_dropped: 0,
            tx_dropped: 0,
            rx_crc_errors: 0,
          },
          {
            name: 'lan1',
            link: true,
            speed_mbps: 2500,
            duplex: 'full',
            autoneg: true,
            carrier_changes: 1,
            rx_errors: 0,
            tx_errors: 0,
            rx_dropped: 0,
            tx_dropped: 0,
            rx_crc_errors: 0,
          },
        ],
        history: [
          {
            t: Math.floor(Date.now() / 1000) - 900,
            port: 'wan',
            link: true,
            speed_mbps: 10000,
            carrier_changes: 2,
            rx_errors: 0,
            tx_errors: 0,
            rx_crc_errors: 0,
          },
          {
            t: Math.floor(Date.now() / 1000) - 600,
            port: 'wan',
            link: true,
            speed_mbps: 10000,
            carrier_changes: 2,
            rx_errors: 1,
            tx_errors: 0,
            rx_crc_errors: 0,
          },
          {
            t: Math.floor(Date.now() / 1000) - 300,
            port: 'wan',
            link: true,
            speed_mbps: 10000,
            carrier_changes: 2,
            rx_errors: 1,
            tx_errors: 0,
            rx_crc_errors: 0,
          },
        ],
      };
    case 'milkflint.maintenance snapshots':
      return {
        snapshots: [
          { id: '1766400000-a1b2', label: 'Before VLAN changes', created: Math.floor(Date.now() / 1000) - 3600, size: 18432 },
        ],
      };
    case 'milkflint.maintenance snapshot_save':
      return {
        ok: true,
        snapshots: [
          {
            id: `${Math.floor(Date.now() / 1000)}-c3d4`,
            label: params.label || 'Manual checkpoint',
            created: Math.floor(Date.now() / 1000),
            size: 19200,
          },
          { id: '1766400000-a1b2', label: 'Before VLAN changes', created: Math.floor(Date.now() / 1000) - 3600, size: 18432 },
        ],
      };
    case 'milkflint.maintenance snapshot_restore':
      return { scheduled: true };
    case 'milkflint.maintenance snapshot_delete':
      return { ok: true, snapshots: [] };
    case 'milkflint.diagnostics bundle':
      return {
        generated_at: Math.floor(Date.now() / 1000),
        redacted: params.mask_network !== false,
        board: { model: 'GL.iNet GL-BE14000', kernel: '6.18.66', release: { version: '3.2.0' } },
        system: { uptime: 86400, load: [1000, 900, 800], memory: {} },
        mode: 'router',
        wan: {
          iface: 'wan',
          up: true,
          proto: 'dhcp',
          device: 'wan',
          uptime: 86400,
          ipv4: '<ipv4>',
          ipv6: '<ipv6>',
          gateway4: '<ipv4>',
        },
        phy_ports: [],
        features: { luci_access: false, adguardhome: false, banip: false, upnp: false, sqm_enabled: false },
        wifi_bands: [],
        kernel_highlights: [],
      };
    case 'milkflint.diagnostics bounce_port':
      return { ok: true, name: String(params.name ?? 'wan') };
    case 'milkflint.diagnostics run':
      return {
        tool: String(params.tool ?? 'ping'),
        target: String(params.target ?? '1.1.1.1'),
        family: String(params.family ?? 'ipv4'),
        exit_code: 0,
        duration_ms: 120,
        truncated: false,
        timed_out: false,
        output: '4 packets transmitted, 4 packets received, 0% packet loss\nround-trip min/avg/max = 7.1/8.2/9.4 ms',
        records: { A: ['1.1.1.1'] },
        resolved: ['1.1.1.1'],
      };
    case 'milkflint.wifi_health status':
      return {
        wpad_full: true,
        usteer_installed: true,
        usteer_running: usteerRunning,
        ifaces: [
          {
            name: 'wifinet1',
            device: 'radio1',
            ssid: 'MilkFlint',
            disabled: false,
            ieee80211r: true,
            ieee80211k: true,
            bss_transition: true,
            mobility_domain: 'a1b2',
            ft_over_ds: true,
          },
        ],
        neighbors: [{ bssid: 'aa:bb:cc:dd:ee:01', ssid: 'MilkFlint', freq: 5180, signal: -64, load: 12, roam_events: 2 }],
        mesh: {
          installed: true,
          running: meshRunning,
          auto_config: false,
          portal_detect: '1',
          peers: [],
        },
        events: [{ raw: 'daemon.notice hostapd: phy1-ap0: AP-STA-CONNECTED aa:bb:cc:11:22:33', source: 'syslog' }],
      };
    case 'milkflint.contentfilter status':
      return {
        ready: {
          installed: true,
          enabled: true,
          state: 'active',
          answered: true,
          intercept: true,
          sync: { synced_at: Math.floor(Date.now() / 1000), refused: [] },
        },
        stats_today: { queries: 1240, blocked: 87 },
        person_ips: {},
        curated_lists: [],
      };
    case 'milkflint.contentfilter catalog':
      return {
        groups: [
          { id: 'social_network', name: 'Social network' },
          { id: 'gaming', name: 'Gaming' },
        ],
        services: [
          { id: 'tiktok', name: 'TikTok', group_id: 'social_network' },
          { id: 'roblox', name: 'Roblox', group_id: 'gaming' },
        ],
      };
    case 'milkflint.contentfilter querylog':
      return { ok: true, items: [] };
    case 'milkflint.contentfilter check_host':
      return { ok: true, domain: String(params.domain ?? 'example.com'), reason: 'NotFilteredNotFound' };
    case 'milkflint.contentfilter sync':
      return { ok: true, at: Math.floor(Date.now() / 1000) };
    case 'milkflint.contentfilter quick_allow':
    case 'milkflint.contentfilter quick_block':
      return { ok: true };
    case 'milkflint.contentfilter refresh_lists':
      return { ok: true, updated: 0 };
    case 'milkflint.bench status':
      return { now: Date.now(), bench: benchState ?? null };
    case 'milkflint.bench create':
      benchState = {
        id: 'bench1',
        name: String(params.name ?? 'Bench'),
        opened: Date.now(),
        closes: Date.now() + 3600_000,
        token: 'debug-token',
        code: '123456',
        code_disabled: false,
        coordinator: null,
        members: [],
        run: null,
      };
      return { now: Date.now(), bench: benchState };
    case 'milkflint.bench rotate':
    case 'milkflint.bench coordinate':
      return { now: Date.now(), bench: benchState ?? null };
    case 'milkflint.bench close':
      return { closed: true };
    case 'milkflint.bench runs':
      return { runs: [] };
    case 'milkflint.bench run_get':
      return { error: 'No such run' };
    case 'milkflint.bench run_delete':
      return { deleted: true };
    case 'milkflint.lcd status':
      return { display_present: true, service_running: true, mode: lcdMode ?? 'on' };
    case 'milkflint.lcd mode':
      lcdMode = params.action ?? 'on';
      return { ok: true };
    case 'milkflint.netiface action':
      return { ok: true };
    case 'milkflint.modem status':
      return {
        devices: [
          { netdev: 'usb0', proto: 'dhcp', control: '', maker: 'Google', product: 'Pixel 9', usb_id: '18d1:4eeb' },
          { netdev: 'wwan0', proto: 'qmi', control: '/dev/cdc-wdm0', maker: 'Quectel', product: 'EG25-G', usb_id: '2c7c:0125' },
        ],
        iphone: false,
        dialers: { qmi: true, mbim: true },
      };
    case 'milkflint.mwan3 service':
      return { installed: true, enabled: true, running: true };
    case 'milkflint.mwan3 control':
      return { ok: true };
    case 'mwan3 status':
      return {
        interfaces: {
          wan: {
            age: 4200,
            online: 4200,
            offline: 0,
            uptime: 4200,
            score: 5,
            lost: 0,
            turn: 0,
            status: 'online',
            enabled: true,
            running: true,
            tracking: 'active',
            up: true,
            track_ip: [
              { ip: '1.1.1.1', status: 'up', latency: 8, packetloss: 0 },
              { ip: '1.0.0.1', status: 'up', latency: 9, packetloss: 0 },
            ],
          },
          wanb: {
            age: 4200,
            online: 4200,
            offline: 0,
            uptime: 4200,
            score: 5,
            lost: 0,
            turn: 0,
            status: 'online',
            enabled: true,
            running: true,
            tracking: 'active',
            up: true,
            track_ip: [{ ip: '9.9.9.9', status: 'up', latency: 24, packetloss: 0 }],
          },
        },
        connected: { ipv4: ['192.168.1.0/24'], ipv6: [] },
        policies: {
          ipv4: {
            wan_failover: [{ interface: 'wan', percent: 100 }],
          },
          ipv6: {},
        },
      };
    case 'milkflint packages':
      return {
        packages: [
          { name: 'base-files', version: '1664-r33311', description: 'Base filesystem for OpenWrt', size: 124928 },
          { name: 'milkflint-ui', version: '1.10.2-3', description: 'MilkFlint web interface', size: 524288 },
          { name: 'milkflint4-lcd-control', version: '1.0.0-1', description: 'Front panel LCD service', size: 49152 },
        ],
      };
    case 'milkflint signal_process':
      return { ok: true };

    case 'milkflint.sqm sync':
      return { enabled: Object.values(configs.sqm ?? {}).some((q) => q.enabled === '1' || q.enabled === true) };
    case 'milkflint.packages list':
      return {
        packages: [
          {
            name: 'base-files',
            version: '1720-r1',
            description: 'Base filesystem for OpenWrt',
            size: 124928,
            pinned: true,
            locked: true,
            is_kmod: false,
          },
          {
            name: 'milkflint-ui',
            version: '1.0.0-4',
            description: 'MilkFlint web interface',
            size: 524288,
            pinned: false,
            locked: true,
            is_kmod: false,
          },
          {
            name: 'tcpdump',
            version: '4.99.5-r1',
            description: 'Network packet capture tool',
            size: 327680,
            pinned: false,
            locked: false,
            is_kmod: false,
          },
        ],
      };
    case 'milkflint.packages search':
      return {
        results: [
          {
            name: 'htop',
            version: '3.4.0-r1',
            description: 'Interactive process viewer',
            installed: false,
            locked: false,
            is_kmod: false,
          },
          {
            name: 'kmod-example',
            version: '6.18.0-r1',
            description: 'Example kernel module',
            installed: false,
            locked: true,
            is_kmod: true,
          },
        ],
      };
    case 'milkflint.packages restore_status':
      return packagesBack;
    case 'milkflint.packages set_restore':
      packagesBack.enabled = params.enabled;
      return packagesBack;
    case 'milkflint.packages restore':
      packagesBack.pending = params.again ? packagesBack.failed.filter((f) => f.reason !== 'file').map((f) => f.name) : [];
      packagesBack.failed = [];
      return packagesBack;
    case 'milkflint.packages update':
      return { ok: true, output: 'OK: 6120 distinct packages available' };
    case 'milkflint.packages install':
    case 'milkflint.packages remove':
      return { ok: true, output: 'OK: 128 MiB in 241 packages' };
    case 'milkflint.luci status':
      return { enabled: luciOn === true, prefix: luciOn === true, until: luciOn === true ? luciUntil : null };
    case 'milkflint.luci enable':
      luciOn = true;
      luciUntil = params.minutes > 0 ? Math.floor(Date.now() / 1000) + params.minutes * 60 : null;
      return {
        enabled: true,
        prefix: true,
        until: luciUntil,
      };
    case 'milkflint.luci disable':
      luciOn = false;
      luciUntil = null;
      return { enabled: false, prefix: false, until: null };
    case 'milkflint.luci set_language':
      luciLanguage = params.code;
      return { code: luciLanguage, busy: false, error: '' };
    case 'milkflint.luci language':
      return { code: luciLanguage, busy: false, error: '' };
    case 'milkflint.luci apps':
      return {
        apps: [
          {
            id: 'luci-app-adblock-lean',
            title: 'Adblock Lean Plus',
            path: 'admin/services/adblock-lean',
            file: 'luci-app-adblock-lean.json',
          },
          { id: 'luci-app-qos-ex', title: 'QoS-Ex', path: 'admin/network/qos-ex', file: 'luci-app-qos-ex.json' },
        ],
      };
    case 'milkflint.cloudflared status':
    case 'milkflint.cloudflared set_enabled':
    case 'milkflint.cloudflared set_token':
    case 'milkflint.cloudflared install':
      if (method === 'install') tunnel.installed = true;
      if (method === 'set_enabled') tunnel.enabled = params.enabled === true;
      if (method === 'set_token') {
        tunnel.token = params.token !== '';
        tunnel.enabled &&= tunnel.token;
      }
      return {
        installed: tunnel.installed,
        installing: false,
        install_error: '',
        enabled: tunnel.enabled,
        has_token: tunnel.token,
        tunnel: tunnel.token ? '11111111-2222-3333-4444-555555555555' : '',
        state: tunnel.enabled ? 'connected' : 'off',
        connections: tunnel.enabled ? 4 : 0,
        error_time: 0,
        error_text: '',
        refused: '',
      };
    case 'milkflint.tailscale status':
      return {
        installed: true,
        enabled: tailscaleOn === true,
        running: tailscaleOn === true,
        state: tailscaleOn === true ? 'login' : 'off',
        name: '',
        ip: '',
        url: tailscaleOn === true ? 'https://login.tailscale.com/a/debug' : '',
      };
    case 'milkflint.tailscale set_enabled':
      tailscaleOn = params.enabled === true;
      return {
        installed: true,
        enabled: tailscaleOn,
        running: tailscaleOn,
        state: tailscaleOn ? 'login' : 'off',
        name: '',
        ip: '',
        url: tailscaleOn ? 'https://login.tailscale.com/a/debug' : '',
      };
    case 'milkflint.usb status':
      return { host: 'MilkFlint4', disks: [], absent: [], shares: [] };
    case 'milkflint.firewalllog status':
      return {
        installed: true,
        rules: true,
        zone_found: true,
        port_count: 0,
        geoip: false,
        geo_reason: '',
        geo_stale: false,
        update_state: 'idle',
        update_message: '',
        has_key: false,
        zones: true,
      };
    case 'milkflint.firewalllog events':
      return { total: 0, rows: [], geoip: false };
    case 'milkflint.firewalllog sync':
      return { enabled: true };
    case 'milkflint.vpn keys':
      return {
        private_key: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
        public_key: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=',
        preshared_key: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC=',
      };
    case 'milkflint.vpn pubkey':
      return { public_key: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=' };
    case 'milkflint.vpn udp_ports':
      return { ports: [] };
    case 'milkflint.adguardhome setup':
    case 'milkflint.adguardhome enable':
      configs.adguardhome.config.enabled = '1';
      adguardOn = true;
      return { ok: true };
    case 'milkflint.wifi radar':
      return {
        events: [],
        logging: true,
        channels: [
          { mhz: 5500, channel: 100, state: 'usable', for_s: 0, cac_ms: 60000 },
          { mhz: 5520, channel: 104, state: 'usable', for_s: 0, cac_ms: 60000 },
          { mhz: 5540, channel: 108, state: 'usable', for_s: 0, cac_ms: 60000 },
          { mhz: 5560, channel: 112, state: 'usable', for_s: 0, cac_ms: 60000 },
        ],
      };
    case 'milkflint.wifi dfs':
      return { mhz: [5500, 5520, 5540, 5560] };
    default:
      if (object.startsWith('milkflint')) {
        // Prefer empty success over hard fail for unknown methods.
        return {};
      }
      return undefined;
  }
}

function handleCall(session, object, method, params = {}) {
  if (object === 'session' && method === 'login') {
    const id = sessionId();
    sessions.add(id);
    return ok({ ubus_rpc_session: id, data: { username: params.username ?? 'root' } });
  }
  if (object === 'session' && method === 'access') {
    if (session === '00000000000000000000000000000000' || !sessions.has(session)) {
      return { error: { code: -32002, message: 'Access denied' } };
    }
    return ok({});
  }
  if (object === 'session' && method === 'destroy') {
    sessions.delete(session);
    return ok({});
  }

  if (session !== '00000000000000000000000000000000' && !sessions.has(session)) {
    return { error: { code: -32002, message: 'Access denied' } };
  }

  if (object === 'system' && method === 'board') {
    return ok({
      hostname: 'MilkFlint-Sim',
      model: 'QEMU Standard PC (simulated Flint 4)',
      board_name: 'qemu-x86-64',
      kernel: '6.12.0',
      system: 'x86_64',
      release: {
        distribution: 'MilkFlint',
        version: '25.12-SNAPSHOT',
        revision: 'r99999-sim',
        description: 'MilkFlint 1.x (OpenWrt 25.12 simulated)',
      },
    });
  }

  if (object === 'system' && method === 'info') {
    return ok({
      localtime: NOW(),
      uptime: 3600 + (cpuTick % 100),
      load: [12000, 9000, 7000],
      memory: {
        total: 2_048_000_000,
        free: 900_000_000,
        shared: 1_000_000,
        buffered: 80_000_000,
        available: 1_200_000_000,
        cached: 220_000_000,
      },
      root: { total: 120_000_000, free: 90_000_000, used: 30_000_000, avail: 90_000_000 },
    });
  }

  if (object === 'uci' && method === 'get') {
    const cfg = ensureConfig(params.config);
    return ok({ values: deepClone(cfg) });
  }

  if (object === 'uci' && method === 'changes') {
    const out = {};
    for (const [c, ch] of Object.entries(staged)) if (Object.keys(ch).length) out[c] = ch;
    return ok({ changes: out });
  }

  if (object === 'uci' && method === 'revert') {
    delete staged[params.config];
    return ok({});
  }

  if (object === 'uci' && method === 'set') {
    const c = params.config;
    staged[c] ??= {};
    staged[c][params.section] ??= { values: {} };
    Object.assign((staged[c][params.section].values ??= {}), params.values ?? {});
    return ok({});
  }

  if (object === 'uci' && method === 'delete') {
    const c = params.config;
    staged[c] ??= {};
    if (params.options?.length) {
      staged[c][params.section] ??= { values: {}, unset: [] };
      staged[c][params.section].unset = [...new Set([...(staged[c][params.section].unset ?? []), ...params.options])];
    } else {
      staged[c][params.section] = { __delete: true };
    }
    return ok({});
  }

  if (object === 'uci' && method === 'add') {
    const c = params.config;
    const name = params.name ?? `cfg${randomBytes(3).toString('hex')}`;
    staged[c] ??= {};
    staged[c][name] = { __add: { type: params.type, values: params.values ?? {} } };
    return ok({ section: name });
  }

  if (object === 'uci' && method === 'apply') {
    for (const c of Object.keys(staged)) applyStaged(c);
    return ok({});
  }

  if (object === 'uci' && method === 'confirm') return ok({});
  if (object === 'uci' && method === 'rollback') {
    for (const c of Object.keys(staged)) delete staged[c];
    return ok({});
  }

  if (object === 'network.interface' && method === 'dump') return ok(interfaceDump());
  if (object === 'network.device' && method === 'status') return ok(deviceStatus());
  if (object === 'luci-rpc' && method === 'getWirelessDevices') return ok(wirelessDevices());
  if (object === 'luci-rpc' && method === 'getDHCPLeases') {
    return ok({
      dhcp_leases: [
        { hostname: 'phone-sim', macaddr: 'aa:bb:cc:11:22:33', ipaddr: '192.168.1.120', expires: 3600 },
        { hostname: 'laptop-sim', macaddr: 'aa:bb:cc:44:55:66', ipaddr: '192.168.1.121', expires: 7200 },
      ],
      dhcp6_leases: [],
    });
  }
  if (object === 'luci-rpc' && method === 'getHostHints') {
    return ok({
      'aa:bb:cc:11:22:33': { name: 'phone-sim', ipaddrs: ['192.168.1.120'] },
      'aa:bb:cc:44:55:66': { name: 'laptop-sim', ipaddrs: ['192.168.1.121'] },
    });
  }
  if (object === 'milkflint.device' && method === 'describe') {
    const own = JSON.parse(
      readFileSync(
        new URL('../../../package/milkflint/milkflint-ui/files/boards/glinet,gl-be14000.json', import.meta.url),
        'utf8',
      ),
    );
    return ok({
      model: own.name,
      board: 'glinet,gl-be14000',
      switching: 'dsa',
      ports: own.ports.map((p) => ({ ...p, role: p.device === 'wan' ? 'wan' : 'lan', kind: 'dsa', present: true })),
      internet: 'port',
      radios: ['2g', '5g', '6g'].map((band, radio) => ({
        phy: 'phy0',
        radio,
        bands: [{ band, generation: 7, width: [40, 160, 320][radio] }],
      })),
      memory: 2 ** 31,
      storage: { total: 7e9, free: 6e9 },
      sensors: { temperature: true, fan: true },
      display: true,
      usb: true,
      wpad: { installed: true, sae: true, owe: true, mesh: true, '11r': true, '11ax': true, '11be': true },
      packages: { burrow: true },
      quirks: own.quirks,
    });
  }
  if (object === 'luci' && method === 'getBuiltinEthernetPorts') {
    return ok({
      result: [
        { role: 'wan', device: 'wan' },
        { role: 'lan', device: 'sfp' },
        { role: 'lan', device: 'lan2' },
        { role: 'lan', device: 'lan3' },
        { role: 'lan', device: 'lan4' },
        { role: 'lan', device: 'lan5' },
        { role: 'lan', device: 'lan6' },
        { role: 'lan', device: 'lan7' },
        { role: 'lan', device: 'lan8' },
        { role: 'lan', device: 'lan9' },
      ],
    });
  }

  if (object === 'iwinfo' && method === 'info') {
    const device = String(params?.device ?? '');
    const byDev = {
      'phy0-ap0': { phy: 'phy0', channel: 1, frequency: 2412, txpower: 20, htmode: 'HE20', bssid: '94:83:c4:00:11:20' },
      'phy1-ap0': { phy: 'phy1', channel: 36, frequency: 5180, txpower: 23, htmode: 'HE80', bssid: '94:83:c4:00:11:21' },
      'phy2-ap0': { phy: 'phy2', channel: 37, frequency: 6135, txpower: 18, htmode: 'EHT160', bssid: '94:83:c4:00:11:22' },
    };
    const band = byDev[device] ?? byDev['phy1-ap0'];
    return ok({
      phy: band.phy,
      ssid: 'MilkFlint',
      bssid: band.bssid,
      country: 'US',
      mode: 'Master',
      channel: band.channel,
      frequency: band.frequency,
      txpower: band.txpower,
      quality: 70,
      quality_max: 70,
      noise: -92,
      htmode: band.htmode,
    });
  }
  if (object === 'iwinfo' && method === 'assoclist') {
    return ok({
      results: [
        {
          mac: 'aa:bb:cc:11:22:33',
          signal: -55,
          noise: -92,
          connected_time: 1200,
          authorized: true,
          rx: { bytes: 1e8, packets: 1e5, rate: 400_000, mhz: 80, nss: 2 },
          tx: { bytes: 4e8, packets: 3e5, rate: 800_000, mhz: 80, nss: 2 },
        },
        {
          mac: 'aa:bb:cc:44:55:66',
          signal: -62,
          noise: -92,
          connected_time: 800,
          authorized: true,
          rx: { bytes: 5e7, packets: 5e4, rate: 200_000, mhz: 80, nss: 2 },
          tx: { bytes: 9e7, packets: 8e4, rate: 350_000, mhz: 80, nss: 2 },
        },
      ],
    });
  }
  if (object === 'iwinfo' && method === 'scan') {
    return ok({ results: [] });
  }

  if (object === 'file' && method === 'read') {
    if (params.path === '/etc/crontabs/root') return ok({ data: '' });
    return ok({ data: '' });
  }
  if (object === 'file' && method === 'exec') return ok({ code: 0, stdout: '', stderr: '' });
  if (object === 'file' && method === 'stat')
    return ok({ type: 'file', size: 0, mode: 420, atime: NOW(), mtime: NOW(), ctime: NOW() });
  if (object === 'file' && method === 'list') return ok({ entries: [] });
  if (object === 'file' && method === 'write') return ok({});

  if (object === 'service' && (method === 'list' || method === 'status')) return ok({});
  if (object === 'rc' && method === 'list') return ok({});

  if (object === 'milkflint.roaming' && method === 'status') {
    const wireless = configs.wireless;
    const ftIfaces = Object.values(wireless)
      .filter((s) => s['.type'] === 'wifi-iface' && (s.ieee80211r === '1' || s.ieee80211r === true))
      .map((s) => s['.name']);
    return ok({
      wpadFull: true,
      usteerRunning,
      ftIfaces,
      neighbors: usteerRunning
        ? [
            { node: '192.168.1.2#hostapd.phy0-ap0', bssid: 'aa:bb:cc:dd:ee:01', ssid: 'MilkFlint', freq: 2412 },
            { node: '192.168.1.2#hostapd.phy1-ap0', bssid: 'aa:bb:cc:dd:ee:02', ssid: 'MilkFlint', freq: 5180 },
          ]
        : [],
    });
  }

  if (object === 'milkflint.roaming' && method === 'reload') {
    return ok({ reloaded: true });
  }

  if (object === 'milkflint.mesh' && method === 'status') {
    const setup = configs.mesh11sd.setup ?? {};
    return ok({
      installed: true,
      running: meshRunning || setup.enabled !== '0',
      local: {
        portalDetect: String(setup.portal_detect ?? '1'),
        autoConfig: String(setup.auto_config ?? '0'),
        portalType: 'MRP',
        hostname: 'MilkFlint-Sim',
        meshId: setup.auto_mesh_id ?? null,
      },
      peers:
        setup.auto_config !== '0'
          ? [
              {
                id: '94:83:c4:11:22:33',
                hostname: null,
                mac: '94:83:c4:11:22:33',
                signal: -58,
                metric: 120,
                hops: 1,
              },
              {
                id: '94:83:c4:44:55:66',
                hostname: null,
                mac: '94:83:c4:44:55:66',
                signal: null,
                metric: 210,
                hops: 2,
              },
            ]
          : [],
    });
  }

  if (object === 'milkflint.mesh' && method === 'map') {
    const node = (id, more) => ({
      id,
      name: null,
      ip: null,
      link: 'mesh',
      signal: null,
      rate: null,
      rx: null,
      tx: null,
      hops: 1,
      via: null,
      devices: null,
      ...more,
    });
    const moved = Math.round((Date.now() / 1000) * 9e6);
    return ok({
      self: { name: 'MilkFlint-Sim', ip: '192.168.1.1', devices: 7 },
      online: true,
      main: null,
      nodes: [
        node('94:83:c4:77:88:99', { name: 'Office', ip: '192.168.1.4', link: 'wire', hops: null, devices: 5 }),
        node('94:83:c4:11:22:33', {
          name: 'Living room',
          ip: '192.168.1.2',
          signal: -52,
          rate: 1201,
          rx: moved,
          tx: 0,
          devices: 4,
        }),
        node('94:83:c4:44:55:66', { name: 'Attic', ip: '192.168.1.3', hops: 2, via: '94:83:c4:11:22:33', devices: 2 }),
        node('94:83:c4:aa:bb:cc', { name: 'Garage', ip: '192.168.1.5', signal: -76, rate: 86, rx: 1000, tx: 1000, devices: 1 }),
      ],
      roaming: true,
    });
  }

  if (object === 'milkflint.mesh' && method === 'reload') {
    meshRunning = configs.mesh11sd.setup?.auto_config !== '0';
    return ok({ reloaded: true });
  }

  if (object === 'burrow') {
    if (method === 'providers')
      return ok({
        providers: [
          {
            id: 'proton',
            name: 'Proton VPN',
            unavailable: false,
            capabilities: { login: 'browser_srp', hop_modes: [{ id: 'single', entry: 'none', ipv6: false }] },
          },
          {
            id: 'airvpn',
            name: 'AirVPN',
            unavailable: false,
            capabilities: {
              login: 'token',
              mtu: 1320,
              exclusive_devices: true,
              hop_modes: [{ id: 'standard', entry: 'none', ipv6: true }],
              options: [
                { name: 'device', scope: 'instance', type: 'string', default: '' },
                { name: 'entry', scope: 'instance', type: 'enum', values: ['1', '3'], default: '1' },
                { name: 'port', scope: 'instance', type: 'enum', values: ['1637', '47107', '51820'], default: '1637' },
              ],
            },
          },
          {
            id: 'ivpn',
            name: 'IVPN',
            unavailable: false,
            capabilities: {
              login: 'account_number',
              hop_modes: [
                { id: 'standard', entry: 'none', ipv6: false },
                { id: 'multihop', entry: 'select', ipv6: false },
              ],
            },
          },
        ],
      });
    if (method === 'accounts')
      return ok({
        accounts: [
          { id: 'proton-main', label: 'Proton Unlimited', provider: 'proton', provider_name: 'Proton VPN', available: true },
          { id: 'ivpn-main', label: 'IVPN Pro', provider: 'ivpn', provider_name: 'IVPN', available: true },
        ],
      });
    if (method === 'session_state') return ok({ logged_in: true });
    if (method === 'instances')
      return ok({
        instances: [
          {
            instance: 'wg_home',
            provider: 'proton',
            account: 'proton-main',
            account_label: 'Proton Unlimited',
            state: 'connected',
            configured: true,
            gateway: '10.2.0.1',
            latest_handshake_seconds: 12,
            routing: { mode: 'lan', source_networks: ['lan'], killswitch: true, ipv6_block: true },
          },
          {
            instance: 'wg_tv',
            provider: 'ivpn',
            account: 'ivpn-main',
            account_label: 'IVPN Pro',
            state: 'disconnected',
            configured: true,
            routing: { mode: 'networks', source_networks: ['vlan44'], killswitch: false, ipv6_block: false },
          },
        ],
      });
    if (method === 'instance_settings') {
      const home = params.instance === 'wg_home';
      return ok({
        settings: {
          instance: params.instance,
          account: home ? 'proton-main' : 'ivpn-main',
          source_networks: home ? ['lan'] : ['vlan44'],
          locations: home ? ['DK', 'SE'] : ['US'],
          entry_locations: [],
          routing_table: null,
          mtu: home ? 1420 : 0,
          hop_mode: 'single',
          country_code: '',
          city_code: '',
          exit_mode: 'locations',
          fixed_server: '',
          entry_mode: 'auto',
          entry_fixed_server: '',
          rotation_enabled: home,
          rotation_mode: 'time',
          rotation_interval: 1440,
          rotation_time: '04:00',
          watchdog: true,
          verify_timeout: 8,
          max_retries: 10,
          auto_routing: true,
          killswitch: home,
          ipv6_mode: 'block',
          require_ipv6: false,
          vpn_dns: home ? '10.2.0.1' : 'off',
        },
      });
    }
    if (method === 'provider_rpc' && params.method === 'devices_detail') {
      return ok({
        ok: true,
        devices: [
          {
            id: 'dev_flint4',
            name: 'flint4-main',
            status: 'ready',
            name_unique: true,
            used_by: null,
            removing: false,
            restorable: false,
          },
        ],
      });
    }
    if (method === 'provider_rpc_write' || method === 'remove_device') return ok({ ok: true });
    return ok({});
  }

  const stub = milkflintStub(object, method, params);
  if (stub !== undefined) return ok(stub);

  if (
    object.startsWith('milkflint.') ||
    object === 'luci' ||
    object === 'luci-rpc' ||
    object === 'iwinfo' ||
    object.startsWith('network')
  ) {
    return ok({});
  }

  console.warn(`unhandled ${object}.${method}`, params);
  return ok({});
}

function dispatch(body) {
  const items = Array.isArray(body) ? body : [body];
  return items.map((req) => {
    const id = req.id ?? 0;
    try {
      const [session, object, method, params] = req.params ?? [];
      const result = handleCall(session, object, method, params ?? {});
      if (result?.error) return { jsonrpc: '2.0', id, error: result.error };
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      console.error(err);
      return { jsonrpc: '2.0', id, error: { code: -32000, message: String(err) } };
    }
  });
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.url?.startsWith('/ubus') && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const out = dispatch(body);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(Array.isArray(body) ? out : out[0]));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      }
    });
    return;
  }
  if (req.url === '/cgi-bin/milkflint-device-control' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ip: '192.168.1.50', mac: 'aa:bb:cc:11:22:33' }));
    return;
  }
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, usteerRunning, meshRunning }));
    return;
  }
  res.writeHead(404);
  res.end('mock openwrt ubus — POST /ubus');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mock OpenWrt ubus on http://127.0.0.1:${PORT}/ubus`);
  console.log('Login: any password · board: MilkFlint 25.12 simulated · all sidebar pages stubbed');
});
