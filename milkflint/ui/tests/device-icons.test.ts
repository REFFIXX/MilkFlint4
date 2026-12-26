import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEVICE_ICONS, iconChanges, iconsOf } from '@/features/clients/icons';
import { section } from './uci-fixture.ts';

const mac = '02:aa:bb:cc:dd:ee';
const name = 'icon_02aabbccddee';

test('a device keeps the icon that a person picked', () => {
  assert.deepEqual(iconChanges(mac, undefined, ''), []);
  assert.deepEqual(iconChanges(mac, 'tv', 'tv'), []);
  assert.deepEqual(iconChanges(mac.toUpperCase(), undefined, 'tv'), [
    { op: 'add', config: 'milkflint', type: 'device_icon', name, values: { mac, icon: 'tv' } },
  ]);
  assert.deepEqual(iconChanges(mac, 'tv', 'phone'), [
    { op: 'set', config: 'milkflint', section: name, values: { mac, icon: 'phone' } },
  ]);
  assert.deepEqual(iconChanges(mac, 'tv', ''), [{ op: 'delete', config: 'milkflint', section: name }]);
  assert.equal(iconsOf([section('device_icon', name, { mac, icon: 'tv' })]).get(mac), 'tv');
  assert.ok(Object.keys(DEVICE_ICONS).every((key) => /^[a-z]+$/.test(key)));
});
