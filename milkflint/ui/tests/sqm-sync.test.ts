// Guest Wi-Fi, the VPN client, and a PPPoE move write sqm config without
// opening the Smart Queue page. Those saves have to sync, or the init
// script stays disabled and the queue never runs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Change } from '../src/lib/api/uci.ts';
import { afterSqm, syncSmartQueue, touchesSqm } from '../src/features/sqm/sync.ts';

const queue: Change = { op: 'set', config: 'sqm', section: 'guest', values: { enabled: '1' } };
const ssid: Change = { op: 'set', config: 'wireless', section: 'ap', values: { ssid: 'milk' } };

test('a queue change asks Smart Queue to start or stop', () => {
  assert.equal(touchesSqm([ssid, queue]), true);
  assert.equal(afterSqm([ssid, queue]), syncSmartQueue);
});

test('a save that never touches a queue does not restart it', () => {
  assert.equal(touchesSqm([ssid]), false);
  assert.equal(afterSqm([ssid]), undefined);
});
