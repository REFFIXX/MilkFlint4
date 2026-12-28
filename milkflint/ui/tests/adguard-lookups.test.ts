import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lookup } from '../src/features/adguardhome/api.ts';
import { LOG_ROWS, lookupOutcome, mergeLookups } from '../src/features/adguardhome/model.ts';

const lookup = (over: Partial<Lookup> = {}): Lookup => ({
  time: '2026-12-28T01:15:41+01:00',
  name: 'site.example',
  type: 'A',
  client: '192.168.1.20',
  client_name: '',
  blocked: false,
  reason: 'NotFilteredNotFound',
  rule: '',
  service: '',
  status: 'NOERROR',
  answer: '',
  cached: false,
  ms: 12.4,
  ...over,
});

test('new lookups come first, each once, and the list does not grow for ever', () => {
  const a = lookup({ name: 'a' });
  const b = lookup({ name: 'b' });
  const c = lookup({ name: 'c' });
  assert.deepEqual(
    mergeLookups([b, a], [c, b]).map((l) => l.name),
    ['c', 'b', 'a'],
  );
  // the same name asked for as A and AAAA are two lookups
  assert.equal(mergeLookups([], [a, { ...a, type: 'AAAA' }]).length, 2);
  const many = Array.from({ length: LOG_ROWS }, (_, i) => lookup({ name: String(i) }));
  const next = mergeLookups(many, [c]);
  assert.equal(next.length, LOG_ROWS);
  assert.equal(next[0]?.name, 'c');
});

test('what happened to a lookup, in a few words', () => {
  assert.equal(lookupOutcome(lookup()), 'Answered in 12 ms');
  assert.equal(lookupOutcome(lookup({ ms: 0.2 })), 'Answered in under 1 ms');
  assert.equal(lookupOutcome(lookup({ cached: true })), 'Answered from the cache');
  assert.equal(lookupOutcome(lookup({ status: 'NXDOMAIN' })), 'No such name');
  assert.equal(lookupOutcome(lookup({ status: 'SERVFAIL' })), 'Failed: SERVFAIL');
  assert.equal(lookupOutcome(lookup({ blocked: true, reason: 'FilteredBlackList' })), 'Blocked by a list');
  assert.equal(
    lookupOutcome(lookup({ blocked: true, reason: 'FilteredBlockedService', service: 'TikTok' })),
    'Blocked app: TikTok',
  );
  assert.equal(lookupOutcome(lookup({ blocked: true, reason: 'FilteredSomethingNew' })), 'Blocked');
  assert.equal(lookupOutcome(lookup({ reason: 'NotFilteredWhiteList' })), 'Allowed by a rule');
});
