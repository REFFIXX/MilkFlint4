// The Tailscale page's words, and which login links it is willing to open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authUrl, phaseText } from '@/features/tailscale/model';

test('each Tailscale state has a word', () => {
  assert.equal(phaseText('off'), 'Off');
  assert.equal(phaseText('starting'), 'Starting');
  assert.equal(phaseText('login'), 'Waiting for sign-in');
  assert.equal(phaseText('connected'), 'Connected');
  assert.equal(phaseText('stopped'), 'Stopped');
});

test('only an https login link is opened', () => {
  assert.equal(authUrl('https://login.tailscale.com/a/abc'), 'https://login.tailscale.com/a/abc');
  assert.equal(authUrl(''), undefined);
  assert.equal(authUrl('http://login.tailscale.com/a/abc'), undefined);
  assert.equal(authUrl('javascript:alert(1)'), undefined);
  assert.equal(authUrl('https://login.tailscale.com/a/abc extra'), undefined);
});
