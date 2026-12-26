import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flint4Devices } from './flint4-ports.ts';
import { type PortRoleResult, portRoleChanges, sqmFollowPort } from '../src/features/internet/model.ts';
import type { Change, Section } from '../src/lib/api/uci.ts';
import { section } from './uci-fixture.ts';

function changesOf(result: PortRoleResult): Change[] {
  if (!result.ok) throw new Error(result.error);
  return result.changes;
}

function network(): Section[] {
  return [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3', 'sfp'] }),
    section('interface', 'wan', { device: 'wan', proto: 'dhcp' }),
    section('interface', 'wan6', { device: '@wan', proto: 'dhcpv6' }),
  ];
}

test('LAN 3 becomes the internet port and the old WAN joins the bridge', () => {
  const changes = changesOf(portRoleChanges(network(), flint4Devices, 'lan3'));
  const bridge = changes.find((change) => change.op === 'set' && change.section === 'br_lan');
  const wan = changes.find((change) => change.op === 'set' && change.section === 'wan');
  assert.deepEqual(bridge?.op === 'set' ? bridge.values['ports'] : undefined, ['lan2', 'sfp', 'wan']);
  assert.deepEqual(wan?.op === 'set' ? wan.values : undefined, { device: 'lan3' });
  assert.equal(
    changes.some((change) => change.op === 'set' && change.section === 'wan6'),
    false,
  );
});

test('a provider VLAN moves onto the new port', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3'] }),
    section('device', 'wan_vlan', { type: '8021q', ifname: 'wan', vid: '100', name: 'wan.100' }),
    section('interface', 'wan', { device: 'wan.100', proto: 'dhcp' }),
    section('interface', 'wan6', { device: 'wan.100', proto: 'dhcpv6' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3'));
  const vlan = changes.find((change) => change.op === 'set' && change.section === 'wan_vlan');
  const wan6 = changes.find((change) => change.op === 'set' && change.section === 'wan6');
  const wan = changes.find((change) => change.op === 'set' && change.section === 'wan');
  assert.equal(vlan?.op === 'set' ? vlan.values['name'] : undefined, 'lan3.100');
  assert.equal(vlan?.op === 'set' ? vlan.values['ifname'] : undefined, 'lan3');
  assert.deepEqual(wan?.op === 'set' ? wan.values : undefined, { device: 'lan3.100' });
  assert.deepEqual(wan6?.op === 'set' ? wan6.values : undefined, { device: 'lan3.100' });
});

test('Smart Queue on the old internet port moves with it', () => {
  const queue = section('queue', 'wan', { interface: 'wan', enabled: '1' });
  const change = sqmFollowPort(network(), queue, 'lan3');
  assert.equal(change?.op === 'set' ? change.values['interface'] : undefined, 'lan3');
});

test('a PPPoE queue stays on the session when the internet port moves', () => {
  const queue = section('queue', 'wan', { interface: 'pppoe-wan', enabled: '1' });
  assert.equal(sqmFollowPort(network(), queue, 'lan3'), undefined);
});

test('a custom MAC and MTU follow the internet port', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3', 'sfp'] }),
    section('device', 'wan_dev', { name: 'wan', macaddr: '02:11:22:33:44:55', mtu: '1492' }),
    section('interface', 'wan', { device: 'wan', proto: 'dhcp' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3'));
  const next = changes.find((change) => change.op === 'add' && change.name === 'lan3_dev');
  const prev = changes.find((change) => change.op === 'unset' && change.section === 'wan_dev');
  assert.deepEqual(next?.op === 'add' ? next.values : undefined, {
    name: 'lan3',
    macaddr: '02:11:22:33:44:55',
    mtu: '1492',
  });
  assert.deepEqual(prev?.op === 'unset' ? prev.options : undefined, ['macaddr', 'mtu']);
});

test('the provider keeps seeing the same MAC when the internet port moves', () => {
  const changes = changesOf(portRoleChanges(network(), flint4Devices, 'lan3', '94:83:C4:00:11:22'));
  const next = changes.find((change) => change.op === 'add' && change.name === 'lan3_dev');
  const wan = changes.find((change) => change.op === 'set' && change.section === 'wan');
  assert.deepEqual(next?.op === 'add' ? next.values : undefined, { name: 'lan3', macaddr: '94:83:c4:00:11:22' });
  assert.equal(wan?.op === 'set' ? wan.values['macaddr'] : undefined, undefined);
});

test('a provider VLAN keeps the old port MAC on the VLAN device', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3'] }),
    section('device', 'wan_vlan', { type: '8021q', ifname: 'wan', vid: '100', name: 'wan.100' }),
    section('interface', 'wan', { device: 'wan.100', proto: 'dhcp' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3', '94:83:C4:00:11:22'));
  const vlan = changes.find((change) => change.op === 'set' && change.section === 'wan_vlan');
  assert.equal(vlan?.op === 'set' ? vlan.values['macaddr'] : undefined, '94:83:c4:00:11:22');
  assert.equal(vlan?.op === 'set' ? vlan.values['name'] : undefined, 'lan3.100');
});

test('a stored custom MAC is not replaced by the live port MAC', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3', 'sfp'] }),
    section('device', 'wan_dev', { name: 'wan', macaddr: '02:11:22:33:44:55' }),
    section('interface', 'wan', { device: 'wan', proto: 'dhcp' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3', '94:83:C4:00:11:22'));
  const next = changes.find((change) => change.op === 'add' && change.name === 'lan3_dev');
  assert.equal(next?.op === 'add' ? next.values['macaddr'] : undefined, '02:11:22:33:44:55');
});

test('port 02 can take the internet role back', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'wan', 'sfp'] }),
    section('interface', 'wan', { device: 'lan3', proto: 'dhcp' }),
    section('interface', 'wan6', { device: 'lan3', proto: 'dhcpv6' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'wan'));
  const bridge = changes.find((change) => change.op === 'set' && change.section === 'br_lan');
  const wan = changes.find((change) => change.op === 'set' && change.section === 'wan');
  const wan6 = changes.find((change) => change.op === 'set' && change.section === 'wan6');
  assert.deepEqual(bridge?.op === 'set' ? bridge.values['ports'] : undefined, ['lan2', 'sfp', 'lan3']);
  assert.deepEqual(wan?.op === 'set' ? wan.values : undefined, { device: 'wan' });
  assert.deepEqual(wan6?.op === 'set' ? wan6.values : undefined, { device: 'wan' });
});

