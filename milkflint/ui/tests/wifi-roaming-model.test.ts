import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  listApIfaces,
  otherAccessPoints,
  ownNames,
  readForm,
  type RoamingForm,
  smoothState,
  STEERING,
  toChanges,
  unusual,
  validateMobilityDomain,
  validateSelection,
  withSmooth,
} from '../src/features/wifi-roaming/model.ts';
import { section } from './uci-fixture.ts';

const form: RoamingForm = {
  applyAll: true,
  selected: ['wifinet0', 'wifinet1'],
  ieee80211r: true,
  mobilityDomain: '4f57',
  ftOverDs: true,
  ieee80211k: true,
  bssTransition: true,
  usteer: false,
};

const wireless = [
  section('wifi-iface', 'wifinet0', { mode: 'ap', ssid: 'A', device: 'radio0', nasid: '4f57' }),
  section('wifi-iface', 'wifinet1', { mode: 'ap', ssid: 'B', device: 'radio1', nasid: '4f57' }),
];

test('802.11r does not write a shared nasid; clears mobility-domain nasid leftovers', () => {
  const changes = toChanges(form, wireless, []);
  const sets = changes.filter((c) => c.op === 'set' && c.config === 'wireless');
  for (const c of sets) {
    if (c.op === 'set') assert.equal(c.values['nasid'], undefined);
    if (c.op === 'set') assert.equal(c.values['mobility_domain'], '4f57');
  }
  const unsets = changes.filter((c) => c.op === 'unset' && c.config === 'wireless');
  assert.equal(unsets.length, 2);
  for (const c of unsets) {
    assert.ok(c.op === 'unset' && c.options.includes('nasid'));
  }
});

test('persists apply-all in milkflint.roaming', () => {
  const changes = toChanges(form, wireless, []);
  const meta = changes.find((c) => c.config === 'milkflint' && (c.op === 'add' || c.op === 'set'));
  assert.ok(meta);
  assert.ok(meta.op === 'add' || meta.op === 'set');
  assert.equal(meta.values['apply_all'], '1');
});

test('selected SSIDs persist when apply-all is off', () => {
  const partial: RoamingForm = { ...form, applyAll: false, selected: ['wifinet1'] };
  const changes = toChanges(partial, wireless, []);
  const meta = changes.find((c) => c.config === 'milkflint' && c.op === 'add');
  assert.ok(meta);
  assert.equal(meta.op, 'add');
  assert.equal(meta.values['apply_all'], '0');
  assert.deepEqual(meta.values['iface'], ['wifinet1']);
  const sets = changes.filter((c) => c.op === 'set' && c.config === 'wireless');
  assert.equal(sets.length, 1);
  assert.ok(sets[0]?.op === 'set' && sets[0].section === 'wifinet1');
});

test('readForm restores apply-all and selected ifaces', () => {
  const milkflint = [section('roaming', 'roaming', { apply_all: '0', iface: ['wifinet1'] })];
  const got = readForm(wireless, [], milkflint);
  assert.equal(got.applyAll, false);
  assert.deepEqual(got.selected, ['wifinet1']);
});

test('readForm keeps an intentionally empty iface list empty', () => {
  const milkflint = [section('roaming', 'roaming', { apply_all: '0' })];
  const got = readForm(wireless, [], milkflint);
  assert.equal(got.applyAll, false);
  assert.deepEqual(got.selected, []);
  assert.match(validateSelection(got) ?? '', /Select at least one/);
});

test('readForm samples FT flags from the selected iface, not the first AP', () => {
  const mixed = [
    section('wifi-iface', 'wifinet0', { mode: 'ap', ssid: 'A', device: 'radio0' }),
    section('wifi-iface', 'wifinet1', {
      mode: 'ap',
      ssid: 'B',
      device: 'radio1',
      ieee80211r: '1',
      mobility_domain: 'abcd',
      ieee80211k: '1',
      bss_transition: '1',
    }),
  ];
  const milkflint = [section('roaming', 'roaming', { apply_all: '0', iface: ['wifinet1'] })];
  const got = readForm(mixed, [], milkflint);
  assert.equal(got.ieee80211r, true);
  assert.equal(got.mobilityDomain, 'abcd');
  assert.equal(got.ieee80211k, true);
  assert.equal(got.bssTransition, true);
});

