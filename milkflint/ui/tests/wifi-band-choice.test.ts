// A radio that can run on more than one band: what it may be set to, what changes with the band, what
// is saved, and what the warning beside Save says (features/wifi/band-choice.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Section } from '@/lib/api/uci';
import { bandsOf, holds, moveBack, moveToBand, optionsOn } from '@/features/wifi/band-choice';
import { wirelessForms } from '@/features/wifi/load';
import { impactLines, networkChanged, networkChanges, networkImpacts, type RadioOptions } from '@/features/wifi/model';

const section = (type: string, name: string, values: Record<string, unknown>): Section =>
  ({ '.type': type, '.name': name, '.anonymous': false, ...values }) as Section;

const radio0 = section('wifi-device', 'radio0', {
  path: 'pci/a',
  band: '5g',
  channel: '44',
  htmode: 'HE160',
  txpower: '20',
  country: 'GB',
});
const radio1 = section('wifi-device', 'radio1', { path: 'pci/a+1', band: '2g', channel: '1', htmode: 'HE20' });
const home = section('wifi-iface', 'default_radio0', {
  device: 'radio0',
  mode: 'ap',
  ssid: 'home',
  encryption: 'psk2',
  key: 'correct horse',
});
const both = [
  { band: '2g', generation: 4, width: 40 },
  { band: '5g', generation: 6, width: 160 },
];
const router = {
  radios: [
    { phy: 'phy0', path: 'pci/a', radio: null, bands: both },
    { phy: 'phy1', path: 'pci/a+1', radio: null, bands: both.slice(0, 1) },
  ],
};
const ch = (channel: number, mhz: number): RadioOptions['channels'][number] => ({ channel, mhz, restricted: false });
const options: RadioOptions = {
  channels: [ch(36, 5180)],
  txpowers: [],
  htmodes: ['HT20', 'HT40', 'VHT80', 'VHT160', 'HE20', 'HE40', 'HE80', 'HE160'],
  dfs: [],
  cacMs: {},
  spr: undefined,
  twtLimits: false,
  muru: undefined,
  choice: { bands: both, channels: [ch(1, 2412), ch(36, 5180)], held: undefined, not6g: undefined },
};
const form = (() => {
  const f = wirelessForms([radio0, home], []).forms[0];
  assert.ok(f);
  return f;
})();

test('each radio has the bands of its own chip, found by its place in the router', () => {
  assert.deepEqual(
    bandsOf(radio0, router, undefined).map((b) => b.band),
    ['2g', '5g'],
  );
  assert.deepEqual(
    bandsOf(radio1, router, 'phy0').map((b) => b.band),
    ['2g'],
  );
  assert.deepEqual(bandsOf(radio0, undefined, 'phy0'), []);
});

test('a Flint 4: three radios on one chip, each with one band, so nothing to choose', () => {
  const chip = {
    radios: ['2g', '5g', '6g'].map((band, radio) => ({
      phy: 'phy0',
      path: 'soc/wifi',
      radio,
      bands: [{ band, generation: 7, width: 160 }],
    })),
  };
  const at = (radio?: string): string[] =>
    bandsOf(section('wifi-device', 'radio1', { path: 'soc/wifi', ...(radio !== undefined && { radio }) }), chip, 'phy0').map(
      (b) => b.band,
    );
  assert.deepEqual(at('1'), ['5g']);
  assert.deepEqual(at(), [], 'without a number it is not sure which');
});

test('to 2.4 GHz: the usual channel and width there, no mode it lacks there, the same name and password', () => {
  const moved = moveToBand(form, '2g', options);
  assert.deepEqual(
    [moved.band, moved.channel, moved.modePrefix, moved.width, moved.txpower, moved.ssid, moved.key, moved.encryption],
    ['2g', 'auto', 'HT', '20', '', 'home', 'correct horse', 'psk2'],
  );
  assert.deepEqual(
    optionsOn(options, '2g')?.channels.map((c) => c.channel),
    [1],
  );
  const changes = networkChanges(moved, form);
  assert.deepEqual(changes[0], {
    op: 'set',
    config: 'wireless',
    section: 'radio0',
    values: { disabled: '0', band: '2g', channel: 'auto', htmode: 'HT20' },
  });
  assert.ok(changes.some((c) => c.op === 'unset' && c.options.includes('txpower')));
  // an ordinary save never writes the band
  assert.equal(JSON.stringify(networkChanges({ ...form, ssid: 'new' }, form)).includes('"band"'), false);
});

test('and back: as it was, with a new name kept, and nothing to save without one', () => {
  const back = moveBack(moveToBand(form, '2g', options), form);
  assert.equal(networkChanged(back, form), false);
  assert.equal(moveBack({ ...moveToBand(form, '2g', options), ssid: 'new' }, form).ssid, 'new');
});

test('6 GHz takes WPA3 only, and its open network does not open up on another band', () => {
  assert.equal(moveToBand(form, '6g', options).encryption, 'sae');
  assert.equal(moveToBand(form, '6g', options).channel, '37');
  assert.equal(moveToBand({ ...form, band: '6g', encryption: 'owe', key: '' }, '5g', options).encryption, 'sae-mixed');
});

test('what else is on the radio can hold it', () => {
  const guest = section('wifi-iface', 'guest_radio0', { device: 'radio0', mode: 'ap', ssid: 'Guests', encryption: 'psk2' });
  const uplink = section('wifi-iface', 'up', { device: 'radio0', mode: 'sta', ssid: 'Other', encryption: 'sae' });
  const mlo = section('wifi-iface', 'mlo', { device: ['radio0', 'radio1'], mode: 'ap', mlo: '1', ssid: 'M', encryption: 'sae' });
  assert.deepEqual(holds('radio0', [radio0, home], 'default_radio0'), { held: undefined, not6g: undefined });
  assert.equal(holds('radio0', [home, guest], 'default_radio0').not6g, 'Guests');
  assert.match(holds('radio0', [home, uplink], 'default_radio0').held ?? '', /another router/);
  assert.match(holds('radio0', [home, mlo], 'default_radio0').held ?? '', /Multi-Link/);
  assert.equal(
    holds('radio0', [home, section('wifi-iface', 'up', { device: 'radio0', mode: 'sta', disabled: '1' })], 'default_radio0').held,
    undefined,
  );
});

test('the warning names the band its devices are on now', () => {
  const lines = impactLines(networkImpacts([moveToBand(form, '2g', options)], [form], false, {}));
  assert.equal(lines.length, 1);
  assert.match(lines[0] ?? '', /^5 GHz moves to 2\.4 GHz: devices there drop/);
});
