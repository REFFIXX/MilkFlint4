import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abuseUrl, flagSrc, isPublicIp } from '../src/features/firewall-log/place.ts';

test('a shipped flag has a local image, and an unknown code does not', () => {
  assert.match(flagSrc('US') ?? '', /flags\/us\.svg$/);
  assert.equal(flagSrc('zz'), undefined);
  assert.equal(flagSrc(''), undefined);
});

test('the AbuseIPDB link is only for a public address', () => {
  assert.equal(abuseUrl('8.8.8.8'), 'https://www.abuseipdb.com/check/8.8.8.8');
  assert.equal(abuseUrl('192.168.1.20'), undefined);
  assert.equal(abuseUrl('10.1.1.1'), undefined);
  assert.equal(abuseUrl('169.254.1.1'), undefined);
  assert.equal(abuseUrl('203.0.113.8'), undefined);
  assert.equal(abuseUrl('fe80::1'), undefined);
  assert.equal(abuseUrl('fd00::1'), undefined);
  assert.equal(abuseUrl('0:0:0:0:0:0:0:1'), undefined);
  assert.equal(abuseUrl('0:0:0:0:0:0:0:0'), undefined);
  assert.equal(abuseUrl('2001:0db8::1'), undefined);
  assert.equal(isPublicIp('2001:db80::1'), true);
  assert.equal(isPublicIp('2001:4860:4860::8888'), true);
});
