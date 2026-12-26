import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  defaults,
  movePage,
  pageOn,
  PANEL_LANGUAGES,
  PANEL_PAGES,
  parseLcd,
  toChanges,
  validateLcd,
  withPage,
} from '../src/features/lcd-setup/model.ts';
import { section } from './uci-fixture.ts';

test('parseLcd reads glinet_panel config safely without exposing stored PIN', () => {
  const empty = parseLcd(undefined);
  assert.deepEqual(empty, defaults);

  const sec = section('panel', 'panel', {
    brightness: '75',
    auto_lock: '10',
    idle_mode: 'blank',
    background: '3',
    list_opacity: '60',
    scroll: '0',
    test_pages: '1',
    latitude: '55.6761',
    longitude: '12.5683',
    pages: ['system', 'wifi', 'traffic'],
    pin: '123456',
  });
  const parsed = parseLcd(sec);
  assert.equal(parsed.brightness, 75);
  assert.equal(parsed.autoLock, 10);
  assert.equal(parsed.idleMode, 'blank');
  assert.equal(parsed.background, 3);
  assert.equal(parsed.listOpacity, 60);
  assert.equal(parseLcd(section('panel', 'panel', { brightness: '80' })).listOpacity, null);
  assert.equal(parsed.scroll, false);
  assert.equal(parsed.testPages, true);
  assert.equal(parsed.latitude, '55.6761');
  assert.equal(parsed.longitude, '12.5683');
  assert.deepEqual(parsed.pages, ['system', 'wifi', 'traffic']);
  assert.equal(parsed.slideshow, false, 'a panel that never asked to spin stays still');
  assert.equal(parsed.dwell, 8);
  assert.equal(parsed.pinEnabled, true);
  assert.equal(parsed.pinIsSet, true);
  assert.equal(parsed.pinValue, '');

  const spinning = parseLcd(section('panel', 'panel', { slideshow: '1', dwell: '12' }));
  assert.equal(spinning.slideshow, true);
  assert.equal(spinning.dwell, 12);
  assert.equal(parseLcd(section('panel', 'panel', { dwell: '1' })).dwell, 8, 'a pause outside 3–60 falls back to 8');
});

test('pageOn, withPage, and movePage manage enabled panel pages in swipe order', () => {
  let form = parseLcd(undefined);
  assert.equal(form.pages.length, PANEL_PAGES.length);
  assert.equal(pageOn(form, 'weather'), true);

  form = withPage(form, 'weather', false);
  assert.equal(pageOn(form, 'weather'), false);
  form = withPage(form, 'weather', true);
  assert.equal(form.pages[form.pages.length - 1], 'weather');

  const before = [...form.pages];
  form = movePage(form, 'weather', -1);
  assert.equal(form.pages[form.pages.length - 2], 'weather');
  assert.equal(form.pages[form.pages.length - 1], before[before.length - 2]);
});

test('validateLcd checks page list, weather coordinates, and 6-digit PIN rules', () => {
  const base = parseLcd(undefined);
  assert.equal(validateLcd(base), undefined);

  assert.ok(validateLcd({ ...base, pages: [] }) !== undefined);

  // Weather enabled without coordinates is valid (upstream hides weather until configured)
  assert.equal(validateLcd({ ...base, latitude: '', longitude: '' }), undefined);
  // Half-set or out-of-range coordinates are rejected
  assert.ok(validateLcd({ ...base, latitude: '55.6', longitude: '' }) !== undefined);
  assert.ok(validateLcd({ ...base, latitude: '95', longitude: '12' }) !== undefined);
  assert.ok(validateLcd({ ...base, latitude: '55', longitude: '200' }) !== undefined);
  assert.equal(validateLcd({ ...base, latitude: '55.6761', longitude: '12.5683' }), undefined);

  // Enabling PIN without a prior PIN requires 6 digits
  assert.ok(validateLcd({ ...base, pinEnabled: true, pinIsSet: false, pinValue: '' }) !== undefined);
  assert.ok(validateLcd({ ...base, pinEnabled: true, pinIsSet: false, pinValue: '123' }) !== undefined);
  assert.equal(validateLcd({ ...base, pinEnabled: true, pinIsSet: false, pinValue: '123456' }), undefined);
  // Keeping an existing PIN is valid with blank replacement
  assert.equal(validateLcd({ ...base, pinEnabled: true, pinIsSet: true, pinValue: '' }), undefined);
  assert.ok(validateLcd({ ...base, brightness: 5 }) !== undefined);
  assert.ok(validateLcd({ ...base, brightness: 120 }) !== undefined);
  assert.ok(validateLcd({ ...base, brightness: Number.NaN }) !== undefined);
  assert.ok(validateLcd({ ...base, autoLock: 0 }) !== undefined);
  assert.ok(validateLcd({ ...base, autoLock: 45 }) !== undefined);
  assert.ok(validateLcd({ ...base, background: 9 }) !== undefined);
  assert.ok(validateLcd({ ...base, listOpacity: 101 }) !== undefined);
  assert.ok(validateLcd({ ...base, listOpacity: -1 }) !== undefined);
  assert.equal(validateLcd({ ...base, listOpacity: null }), undefined);
  assert.equal(validateLcd({ ...base, listOpacity: 50 }), undefined);
  assert.ok(validateLcd({ ...base, dwell: 2 }) !== undefined);
  assert.equal(validateLcd({ ...base, slideshow: true, dwell: 8 }), undefined);
});

