// The firewall: what the internet can open on the router and on a device at home, after a person saves
// a port forward or a rule on the Firewall page.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { loadFirewall } from '@/features/firewall/api';
import { deleteChange } from '@/features/firewall/forms';
import { editSection, enabledChange, moveTo, type Policy, type Redirect, type Rule } from '@/features/firewall/model';
import { formOf as ruleForm, valuesOf } from '@/features/firewall/rule-form';
import { formOf as forwardForm, forwardChanges } from '@/features/port-forwards/forward-form';
import { startRouter, until } from './router.ts';

const PHONE = '192.168.1.101';
const ROUTER = '192.168.1.1';
const PUBLIC = '203.0.113.2';

const router = await startRouter();
const factory = (await loadFirewall()).cfg.order.length;

// A web server on the phone and one on the router, each with its name as the page. The router's own
// pages are on port 80. The provider knows the way to the home network, so only the firewall is between.
router.sh(`
  for name in phone router; do mkdir -p /tmp/$name; echo $name >/tmp/$name/index.html; done
  ip netns exec phone uhttpd -h /tmp/phone -p 80 -p 81
  uhttpd -h /tmp/router -p 8080 -p 8081
  ip -n internet route add 192.168.1.0/24 via ${PUBLIC}
`);

/** Which web server answers: 'phone' or 'router'. */
const opens = (from: 'internet' | 'laptop', address: string): string =>
  router.sh(`ip netns exec ${from} uclient-fetch -q -T 2 -O - http://${address}/ 2>/dev/null || true`).trim();

/** The port forward with this port, as the page reads it now. */
async function forward(port: string): Promise<Redirect> {
  const found = (await loadFirewall()).cfg.redirects.find((r) => r.srcDport === port);
  assert.ok(found, `the page shows the forward of port ${port}`);
  return found;
}

/** The rule with this name, as the page reads it now. */
async function rule(name: string): Promise<Rule> {
  const found = (await loadFirewall()).cfg.rules.find((r) => r.name === name);
  assert.ok(found, `the page shows the rule ${name}`);
  return found;
}

/** Saves a new rule. A new form is from the internet to the router. */
async function addRule(name: string, target: Policy, port: string): Promise<void> {
  const conds = { dest_port: { include: [port], exclude: [], excluding: false } };
  const form = { ...ruleForm(undefined, undefined, undefined), name, target, conds };
  await router.save(editSection('rule', undefined, valuesOf(form, undefined)));
}

beforeEach(async () => {
  // What a person adds comes after the settings of a new router.
  const added = (await loadFirewall()).cfg.order.slice(factory);
  if (added.length > 0) await router.save(added.flatMap(deleteChange));
  assert.equal(opens('laptop', `${PHONE}:80`), 'phone');
  assert.equal(opens('laptop', `${PHONE}:81`), 'phone');
  assert.equal(opens('laptop', `${ROUTER}:8080`), 'router');
  assert.equal(opens('laptop', `${ROUTER}:8081`), 'router');
});

test('a new router: the internet opens nothing on the router or on a device', () => {
  assert.ok(router.online('phone'));
  for (const address of [`${PUBLIC}:80`, `${PUBLIC}:8080`, `${ROUTER}:8080`, `${PHONE}:80`]) {
    assert.equal(opens('internet', address), '', address);
  }
});

test('a port forward opens one port of the phone, until it is off or deleted', async () => {
  const data = await loadFirewall();
  const form = { ...forwardForm(undefined, data), name: 'Web server', extPort: '8080', ip: PHONE, intPort: '80' };
  await router.save(forwardChanges(form, undefined, data));
  assert.equal(opens('internet', `${PUBLIC}:8080`), 'phone');
  assert.equal(opens('internet', `${PUBLIC}:8081`), '', 'another port');
  assert.equal(opens('internet', `${PHONE}:81`), '', 'another port of the phone');

  await router.save([enabledChange((await forward('8080')).section, false)]);
  assert.equal(opens('internet', `${PUBLIC}:8080`), '', 'off');

  await router.save([enabledChange((await forward('8080')).section, true)]);
  assert.equal(opens('internet', `${PUBLIC}:8080`), 'phone', 'on again');

  await router.save(deleteChange((await forward('8080')).section));
  assert.equal(opens('internet', `${PUBLIC}:8080`), '', 'deleted');
});

test('a rule opens one port of the router, until it is deleted', async () => {
  await addRule('Allow', 'ACCEPT', '8080');
  assert.equal(opens('internet', `${PUBLIC}:8080`), 'router');
  assert.equal(opens('internet', `${PUBLIC}:8081`), '', 'another port');

  await router.save(deleteChange((await rule('Allow')).section));
  assert.equal(opens('internet', `${PUBLIC}:8080`), '', 'deleted');
});

test('the first rule that fits wins, also after a person moves it', async () => {
  await addRule('Block', 'DROP', '8080');
  await addRule('Allow', 'ACCEPT', '8080');
  assert.equal(opens('internet', `${PUBLIC}:8080`), '', 'the block is first');

  /** Moves the block to the place of the allow, as a drag does. */
  const moveBlock = async (): Promise<void> => {
    const { order } = (await loadFirewall()).cfg;
    await router.save([moveTo(order, (await rule('Block')).section, (await rule('Allow')).section)]);
  };
  await moveBlock();
  assert.equal(opens('internet', `${PUBLIC}:8080`), 'router', 'the allow is first');
  await moveBlock();
  assert.equal(opens('internet', `${PUBLIC}:8080`), '', 'the block is first again');
});

test('the iPerf3 server of Network Diagnostics answers at home only, until it is off', async () => {
  // A stand-in for the program: a web server on the port of iPerf3.
  router.sh(`printf '#!/bin/sh\\nexec uhttpd -f -h /tmp/router -p 5201\\n' >/usr/bin/iperf3 && chmod +x /usr/bin/iperf3`);
  const turn = (enabled: boolean): string =>
    router.sh(`ubus call milkflint.diagnostics iperf_set '{"enabled":${String(enabled)}}'`);
  assert.match(turn(true), /"running": true/);
  await until('it answers at home', () => opens('laptop', `${ROUTER}:5201`) === 'router');
  assert.equal(opens('internet', `${PUBLIC}:5201`), '');
  assert.match(turn(false), /"running": false/);
  await until('it is off', () => opens('laptop', `${ROUTER}:5201`) === '');
});
