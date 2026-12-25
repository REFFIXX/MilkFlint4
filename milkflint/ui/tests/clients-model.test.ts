// The All devices page's editor: a name is one thing, a reserved address another.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Device } from '../src/features/clients/api.ts';
import {
  canClear,
  connectionText,
  deviceCounts,
  deviceLabel,
  deviceName,
  editChanges,
  isCleared,
  matches,
  nameError,
  reservedIp,
  reserveError,
  UNNAMED_DEVICE,
} from '../src/features/clients/model.ts';
import { applied, section } from './uci-fixture.ts';

const MAC = 'aa:bb:cc:dd:ee:ff';
const IP = '192.168.1.50';

test('naming a device twice never reserves its address', () => {
  // first save: a name and no reservation
  let dhcp = applied({ dhcp: [] }, editChanges(undefined, MAC, 'tv', false, IP));
  const first = dhcp['dhcp']?.[0];
  assert.ok(first !== undefined);
  assert.equal(first['name'], 'tv');
  assert.equal(reservedIp(first), undefined);
  // the dialog opens again with the switch off, as what the section says
  dhcp = applied(dhcp, editChanges(first['.name'], MAC, 'living-room-tv', reservedIp(first) !== undefined, IP));
  const second = dhcp['dhcp']?.[0];
  assert.equal(second?.['name'], 'living-room-tv');
  assert.equal(reservedIp(second), undefined);
});

test('ticked, the address is reserved; unticked, the name stays', () => {
  const named = section('host', 'h1', { mac: MAC, name: 'tv', dns: '1' });
  let dhcp = applied({ dhcp: [named] }, editChanges('h1', MAC, 'tv', true, IP));
  assert.equal(reservedIp(dhcp['dhcp']?.[0]), IP);
  dhcp = applied(dhcp, editChanges('h1', MAC, 'tv', false, IP));
  assert.equal(reservedIp(dhcp['dhcp']?.[0]), undefined);
  assert.equal(dhcp['dhcp']?.[0]?.['name'], 'tv');
});

test('no name and no reservation: the section goes, or none is made', () => {
  assert.deepEqual(editChanges('h1', MAC, '', false, IP), [{ op: 'delete', config: 'dhcp', section: 'h1' }]);
  assert.deepEqual(editChanges(undefined, MAC, '', false, IP), []);
});

// ---- the All devices page's answer, search and checks ----

const device = (over: Partial<Device>): Device => ({
  mac: 'aa:bb:cc:dd:ee:01',
  name: undefined,
  ip: undefined,
  wifi: undefined,
  network: undefined,
  online: false,
  leaseExpires: undefined,
  reservation: undefined,
  firstSeen: undefined,
  down: undefined,
  up: undefined,
  ...over,
});
const wifi = (band: string | undefined, ssid = 'home', node?: string): Device['wifi'] => ({
  band,
  ssid,
  signal: -50,
  snr: 40,
  rate: 1e8,
  connected: 60,
  txBytes: undefined,
  rxBytes: undefined,
  node,
});

test('the answer counts online devices, on Wi-Fi by band (lowest first) and wired', () => {
  const counts = deviceCounts([
    device({ online: true, wifi: wifi('5 GHz') }),
    device({ online: true, wifi: wifi('2.4 GHz') }),
    device({ online: true, wifi: wifi('5 GHz') }),
    device({ online: true }),
    device({ online: false }),
  ]);
  assert.deepEqual(counts, {
    known: 5,
    online: 4,
    wifi: 3,
    wired: 1,
    bands: [
      { band: '2.4 GHz', count: 1 },
      { band: '5 GHz', count: 2 },
    ],
  });
  assert.deepEqual(deviceCounts([]), { known: 0, online: 0, wifi: 0, wired: 0, bands: [] });
});

test('how a device is connected, in words, including its LAN and mesh node', () => {
  assert.equal(connectionText(device({ online: true, wifi: wifi('5 GHz', 'home') })), '5 GHz · home');
  assert.equal(connectionText(device({ online: true, wifi: wifi(undefined, '') })), 'Wi-Fi');
  assert.equal(connectionText(device({ online: true })), 'Wired');
  assert.equal(connectionText(device({})), 'Offline');
  assert.equal(connectionText(device({ online: true, network: 'lan' })), 'Wired · LAN');
  assert.equal(connectionText(device({ online: true, network: 'guest' })), 'Wired · Guest');
  assert.equal(connectionText(device({ online: true, network: 'guest2' })), 'Wired · Guest 2');
  assert.equal(connectionText(device({ online: true, network: 'guest2' }), { guest2: 'Smart home' }), 'Wired · Smart home');
  assert.equal(connectionText(device({ online: false, network: 'iot' })), 'Offline · iot');
  assert.equal(connectionText(device({ online: true, network: 'vlan44' })), 'Wired · VLAN 44');
  assert.equal(
    connectionText(device({ online: true, network: 'vlan44' }), { vlan44: 'Homelab Network' }),
    'Wired · Homelab Network',
  );
  assert.equal(
    connectionText(device({ online: true, network: 'lan', wifi: wifi('5 GHz', 'home', '10.232.85.2') })),
    '5 GHz · home · LAN · 10.232.85.2',
  );
});

