// Device Control: which devices reach the internet after a person saves times on the page, pauses a
// device or gives it extra time.
//
// Not tested here: that a pause ends the connections that are open. The router writes to
// /proc/net/nf_conntrack for that, and only OpenWrt's own kernel permits it.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { getStatus, giveExtra, loadDeviceControl, pause, resume } from '@/features/device-control/api';
import { type Day, DAYS, minutesOf, personChanges, type PersonForm, type Window } from '@/features/device-control/model';
import { MAC, startRouter, until } from './router.ts';

const router = await startRouter(['device-control']);
const SAM = 'devctl_sam1';
const phone = [MAC.phone];

/** Saves Sam, who has the phone, as the page does. Undefined: deletes Sam. */
async function saveSam(times: Partial<PersonForm> | undefined): Promise<void> {
  const { fw, milkflint } = await loadDeviceControl();
  const sam: PersonForm = {
    ...{ name: 'Sam', devices: phone, windows: [], always: false },
    ...{ safeSearch: false, guest: false, monThu: 0, friSun: 0 },
  };
  const ctx = { cfg: fw.cfg, firewall: fw.sections, milkflint, deviceName: () => undefined };
  const changes = personChanges(SAM, times && { ...sam, ...times }, ctx);
  if (changes.length > 0) await router.save(changes);
}

/**
 * Moves the router to a time zone where it is this time now, and the same day as in UTC. The kernel
 * is in UTC, and it decides which day it is for the firewall.
 */
async function setLocalTime(hhmm: string): Promise<void> {
  const ahead = minutesOf(hhmm) - minutesOf(router.sh('date -u +%H:%M').trim());
  const size = Math.abs(ahead);
  // POSIX counts the other way: UTC-1 is one hour ahead
  const timezone = `<T>${ahead > 0 ? '-' : ''}${String(Math.floor(size / 60))}:${String(size % 60)}`;
  if (router.sh('cat /etc/TZ').trim() === timezone) return;
  await router.save([{ op: 'set', config: 'system', section: '@system[0]', values: { timezone, zonename: '' } }]);
  await until(`it is ${hhmm}`, () => router.sh('cat /etc/TZ').trim() === timezone);
  // the firewall reads the time zone when it loads
  router.sh('fw4 -q reload');
}

const window = (start: string, stop: string, days: readonly Day[] = DAYS): Window => ({
  ...{ start, stop, label: 'Internet off' },
  days: [...days],
});
const inSeconds = async (seconds: number): Promise<number> => (await getStatus()).now + seconds;

/** Checks that this is the moment that was set. */
async function assertEnd(end: number): Promise<void> {
  const { now } = await getStatus();
  assert.ok(now >= end && now <= end + 3, `it ended ${String(now - end)} seconds after its end`);
}

/** Whether the phone is online, with the laptop as proof that the internet works. */
function phoneOnline(): boolean {
  assert.ok(router.online('laptop'), 'the laptop is online');
  return router.online('phone');
}

async function phoneOnlineAt(hhmm: string): Promise<boolean> {
  await setLocalTime(hhmm);
  return phoneOnline();
}

beforeEach(async () => {
  await until('the laptop is online', () => router.online('laptop'));
  await resume(phone);
});

test('school hours turn off the internet of the child, and of nobody else', async () => {
  await saveSam({ windows: [window('08:30', '15:30')] });
  assert.equal(await phoneOnlineAt('12:00'), false);
  assert.equal(await phoneOnlineAt('16:00'), true);
});

test('a bedtime lasts past midnight, until the morning', async () => {
  await saveSam({ windows: [window('21:00', '07:00')] });
  assert.equal(await phoneOnlineAt('20:30'), true);
  assert.equal(await phoneOnlineAt('23:30'), false);
  assert.equal(await phoneOnlineAt('06:30'), false);
  assert.equal(await phoneOnlineAt('07:30'), true);
});

test('a bedtime is only on the nights that were picked', async () => {
  const yesterday = DAYS[(new Date().getUTCDay() + 5) % 7] ?? 'Mon';
  await saveSam({ windows: [window('21:00', '07:00', [yesterday])] });
  assert.equal(await phoneOnlineAt('06:30'), false);
  assert.equal(await phoneOnlineAt('23:30'), true);
});

test('a pause stops at its end, or when a parent resumes', async () => {
  await saveSam({});
  const end = await inSeconds(4);
  await pause(phone, end);
  assert.equal(phoneOnline(), false);
  await until('the phone is online', phoneOnline);
  await assertEnd(end);
  await pause(phone, null);
  assert.equal(phoneOnline(), false);
  await resume(phone);
  assert.equal(phoneOnline(), true);
});

test('extra time gives the internet back, and then the times apply again', async () => {
  await saveSam({ windows: [window('08:30', '15:30')] });
  await setLocalTime('12:00');
  const end = await inSeconds(4);
  await giveExtra(phone, end);
  assert.equal(phoneOnline(), true);
  await until('the phone is offline', () => !phoneOnline());
  await assertEnd(end);
});

test('a power cut keeps the times, a pause and extra time', async () => {
  const both = [MAC.phone, MAC.laptop];
  await saveSam({ windows: [window('08:30', '15:30')] });
  await setLocalTime('12:00');
  await giveExtra(phone, await inSeconds(3600));
  await pause([MAC.laptop], null);
  await router.restart();
  await until('the phone is online', () => router.online('phone'));
  assert.equal(router.online('laptop'), false);
  await resume(both);
  assert.equal(phoneOnline(), false);
});

test('a deleted child is online again', async () => {
  await saveSam({ always: true });
  assert.equal(phoneOnline(), false);
  await saveSam(undefined);
  assert.equal(phoneOnline(), true);
});
