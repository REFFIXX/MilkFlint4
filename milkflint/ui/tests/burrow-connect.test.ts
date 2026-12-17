import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tunnelCanConnect } from '../src/features/burrow-vpn/connect.ts';

test('a tunnel with no key can connect, which is what registers the key', () => {
  assert.equal(tunnelCanConnect({ action_required: null }), true);
  assert.equal(tunnelCanConnect({}), true);
});

test('connect stays off until the account is signed in', () => {
  assert.equal(tunnelCanConnect({ action_required: 'login' }), false);
  assert.equal(tunnelCanConnect({ action_required: 'set_account' }), false);
});