test('narrowing selection turns FT off on deselected ifaces that had roaming', () => {
  const on = [
    section('wifi-iface', 'wifinet0', {
      mode: 'ap',
      ssid: 'A',
      device: 'radio0',
      ieee80211r: '1',
      ieee80211k: '1',
      bss_transition: '1',
    }),
    section('wifi-iface', 'wifinet1', {
      mode: 'ap',
      ssid: 'B',
      device: 'radio1',
      ieee80211r: '1',
      ieee80211k: '1',
      bss_transition: '1',
    }),
  ];
  const partial: RoamingForm = { ...form, applyAll: false, selected: ['wifinet1'] };
  const changes = toChanges(partial, on, []);
  const off = changes.find((c) => c.op === 'set' && c.config === 'wireless' && c.section === 'wifinet0');
  assert.ok(off);
  assert.equal(off.op, 'set');
  assert.equal(off.values['ieee80211r'], '0');
  assert.equal(off.values['ieee80211k'], '0');
  assert.equal(off.values['bss_transition'], '0');
});

test('guest filter uses network=guest, not a name substring', () => {
  const withGuest = [
    ...wireless,
    section('wifi-iface', 'wifinet_guest', { mode: 'ap', ssid: 'Guests', device: 'radio0', network: 'guest' }),
    section('wifi-iface', 'wifinet_party', { mode: 'ap', ssid: 'party-guest-room', device: 'radio0', network: 'lan' }),
  ];
  const names = listApIfaces(withGuest).map((a) => a.name);
  assert.deepEqual(names, ['wifinet0', 'wifinet1', 'wifinet_party']);
});

test('readForm and toChanges use upstream usteer enabled option and migrate legacy disabled', () => {
  const off = [section('usteer', '@usteer[0]', { enabled: '0' })];
  assert.equal(readForm(wireless, off).usteer, false);

  const on = [section('usteer', '@usteer[0]', { enabled: '1' })];
  assert.equal(readForm(wireless, on).usteer, true);

  // Legacy MilkFlint wrote disabled='1' on named usteer.usteer alongside @usteer[0].
  const legacy = [section('usteer', 'usteer', { disabled: '1' })];
  assert.equal(readForm(wireless, legacy).usteer, false);
  const migrated = toChanges({ ...form, usteer: true }, wireless, legacy);
  const setUsteer = migrated.find((c) => c.op === 'set' && c.config === 'usteer' && c.section === 'usteer');
  if (setUsteer?.op !== 'set') assert.fail('expected set usteer');
  assert.equal(setUsteer.values['enabled'], '1');
  const unsetDisabled = migrated.find((c) => c.op === 'unset' && c.config === 'usteer' && c.section === 'usteer');
  if (unsetDisabled?.op !== 'unset') assert.fail('expected unset disabled');
  assert.ok(unsetDisabled.options.includes('disabled'));

  // Turning on usteer with no existing section adds a section with enabled='1'.
  const fresh = toChanges({ ...form, usteer: true }, wireless, []);
  const added = fresh.find((c) => c.op === 'add' && c.config === 'usteer');
  if (added?.op !== 'add') assert.fail('expected add usteer');
  assert.equal(added.values['enabled'], '1');
});

