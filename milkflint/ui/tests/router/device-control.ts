// Device Control: which devices reach the internet after a person saves times on the page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDeviceControl } from '@/features/device-control/api';
import { personChanges, type PersonForm } from '@/features/device-control/model';
import { MAC, startRouter, until } from './router.ts';

const router = await startRouter(['device-control']);
const SAM = 'devctl_sam1';

/** Saves Sam, who has the phone, as the page does. Undefined: deletes Sam. */
async function saveSam(times: Pick<PersonForm, 'windows' | 'always'> | undefined): Promise<void> {
  const { fw, milkflint } = await loadDeviceControl();
  const form = { name: 'Sam', devices: [MAC.phone], safeSearch: false, guest: false, monThu: 0, friSun: 0 };
  const ctx = { cfg: fw.cfg, firewall: fw.sections, milkflint, deviceName: () => undefined };
  await router.save(personChanges(SAM, times && { ...form, ...times }, ctx));
}

test('a person who is always off is offline, and only that person', async () => {
  await until('both devices are online', () => router.online('phone') && router.online('laptop'));
  await saveSam({ windows: [], always: true });
  assert.equal(router.online('phone'), false);
  assert.equal(router.online('laptop'), true);
});

test('a deleted person is online again', async () => {
  await saveSam(undefined);
  assert.equal(router.online('phone'), true);
});
