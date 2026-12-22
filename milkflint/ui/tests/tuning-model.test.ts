import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFlowChoice, hardwareAllowed, steeringValue, tuningChanges } from '@/features/tuning/model';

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
  assert.deepEqual(tuningChanges({ flow: false, flowHw: true, steering: '1', governor: 'schedutil' }, false), {
    flowHw: false,
    blocked: false,
  });
});

test('applyFlowChoice keeps software and hardware flow offload consistent', () => {
  assert.deepEqual(applyFlowChoice({ flow: false, flowHw: false }, { flowHw: true }, false), {
    flow: true,
    flowHw: true,
  });
  assert.deepEqual(applyFlowChoice({ flow: true, flowHw: true }, { flow: false }, false), {
    flow: false,
    flowHw: false,
  });
  assert.deepEqual(applyFlowChoice({ flow: true, flowHw: false }, { flowHw: true }, true), {
    flow: true,
    flowHw: false,
  });
});
