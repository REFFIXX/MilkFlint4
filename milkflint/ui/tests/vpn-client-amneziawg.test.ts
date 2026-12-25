// AmneziaWG in Send Through a VPN: a provider's .conf with its fields is read
// in, checked, kept in a saved profile, and written as network's protocol
// "amneziawg"; plain WireGuard stays as it was, and gets no field of it.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { z } from 'zod';
import { disguiseError, disguiseLines, disguiseOf } from '../src/lib/api/amneziawg.ts';
import { parseConf, type WgConf } from '../src/lib/api/wireguard.ts';
import {
  blankForm,
  type ClientData,
  type ClientForm,
  fromConf,
  toChanges,
  validate,
  wanted,
} from '../src/features/vpn-client/model.ts';
import { applyProfile, profileFromForm } from '../src/features/vpn-client/profiles.ts';
import { loadProfiles, saveProfiles } from '../src/features/vpn-client/profiles-api.ts';
import { ipToInt } from '../src/lib/api/network.ts';
import { applied, presentOf } from './uci-fixture.ts';

const KEY = `${'a'.repeat(42)}A=`;
const OTHER = `${'b'.repeat(42)}E=`;
const I1 = `<b 0x${'c0ff'.repeat(600)}><r 16><t>`;

const conf = (fields: readonly string[], keepalive = '25'): string =>
  [
    '[Interface]',
    `PrivateKey = ${KEY}`,
    'Address = 10.8.1.2/32',
    'DNS = 10.8.1.1',
    ...fields,
    '',
    '[Peer]',
    `PublicKey = ${OTHER}`,
    'Endpoint = nl.example.com:51820',
    'AllowedIPs = 0.0.0.0/0, ::/0',
    `PersistentKeepalive = ${keepalive}`,
  ].join('\n');

const FIELDS = [
  'Jc = 4',
  'jmin = 40',
  'JMAX = 70',
  'S1 = 86',
  'S2 = 99',
  'S3 = 60',
  'S4 = 60',
  'H1 = 100-200',
  'H2 = 1106457265',
  'H3 = 249455488',
  'H4 = 1209847463',
  `I1 = ${I1}`,
  'I2 = ',
  `HeaderProtectionKey = ${OTHER}`,
];

const read = (text: string): WgConf => {
  const c = parseConf(text);
  assert.ok(!('error' in c), 'error' in c ? c.error : '');
  return c;
};
const wrong = (...fields: string[]): string | undefined => {
  const c = parseConf(conf(fields));
  return 'error' in c ? c.error : undefined;
};

const data = (f: ClientForm, over: Partial<ClientData> = {}): ClientData => ({
  installed: true,
  amneziawg: true,
  exists: false,
  form: f,
  peerSection: 'wg_out_server',
  present: { network: [], firewall: [], sqm: [], milkflint: [] },
  presentDhcp: [],
  wanZone: 'wan',
  lanZone: 'lan',
  lan: { ip: ipToInt('192.168.1.1') ?? 0, prefix: 24 },
  guestZones: [],
  devices: [],
  sqm: false,
  wanRates: undefined,
  taken: [],
  ...over,
});
const imported = (text: string): ClientForm => ({
  ...fromConf(blankForm({ wanRates: undefined, sqm: false }), read(text)),
  enabled: true,
});
const iface = (f: ClientForm): Record<string, unknown> => {
  const s = presentOf(wanted(f, data(f)))['network']?.find((x) => x['.name'] === 'wg_out');
  assert.ok(s !== undefined);
  return s;
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a config with AmneziaWG’s fields is read in, whatever their case; an empty one is left out', () => {
  const f = imported(conf(FIELDS, '25-35'));
  assert.deepEqual(f.disguise, {
    awg_jc: '4',
    awg_jmin: '40',
    awg_jmax: '70',
    awg_s1: '86',
    awg_s2: '99',
    awg_s3: '60',
    awg_s4: '60',
    awg_h1: '100-200',
    awg_h2: '1106457265',
    awg_h3: '249455488',
    awg_h4: '1209847463',
    awg_i1: I1,
    awg_header_protection_key: OTHER,
  });
  assert.equal(f.keepalive, '25');
  assert.deepEqual(validate(f, data(f)), {});
});

test('it becomes the protocol "amneziawg", with the peer section it reads, and reads back the same', () => {
  const f = imported(conf(FIELDS));
  const s = iface(f);
  assert.equal(s['proto'], 'amneziawg');
  assert.equal(s['awg_jc'], '4');
  assert.deepEqual(disguiseOf(s as never), f.disguise);
  const w = wanted(f, data(f));
  assert.equal(w.find((x) => x.name === 'wg_out_awg_server')?.type, 'amneziawg_wg_out');
  assert.ok(!w.some((x) => x.type === 'wireguard_wg_out'));
});

