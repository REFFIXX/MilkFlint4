import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hardwareAllowed, steeringValue, tuningChanges } from '@/features/tuning/model';

test('packet steering only keeps OpenWrt’s 0, 1 and 2', () => {
  assert.equal(steeringValue(undefined), '0');
  assert.equal(steeringValue('2'), '2');
  assert.equal(steeringValue('9'), '0');
});

test('hardware flow offload is refused while Smart Queue is on', () => {
  assert.equal(hardwareAllowed(true, true), false);
  assert.equal(hardwareAllowed(true, false), true);
  assert.deepEqual(tuningChanges({ flow: true, flowHw: true, steering: '1', governor: 'schedutil' }, true), {
    flowHw: false,
    blocked: true,
  });
});
