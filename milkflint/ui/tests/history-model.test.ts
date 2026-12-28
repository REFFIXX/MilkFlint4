import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byDay, configsText, optionText, stepTitle } from '@/features/history/model';

test('a step says who made it', () => {
  const title = (id: string): string | undefined => (id === 'dns' ? 'DNS' : undefined);
  assert.equal(stepTitle({ page: 'dns' }, title), 'DNS');
  assert.equal(stepTitle({ page: '' }, title), 'Changed outside this page');
  assert.equal(stepTitle({ page: 'a-page-of-later' }, title), 'Changed outside this page');
  assert.equal(stepTitle({ page: 'history' }, title), 'Went back in time');
  assert.equal(stepTitle({ page: 'undo' }, title), 'Undone by the router');
});

test('the settings in words', () => {
  assert.equal(configsText([]), '');
  assert.equal(configsText(['wireless']), 'Wi-Fi');
  assert.equal(configsText(['network', 'firewall']), 'Network and Firewall');
  assert.equal(configsText(['network', 'firewall', 'dhcp', 'mine']), 'Network, Firewall, and 2 more');
});

test('steps by day, over midnight and a new year', () => {
  const now = new Date(2027, 0, 1, 0, 30);
  const at = (...d: [number, number, number, number, number]): { at: number } => ({ at: new Date(...d).getTime() / 1000 });
  const days = byDay([at(2027, 0, 1, 0, 10), at(2026, 11, 31, 23, 50), at(2026, 11, 31, 8, 0), at(2026, 11, 29, 8, 0)], now);
  assert.deepEqual(
    days.map((d) => [d.day, d.steps.length]),
    [
      ['Today', 1],
      ['Yesterday', 2],
      ['Tuesday, December 29', 1],
    ],
  );
});

test('an option: old and new, and never a password', () => {
  assert.equal(optionText({ name: 'x', from: 'a', to: 'b', secret: false }), 'a → b');
  assert.equal(optionText({ name: 'x', from: null, to: 'b', secret: false }), 'b');
  assert.equal(optionText({ name: 'x', from: 'a', to: null, secret: false }), 'was a');
  assert.equal(optionText({ name: 'key', from: null, to: null, secret: true }), 'changed (not shown)');
});
