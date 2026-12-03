import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deviceDraftFromRow,
  deviceToChanges,
  interfaceDraftFromRow,
  interfaceToChanges,
  mergeDevices,
  mergeInterfaces,
  newDeviceDraft,
  newInterfaceDraft,
  validateDevice,
  validateInterface,
} from '../src/features/network-devices/model.ts';
import { section } from './uci-fixture.ts';

test('mergeDevices combines UCI devices with live devices and omits lo', () => {
  const sections = [section('device', 'br_lan_dev', { type: 'bridge', name: 'br-lan', ports: ['lan2', 'lan3'] })];
  const live = {
    lo: { up: true, macaddr: '00:00:00:00:00:00' },
    'br-lan': { up: true, macaddr: '94:83:c4:11:22:33', mtu: 1500, statistics: { rx_bytes: 100, tx_bytes: 200 } },
    wan: { up: true, macaddr: '94:83:c4:11:22:34', mtu: 1500, speed: '2500F', statistics: { rx_bytes: 50, tx_bytes: 60 } },
  };
  const rows = mergeDevices(sections, live);
  assert.deepEqual(
    rows.map((r) => r.name),
    ['br-lan', 'wan'],
  );
  const wan = rows.find((r) => r.name === 'wan');
  assert.ok(wan !== undefined);
  assert.equal(wan.uciSection, undefined);
  assert.equal(wan.liveMac, '94:83:c4:11:22:34');

  const draft = deviceDraftFromRow(wan);
  draft.macaddr = '02-11-22-33-44-55';
  draft.mtu = '1492';
  assert.deepEqual(validateDevice(draft, new Set(['br-lan', 'wan'])), {});
  assert.deepEqual(deviceToChanges(draft, undefined), [
    {
      op: 'add',
      config: 'network',
      type: 'device',
      values: { name: 'wan', macaddr: '02:11:22:33:44:55', mtu: '1492' },
    },
  ]);
});

test('validateDevice rejects invalid MAC, multicast MAC, or out-of-range MTU', () => {
  const d = newDeviceDraft();
  d.name = 'wan.100';
  d.macaddr = '01:00:5e:00:00:01';
  d.mtu = '100';
  const err = validateDevice(d, new Set());
  assert.ok(err.macaddr !== undefined);
  assert.ok(err.mtu !== undefined);
});

test('mergeInterfaces & interfaceToChanges validate and update interface properties cleanly', () => {
  const sections = [
    section('interface', 'loopback', { device: 'lo', proto: 'static', ipaddr: '127.0.0.1' }),
    section('interface', 'iot', { proto: 'static', device: 'br-lan.10', ipaddr: '10.10.0.1', netmask: '255.255.255.0' }),
  ];
  const rows = mergeInterfaces(sections, []);
  const iot = rows.find((r) => r.name === 'iot');
  assert.ok(iot !== undefined);
  assert.equal(iot.protected, false);
  const draft = interfaceDraftFromRow(iot);
  draft.mtu = '1450';
  const ch = interfaceToChanges(draft, sections[1]);
  const setChange = ch.find((c) => c.op === 'set');
  assert.ok(setChange !== undefined);
  assert.equal(setChange.section, 'iot');

  const fresh = newInterfaceDraft();
  fresh.name = 'invalid name!';
  assert.ok(validateInterface(fresh, new Set()).name !== undefined);
});
