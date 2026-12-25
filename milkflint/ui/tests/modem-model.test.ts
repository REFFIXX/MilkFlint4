import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModemDevice } from '../src/features/modem/api.ts';
import {
  draftFor,
  isBackup,
  type ModemConfigs,
  type ModemDraft,
  modemChanges,
  removeModemChanges,
  savedModem,
  uplinkOf,
  usedBy,
  validateModem,
} from '../src/features/modem/model.ts';
import type { Section } from '../src/lib/api/uci.ts';
import { applied, section } from './uci-fixture.ts';

const phone: ModemDevice = {
  netdev: 'usb0',
  proto: 'dhcp',
  control: '',
  maker: 'Google',
  product: 'Pixel 9',
  usb_id: '18d1:4eeb',
};
const qmi: ModemDevice = {
  netdev: 'wwan0',
  proto: 'qmi',
  control: '/dev/cdc-wdm0',
  maker: 'Quectel',
  product: 'EG25-G',
  usb_id: '2c7c:0125',
};
const mbim: ModemDevice = { ...qmi, proto: 'mbim' };

// the config mwan3 2.12.5 ships with, IPv4 and IPv6
const stockMwan3 = (): Section[] => [
  section('globals', 'globals', { mmx_mask: '0x3F00' }),
  section('interface', 'wan', { enabled: '1', track_ip: ['1.0.0.1', '1.1.1.1'], family: 'ipv4', reliability: '2' }),
  section('interface', 'wan6', { enabled: '0', track_ip: ['2606:4700:4700::1001'], family: 'ipv6', reliability: '2' }),
  section('interface', 'wanb', { enabled: '0', track_ip: ['1.0.0.1'], family: 'ipv4', reliability: '1' }),
  section('member', 'wan_m1_w3', { interface: 'wan', metric: '1', weight: '3' }),
  section('member', 'wanb_m1_w3', { interface: 'wanb', metric: '1', weight: '3' }),
  section('member', 'wan6_m1_w3', { interface: 'wan6', metric: '1', weight: '3' }),
  section('policy', 'wan_only', { use_member: ['wan_m1_w3', 'wan6_m1_w3'] }),
  section('policy', 'balanced', { use_member: ['wan_m1_w3', 'wanb_m1_w3', 'wan6_m1_w3'] }),
  section('rule', 'https', { sticky: '1', dest_port: '443', proto: 'tcp', use_policy: 'balanced' }),
  section('rule', 'default_rule_v4', { dest_ip: '0.0.0.0/0', use_policy: 'balanced', family: 'ipv4' }),
  section('rule', 'default_rule_v6', { dest_ip: '::/0', use_policy: 'balanced', family: 'ipv6' }),
];

/** `sections` with options of one of them changed. */
const edit = (sections: readonly Section[], name: string, values: Record<string, string | string[]>): Section[] =>
  applied({ c: sections }, [{ op: 'set', config: 'c', section: name, values }])['c'] ?? [];

const configs = (mwan3: Section[] = stockMwan3(), network: Section[] = []): ModemConfigs => ({
  network: [
    section('interface', 'loopback', { proto: 'static', device: 'lo' }),
    section('interface', 'lan', { proto: 'static', device: 'br-lan' }),
    section('interface', 'wan', { proto: 'dhcp', device: 'wan' }),
    ...network,
  ],
  firewall: [
    section('zone', 'zone_lan', { name: 'lan', network: ['lan'] }),
    section('zone', 'zone_wan', { name: 'wan', network: ['wan', 'wan6'], masq: '1' }),
  ],
  mwan3,
});

function after(c: ModemConfigs, d: ModemDraft): ModemConfigs {
  const result = modemChanges(c, d);
  assert.ok(result.ok, result.ok ? '' : result.error);
  const next = applied({ ...c }, result.changes);
  return { network: next['network'] ?? [], firewall: next['firewall'] ?? [], mwan3: next['mwan3'] ?? [] };
}

const get = (sections: readonly Section[], name: string): Section | undefined => sections.find((s) => s['.name'] === name);

/** The interfaces of a policy's enabled IPv4 members, first choice first. */
function order(mwan3: readonly Section[], policy: string): string[] {
  const members = get(mwan3, policy)?.['use_member'];
  return (Array.isArray(members) ? members : [])
    .map((m) => get(mwan3, m))
    .filter((m) => m !== undefined)
    .filter((m) => {
      const i = get(mwan3, String(m['interface']));
      return i?.['enabled'] === '1' && i['family'] !== 'ipv6';
    })
    .sort((a, b) => Number(a['metric']) - Number(b['metric']))
    .map((m) => String(m['interface']));
}