const servers = (sections: readonly { '.type': string }[] | undefined): string[] =>
  (sections ?? []).map((s) => s['.type']).filter((t) => t.endsWith('_wg_out'));

test('plain WireGuard has no field of it, and a change to it takes them all away', () => {
  const plain = imported(conf([]));
  assert.deepEqual(plain.disguise, {});
  assert.equal(iface(plain)['proto'], 'wireguard');
  assert.ok(!Object.keys(iface(plain)).some((k) => k.startsWith('awg_')));

  const awg = imported(conf(FIELDS));
  const present = { firewall: [], sqm: [], milkflint: [], network: [], ...presentOf(wanted(awg, data(awg))) };
  const after = applied(present, toChanges(plain, data(awg, { exists: true, present })));
  const s = after['network']?.find((x) => x['.name'] === 'wg_out');
  assert.equal(s?.['proto'], 'wireguard');
  assert.ok(!Object.keys(s).some((k) => k.startsWith('awg_')));
  assert.deepEqual(servers(after['network']), ['wireguard_wg_out']);

  // and the other way
  const was = { firewall: [], sqm: [], milkflint: [], network: [], ...presentOf(wanted(plain, data(plain))) };
  const now = applied(was, toChanges(awg, data(plain, { exists: true, present: was })));
  assert.deepEqual(servers(now['network']), ['amneziawg_wg_out']);
});

test('values the kernel would refuse are said before anything is saved', () => {
  assert.match(wrong('Jc = many') ?? '', /Its Jc /);
  assert.match(wrong('S1 = 70000') ?? '', /S1 is too large/);
  assert.match(wrong('H1 = 9-5') ?? '', /H1/);
  assert.match(wrong('H1 = 4294967296') ?? '', /H1/);
  assert.match(wrong('H1 = 5', 'H2 = 5') ?? '', /overlap/);
  // left out, H2 is 2
  assert.match(wrong('H1 = 1-2') ?? '', /overlap/);
  assert.match(wrong('I1 = `reboot`') ?? '', /I1/);
  assert.match(wrong('HeaderProtectionKey = short') ?? '', /HeaderProtectionKey/);
  assert.match(wrong('Jmin = 80', 'Jmax = 70') ?? '', /Jmin/);
  assert.match(wrong('S1 = 20', `HeaderProtectionKey = ${OTHER}`) ?? '', /12 or more/);
  assert.match(wrong('RandomTrailers = maybe') ?? '', /RandomTrailers/);
  assert.equal(wrong('RandomTrailers = on', 'RekeyAfterTime = 100-120'), undefined);
  assert.equal(disguiseError({}), undefined);
});

test('firmware without AmneziaWG can’t turn such a tunnel on, but can turn it off', () => {
  const f = imported(conf(FIELDS));
  assert.match(validate(f, data(f, { amneziawg: false }))['disguise'] ?? '', /doesn’t have/);
  const off = { ...f, enabled: false };
  assert.equal(validate(off, data(off, { amneziawg: false }))['disguise'], undefined);
});

test('the page shows long values cut short, and the header key not at all', () => {
  const lines = disguiseLines(imported(conf(FIELDS)).disguise);
  assert.ok(!JSON.stringify(lines).includes(OTHER));
  assert.ok(lines.every((l) => l.value.length <= 28));
  assert.equal(lines[0]?.name, 'Jc');
});

test('a saved profile keeps them, to the router and back; one from before has none', async () => {
  const f = imported(conf(FIELDS));
  let stored: unknown;
  globalThis.fetch = (_input, init) => {
    const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : 'null');
    const replies = (Array.isArray(body) ? body : [body]).map((item) => {
      const { id, params } = z
        .object({ id: z.number(), params: z.tuple([z.string(), z.string(), z.string(), z.record(z.string(), z.unknown())]) })
        .parse(item);
      if (params[2] === 'set_profiles') stored = params[3];
      return { jsonrpc: '2.0', id, result: [0, stored] };
    });
    return Promise.resolve(Response.json(Array.isArray(body) ? replies : replies[0]));
  };
  await saveProfiles({ active: 'a', profiles: [profileFromForm(f, 'Netherlands', 'a')] });
  const back = await loadProfiles();
  const [kept] = back.profiles;
  assert.ok(kept !== undefined);
  assert.deepEqual(kept.disguise, f.disguise);
  assert.deepEqual(applyProfile(blankForm({ wanRates: undefined, sqm: false }), kept).disguise, f.disguise);

  const old = z.object({ profiles: z.array(z.record(z.string(), z.unknown())) }).parse(stored);
  for (const p of old.profiles) Reflect.deleteProperty(p, 'disguise');
  stored = { active: 'a', profiles: old.profiles };
  assert.deepEqual((await loadProfiles()).profiles[0]?.disguise, {});
});
