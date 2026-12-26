// All devices: a device with an address set on itself is in the list while its cable is in, also when it
// only talks to other devices at home and never to the router.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadClients } from '@/features/clients/api';
import { MAC, startRouter, until } from './router.ts';

const router = await startRouter();
const listed = async (): Promise<string[]> => (await loadClients()).data.devices.filter((d) => d.online).map((d) => d.mac);

test('two devices that only talk to each other are both online', async () => {
  // the router forgets their addresses, and they never ask it for anything
  router.sh('ip neigh flush all; ip netns exec phone ping -c 1 -W 2 192.168.1.102 >/dev/null');
  assert.equal(router.sh('ip -4 neigh show dev br-lan').includes(MAC.phone), false, 'the router has no address of it');
  const { devices } = (await loadClients()).data;
  const phone = devices.find((d) => d.mac === MAC.phone);
  assert.ok(phone, 'it is in the list');
  assert.equal(phone.online, true);
  assert.equal(phone.network, 'lan');
  assert.ok((await listed()).includes(MAC.laptop));
});

test('its address is there once it has talked to the router', async () => {
  assert.ok(router.online('phone'));
  const phone = (await loadClients()).data.devices.find((d) => d.mac === MAC.phone);
  assert.equal(phone?.ip, '192.168.1.101');
});

test('the cable out: it is not online any more', async () => {
  router.sh('ip netns exec phone ip link set eth0 down; ip neigh flush all');
  await until(
    'the port has forgotten it',
    () => !router.sh('ls /sys/class/net/br-lan/brif; bridge fdb show 2>/dev/null || true').includes(MAC.phone),
  );
  assert.equal((await listed()).includes(MAC.phone), false);
});
