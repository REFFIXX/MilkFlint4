// Home's traffic totals: the WAN's counters on a VLAN WAN with hardware flow
// offload (read on the port under the VLAN), and Wi-Fi traffic from the
// stations' own counters, which include traffic that hardware offload (WED)
// moves without the access points' interface counters seeing it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wifiTraffic } from '@/features/dashboard/model';
import { wanPortDevice } from '@/features/dashboard/ports';

test('WAN counters: a VLAN WAN is read on its parent port, other devices on themselves', () => {
  const devices = {
    'lan2.300': { type: '8021q', parent: 'lan2' },
    wan_vlan: { type: '8021q', parent: 'eth1' },
    'eth1.911': {},
    lan2: { type: 'dsa' },
    eth1: { type: 'Network device' },
    'br-lan': { type: 'bridge', parent: 'not-used' },
  };
  assert.equal(wanPortDevice('lan2.300', devices), 'lan2');
  assert.equal(wanPortDevice('wan_vlan', devices), 'eth1');
  assert.equal(wanPortDevice('eth1.911', devices), 'eth1');
  assert.equal(wanPortDevice('eth1', devices), 'eth1');
  assert.equal(wanPortDevice('pppoe-wan', devices), 'pppoe-wan');
  assert.equal(wanPortDevice('br-lan', devices), 'br-lan');
  assert.equal(wanPortDevice('not-listed', devices), 'not-listed');
  assert.equal(wanPortDevice(undefined, devices), undefined);
});

test('Wi-Fi traffic: the stations’ rates summed each way', () => {
  assert.deepEqual(
    wifiTraffic([
      { down: 600e6, up: 20e6 },
      { down: 40e6, up: 5e6 },
    ]),
    { down: 640e6, up: 25e6 },
  );
});

test('Wi-Fi traffic: a station without counters adds nothing', () => {
  assert.deepEqual(
    wifiTraffic([
      { down: 10e6, up: 1e6 },
      { down: undefined, up: undefined },
    ]),
    { down: 10e6, up: 1e6 },
  );
  assert.deepEqual(wifiTraffic([{ down: 10e6, up: undefined }]), { down: 10e6, up: undefined });
  assert.deepEqual(wifiTraffic([{ down: undefined, up: undefined }]), { down: undefined, up: undefined });
  assert.deepEqual(wifiTraffic([]), { down: undefined, up: undefined });
});

test('Wi-Fi traffic: a defined zero stays zero, and each direction is summed on its own', () => {
  assert.deepEqual(wifiTraffic([{ down: 0, up: 0 }]), { down: 0, up: 0 });
  assert.deepEqual(
    wifiTraffic([
      { down: 0, up: undefined },
      { down: 1e6, up: 2e6 },
    ]),
    { down: 1e6, up: 2e6 },
  );
  assert.deepEqual(
    wifiTraffic([
      { down: undefined, up: 3e6 },
      { down: 1e6, up: undefined },
    ]),
    { down: 1e6, up: 3e6 },
  );
});
