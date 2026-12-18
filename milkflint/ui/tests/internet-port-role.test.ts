import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type PortRoleResult, portRoleChanges } from '../src/features/internet/model.ts';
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
  const changes = changesOf(portRoleChanges(network(), 'lan3'));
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
  const changes = changesOf(portRoleChanges(sections, 'lan3'));
  const vlan = changes.find((change) => change.op === 'set' && change.section === 'wan_vlan');
  const wan6 = changes.find((change) => change.op === 'set' && change.section === 'wan6');
  assert.equal(vlan?.op === 'set' ? vlan.values['name'] : undefined, 'lan3.100');
  assert.equal(vlan?.op === 'set' ? vlan.values['ifname'] : undefined, 'lan3');
  assert.deepEqual(wan6?.op === 'set' ? wan6.values : undefined, { device: 'lan3.100' });
});

test('a missing LAN bridge is refused', () => {
  const result = portRoleChanges([section('interface', 'wan', { device: 'wan' })], 'sfp');
  assert.deepEqual(result, { ok: false, error: 'The LAN bridge is missing, so this port was left as it is.' });
});

test('a port that is not on this board is refused', () => {
  const result = portRoleChanges(network(), 'lan1');
  assert.equal(result.ok, false);
});