test('one switch turns every part on with OpenWrt’s own roaming ID, and off again', () => {
  // what a router has that never used roaming, with the ID this page once filled in
  const plain = [section('wifi-iface', 'wifinet0', { mode: 'ap', ssid: 'A', device: 'radio0', mobility_domain: '4f57' })];
  const off = readForm(plain, [section('usteer', '@usteer[0]', { enabled: '0' })]);
  assert.equal(smoothState(off), 'off');
  const on = withSmooth(off, true);
  assert.equal(smoothState(on), 'on');
  assert.equal(on.mobilityDomain, '');
  assert.equal(unusual(on), undefined);
  assert.equal(validateMobilityDomain(''), undefined);
  assert.notEqual(validateMobilityDomain('12'), undefined);
  const changes = toChanges(on, plain, []);
  const set = changes.find((c) => c.op === 'set' && c.config === 'wireless');
  assert.ok(set?.op === 'set');
  assert.deepEqual(set.values, { ieee80211r: '1', ieee80211k: '1', bss_transition: '1', ft_over_ds: '0' });
  const unset = changes.find((c) => c.op === 'unset' && c.config === 'wireless');
  assert.ok(unset?.op === 'unset');
  assert.deepEqual(unset.options, ['mobility_domain']);
  assert.equal(smoothState(withSmooth(on, false)), 'off');
});

test('a roaming ID in use stays, and the page says so', () => {
  const inUse = [
    section('wifi-iface', 'wifinet0', { mode: 'ap', ssid: 'A', device: 'radio0', ieee80211r: '1', mobility_domain: '4f57' }),
  ];
  const got = readForm(inUse, []);
  assert.equal(got.mobilityDomain, '4f57');
  assert.equal(smoothState(got), 'custom');
  assert.match(unusual(got) ?? '', /802\.11k off.*roaming ID 4f57/);
  assert.equal(withSmooth(got, true).mobilityDomain, '4f57');
});

test('turning it on with no network chosen means every network', () => {
  const none = readForm(wireless, [], [section('roaming', 'roaming', { apply_all: '0' })]);
  assert.equal(withSmooth(none, true).applyAll, true);
  assert.equal(withSmooth(none, false).applyAll, false);
  assert.equal(withSmooth({ ...none, selected: ['wifinet1'] }, true).applyAll, false);
});

test('access points with one of this router’s names come first', () => {
  const got = otherAccessPoints(
    [
      { node: '192.168.1.3#hostapd.phy0-ap0', bssid: 'aa', ssid: 'Garage', freq: 2412 },
      { node: '192.168.1.2#hostapd.phy1-ap0', bssid: 'bb', ssid: 'A', freq: 5180 },
    ],
    ownNames(wireless),
  );
  assert.deepEqual(
    got.map((o) => [o.host, o.ssid, o.sameName]),
    [
      ['192.168.1.2', 'A', true],
      ['192.168.1.3', 'Garage', false],
    ],
  );
});

test('steering moves a device with a weak signal, and never with a deadline', () => {
  const set = (values: Record<string, string>, usteer = true) => {
    const c = toChanges({ ...form, usteer }, wireless, [section('usteer', '@usteer[0]', values)]).find(
      (x) => x.config === 'usteer',
    );
    return c?.op === 'set' ? c.values : undefined;
  };
  assert.deepEqual(set({ enabled: '0' }), { enabled: '1', ...STEERING });
  assert.equal(STEERING['aggressiveness'], '1');
  // somebody's own values stay
  assert.deepEqual(set({ enabled: '1', roam_scan_snr: '-80', aggressiveness: '3' }), {
    enabled: '1',
    signal_diff_threshold: '10',
    roam_scan_timeout: '60000',
  });
  assert.deepEqual(set({ enabled: '1' }, false), { enabled: '0' });
});

test('an upgrade writes the same steering values as the page', () => {
  const script = readFileSync(
    new URL('../../../package/milkflint/milkflint-ui/files/features/wifi-roaming/uci-defaults', import.meta.url),
    'utf8',
  );
  for (const [option, value] of Object.entries(STEERING)) assert.ok(script.includes(`${option}=${value}`), option);
});
