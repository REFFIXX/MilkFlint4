import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countryCenter, LAND_POLYGONS } from '../src/features/traffic-flow/world-data.ts';

test('offline Natural Earth land polygons are populated and valid', () => {
  assert.ok(LAND_POLYGONS.length > 50);
  for (const ring of LAND_POLYGONS) {
    assert.ok(ring.length >= 8 && ring.length % 2 === 0);
  }
});

test('countryCenter resolves ISO codes case-insensitively', () => {
  const us = countryCenter('us');
  assert.ok(us !== undefined);
  assert.equal(us[2], 'United States');
  assert.equal(countryCenter('ZZ'), undefined);
});
