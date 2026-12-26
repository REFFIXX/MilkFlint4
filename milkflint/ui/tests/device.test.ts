// The menu follows the router: no Wi-Fi pages without a radio, no LCD page
// without a display, and everything while the router has not said (lib/device.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { menuFor } from '@/features';
import { type Device, fits } from '@/lib/device';

const bare: Device = {
  model: 'PC',
  board: 'pc',
  switching: 'none',
  ports: [],
  internet: 'port',
  radios: [],
  memory: 256e6,
  storage: null,
  sensors: { temperature: false, fan: false },
  display: false,
  usb: false,
  wpad: { installed: false },
  packages: { burrow: false },
  quirks: [],
};
const radio = { phy: 'phy0', radio: null, bands: [{ band: '2g', generation: 4, width: 40 }] };
const flint: Device = { ...bare, radios: [radio], display: true, packages: { burrow: true } };

const pages = (device: Device | undefined, mode: 'router' | 'ap' = 'router'): string[] =>
  menuFor(mode, device).flatMap((e) => (e.kind === 'page' ? [e.feature.id] : e.group.features.map((f) => f.id)));

test('a router without a radio has no Wi-Fi group, and no page for a display or Burrow', () => {
  const shown = pages(bare);
  assert.deepEqual(
    shown.filter((id) => /wifi|mesh|radar|lcd|burrow/.test(id)),
    [],
  );
  assert.ok(!menuFor('router', bare).some((e) => e.kind === 'group' && e.group.id === 'wifi'));
  for (const id of ['dashboard', 'internet', 'vlans', 'firewall', 'packages']) assert.ok(shown.includes(id), id);
});

test('a Flint 4 keeps every page, and so does a router that has not said', () => {
  assert.deepEqual(pages(flint), pages(undefined));
  assert.ok(pages(flint).includes('lcd-setup'));
});

test('access point mode and the hardware both count', () => {
  const shown = pages(bare, 'ap');
  assert.ok(!shown.includes('firewall'));
  assert.ok(!shown.includes('wifi'));
  assert.ok(pages({ ...bare, radios: [radio] }, 'ap').includes('wifi'));
});

test('a package is missing only when the router says so', () => {
  assert.equal(fits({ package: 'burrow' }, bare), false);
  assert.equal(fits({ package: 'burrow' }, { ...bare, packages: {} }), true);
});
