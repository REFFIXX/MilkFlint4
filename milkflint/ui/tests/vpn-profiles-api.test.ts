// What the VPN page sends to keep its profiles, against a fake /ubus.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { z } from 'zod';
import { saveProfiles } from '../src/features/vpn-client/profiles-api.ts';

const request = z.object({
  id: z.number(),
  params: z.tuple([z.string(), z.string(), z.string(), z.record(z.string(), z.unknown())]),
});
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('deleting the last profile sends a text for the active one: rpcd refuses null, and the private key stayed', async () => {
  let sent: Record<string, unknown> = {};
  globalThis.fetch = (_input, init) => {
    const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : 'null');
    const replies = (Array.isArray(body) ? body : [body]).map((item) => {
      const { id, params } = request.parse(item);
      sent = params[3];
      return { jsonrpc: '2.0', id, result: [0, { active: null, profiles: [] }] };
    });
    return Promise.resolve(Response.json(replies));
  };
  assert.deepEqual(await saveProfiles({ active: undefined, profiles: [] }), { active: undefined, profiles: [] });
  assert.deepEqual(sent, { active: '', profiles: [] });
});
