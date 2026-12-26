import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteVlanChanges,
  draftFromVlan,
  movePortToVlanChanges,
  moveSsidToVlanChanges,
  newVlanDraft,
  parseVlanState,
  saveVlanChanges,
  validateVlanDraft,
} from '../src/features/vlans/model.ts';
import { networkNames } from '../src/features/network-devices/names.ts';
import { flint4Devices, flint4Ports } from './flint4-ports.ts';
import { portRoleChanges } from '../src/features/internet/model.ts';
import type { NetworkInterface } from '../src/lib/api/network.ts';
import { section } from './uci-fixture.ts';

function baseInputs(wanDevice = 'wan') {
  return {
    network: [
      section('interface', 'loopback', { proto: 'static', device: 'lo', ipaddr: '127.0.0.1' }),
      section('interface', 'wan', { proto: 'dhcp', device: wanDevice }),
      section('device', 'br_lan', {
        type: 'bridge',
        name: 'br-lan',
        ports: ['sfp', 'lan2', 'lan3', 'lan4', 'lan5', 'lan6', 'lan7', 'lan8', 'lan9'],
      }),
      section('interface', 'lan', { proto: 'static', device: 'br-lan', ipaddr: '192.168.8.1', netmask: '255.255.255.0' }),
    ],
    dhcp: [section('dhcp', 'lan', { interface: 'lan', start: '100', limit: '150', leasetime: '12h' })],
    firewall: [
      section('defaults', 'cfg_defaults', { forward: 'REJECT' }),
      section('zone', 'zone_lan', { name: 'lan', network: ['lan'], input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' }),
      section('zone', 'zone_wan', {
        name: 'wan',
        network: ['wan', 'wan6'],
        input: 'REJECT',
        output: 'ACCEPT',
        forward: 'REJECT',
      }),
    ],
    wireless: [
      section('wifi-device', 'radio0', { band: '2g' }),
      section('wifi-device', 'radio1', { band: '5g' }),
      section('wifi-iface', 'main_2g', { device: 'radio0', mode: 'ap', ssid: 'MilkFlint', network: ['lan'] }),
      section('wifi-iface', 'main_5g', { device: 'radio1', mode: 'ap', ssid: 'MilkFlint', network: ['lan'] }),
      section('wifi-iface', 'iot_2g', { device: 'radio0', mode: 'ap', ssid: 'MilkFlint-IoT', network: ['lan'] }),
    ],
    milkflint: [] as ReturnType<typeof section>[],
    devices: {
      wan: { carrier: true, speed: '10000F' },
      lan3: { carrier: true, speed: '2500F' },
      lan4: { carrier: false },
    },
    interfaces: [{ interface: 'wan', up: true, proto: 'dhcp', device: wanDevice }] as NetworkInterface[],
    builtin: [...flint4Ports],
  };
}

test('the names of guest and VLAN networks show next to those of OpenWrt', () => {
  const iface = (id: string): ReturnType<typeof section> => section('interface', id, { device: `br-${id}` });
  const names = networkNames(
    [iface('lan'), iface('guest'), iface('guest2'), iface('vlan44')],
    [
      section('guest_network', 'guest', { kind: 'devices' }),
      section('guest_network', 'guest2', { label: 'Guests' }),
      section('vlan', 'vlan44', { label: 'Homelab' }),
    ],
  );
  assert.deepEqual(names, {
    guest: 'Smart home',
    'br-guest': 'Smart home',
    guest2: 'Guests',
    'br-guest2': 'Guests',
    vlan44: 'Homelab',
    'br-vlan44': 'Homelab',
  });
});

test('parseVlanState follows the live WAN port even when moved to SFP+ or lan2', () => {
  const moved = parseVlanState(baseInputs('sfp.100'));
  assert.equal(moved.wanPort, 'sfp');
  assert.equal(moved.ports.find((p) => p.device === 'sfp')?.isWan, true);
  assert.equal(moved.ports.find((p) => p.device === 'wan')?.isWan, false);
  const main = moved.networks.find((n) => n.kind === 'main');
  assert.ok(main !== undefined);
  assert.equal(main.untaggedPorts.includes('sfp'), false);
  assert.equal(moved.ssids.length, 2);
  assert.deepEqual(moved.ssids[0]?.bands, ['2.4G', '5G']);
});

test('validateVlanDraft catches duplicate VLAN ID, overlapping subnet, and WAN port lock', () => {
  const state = parseVlanState(baseInputs('lan2'));
  const fresh = newVlanDraft(state);
  assert.equal(Object.keys(validateVlanDraft(fresh, state)).length, 0);

  const overlap = { ...fresh, ipaddr: '192.168.8.1' };
  assert.match(validateVlanDraft(overlap, state).ipaddr ?? '', /Overlaps/);

  const wanBind = { ...fresh, untaggedPorts: ['lan2'] };
  assert.match(validateVlanDraft(wanBind, state).untaggedPorts ?? '', /in use for an internet connection/);

  const badVid = { ...fresh, vid: '1' };
  assert.ok(validateVlanDraft(badVid, state).vid !== undefined);
});

test('saveVlanChanges creates bridge, tagged trunk entry, interface, DHCP, firewall, and Block WAN subnet rule', () => {
  const state = parseVlanState(baseInputs());
  const draft = {
    ...newVlanDraft(state),
    label: 'Homelab Network',
    vid: '44',
    ipaddr: '192.168.44.1',
    untaggedPorts: ['lan3', 'lan4'],
    taggedPorts: ['lan5'],
    ssids: ['MilkFlint-IoT'],
    blockWanSubnet: true,
    isolateFromLans: true,
    blockRouterAdmin: true,
    internetAccess: true,
    dnsServers: '192.168.44.153, 1.1.1.1',
  };
  const changes = saveVlanChanges(draft, state);

  // lan3 and lan4 removed from br-lan
  const brLanSet = changes.find((c) => c.op === 'set' && c.config === 'network' && c.section === 'br_lan');
  assert.ok(brLanSet?.op === 'set');
  assert.equal((brLanSet.values['ports'] as string[]).includes('lan3'), false);
  assert.equal((brLanSet.values['ports'] as string[]).includes('lan4'), false);
  assert.equal((brLanSet.values['ports'] as string[]).includes('lan5'), true, 'trunk base port stays on br-lan');

  // br-vlan44 gets untagged lan3/lan4 + tagged lan5.44
  const brVlan = changes.find(
    (c) => c.op === 'add' && c.config === 'network' && c.type === 'device' && c.values['name'] === 'br-vlan44',
  );
  assert.ok(brVlan?.op === 'add');
  assert.deepEqual(brVlan.values['ports'], ['lan3', 'lan4', 'lan5.44']);

  // Network interface, DHCP, metadata, SSID move, and Block WAN subnet rule created
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'network' && c.type === 'interface' && c.name === 'vlan44'));
  const dhcp = changes.find((c) => c.op === 'add' && c.config === 'dhcp' && c.name === 'vlan44');
  assert.ok(dhcp?.op === 'add');
  assert.deepEqual(dhcp.values['dhcp_option'], ['6,192.168.44.153,1.1.1.1']);
  assert.equal(dhcp.values['dhcpv4'], 'server', 'dnsmasq hands out no addresses without it');
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'milkflint' && c.name === 'vlan44'));
  assert.ok(
    changes.some((c) => c.op === 'set' && c.config === 'wireless' && c.section === 'iot_2g' && c.values['network'] === 'vlan44'),
  );
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_nowan_vlan44'));
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_dhcp_vlan44'));
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_dns_vlan44'));
});

