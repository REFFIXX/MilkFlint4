// The VLANs page: a port of its own, a trunk to a switch or access point, and back again. What a
// device behind the port gets and reaches after a person saves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadVlans } from '@/features/vlans/api';
import {
  deleteVlanChanges,
  draftFromVlan,
  newVlanDraft,
  saveVlanChanges,
  validateVlanDraft,
  type VlanDraft,
  type VlanState,
} from '@/features/vlans/model';
import { type Device, startRouter, until } from './router.ts';

const router = await startRouter();
// what OpenWrt writes at the first start of a router with these ports
router.sh(`
  echo '{"model":{"id":"test","name":"Test"},"network":{"lan":{"ports":["lan1","lan2"],"protocol":"static"},"wan":{"device":"wan0","protocol":"dhcp"}}}' >/etc/board.json
  for name in laptop router; do mkdir -p /tmp/$name; echo $name >/tmp/$name/index.html; done
  ip netns exec laptop uhttpd -h /tmp/laptop -p 80
  uhttpd -h /tmp/router -p 8080
  printf '#!/bin/sh\\n[ "$1" = bound ] && { ip addr flush dev $interface; ip addr add $ip/$mask dev $interface; ip route replace default via $router; }\\nexit 0\\n' >/tmp/lease
  chmod +x /tmp/lease
`);

/** The device asks for an address on this interface; undefined when nobody answers. */
function lease(device: Device, on = 'eth0'): string | undefined {
  router.sh(
    `ip -n ${device} addr flush dev ${on}; ip netns exec ${device} udhcpc -i ${on} -n -q -t 3 -T 1 -s /tmp/lease >/dev/null 2>&1 || true`,
  );
  return /inet ([\d.]+)/.exec(router.sh(`ip -n ${device} -4 addr show dev ${on}`))?.[1];
}

const opens = (from: Device, address: string): string =>
  router.sh(`ip netns exec ${from} uclient-fetch -q -T 2 -O - http://${address}/ 2>/dev/null || true`).trim();

async function saveNew(vid: string, change: Partial<VlanDraft>): Promise<void> {
  const state = await loadVlans();
  const draft = { ...newVlanDraft(state), vid, id: `vlan${vid}`, label: `Test ${vid}`, ipaddr: `192.168.${vid}.1`, ...change };
  assert.deepEqual(validateVlanDraft(draft, state), {});
  await router.save(saveVlanChanges(draft, state));
}

const network = (state: VlanState, id: string): VlanState['networks'][number] => {
  const found = state.networks.find((n) => n.id === id);
  assert.ok(found, `the page shows ${id}`);
  return found;
};

test('the page finds the ports of the router, and the internet port is not for a VLAN', async () => {
  const { ports } = await loadVlans();
  assert.deepEqual(
    ports.map((p) => [p.device, p.label, p.isWan]),
    [
      ['wan0', 'WAN 0', true],
      ['lan1', 'LAN 1', false],
      ['lan2', 'LAN 2', false],
    ],
  );
  assert.ok(router.online('phone'));
  assert.equal(opens('phone', '192.168.1.102'), 'laptop');
});

test('a port in a VLAN: its device gets an address there, the internet, and nothing of the home', async () => {
  await saveNew('10', { untaggedPorts: ['lan1'] });
  await until('the phone has an address in the VLAN', () => lease('phone')?.startsWith('192.168.10.') === true);
  assert.ok(router.online('phone'), 'the internet');
  assert.equal(opens('phone', '192.168.1.102'), '', 'the laptop at home');
  assert.equal(opens('phone', '192.168.10.1:8080'), '', 'the router');
  assert.ok(router.online('laptop'), 'the home still works');
  assert.equal(opens('laptop', '192.168.1.1:8080'), 'router');
});

test('a trunk: the port stays in the home network and carries the VLAN with a tag', async () => {
  await saveNew('20', { taggedPorts: ['lan2'] });
  router.sh('ip -n laptop link add link eth0 name eth0.20 type vlan id 20 && ip -n laptop link set eth0.20 up');
  await until('the laptop has an address in VLAN 20', () => lease('laptop', 'eth0.20')?.startsWith('192.168.20.') === true);
  assert.ok(router.online('laptop'), 'the internet through the tag');
  assert.equal(opens('laptop', '192.168.20.1:8080'), '', 'the router through the tag');
  // without the tag it is at home
  router.sh('ip -n laptop link del eth0.20');
  await until('the laptop has an address at home', () => lease('laptop')?.startsWith('192.168.1.') === true);
  assert.ok(router.online('laptop'));
});

test('without internet and with the home open, as the switches say', async () => {
  const laptop = lease('laptop') ?? '';
  assert.equal(opens('phone', laptop), '');
  const state = await loadVlans();
  const draft = { ...draftFromVlan(network(state, 'vlan10'), state), internetAccess: false, isolateFromLans: false };
  await router.save(saveVlanChanges(draft, state));
  await until('the phone reaches the laptop', () => opens('phone', laptop) === 'laptop');
  assert.equal(router.online('phone'), false);
});

test('all of it is there after a power cut', async () => {
  await router.restart();
  const state = await loadVlans();
  assert.deepEqual(network(state, 'vlan10').untaggedPorts, ['lan1']);
  assert.deepEqual(network(state, 'vlan20').taggedPorts, ['lan2']);
  router.sh(
    'mkdir -p /tmp/laptop; printf \'#!/bin/sh\\n[ "$1" = bound ] && { ip addr flush dev $interface; ip addr add $ip/$mask dev $interface; ip route replace default via $router; }\\nexit 0\\n\' >/tmp/lease; chmod +x /tmp/lease',
  );
  await until('the phone has an address in the VLAN again', () => lease('phone')?.startsWith('192.168.10.') === true);
});

test('deleted: the port and its device are back in the home network', async () => {
  for (const id of ['vlan10', 'vlan20']) {
    const state = await loadVlans();
    await router.save(deleteVlanChanges(network(state, id), state));
  }
  await until('the phone has an address at home', () => lease('phone')?.startsWith('192.168.1.') === true);
  assert.ok(router.online('phone'));
  const state = await loadVlans();
  assert.deepEqual(
    state.networks.map((n) => n.id),
    ['lan'],
  );
  assert.deepEqual([...network(state, 'lan').untaggedPorts].sort(), ['lan1', 'lan2']);
  assert.equal(router.sh('uci show network; uci show firewall; uci show dhcp').includes('vlan'), false, 'nothing is left behind');
});