test('search matches the name, address, MAC, Wi-Fi network, LAN or mesh node, in any case', () => {
  const d = device({
    name: 'Pixel-8',
    ip: '192.168.1.110',
    network: 'guest',
    wifi: wifi('5 GHz', 'Home', '10.232.85.2'),
  });
  assert.ok(matches(d, ''));
  assert.ok(matches(d, 'pixel'));
  assert.ok(matches(d, '1.110'));
  assert.ok(matches(d, 'EE:01'));
  assert.ok(matches(d, 'home'));
  assert.ok(matches(d, 'guest'));
  assert.ok(matches(d, 'Guest'));
  assert.ok(matches(d, '10.232.85.2'));
  assert.ok(!matches(d, 'tv'));
});

test('a name and a reserved address are checked before saving', () => {
  assert.equal(nameError(''), undefined);
  assert.equal(nameError('living-room-tv'), undefined);
  assert.ok(nameError('living room') !== undefined);
  const data = {
    devices: [device({ mac: 'aa:bb:cc:dd:ee:02', name: 'nas', reservation: section('host', 'cfg01', { ip: '192.168.1.20' }) })],
    routerIp: '192.168.1.1',
    prefix: 24,
  };
  assert.equal(reserveError('192.168.1.50', 'aa:bb:cc:dd:ee:01', data), undefined);
  assert.match(reserveError('10.0.0.5', 'aa:bb:cc:dd:ee:01', data) ?? '', /in your network/);
  assert.match(reserveError('192.168.1.1', 'aa:bb:cc:dd:ee:01', data) ?? '', /router’s own/);
  assert.match(reserveError('192.168.1.20', 'aa:bb:cc:dd:ee:01', data) ?? '', /reserved for nas/);
  // its own reservation isn't taken by someone else
  assert.equal(reserveError('192.168.1.20', 'aa:bb:cc:dd:ee:02', data), undefined);

  // multi-subnet (LAN + Guest + custom VLAN) reservations are validated across all local subnets
  const multiData = {
    ...data,
    subnets: [
      { name: 'lan', address: '192.168.1.1', mask: 24 },
      { name: 'guest', address: '192.168.9.1', mask: 24 },
      { name: 'vlan44', address: '192.168.44.1', mask: 24 },
    ],
  };
  assert.equal(reserveError('192.168.44.25', 'aa:bb:cc:dd:ee:01', multiData), undefined);
  assert.equal(reserveError('192.168.9.50', 'aa:bb:cc:dd:ee:01', multiData), undefined);
  assert.match(reserveError('192.168.44.1', 'aa:bb:cc:dd:ee:01', multiData) ?? '', /router’s own/);
  assert.match(reserveError('10.20.30.40', 'aa:bb:cc:dd:ee:01', multiData) ?? '', /local networks/);
});

test('a device has one name on every page: yours, else the one it sent, else the router’s hint', () => {
  assert.equal(deviceName('nas', 'diskstation', 'ds.lan'), 'nas');
  assert.equal(deviceName(undefined, 'diskstation', 'ds.lan'), 'diskstation');
  assert.equal(deviceName(undefined, undefined, 'ds.lan'), 'ds', 'the hint’s first label');
  assert.equal(deviceName(undefined, '', ''), undefined, 'an empty name is none');
  assert.equal(deviceName(undefined, undefined, undefined), undefined);
  // without a name it's called the same everywhere, never by its bare address
  assert.equal(UNNAMED_DEVICE, 'Unnamed device');
  assert.equal(deviceLabel(undefined), 'Unnamed device');
  assert.equal(deviceLabel('nas'), 'nas');
});

test('only an offline device that you did not name or reserve can be cleared, until it connects again', () => {
  const named = section('host', 'h1', { mac: MAC, name: 'tv' });
  assert.equal(canClear({ online: false, reservation: undefined }), true);
  assert.equal(canClear({ online: true, reservation: undefined }), false);
  assert.equal(canClear({ online: false, reservation: named }), false);
  assert.equal(isCleared({ online: false, reservation: undefined }, true), true);
  assert.equal(isCleared({ online: true, reservation: undefined }, true), false);
  assert.equal(isCleared({ online: false, reservation: undefined }, undefined), false);
});