test('a missing LAN bridge is refused', () => {
  const result = portRoleChanges([section('interface', 'wan', { device: 'wan' })], flint4Devices, 'sfp');
  assert.deepEqual(result, { ok: false, error: 'The LAN bridge is missing, so this port was left as it is.' });
});

test('a port that is not on this board is refused', () => {
  const result = portRoleChanges(network(), flint4Devices, 'lan1');
  assert.equal(result.ok, false);
});

test('base-port MTU moves even when a provider VLAN is active', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3'] }),
    section('device', 'wan_dev', { name: 'wan', mtu: '1508' }),
    section('device', 'wan_vlan', { type: '8021q', ifname: 'wan', vid: '100', name: 'wan.100' }),
    section('interface', 'wan', { device: 'wan.100', proto: 'pppoe' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3'));
  const next = changes.find((change) => change.op === 'add' && change.name === 'lan3_dev');
  const prev = changes.find((change) => change.op === 'unset' && change.section === 'wan_dev');
  assert.deepEqual(next?.op === 'add' ? next.values : undefined, { name: 'lan3', mtu: '1508' });
  assert.deepEqual(prev?.op === 'unset' ? prev.options : undefined, ['mtu']);
});

test('implicit VLAN creates a device override instead of writing legacy wan.macaddr', () => {
  const sections = [
    section('device', 'br_lan', { name: 'br-lan', type: 'bridge', ports: ['lan2', 'lan3'] }),
    section('interface', 'wan', { device: 'wan.100', proto: 'dhcp' }),
  ];
  const changes = changesOf(portRoleChanges(sections, flint4Devices, 'lan3', '94:83:C4:00:11:22'));
  const wan = changes.find((change) => change.op === 'set' && change.section === 'wan');
  const vlan = changes.find((change) => change.op === 'add' && change.name === 'wan_vlan');
  assert.equal(wan?.op === 'set' ? wan.values['macaddr'] : undefined, undefined);
  assert.deepEqual(vlan?.op === 'add' ? vlan.values : undefined, {
    type: '8021q',
    ifname: 'lan3',
    vid: '100',
    name: 'lan3.100',
    macaddr: '94:83:c4:00:11:22',
  });
});

test('a port that carries another connection, such as a second internet line, is left alone', () => {
  for (const device of ['lan3', 'lan3.7']) {
    const result = portRoleChanges(
      [...network(), section('interface', 'wanb', { device, proto: 'dhcp' })],
      flint4Devices,
      'lan3',
    );
    assert.ok(!result.ok && result.error.includes('wanb'), device);
  }
  assert.ok(
    portRoleChanges([...network(), section('interface', 'wanb', { device: 'lan2', proto: 'dhcp' })], flint4Devices, 'lan3').ok,
  );
});
