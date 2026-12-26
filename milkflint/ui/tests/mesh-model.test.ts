import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import {
  firstBootScript,
  portalDetectFor,
  readForm,
  takesOver,
  type MeshForm,
  validateForm,
} from '../src/features/mesh/model.ts';

const base: MeshForm = {
  enabled: true,
  autoConfig: false,
  role: 'peer',
  autoMeshId: 'MilkFlint',
  autoMeshKey: '',
  band: '2g',
  gateSsid: 'MilkFlint',
  gateEncryption: '1',
  gateKey: 'secretkey',
  ssidSuffix: true,
};

test('ordinary peer and main-auto both use portal_detect=1', () => {
  assert.equal(portalDetectFor('peer'), '1');
  assert.equal(portalDetectFor('main-auto'), '1');
  assert.equal(portalDetectFor('main-fixed'), '0');
});

test('mesh daemon defaults off and requires a configured mesh or auto-config', () => {
  assert.equal(readForm([]).enabled, false);
  const invalid = validateForm(base);
  assert.notEqual(invalid, undefined);
  assert.match(invalid ?? '', /mesh mode or turn on Auto-config/);
  assert.equal(validateForm(base, true), undefined);
  assert.equal(validateForm({ ...base, autoConfig: true }), undefined);
});

test('encrypted gate requires a key', () => {
  assert.equal(validateForm({ ...base, gateKey: '' }, true), 'Gate key is required for this encryption mode.');
  assert.equal(validateForm({ ...base, gateKey: 'short' }, true), 'Gate key must be at least 8 characters.');
  assert.equal(validateForm(base, true), undefined);
  assert.equal(validateForm({ ...base, gateEncryption: '4', gateKey: '' }, true), undefined);
});

test('first-boot script stays in confidence-test mode', () => {
  const script = firstBootScript(base);
  assert.match(script, /^uci set mesh11sd\.setup\.enabled='0'$/m);
  assert.match(script, /^uci set mesh11sd\.setup\.auto_config='0'$/m);
  assert.match(script, /daemon stays stopped until this node has a mesh interface or auto-config is enabled/);
  assert.match(script, /uci set mesh11sd\.setup\.auto_config='1'.*uci set mesh11sd\.setup\.enabled='1'/);
  assert.match(script, /^uci set mesh11sd\.setup\.portal_detect='1'$/m);
  assert.doesNotMatch(script, /portal_detect='5'/);
  assert.match(script, /^ {2}uci set milkflint\.mesh\.role='peer'$/m);
});

test('asks first when a save hands the whole network to mesh11sd, and only then', () => {
  const off = readForm([]);
  const on = { ...off, enabled: true, autoConfig: true };
  assert.equal(takesOver(on, off), true);
  assert.equal(takesOver(on, { ...off, autoConfig: true }), true);
  assert.equal(takesOver({ ...on, band: '5g' }, on), false);
  assert.equal(takesOver({ ...off, enabled: true }, off), false);
  assert.equal(takesOver(off, on), false);
});

test('the script for another access point ends well on plain OpenWrt, and never makes it the main router', () => {
  // a first-boot script that fails runs again at every start and would switch the mesh off again
  const script = firstBootScript({ ...base, role: 'main-fixed' });
  assert.doesNotMatch(script, /role='main/);
  // uci on plain OpenWrt: every call about the missing config "milkflint" fails
  const uci = 'uci() { case "$*" in *milkflint*) case "$*" in *mesh11sd*) return 0 ;; esac; return 1 ;; esac; return 0; }\n';
  execFileSync('sh', ['-c', `${uci}( ${script}\n)`]);
});
