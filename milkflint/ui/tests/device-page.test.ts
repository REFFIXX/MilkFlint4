import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bySite } from '@/features/clients/blocked';
import { limitChanges, limitError, limitOf } from '@/features/clients/limits';
import { throughVpn, withVpn } from '@/features/clients/vpn-share';
import { addedDelay, advice, suggested } from '@/features/sqm/measure';
import { section } from './uci-fixture.ts';

const mac = '02:aa:bb:cc:dd:ee';
const other = '02:00:00:00:00:01';

test('a speed limit is saved in kbit/s, and removed when both are empty', () => {
  assert.deepEqual(limitChanges([], mac, { down: '', up: '' }), []);
  assert.deepEqual(limitChanges([], mac.toUpperCase(), { down: '2.5', up: '' }), [
    {
      op: 'add',
      config: 'milkflint',
      type: 'device_limit',
      name: 'limit_02aabbccddee',
      values: { mac, down: '2500', up: '0' },
    },
  ]);
  const saved = [section('device_limit', 'limit_02aabbccddee', { mac, down: '2500', up: '0' })];
  assert.deepEqual(limitOf(saved, mac), { down: '2.5', up: '' });
  assert.deepEqual(limitOf(saved, other), { down: '', up: '' });
  assert.deepEqual(limitChanges(saved, mac, { down: '', up: '' }), [
    { op: 'delete', config: 'milkflint', section: 'limit_02aabbccddee' },
  ]);
  for (const bad of ['0', '-1', 'x', '1;2', '20000']) assert.notEqual(limitError(bad), undefined, bad);
  for (const ok of ['', '0.1', '50', '10000']) assert.equal(limitError(ok), undefined, ok);
});

test('one device goes in and out of the VPN without moving the others', () => {
  const base = { enabled: true, guests: [], vlans: [] };
  const all = { ...base, who: 'all' as const, macs: [] };
  assert.deepEqual(withVpn(all, mac, 'lan', false), { ...base, who: 'except', macs: [mac] });
  assert.deepEqual(withVpn({ ...base, who: 'except', macs: [mac] }, mac, 'lan', true), all);
  assert.deepEqual(withVpn({ ...base, who: 'only', macs: [other] }, mac, 'lan', true), {
    ...base,
    who: 'only',
    macs: [other, mac],
  });
  assert.deepEqual(withVpn({ ...base, who: 'only', macs: [other, mac] }, mac, 'lan', false), {
    ...base,
    who: 'only',
    macs: [other],
  });
  // the only one: it can't leave the VPN with nobody, unless a guest network uses it
  assert.equal(withVpn({ ...base, who: 'only', macs: [mac] }, mac, 'lan', false), undefined);
  assert.equal(withVpn({ ...base, guests: ['guest' as const], who: 'only', macs: [mac] }, mac, 'lan', false)?.who, 'none');
  // off, or on another network: not this device's to change
  assert.equal(withVpn({ ...all, enabled: false }, mac, 'lan', true), undefined);
  assert.equal(withVpn(all, mac, 'guest', true), undefined);
  assert.equal(throughVpn(all, mac, 'guest'), false);
  assert.equal(throughVpn({ ...base, guests: ['guest' as const], who: 'none', macs: [] }, mac, 'guest'), true);
  assert.equal(throughVpn({ ...all, enabled: false }, mac, 'lan'), false);
});

test('blocked sites are counted, the most often first', () => {
  const at = (domain: string, time: string): { domain: string; time: string } => ({ domain, time });
  assert.deepEqual(bySite([at('a.com', '1'), at('b.com', '2'), at('b.com', '3')]), [
    { domain: 'b.com', count: 2, last: '3' },
    { domain: 'a.com', count: 1, last: '1' },
  ]);
});

test('the limits are 90% of what was measured, and the advice follows the delay', () => {
  assert.equal(suggested(1_000_000), '900');
  assert.equal(suggested(11_300), '10.1');
  assert.equal(suggested(20), '0.1');
  const m = { phase: 'done' as const, at: 1, idle_ms: 9.4, down_ms: 12, up_ms: 180.2 };
  assert.equal(addedDelay(m), 171);
  assert.match(advice(m), /171 ms longer/);
  assert.match(advice({ ...m, up_ms: 10 }), /leave Smart Queue off/);
  assert.equal(addedDelay({ ...m, idle_ms: null }), undefined);
});
