import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tunnelCanConnect, tunnelConnectBlockReason } from '../src/features/burrow-vpn/connect.ts';

test('a tunnel with no key can connect, which is what registers the key', () => {
  assert.equal(tunnelCanConnect({ action_required: null }), true);
  assert.equal(tunnelCanConnect({}), true);
});

test('connect stays off until the account is signed in', () => {
  assert.equal(tunnelCanConnect({ action_required: 'login' }), false);
  assert.equal(tunnelCanConnect({ action_required: 'set_account' }), false);
});

test('AirVPN requires a saved device before first connect', () => {
  assert.equal(tunnelCanConnect({ provider: 'airvpn', state: 'not_configured' }, { provider_options: {} }), false);
  assert.equal(
    tunnelConnectBlockReason({ provider: 'airvpn', state: 'not_configured' }, { provider_options: { device: '' } }),
    'Choose an AirVPN device in Tunnel settings and save before connecting.',
  );
  assert.equal(
    tunnelCanConnect({ provider: 'airvpn', state: 'not_configured' }, { provider_options: { device: 'dev-1' } }),
    true,
  );
  assert.equal(tunnelCanConnect({ provider: 'airvpn', state: 'disconnected' }, { provider_options: {} }), true);
});