test('a phone becomes a wan-zone interface, last in the policy of ordinary traffic', () => {
  const next = after(configs(), draftFor(phone));
  assert.deepEqual(get(next.network, 'modem'), section('interface', 'modem', { proto: 'dhcp', device: 'usb0', metric: '20' }));
  assert.deepEqual(get(next.firewall, 'zone_wan')?.['network'], ['wan', 'wan6', 'modem']);
  assert.deepEqual(get(next.firewall, 'zone_lan')?.['network'], ['lan']);
  assert.deepEqual(order(next.mwan3, 'balanced'), ['wan', 'modem']);
  // a policy that is meant for the main connection only keeps to it
  assert.deepEqual(order(next.mwan3, 'wan_only'), ['wan']);
  assert.equal(isBackup(next.mwan3), true);
});

test('the policy change is sent, and the config that was read stays as it was', () => {
  const c = configs();
  const result = modemChanges(c, draftFor(phone));
  assert.ok(result.ok);
  assert.deepEqual(
    result.changes.find((x) => x.op === 'set' && x.section === 'balanced'),
    {
      op: 'set',
      config: 'mwan3',
      section: 'balanced',
      values: { use_member: ['wan_m1_w3', 'wanb_m1_w3', 'wan6_m1_w3', 'modem_backup'] },
    },
  );
  assert.deepEqual(c, configs());
});

test('the WAN sections are not touched', () => {
  const before = configs();
  const next = after(before, draftFor(phone));
  assert.deepEqual(get(next.network, 'wan'), get(before.network, 'wan'));
  assert.deepEqual(get(next.mwan3, 'wan'), get(before.mwan3, 'wan'));
});

test('Multi-WAN follows the child interface that has the address of a QMI or MBIM modem', () => {
  assert.equal(uplinkOf('dhcp'), 'modem');
  for (const d of [qmi, mbim]) {
    const next = after(configs(), { ...draftFor(d), apn: 'internet' });
    assert.equal(get(next.network, 'modem')?.['device'], '/dev/cdc-wdm0');
    assert.deepEqual(order(next.mwan3, 'balanced'), ['wan', 'modem_4']);
    assert.equal(get(next.mwan3, 'modem'), undefined);
  }
});

test('MBIM roaming is off unless asked for, and QMI never writes it', () => {
  const values = (d: ModemDraft): Section | undefined => get(after(configs(), d).network, 'modem');
  assert.equal(values({ ...draftFor(mbim), apn: 'x' })?.['allow_roaming'], undefined);
  assert.equal(values({ ...draftFor(mbim), apn: 'x', roaming: true })?.['allow_roaming'], '1');
  assert.equal(values({ ...draftFor(qmi), apn: 'x', roaming: true })?.['allow_roaming'], undefined);
  assert.equal(values({ ...draftFor(mbim), apn: 'x' })?.['pdptype'], 'ipv4');
  assert.equal(values({ ...draftFor(qmi), apn: 'x' })?.['pdptype'], 'ip');
});

test('saving again changes nothing but the edited options, and adds no second member', () => {
  const first = after(configs(), { ...draftFor(qmi), apn: 'internet', pin: '1234', auth: 'pap', username: 'u', password: 'p' });
  const saved = savedModem(first);
  assert.ok(saved !== undefined);
  assert.deepEqual(saved, { ...draftFor(qmi), apn: 'internet', pin: '1234', auth: 'pap', username: 'u', password: 'p' });
  const second = after(first, { ...saved, pin: '', auth: 'none' });
  assert.deepEqual(
    get(second.network, 'modem'),
    section('interface', 'modem', { proto: 'qmi', device: '/dev/cdc-wdm0', metric: '20', apn: 'internet', pdptype: 'ip' }),
  );
  assert.deepEqual(second.mwan3, first.mwan3);
  assert.deepEqual(second.firewall, first.firewall);
});

test('another kind of modem moves the Multi-WAN sections to the new interface', () => {
  const first = after(configs(), { ...draftFor(qmi), apn: 'internet' });
  const next = after(first, draftFor(phone, savedModem(first)));
  assert.deepEqual(get(next.network, 'modem'), section('interface', 'modem', { proto: 'dhcp', device: 'usb0', metric: '20' }));
  assert.equal(get(next.mwan3, 'modem_4'), undefined);
  assert.deepEqual(order(next.mwan3, 'balanced'), ['wan', 'modem']);
});

test('without failover nothing is written to mwan3, and turning it off takes the modem out', () => {
  const plain = modemChanges(configs(), { ...draftFor(phone), failover: false });
  assert.ok(plain.ok);
  assert.equal(
    plain.changes.some((c) => c.config === 'mwan3'),
    false,
  );
  const on = after(configs(), draftFor(phone));
  const off = after(on, { ...draftFor(phone), failover: false });
  assert.deepEqual(off.mwan3, stockMwan3());
  assert.ok(get(off.network, 'modem') !== undefined);
});