test('deleteVlanChanges safely returns physical ports and Wi-Fi SSIDs back to Main Network', () => {
  const inputs = baseInputs();
  inputs.network = [
    section('interface', 'loopback', { proto: 'static', device: 'lo', ipaddr: '127.0.0.1' }),
    section('interface', 'wan', { proto: 'dhcp', device: 'wan' }),
    section('device', 'br_lan', {
      type: 'bridge',
      name: 'br-lan',
      ports: ['sfp', 'lan2', 'lan5', 'lan6', 'lan7', 'lan8', 'lan9'],
    }),
    section('interface', 'lan', { proto: 'static', device: 'br-lan', ipaddr: '192.168.8.1', netmask: '255.255.255.0' }),
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3', 'lan4', 'lan5.44'] }),
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
  ];
  inputs.dhcp.push(section('dhcp', 'vlan44', { interface: 'vlan44', start: '100', limit: '150', leasetime: '12h' }));
  inputs.firewall.push(
    section('zone', 'zone_vlan44', { name: 'vlan44', network: ['vlan44'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT' }),
  );
  inputs.wireless[4] = section('wifi-iface', 'iot_2g', {
    device: 'radio0',
    mode: 'ap',
    ssid: 'MilkFlint-IoT',
    network: ['vlan44'],
  });
  inputs.milkflint.push(section('vlan', 'vlan44', { label: 'Homelab', vid: '44' }));

  const state = parseVlanState(inputs);
  const net44 = state.networks.find((n) => n.id === 'vlan44');
  assert.ok(net44 !== undefined);
  assert.deepEqual(net44.untaggedPorts, ['lan3', 'lan4']);
  assert.deepEqual(net44.taggedPorts, ['lan5']);
  assert.equal(draftFromVlan(net44).label, 'Homelab');

  const moves = movePortToVlanChanges('lan6', 'vlan44', state);
  assert.ok(moves.some((c) => c.op === 'set' && c.section === 'br_vlan44'));
  const ssidMoves = moveSsidToVlanChanges('MilkFlint-IoT', 'lan', state);
  assert.deepEqual(ssidMoves, [{ op: 'set', config: 'wireless', section: 'iot_2g', values: { network: 'lan' } }]);

  const del = deleteVlanChanges(net44, state);
  const brLan = del.find((c) => c.op === 'set' && c.section === 'br_lan');
  assert.ok(brLan?.op === 'set');
  assert.ok((brLan.values['ports'] as string[]).includes('lan3'));
  assert.ok((brLan.values['ports'] as string[]).includes('lan4'));
  assert.ok(
    del.some((c) => c.op === 'set' && c.config === 'wireless' && c.section === 'iot_2g' && c.values['network'] === 'lan'),
  );
  assert.ok(del.some((c) => c.op === 'delete' && c.config === 'network' && c.section === 'vlan44'));
  assert.ok(del.some((c) => c.op === 'delete' && c.config === 'network' && c.section === 'br_vlan44'));
  assert.ok(del.some((c) => c.op === 'delete' && c.config === 'firewall' && c.section === 'zone_vlan44'));
});

test('Internet portRoleChanges removes the new WAN port (untagged and tagged) from any custom VLAN bridge', () => {
  const sections = [
    section('interface', 'wan', { proto: 'dhcp', device: 'wan' }),
    section('device', 'br_lan', { type: 'bridge', name: 'br-lan', ports: ['sfp', 'lan2', 'lan5'] }),
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3', 'lan4', 'lan4.44'] }),
  ];
  const res = portRoleChanges(sections, flint4Devices, 'lan4');
  assert.equal(res.ok, true);
  const vlan44Update = res.changes.find((c) => c.op === 'set' && c.config === 'network' && c.section === 'br_vlan44');
  assert.ok(vlan44Update?.op === 'set');
  assert.deepEqual(vlan44Update.values['ports'], ['lan3']);
  const brLanUpdate = res.changes.find((c) => c.op === 'set' && c.config === 'network' && c.section === 'br_lan');
  assert.ok(brLanUpdate?.op === 'set');
  assert.ok((brLanUpdate.values['ports'] as string[]).includes('wan'));
});

test('parseVlanState reads list-form ipaddr and guards Guest Wi-Fi from direct deletion', () => {
  const inputs = baseInputs();
  inputs.network.push(
    section('device', 'br_guest', { type: 'bridge', name: 'br-guest', bridge_empty: '1', ports: ['lan9'] }),
    section('interface', 'guest', { proto: 'static', device: 'br-guest', ipaddr: ['192.168.9.1/24'] }),
  );
  inputs.dhcp.push(section('dhcp', 'guest', { interface: 'guest', start: '100', limit: '150', leasetime: '12h' }));
  inputs.firewall.push(
    section('zone', 'zone_guest', {
      name: 'guest',
      network: ['guest', 'guest2'],
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
    }),
    section('rule', 'guest_dhcp', { name: 'Guest DHCP', src: 'guest', proto: 'udp', dest_port: '67-68', target: 'ACCEPT' }),
    section('rule', 'guest_dns', { name: 'Guest DNS', src: 'guest', proto: 'tcp udp', dest_port: '53', target: 'ACCEPT' }),
  );

  const state = parseVlanState(inputs);
  const guest = state.networks.find((n) => n.id === 'guest');
  assert.ok(guest !== undefined);
  assert.equal(guest.ipaddr, '192.168.9.1');
  assert.equal(guest.prefix, 24);
  assert.equal(guest.kind, 'guest');

  // Guest deletion is refused so Guest Wi-Fi cannot be orphaned.
  assert.deepEqual(deleteVlanChanges(guest, state), []);

  // Saving Guest Wi-Fi preserves shared zone `network` members and reuses guest_dhcp/guest_dns rules.
  const changes = saveVlanChanges(draftFromVlan(guest), state);
  const zoneSet = changes.find((c) => c.op === 'set' && c.config === 'firewall' && c.section === 'zone_guest');
  assert.ok(zoneSet?.op === 'set');
  assert.deepEqual(zoneSet.values['network'], ['guest', 'guest2']);
  assert.equal(
    changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_dhcp_guest'),
    false,
  );
  assert.equal(
    changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_dns_guest'),
    false,
  );
  assert.ok(changes.some((c) => c.op === 'add' && c.config === 'milkflint' && c.type === 'guest_network' && c.name === 'guest'));
});

test('validateVlanDraft rejects non-contiguous masks, public IPs, DHCP overflow, leading zeros, and WAN subnet overlap', () => {
  const inputs = baseInputs();
  inputs.interfaces = [
    {
      interface: 'wan',
      up: true,
      proto: 'dhcp',
      device: 'wan',
      'ipv4-address': [{ address: '192.168.100.2', mask: 24 }],
    },
  ];
  const state = parseVlanState(inputs);
  const base = newVlanDraft(state);

  assert.ok(validateVlanDraft({ ...base, netmask: '255.0.255.0' }, state).netmask !== undefined);
  assert.ok(validateVlanDraft({ ...base, ipaddr: '8.8.8.1' }, state).ipaddr !== undefined);
  assert.ok(validateVlanDraft({ ...base, ipaddr: '192.168.100.1' }, state).ipaddr !== undefined);
  assert.ok(validateVlanDraft({ ...base, vid: '010' }, state).vid !== undefined);
  assert.ok(validateVlanDraft({ ...base, start: '200', limit: '100' }, state).limit !== undefined);
});

test('deleteVlanChanges preserves raw tagged entries on br-lan and removes dest redirects', () => {
  const inputs = baseInputs();
  inputs.network = [
    section('interface', 'loopback', { proto: 'static', device: 'lo', ipaddr: '127.0.0.1' }),
    section('interface', 'wan', { proto: 'dhcp', device: 'wan' }),
    section('device', 'br_lan', {
      type: 'bridge',
      name: 'br-lan',
      ports: ['sfp', 'lan2', 'lan5.99', 'lan6', 'lan7', 'lan8', 'lan9'],
    }),
    section('interface', 'lan', { proto: 'static', device: 'br-lan', ipaddr: '192.168.8.1', netmask: '255.255.255.0' }),
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3', 'lan4'] }),
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
  ];
  inputs.firewall.push(
    section('zone', 'zone_vlan44', { name: 'vlan44', network: ['vlan44'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT' }),
    section('redirect', 'fwd_to_vlan44', { src: 'wan', dest: 'vlan44', src_dport: '8443', target: 'DNAT' }),
  );
  const state = parseVlanState(inputs);
  const net44 = state.networks.find((n) => n.id === 'vlan44');
  assert.ok(net44 !== undefined);

  const del = deleteVlanChanges(net44, state);
  const brLan = del.find((c) => c.op === 'set' && c.section === 'br_lan');
  assert.ok(brLan?.op === 'set');
  assert.ok((brLan.values['ports'] as string[]).includes('lan5.99'));
  assert.ok((brLan.values['ports'] as string[]).includes('lan3'));
  assert.ok(del.some((c) => c.op === 'delete' && c.config === 'firewall' && c.section === 'fwd_to_vlan44'));
});

test('deleteVlanChanges detaches from shared firewall zone instead of deleting it', () => {
  const inputs = baseInputs();
  inputs.network.push(
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3'] }),
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
    section('device', 'br_vlan55', { type: 'bridge', name: 'br-vlan55', ports: ['lan4'] }),
    section('interface', 'vlan55', { proto: 'static', device: 'br-vlan55', ipaddr: '192.168.55.1', netmask: '255.255.255.0' }),
  );
  inputs.firewall.push(
    section('zone', 'zone_shared', {
      name: 'lab',
      network: ['vlan44', 'vlan55'],
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
    }),
    section('forwarding', 'fwd_lab_wan', { src: 'lab', dest: 'wan' }),
  );
  const state = parseVlanState(inputs);
  const net44 = state.networks.find((n) => n.id === 'vlan44');
  assert.ok(net44 !== undefined);

  const del = deleteVlanChanges(net44, state);
  const zoneUpdate = del.find((c) => c.op === 'set' && c.config === 'firewall' && c.section === 'zone_shared');
  assert.ok(zoneUpdate?.op === 'set');
  assert.deepEqual(zoneUpdate.values['network'], ['vlan55']);
  assert.equal(
    del.some((c) => c.op === 'delete' && c.config === 'firewall' && c.section === 'zone_shared'),
    false,
  );
  assert.equal(
    del.some((c) => c.op === 'delete' && c.config === 'firewall' && c.section === 'fwd_lab_wan'),
    false,
  );
});

test('portRoleChanges sets bridge_empty=1 when emptying a pre-existing bridge', () => {
  const sections = [
    section('interface', 'wan', { proto: 'dhcp', device: 'wan' }),
    section('device', 'br_lan', { type: 'bridge', name: 'br-lan', ports: ['sfp', 'lan2', 'lan5'] }),
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan4'] }),
  ];
  const res = portRoleChanges(sections, flint4Devices, 'lan4');
  assert.equal(res.ok, true);
  assert.ok(
    res.changes.some(
      (c) => c.op === 'set' && c.config === 'network' && c.section === 'br_vlan44' && c.values['bridge_empty'] === '1',
    ),
  );
  assert.ok(
    res.changes.some(
      (c) => c.op === 'unset' && c.config === 'network' && c.section === 'br_vlan44' && c.options.includes('ports'),
    ),
  );
});

test('validateVlanDraft catches hidden network.vlan<vid> interface collisions', () => {
  const inputs = baseInputs();
  inputs.network.push(section('interface', 'vlan77', { proto: 'none', device: 'lan7.77' }));
  const state = parseVlanState(inputs);
  assert.equal(
    state.networks.some((n) => n.id === 'vlan77'),
    false,
  );
  const draft = { ...newVlanDraft(state), vid: '77', ipaddr: '192.168.77.1' };
  assert.match(validateVlanDraft(draft, state).vid ?? '', /vlan77 already exists/);
});

test('parseVlanState does not mistake an unrelated RFC1918 block rule for Block WAN subnet', () => {
  const inputs = baseInputs();
  inputs.network.push(
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3'] }),
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
  );
  inputs.firewall.push(
    section('zone', 'zone_vlan44', { name: 'vlan44', network: ['vlan44'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT' }),
    section('rule', 'block_modem_only', { src: 'vlan44', dest: 'wan', dest_ip: ['192.168.100.1'], target: 'REJECT' }),
  );
  const state = parseVlanState(inputs);
  assert.equal(state.networks.find((n) => n.id === 'vlan44')?.blockWanSubnet, false);
});

test('saveVlanChanges distinguishes duplicate SSID names across networks by group key', () => {
  const inputs = baseInputs();
  inputs.network.push(
    section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3'] }),
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
  );
  inputs.wireless = [
    section('wifi-device', 'radio0', { band: '2g' }),
    section('wifi-device', 'radio1', { band: '5g' }),
    section('wifi-iface', 'ap_lan', { device: 'radio0', mode: 'ap', ssid: 'SharedNet', network: ['lan'] }),
    section('wifi-iface', 'ap_vlan', { device: 'radio1', mode: 'ap', ssid: 'SharedNet', network: ['vlan44'] }),
  ];
  const state = parseVlanState(inputs);
  const net44 = state.networks.find((n) => n.id === 'vlan44');
  assert.ok(net44 !== undefined);
  const draft = draftFromVlan(net44, state);
  assert.deepEqual(draft.ssids, ['SharedNet::vlan44']);
  const changes = saveVlanChanges(draft, state);
  assert.equal(
    changes.some((c) => c.config === 'wireless' && c.op === 'set' && c.section === 'ap_lan'),
    false,
  );
});

test('saveVlanChanges preserves AP mode DHCP addressing on Main Network and detects disabled-only SSID lockout', () => {
  const inputs = baseInputs();
  inputs.network = [
    section('interface', 'loopback', { proto: 'static', device: 'lo', ipaddr: '127.0.0.1' }),
    section('interface', 'wan', { proto: 'none', device: 'wan' }),
    section('device', 'br_lan', { type: 'bridge', name: 'br-lan', ports: ['lan2'] }),
    section('interface', 'lan', { proto: 'dhcp', device: 'br-lan' }),
  ];
  inputs.wireless = [
    section('wifi-device', 'radio0', { band: '2g' }),
    section('wifi-iface', 'ap_off', { device: 'radio0', mode: 'ap', ssid: 'OffNet', network: ['lan'], disabled: '1' }),
  ];
  const state = parseVlanState(inputs);
  const main = state.networks.find((n) => n.kind === 'main');
  assert.ok(main !== undefined);
  assert.equal(main.proto, 'dhcp');
  assert.equal(state.ssids[0]?.enabled, false);
  const changes = saveVlanChanges(draftFromVlan(main, state), state);
  assert.equal(
    changes.some((c) => c.config === 'network' && 'section' in c && c.section === 'lan'),
    false,
  );
});

test('a VLAN with its own DNS server gets no redirect of port 53, and gets it back without that server', () => {
  const name = 'milkflint_dns_intercept_vlan44';
  const inputs = baseInputs();
  inputs.firewall.push(section('redirect', 'milkflint_dns_intercept', { src: 'lan', src_dport: '53', target: 'DNAT' }));
  const draft = { ...newVlanDraft(parseVlanState(inputs)), label: 'Lab', vid: '44', ipaddr: '192.168.44.1' };
  const redirect = (d: typeof draft, state = parseVlanState(inputs)): string[] =>
    saveVlanChanges(d, state).flatMap((c) =>
      c.config === 'firewall' && ((c.op === 'add' && c.name === name) || (c.op === 'delete' && c.section === name)) ? [c.op] : [],
    );
  assert.deepEqual(redirect(draft), ['add']);
  assert.deepEqual(redirect({ ...draft, dnsServers: '192.168.8.53' }), []);
  // the router itself is not another server
  assert.deepEqual(redirect({ ...draft, dnsServers: '192.168.44.1' }), ['add']);

  inputs.network.push(
    section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
  );
  inputs.milkflint.push(section('vlan', 'vlan44', { label: 'Lab', vid: '44' }));
  const saved = (options: Record<string, string | string[]>, extra: ReturnType<typeof section>[] = []) =>
    parseVlanState({
      ...inputs,
      dhcp: [...inputs.dhcp, section('dhcp', 'vlan44', { interface: 'vlan44', ...options })],
      firewall: [...inputs.firewall, ...extra],
    });
  const edit = (state: ReturnType<typeof saved>): typeof draft => {
    const net = state.networks.find((n) => n.id === 'vlan44');
    assert.ok(net !== undefined);
    return draftFromVlan(net, state);
  };
  const caught = saved({}, [section('redirect', name, { src: 'vlan44', src_dport: '53', target: 'DNAT' })]);
  assert.deepEqual(redirect({ ...edit(caught), dnsServers: '192.168.8.53' }, caught), ['delete']);
  const own = saved({ dhcp_option: ['6,192.168.8.53'] });
  assert.deepEqual(redirect({ ...edit(own), dnsServers: '' }, own), ['add']);
});

/** What a save of Main Network with these DNS servers changes in DHCP and the firewall. */
function saveMainDns(inputs: ReturnType<typeof baseInputs>, dnsServers?: string): string[] {
  const state = parseVlanState(inputs);
  const main = state.networks.find((n) => n.kind === 'main');
  assert.ok(main !== undefined);
  const draft = draftFromVlan(main, state);
  return saveVlanChanges({ ...draft, dnsServers: dnsServers ?? draft.dnsServers }, state).flatMap((c) => {
    const name = 'name' in c ? c.name : 'section' in c ? c.section : '';
    if (c.config === 'firewall') return [`${c.op} ${name}${'values' in c ? ` ${String(c.values['dest_ip'])}` : ''}`];
    if (c.config !== 'dhcp') return [];
    if (c.op === 'unset') return [`unset ${c.options.join()}`];
    if (c.op !== 'set') return [];
    return ['dhcp_option', 'dns_service'].filter((o) => o in c.values).map((o) => `${o} ${String(c.values[o])}`);
  });
}

test('the main network can use a DNS server on a VLAN, as on the DNS page', () => {
  const inputs = baseInputs();
  inputs.network.push(
    section('interface', 'vlan20', { proto: 'static', device: 'br-vlan20', ipaddr: '192.168.20.1', netmask: '255.255.255.0' }),
  );
  assert.deepEqual(saveMainDns(inputs), []);
  inputs.firewall.push(section('redirect', 'milkflint_dns_intercept', { src: 'lan', src_dport: '53', target: 'DNAT' }));
  assert.deepEqual(saveMainDns(inputs, '192.168.20.53'), [
    'dhcp_option 6,192.168.20.53',
    'dns_service 0',
    // it would send the lookups back to the router
    'delete milkflint_dns_intercept',
    'add milkflint_lan_dnssrv 192.168.20.53',
  ]);
  const state = parseVlanState(inputs);
  const main = state.networks.find((n) => n.kind === 'main');
  assert.ok(main !== undefined);
  const errors = (dnsServers: string): string | undefined =>
    validateVlanDraft({ ...draftFromVlan(main, state), dnsServers }, state).dnsServers;
  assert.equal(errors('192.168.20.53'), undefined);
  assert.notEqual(errors('192.168.8.1'), undefined);
  assert.notEqual(errors('pihole'), undefined);
});

test('the VLAN dialog keeps the DNS server of the main network until the person clears it', () => {
  const inputs = baseInputs();
  inputs.dhcp = [
    section('dhcp', 'lan', { interface: 'lan', dhcp_option: ['6,192.168.8.53', '42,192.168.8.2'], dns_service: '0' }),
  ];
  assert.deepEqual(saveMainDns(inputs), ['dhcp_option 6,192.168.8.53,42,192.168.8.2']);
  assert.deepEqual(saveMainDns(inputs, '').slice(-2), ['dhcp_option 42,192.168.8.2', 'unset dns_service']);
});

test('the VLAN dialog leaves a DNS server behind DHCP that is off', () => {
  const state = parseVlanState(baseInputs());
  const off = { ...newVlanDraft(state), label: 'Lab', vid: '44', dhcpEnabled: false, dnsServers: 'foo' };
  const pool = saveVlanChanges(off, state).find((c) => c.op === 'add' && c.config === 'dhcp');
  assert.ok(pool?.op === 'add');
  assert.equal(pool.values['dhcp_option'], undefined);
});

test('a DNS server on another network of the router gets one narrow firewall rule', () => {
  const inputs = baseInputs();
  const state = parseVlanState(inputs);
  const draft = { ...newVlanDraft(state), label: 'IoT', vid: '44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' };
  const rules = (d: typeof draft, s = state) =>
    saveVlanChanges(d, s).filter(
      (c) =>
        c.config === 'firewall' && ('name' in c ? c.name : 'section' in c ? c.section : '') === 'milkflint_vlan_dnssrv_vlan44',
    );
  const added = rules({ ...draft, dnsServers: '192.168.8.53, 192.168.44.5, 1.1.1.1' })[0];
  assert.ok(added?.op === 'add');
  assert.deepEqual(added.values['dest_ip'], ['192.168.8.53']);
  assert.equal(added.values['dest_port'], '53');
  // on its own network, on the internet, or without DHCP: no rule
  assert.deepEqual(rules({ ...draft, dnsServers: '192.168.44.5, 1.1.1.1' }), []);
  assert.deepEqual(rules({ ...draft, dnsServers: '192.168.8.53', dhcpEnabled: false }), []);
  // the rule goes with the server, and router access does not take it away
  const saved = parseVlanState({
    ...inputs,
    network: [
      ...inputs.network,
      section('interface', 'vlan44', { proto: 'static', device: 'br-vlan44', ipaddr: '192.168.44.1', netmask: '255.255.255.0' }),
    ],
    dhcp: [...inputs.dhcp, section('dhcp', 'vlan44', { interface: 'vlan44', dhcp_option: ['6,192.168.8.53'] })],
    firewall: [
      ...inputs.firewall,
      section('zone', 'zone_vlan44', { name: 'vlan44', network: ['vlan44'], input: 'REJECT', forward: 'REJECT' }),
      section('rule', 'milkflint_vlan_dnssrv_vlan44', {
        src: 'vlan44',
        dest: '*',
        dest_ip: ['192.168.8.53'],
        dest_port: '53',
        target: 'ACCEPT',
      }),
    ],
  });
  const net = saved.networks.find((n) => n.id === 'vlan44');
  assert.ok(net !== undefined);
  const edit = draftFromVlan(net, saved);
  assert.deepEqual(rules({ ...edit, blockRouterAdmin: false }, saved), []);
  assert.deepEqual(
    rules({ ...edit, dnsServers: '' }, saved).map((c) => c.op),
    ['delete'],
  );
});

test('the port of a second internet line can’t be put in a VLAN', () => {
  const inputs = baseInputs();
  inputs.network.push(section('interface', 'wanb', { proto: 'dhcp', device: 'lan3' }));
  const state = parseVlanState(inputs);
  assert.equal(state.ports.find((p) => p.device === 'lan3')?.isWan, true);
  assert.equal(state.ports.find((p) => p.device === 'lan4')?.isWan, false);
  assert.ok(validateVlanDraft({ ...newVlanDraft(state), untaggedPorts: ['lan3'] }, state).untaggedPorts !== undefined);
});
