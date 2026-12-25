// Send Through a VPN: which way the packets of a device go, with a real WireGuard server on the internet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadClient } from '@/features/vpn-client/api';
import { type ClientForm, fromConf, removal, toChanges } from '@/features/vpn-client/model';
import { saveProfiles } from '@/features/vpn-client/profiles-api';
import { syncActiveProfile } from '@/features/vpn-client/profiles';
import { CLIENT } from '@/features/vpn-client/sections';
import { newKeys, parseConf, renewInterface } from '@/lib/api/wireguard';
import { type Device, MAC, startRouter, until } from './router.ts';

// What the web server on the internet sees.
const THROUGH_VPN = '10.64.0.2';
const DIRECTLY = '203.0.113.2';
// Each DNS server gives its own answer for every name. The router drops an answer from a reserved range.
const VPN_DNS = '11.0.0.1';
const NORMAL_DNS = '11.0.0.2';
// The router looks every 30 seconds if the server answers.
const NEXT_CHECK = 45;

const router = await startRouter();
const { sh, addressOf } = router;
const server = await newKeys();
const client = await newKeys();

sh(`cd /tmp && echo '${server.privateKey}' >server.key
  ip -n internet link add wg0 type wireguard
  ip netns exec internet wg set wg0 listen-port 51820 private-key server.key peer '${client.publicKey}' allowed-ips ${THROUGH_VPN}
  ip -n internet addr add 10.64.0.1/24 dev wg0
  ip -n internet link set wg0 up
  # The addresses in the VPN answer only in the tunnel.
  ip netns exec internet nft 'table inet vpn { chain in { type filter hook input priority 0; iifname eth0 ip daddr 10.64.0.0/24 drop; }; }'
  dns() { ip netns exec internet dnsmasq -C /dev/null -R -h -u root -z -a $1 -A /#/$2 -q -8 $3 -x $3.pid; }
  dns 10.64.0.1 ${VPN_DNS} /tmp/vpn-dns
  dns 203.0.113.1 ${NORMAL_DNS} /tmp/normal-dns
  uci add_list network.wan.dns=203.0.113.1 && uci commit network && ubus call network reload`);

const conf = parseConf(`[Interface]
PrivateKey = ${client.privateKey}
Address = ${THROUGH_VPN}/32
DNS = 10.64.0.1

[Peer]
PublicKey = ${server.publicKey}
AllowedIPs = 0.0.0.0/0
Endpoint = 203.0.113.1:51820`);
assert.ok(!('error' in conf));

/** Saves the page with these settings changed. */
async function save(edit: (form: ClientForm) => ClientForm): Promise<void> {
  const data = await loadClient();
  const form = edit(data.form);
  await saveProfiles(syncActiveProfile(data.profiles, form));
  await router.save(toChanges(form, data));
}

const goes = (device: Device, way: string, seconds?: number): Promise<void> =>
  until(`the internet sees ${device} as ${way}`, () => addressOf(device) === way, seconds);

const stopServer = (): string => sh('ip -n internet link set wg0 down');
const startServer = (): string => sh('ip -n internet link set wg0 up');
/** Stops the server, and starts the tunnel again: the VPN is dead at once then, and not after 3 minutes. */
async function loseServer(): Promise<void> {
  stopServer();
  sh('ifup wg_out');
  await until('the new tunnel is up, with no answer', () =>
    /\t0\n.*default dev wg_out/s.test(sh('wg show wg_out latest-handshakes; ip route show table 2100; true')),
  );
}
/** Waits until the router has looked again if the server answers. It sleeps between two looks. */
async function nextCheck(): Promise<void> {
  const service = `ubus call service list '{"name":"milkflint-vpn"}' | jsonfilter -e '@["milkflint-vpn"].instances.dead.pid'`;
  const sleeping = (): string => sh(`pgrep -P $(${service}) sleep || true`).trim();
  await until('the router sleeps', () => sleeping() !== '');
  const before = sleeping();
  await until('the router has looked again', () => !['', before].includes(sleeping()), NEXT_CHECK);
}

const asks = (device: Device, name: string, server: string): Promise<void> =>
  until(`${device} gets ${name} from ${server}`, () =>
    sh(`ip netns exec ${device} nslookup -type=a ${name} 192.168.1.1 || true`).includes(server),
  );

test('only the chosen device goes through the VPN', async () => {
  await goes('phone', DIRECTLY);
  await save((form) => ({ ...fromConf(form, conf), enabled: true, who: 'only', macs: [MAC.phone] }));
  // The page does this after a save with a new server. It also ignores that a new tunnel is not there yet.
  await renewInterface(CLIENT).catch(() => undefined);
  await goes('phone', THROUGH_VPN);
  assert.equal(addressOf('laptop'), DIRECTLY);
});

test('only the chosen device uses the DNS server of the VPN', async () => {
  await asks('phone', 'first.example', VPN_DNS);
  await asks('phone', 'phone.example', VPN_DNS);
  await asks('laptop', 'laptop.example', NORMAL_DNS);
  assert.doesNotMatch(sh('cat /tmp/normal-dns'), /phone\.example/);
});

test('with the kill switch, nothing of the device leaves when the VPN stops', async () => {
  sh(
    `nft 'table inet watch { chain leaves { type filter hook postrouting priority 0; oifname wan0 ip saddr 192.168.1.101 counter; }; }'`,
  );
  stopServer();
  assert.equal(addressOf('phone'), undefined);
  await loseServer();
  await nextCheck();
  assert.equal(addressOf('phone'), undefined);
  sh('ifdown wg_out');
  assert.equal(addressOf('phone'), undefined);
  assert.match(sh('nft list table inet watch'), /counter packets 0 /);
  assert.equal(addressOf('laptop'), DIRECTLY);
  startServer();
  sh('ifup wg_out');
  await goes('phone', THROUGH_VPN);
});

test('without the kill switch, the device stays in a VPN that works', async () => {
  await save((form) => ({ ...form, killSwitch: false }));
  await goes('phone', THROUGH_VPN);
  await nextCheck();
  assert.equal(addressOf('phone'), THROUGH_VPN);
});

test('without the kill switch, the device goes directly until the server is back', async () => {
  await loseServer();
  await goes('phone', DIRECTLY, NEXT_CHECK);
  startServer();
  await goes('phone', THROUGH_VPN, NEXT_CHECK);
});

test('with the VPN off, the device goes directly', async () => {
  await save((form) => ({ ...form, enabled: false }));
  await goes('phone', DIRECTLY);
  await asks('phone', 'off.example', NORMAL_DNS);
});

test('with the VPN removed, the device goes directly', async () => {
  await save((form) => ({ ...form, enabled: true, killSwitch: true }));
  await goes('phone', THROUGH_VPN);
  await router.save(removal(await loadClient()));
  await goes('phone', DIRECTLY);
  await asks('phone', 'removed.example', NORMAL_DNS);
});
