import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAN_MODES, fanError, fanModeOf } from '@/features/tuning/fan';

test('every choice of the fan is one that the router takes', () => {
  for (const m of FAN_MODES) {
    assert.equal(fanError(m.temps.map(String)), undefined, m.id);
    assert.equal(fanModeOf(m.temps), m.id);
  }
  assert.equal(fanModeOf([50, 66, 81]), 'own');
});

test('the fan can not start too low, too late, or out of order', () => {
  for (const bad of [
    ['44', '65', '80'],
    ['61', '80', '110'],
    ['50', '54', '80'],
    ['50', '81', '110'],
    ['50', '65', '111'],
    ['', '65', '80'],
    ['5x', '65', '80'],
  ])
    assert.notEqual(fanError(bad), undefined, bad.join(' '));
});