test('toChanges builds add, set, and unset operations for glinet_panel', () => {
  const fresh = { ...defaults, pages: ['traffic', 'wifi'] as typeof defaults.pages, pinEnabled: true, pinValue: '654321' };
  const added = toChanges(fresh, []);
  assert.ok(added[0] !== undefined);
  assert.equal(added[0].op, 'add');
  assert.equal(added[0].config, 'glinet_panel');
  assert.equal(added[0].values['slideshow'], '0');
  assert.equal(added[0].values['dwell'], '8');
  assert.equal(added[1]?.op, 'set');

  const existing = [
    section('panel', 'panel', {
      brightness: '100',
      latitude: '55.6',
      longitude: '12.5',
      pin: '111111',
    }),
  ];
  const cleared = { ...defaults, latitude: '', longitude: '', pinEnabled: false, pinIsSet: true, pinValue: '' };
  const updated = toChanges(cleared, existing);
  assert.equal(updated[0]?.op, 'set');
  assert.deepEqual(
    updated.filter((c) => c.op === 'unset').map((c) => c.options),
    [['latitude', 'longitude'], ['pin']],
  );

  const solid = toChanges({ ...defaults, listOpacity: null }, [section('panel', 'panel', { list_opacity: '85' })]);
  assert.deepEqual(
    solid.filter((c) => c.op === 'unset').map((c) => c.options),
    [['list_opacity']],
  );
  assert.equal(solid[0]?.op === 'set' ? solid[0].values['list_opacity'] : 'present', undefined);
  const half = toChanges({ ...defaults, listOpacity: 100 }, [section('panel', 'panel', {})]);
  assert.equal(half[0]?.op === 'set' ? half[0].values['list_opacity'] : undefined, '100');
});

const languages = JSON.parse(
  readFileSync(new URL('../../../package/milkflint/milkflint4-lcd-control/files/languages.json', import.meta.url), 'utf8'),
) as Record<
  string,
  { name: string; date: string; short: string[]; days: string[]; months: string[]; words: Record<string, string> }
>;

test('the page offers the languages that the panel has, and each is complete', () => {
  assert.deepEqual(
    PANEL_LANGUAGES.filter(([code]) => code !== 'en'),
    Object.entries(languages).map(([code, l]) => [code, l.name]),
  );
  const words = Object.keys(languages['da']?.words ?? {});
  assert.equal(words.length, 14);
  for (const [code, l] of Object.entries(languages)) {
    assert.deepEqual(Object.keys(l.words), words, code);
    assert.deepEqual([l.short.length, l.days.length, l.months.length], [7, 7, 12], code);
    for (const part of ['{day}', '{d}', '{month}']) assert.ok(l.date.includes(part), `${code} ${part}`);
    assert.ok((l.words['Feels %s'] ?? '').includes('%s'), code);
  }
});

test('the language is saved, and English writes nothing on a router that never had another', () => {
  const plain = section('panel', 'panel', { brightness: '80' });
  assert.equal(JSON.stringify(toChanges(parseLcd(plain), [plain])).includes('language'), false);
  const russian = { ...parseLcd(plain), language: 'ru' };
  assert.ok(JSON.stringify(toChanges(russian, [plain])).includes('"language":"ru"'));
  const saved = section('panel', 'panel', { language: 'ru' });
  assert.equal(parseLcd(saved).language, 'ru');
  assert.ok(JSON.stringify(toChanges({ ...parseLcd(saved), language: 'en' }, [saved])).includes('"language":"en"'));
  assert.equal(parseLcd(section('panel', 'panel', { language: 'xx' })).language, 'en');
});
