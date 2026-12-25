// What the Cloudflare Tunnel page accepts as a token, and how it words the
// lines cloudflared writes. The error lines are from cloudflared 2026.12.2.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorAdvice, errorText, tokenIn } from '@/features/cloudflared/model';

const TOKEN = btoa('{"a":"0123","t":"11111111-2222-3333-4444-555555555555","s":"c2VjcmV0"}');
const REFUSED = 'Register tunnel error from server side error="Failed to get tunnel" connIndex=0 event=0 ip=198.41.192.227';
const NO_DNS =
  'edge discovery: error looking up Cloudflare edge IPs: the DNS query failed error="lookup _v2-origintunneld._tcp.argotunnel.com on 127.0.0.1:53: network is unreachable" event=0';

test('a token is found alone and in the commands Cloudflare shows', () => {
  assert.equal(tokenIn(TOKEN), TOKEN);
  assert.equal(tokenIn(`  ${TOKEN}\n`), TOKEN);
  assert.equal(tokenIn(`sudo cloudflared service install ${TOKEN}`), TOKEN);
  assert.equal(tokenIn(`cloudflared tunnel run --token=${TOKEN}`), TOKEN);
  assert.equal(tokenIn(`docker run cloudflare/cloudflared tunnel run --token "${TOKEN}"`), TOKEN);
});

test('text without a token is refused', () => {
  assert.equal(tokenIn(''), undefined);
  assert.equal(tokenIn('eyJ'), undefined);
  assert.equal(tokenIn('sudo cloudflared service install'), undefined);
  assert.equal(tokenIn(`${TOKEN};reboot`), undefined);
});

test('an error line reads as a sentence, without the fields for a machine', () => {
  assert.equal(errorText(REFUSED), 'Register tunnel error from server side: Failed to get tunnel');
  assert.equal(
    errorText(NO_DNS),
    'edge discovery: error looking up Cloudflare edge IPs: the DNS query failed: lookup _v2-origintunneld._tcp.argotunnel.com on 127.0.0.1:53: network is unreachable',
  );
  assert.equal(errorText('Unknown failure'), 'Unknown failure');
  assert.equal(errorText(String.raw`Failed error="dial \"x\" failed" event=0`), 'Failed: dial "x" failed');
});

test('advice is given for a refused token and for no connection, and for nothing else', () => {
  assert.match(errorAdvice(REFUSED) ?? '', /does not accept this token/);
  assert.match(errorAdvice('Unauthorized: Invalid tunnel secret') ?? '', /does not accept this token/);
  assert.match(errorAdvice(NO_DNS) ?? '', /internet connection/);
  assert.equal(errorAdvice('Request failed error="context canceled"'), undefined);
});
