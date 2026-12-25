import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesFilter, type TrafficFlow } from '../src/features/traffic-flow/api.ts';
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

test('a filter keeps the connections that fit all its parts', () => {
  const flow = { cc: 'US', asn: '13335', deviceId: 'aa:bb', port: 443, proto: 'tcp' } as TrafficFlow;
  assert.ok(matchesFilter(flow, {}));
  assert.ok(matchesFilter(flow, { cc: 'US', device: 'aa:bb', port: { proto: 'tcp', port: 443 } }));
  assert.ok(!matchesFilter(flow, { cc: 'US', device: 'cc:dd' }));
  assert.ok(!matchesFilter(flow, { asn: '1' }));
  assert.ok(!matchesFilter(flow, { port: { proto: 'udp', port: 443 } }), 'QUIC is not HTTPS over TCP');
});
