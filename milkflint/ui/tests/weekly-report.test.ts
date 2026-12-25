import assert from 'node:assert/strict';
import { test } from 'node:test';
import { change, uptime, weekLabel } from '@/features/weekly-report/model';

test('a week has its days as its name', () => {
  const at = (iso: string): { start: number } => ({ start: new Date(iso).getTime() / 1000 });
  assert.equal(weekLabel(at('2026-12-21T00:00:00')), '21 – 27 December');
  assert.equal(weekLabel(at('2026-11-30T00:00:00')), '30 November – 6 December');
});

test('uptime counts from when the router began to count', () => {
  assert.equal(uptime({ since: 100, end: 200, offline: 25 }), 0.75);
  assert.equal(uptime({ since: 100, end: 100, offline: 0 }), 1);
  assert.equal(uptime({ since: 100, end: 200, offline: 900 }), 0);
});

test('a week is compared only with a complete one', () => {
  const now = { down: 150, up: 0 };
  assert.equal(change(now, undefined), undefined);
  assert.equal(change(now, { down: 100, up: 0, start: 0, since: 3 * 86400 }), undefined);
  assert.equal(change(now, { down: 0, up: 0, start: 0, since: 0 }), undefined);
  assert.equal(change(now, { down: 100, up: 0, start: 0, since: 0 }), 0.5);
});
