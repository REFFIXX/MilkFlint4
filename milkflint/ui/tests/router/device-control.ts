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
async function moveTo(hhmm: string): Promise<void> {
  const ahead = minutesOf(hhmm) - minutesOf(router.sh('date -u +%H:%M').trim());
  const size = Math.abs(ahead);
  // POSIX counts the other way: UTC-1 is one hour ahead
  const timezone = `<T>${ahead > 0 ? '-' : ''}${String(Math.floor(size / 60))}:${String(size % 60)}`;
  if (router.sh('cat /etc/TZ').trim() === timezone) return;
  await router.save([{ op: 'set', config: 'system', section: '@system[0]', values: { timezone, zonename: '' } }]);
  await until(`it is ${hhmm}`, () => router.sh('cat /etc/TZ').trim() === timezone);
}

/** Makes it this time on the router, also for the firewall, which reads the time zone when it loads. */
async function setLocalTime(hhmm: string): Promise<void> {
  await moveTo(hhmm);
  router.sh('fw4 -q reload');
}

const today = (): number => (new Date().getUTCDay() + 6) % 7;
const day = (fromToday: number): Day => DAYS[(today() + fromToday + 7) % 7] ?? 'Mon';
const window = (start: string, stop: string, days: readonly Day[] = DAYS): Window => ({
  ...{ start, stop, label: 'Internet off' },
  days: [...days],
});
const SCHOOL = window('08:30', '15:30');

/** Whether the phone is online, with the laptop as proof that the internet works. */
function phoneOnline(): boolean {
  assert.ok(router.online('laptop'), 'the laptop is online');
  return router.online('phone');
}

const inSeconds = async (seconds: number): Promise<number> => (await getStatus()).now + seconds;

beforeEach(async () => {
  await until('the laptop is online', () => router.online('laptop'));
  await resume(phone);
});

for (const [now, online] of [
  ['08:00', true],
  ['12:00', false],
  ['16:00', true],
] as const) {
  test(`off from 08:30 until 15:30: ${online ? 'online' : 'offline'} at ${now}`, async () => {
    await setLocalTime(now);
    await saveSam({ windows: [SCHOOL] });
    assert.equal(phoneOnline(), online);
  });
}

for (const [night, now, online] of [
  ['tonight', '20:30', true],
  ['tonight', '23:30', false],
  ['tonight', '06:30', true],
  ['last night', '23:30', true],
  ['last night', '06:30', false],
  ['last night', '07:30', true],
] as const) {
  test(`off from 21:00 until 07:00 only ${night}: ${online ? 'online' : 'offline'} at ${now}`, async () => {
    await setLocalTime(now);
    await saveSam({ windows: [window('21:00', '07:00', [day(night === 'tonight' ? 0 : -1)])] });
    assert.equal(phoneOnline(), online);
  });
}

test('always off, until the person is deleted', async () => {
  await saveSam({ always: true });
  assert.equal(phoneOnline(), false);
  await saveSam(undefined);
  assert.equal(phoneOnline(), true);
});

// The service sees a new time zone only when it wakes, which can take an hour.
test('a new time zone moves the times', { todo: 'the schedule keeps the old time zone for up to an hour' }, async () => {
  await setLocalTime('12:00');
  await saveSam({ windows: [SCHOOL] });
  assert.equal(phoneOnline(), false);
  await moveTo('16:00');
  await until('the phone is online', phoneOnline, 8);
});

test('a pause, until resumed', async () => {
  await saveSam({});
  await pause(phone, null);
  assert.equal(phoneOnline(), false);
  await resume(phone);
  assert.equal(phoneOnline(), true);
});

test('a pause ends by itself', async () => {
  await saveSam({});
  await pause(phone, await inSeconds(4));
  assert.equal(phoneOnline(), false);
  await until('the phone is online', phoneOnline);
});

test('extra time during a window, and it ends by itself', async () => {
  await setLocalTime('12:00');
  await saveSam({ windows: [SCHOOL] });
  await giveExtra(phone, await inSeconds(4));
  assert.equal(phoneOnline(), true);
  await until('the phone is offline', () => !phoneOnline());
});

for (const [event, happen, seconds] of [
  ['a restart of the firewall', () => Promise.resolve(router.sh('/etc/init.d/firewall restart')), 6],
  // longer than the router takes to start
  ['a power cut', router.restart, 25],
] as const) {
  test(`${event} keeps a pause, and its end`, async () => {
    await saveSam({});
    await pause(phone, await inSeconds(seconds));
    await happen();
    await until('the laptop is online', () => router.online('laptop'));
    assert.equal(phoneOnline(), false);
    await until('the phone is online', phoneOnline, 30);
  });

  test(`${event} keeps the times and the extra time`, async () => {
    await setLocalTime('12:00');
    await saveSam({ windows: [SCHOOL] });
    await giveExtra(phone, await inSeconds(3600));
    await happen();
    await until('the laptop is online', () => router.online('laptop'));
    assert.equal(phoneOnline(), true);
    await resume(phone);
    assert.equal(phoneOnline(), false);
  });
}
