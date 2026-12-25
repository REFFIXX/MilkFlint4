import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type { Page } from 'playwright';
import { waitForConfirmation } from './browser-undo.ts';
import type { Router } from './router.ts';

const person = 'Lab phone';

// Check that this specific group owns the phone rather than finding the MAC elsewhere.
async function saved(router: Router): Promise<boolean> {
  const read = await router.exec('uci show milkflint | grep "^milkflint.devctl_.*\\.\\(name\\|device\\)="');
  if (read.code > 1) throw new Error('Could not inspect Device Control settings');
  const section = /^milkflint\.(devctl_\w+)\.name='Lab phone'$/m.exec(read.stdout)?.[1];
  return (
    section !== undefined && read.stdout.toLowerCase().includes(`milkflint.${section}.device='${router.mac.phone.toLowerCase()}'`)
  );
}

async function connectivity(router: Router, phone: boolean): Promise<void> {
  // The card updates before fw4 finishes reloading. Only retry a valid packet result.
  const deadline = Date.now() + 20_000;
  while ((await router.online('phone')) !== phone) {
    if (Date.now() > deadline) throw new Error(phone ? 'The phone is still blocked' : 'The paused phone still has internet');
    await delay(250);
  }
  assert.equal(await router.online('laptop'), true, 'The unrestricted laptop lost internet');
}

export async function pausePhone(page: Page, router: Router): Promise<void> {
  await connectivity(router, true);
  assert.equal(await saved(router), false, 'Start with a clean router');
  const title = 'Add a group of devices';
  await page.getByRole('button', { name: title }).first().click();
  const sheet = page.getByRole('dialog', { name: title });
  await sheet.getByLabel('Group name').fill(person);
  await sheet.getByLabel(/device.s MAC address/).fill(router.mac.phone);
  const add = sheet.getByRole('button', { name: 'Add', exact: true });
  await add.first().click();
  await sheet.getByRole('radio', { name: 'Only when paused' }).click();
  await add.last().click();
  const group = page.getByRole('region', { name: person, exact: true });
  await group.waitFor();
  await waitForConfirmation(router);
  assert.ok(await saved(router), 'Missing phone MAC in the saved group');
  await group.getByRole('button', { name: 'Pause', exact: true }).click();
  await group.getByRole('button', { name: 'Until I resume' }).click();
  await group.getByRole('button', { name: 'Resume' }).waitFor();
  await connectivity(router, false);
  await page.reload();
  await group.getByRole('button', { name: 'Resume' }).waitFor();
}

export async function resumePhone(page: Page, router: Router): Promise<void> {
  const group = page.getByRole('region', { name: person, exact: true });
  await group.getByText('Paused', { exact: true }).waitFor();
  assert.ok(await saved(router), 'The group did not survive restart');
  await connectivity(router, false);
  await group.getByRole('button', { name: 'Resume' }).click();
  await group.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  await connectivity(router, true);
  await group.getByRole('button', { name: `Edit ${person}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: `Delete ${person}?` })
    .getByRole('button', { name: 'Delete' })
    .click();
  await group.waitFor({ state: 'hidden' });
  await waitForConfirmation(router);
  assert.equal(await saved(router), false, 'The test group is still present');
}