test('removing puts every config back as it was', () => {
  for (const d of [phone, qmi]) {
    const before = configs();
    const on = after(before, { ...draftFor(d), apn: 'internet' });
    assert.deepEqual(applied({ ...on }, removeModemChanges(on)), before);
  }
});

test('removing deletes a policy that had only the modem, and its rules, so nothing is blocked', () => {
  const on = after(configs(), draftFor(phone));
  const own = [
    ...on.mwan3,
    section('policy', 'modem_only', { use_member: ['modem_backup'] }),
    section('rule', 'camera', { src_ip: '192.168.1.9', use_policy: 'modem_only' }),
  ];
  const next = applied({ ...on, mwan3: own }, removeModemChanges({ ...on, mwan3: own }));
  assert.equal(get(next['mwan3'] ?? [], 'modem_only'), undefined);
  assert.equal(get(next['mwan3'] ?? [], 'camera'), undefined);
});

test('an empty Multi-WAN config gets a tracked WAN, a policy, and a rule', () => {
  const next = after(configs([]), draftFor(phone));
  assert.equal(get(next.mwan3, 'wan')?.['enabled'], '1');
  assert.deepEqual(order(next.mwan3, 'wan_modem'), ['wan', 'modem']);
  assert.equal(get(next.mwan3, 'default_rule_v4')?.['use_policy'], 'wan_modem');
});

test('a WAN that Multi-WAN left out or never tested cannot make the modem the first choice', () => {
  const off = edit(stockMwan3(), 'wan', { enabled: '0' });
  assert.deepEqual(order(after(configs(off), draftFor(phone)).mwan3, 'balanced'), ['wan', 'modem']);

  const untested = stockMwan3().map((s) => (s['.name'] === 'wan' ? section('interface', 'wan', { enabled: '1' }) : s));
  assert.ok(Array.isArray(get(after(configs(untested), draftFor(phone)).mwan3, 'wan')?.['track_ip']));

  const without = edit(stockMwan3(), 'balanced', { use_member: ['wanb_m1_w3'] });
  assert.deepEqual(order(after(configs(without), draftFor(phone)).mwan3, 'balanced'), ['wan', 'modem']);
});

test('the modem comes after every member of a longer chain', () => {
  const chain = edit(edit(stockMwan3(), 'wanb', { enabled: '1' }), 'wanb_m1_w3', { metric: '5' });
  assert.deepEqual(order(after(configs(chain), draftFor(phone)).mwan3, 'balanced'), ['wan', 'wanb', 'modem']);
});

test('refusals: a blocking rule, a full metric range, a foreign modem interface, no wan zone', () => {
  const blocked = edit(stockMwan3(), 'default_rule_v4', { use_policy: 'unreachable' });
  assert.equal(modemChanges(configs(blocked), draftFor(phone)).ok, false);
  const full = edit(stockMwan3(), 'wan_m1_w3', { metric: '256' });
  assert.equal(modemChanges(configs(full), draftFor(phone)).ok, false);
  const foreign = configs(stockMwan3(), [section('interface', 'modem', { proto: 'static' })]);
  assert.equal(modemChanges(foreign, draftFor(phone)).ok, false);
  assert.equal(modemChanges({ ...configs(), firewall: [] }, draftFor(phone)).ok, false);
});

test('the metric stays above every other connection', () => {
  const c = configs(stockMwan3(), [section('interface', 'wanb', { proto: 'dhcp', metric: '30' })]);
  assert.equal(get(after(c, draftFor(phone)).network, 'modem')?.['metric'], '40');
});

test('validateModem: APN and PIN for a dialled modem, nothing for a phone', () => {
  assert.deepEqual(validateModem(draftFor(phone)), {});
  assert.ok(validateModem(draftFor(qmi)).apn !== undefined);
  const d = { ...draftFor(qmi), apn: 'internet.telekom' };
  assert.deepEqual(validateModem(d), {});
  assert.ok(validateModem({ ...d, pin: '12' }).pin !== undefined);
  assert.ok(validateModem({ ...d, auth: 'pap' }).username !== undefined);
  // the APN goes into a uqmi command line
  assert.ok(validateModem({ ...d, apn: 'a b; reboot' }).apn !== undefined);
  assert.ok(validateModem(draftFor({ ...qmi, control: '' })).device !== undefined);
});

test('usedBy finds an interface someone made by hand, by either device', () => {
  const byHand = [section('interface', 'wwan', { proto: 'qmi', device: '/dev/cdc-wdm0' })];
  assert.equal(usedBy(byHand, qmi), 'wwan');
  assert.equal(usedBy(byHand, phone), undefined);
  assert.equal(usedBy([section('interface', 'modem', { device: 'usb0' })], phone), undefined);
});
