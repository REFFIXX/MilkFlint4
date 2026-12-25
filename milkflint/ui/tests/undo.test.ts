// The automatic undo: which saves get one, how long, and what the page does.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import {
  armUndo,
  timeLeft,
  UNDO_SECONDS,
  UNDO_SECONDS_RADAR,
  UNDO_SECONDS_REJOIN,
  undoneText,
  undoPlan,
  watchUndo,
  withUndo,
} from '@/lib/undo';

const of = (...configs: string[]): { config: string }[] => configs.map((config) => ({ config }));

test('only a save that can lock a person out gets a copy, of everything it changes', () => {
  assert.equal(undoPlan(of('dhcp', 'milkflint', 'sqm')), undefined);
  assert.deepEqual(undoPlan(of('network', 'sqm', 'network')), { configs: ['network', 'sqm'], seconds: UNDO_SECONDS });
  assert.equal(undoPlan(of('firewall'))?.seconds, 60);
});

test('a save after which a device has to join or sign in again gets more time', () => {
  assert.equal(undoPlan(of('wireless'))?.seconds, UNDO_SECONDS_REJOIN);
  assert.equal(undoPlan(of('uhttpd'))?.seconds, UNDO_SECONDS_REJOIN);
  assert.equal(undoPlan(of('network'), { moves: true })?.seconds, UNDO_SECONDS_REJOIN);
  assert.equal(undoPlan(of('wireless'), { radar: true })?.seconds, UNDO_SECONDS_RADAR);
});

test('texts', () => {
  assert.equal(timeLeft(61_000), '1:01');
  assert.equal(timeLeft(-5), '0:00');
  assert.equal(undoneText(['network']), 'network');
  assert.equal(undoneText(['network', 'sqm', 'wireless']), 'network and Wi-Fi');
  assert.equal(undoneText(['sqm']), 'last');
});

// ---- against a pretend router ----

let calls: string[] = [];
let reachable = true;
const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
beforeEach(() => {
  calls = [];
  reachable = true;
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  Object.assign(globalThis, {
    window: globalThis,
    document: { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined },
  });
  mock.method(globalThis, 'fetch', (_url: string, init: { body: string }) => {
    if (!reachable) return Promise.reject(new Error('no route'));
    const asked = JSON.parse(init.body) as { id: number; params: [string, string, string, unknown] }[];
    const replies = asked.map(({ id, params }) => {
      calls.push(params[2]);
      const data = { arm: { armed: true }, confirm: { in_time: true }, status: { left: null, undone: null } }[params[2]];
      return { jsonrpc: '2.0', id, result: [0, data ?? {}] };
    });
    return Promise.resolve({ json: () => Promise.resolve(replies) });
  });
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test('it confirms only after the change is in force, and not once more', async () => {
  watchUndo(60, false);
  mock.timers.tick(7000);
  await flush();
  assert.deepEqual(calls, []);
  mock.timers.tick(1500);
  await flush();
  assert.deepEqual(calls, ['confirm']);
  mock.timers.tick(60_000);
  await flush();
  assert.deepEqual(calls, ['confirm']);
});

test('while the router does not answer it tries again, and confirms when it does', async () => {
  reachable = false;
  watchUndo(60, true);
  mock.timers.tick(8000);
  await flush();
  mock.timers.tick(2000);
  await flush();
  assert.deepEqual(calls, []);
  reachable = true;
  mock.timers.tick(2000);
  await flush();
  assert.deepEqual(calls, ['confirm']);
});

test('a router that cannot keep a copy does not stop the save', async () => {
  reachable = false;
  const armed = armUndo({ configs: ['network'], seconds: 60 });
  await flush();
  assert.equal(await armed, false);
});

test('a save that is one call to the router is watched too', async () => {
  const saved = withUndo(['network', 'firewall'], () => Promise.resolve('ok'));
  mock.timers.tick(0);
  await flush();
  assert.equal(await saved, 'ok');
  assert.deepEqual(calls, ['arm']);
  mock.timers.tick(8000);
  await flush();
  assert.deepEqual(calls, ['arm', 'confirm']);
});
