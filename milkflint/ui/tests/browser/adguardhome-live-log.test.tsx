// AdGuard Home's live log: lookups with the router's names for the devices, new ones on top, pause,
// a search and "Blocked" that the router answers, and what it says with nothing to show.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/adguardhome/api';
import { LiveLogCard } from '@/features/adguardhome/live-log';
import type * as Network from '@/lib/api/network';

const router = vi.hoisted(() => ({
  items: [] as Api.Lookup[],
  off: false,
  fails: '',
  asked: [] as [string, boolean][],
}));

vi.mock('@/features/adguardhome/api', async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  getLookups: (search: string, blocked: boolean) => {
    router.asked.push([search, blocked]);
    if (router.fails !== '') return Promise.reject(new Error(router.fails));
    return Promise.resolve({
      items: router.items.filter((l) => l.name.includes(search) && (!blocked || l.blocked)),
      off: router.off,
    });
  },
}));
vi.mock('@/lib/api/network', async (importOriginal) => ({
  ...(await importOriginal<typeof Network>()),
  getHostHints: () => Promise.resolve({ 'aa:00:00:00:00:01': { name: 'sams-phone.lan', ipaddrs: ['192.168.1.20'] } }),
}));

const lookup = (second: number, name: string, over: Partial<Api.Lookup> = {}): Api.Lookup => ({
  time: `2026-12-28T01:15:${String(second).padStart(2, '0')}+01:00`,
  name,
  type: 'A',
  client: '192.168.1.20',
  client_name: '',
  blocked: false,
  reason: 'NotFilteredNotFound',
  rule: '',
  service: '',
  status: 'NOERROR',
  answer: '192.0.2.1',
  cached: false,
  ms: 9,
  ...over,
});

beforeEach(() => {
  router.items = [lookup(2, 'ads.example', { blocked: true, reason: 'FilteredBlackList' }), lookup(1, 'news.example')];
  router.off = false;
  router.fails = '';
  router.asked = [];
});
afterEach(async () => {
  await cleanup();
});

const draw = () =>
  render(
    <TooltipProvider>
      <LiveLogCard />
    </TooltipProvider>,
  );
const names = (screen: Awaited<ReturnType<typeof draw>>): string[] =>
  screen
    .getByRole('listitem')
    .elements()
    .map((e) => /[a-z]+\.example/.exec(e.textContent)?.[0] ?? '');

test('each lookup with its device and what happened, and a new one comes on top by itself', async () => {
  const screen = await draw();
  await expect.element(screen.getByText('Blocked by a list')).toBeVisible();
  await expect.element(screen.getByText('Answered in 9 ms')).toBeVisible();
  await expect.element(screen.getByText('sams-phone').first()).toBeVisible();
  router.items = [lookup(5, 'new.example'), ...router.items];
  await expect.element(screen.getByText('new.example'), { timeout: 8000 }).toBeVisible();
  expect(names(screen)).toEqual(['new.example', 'ads.example', 'news.example']);
});

test('a pause asks the router nothing', async () => {
  const screen = await draw();
  await expect.element(screen.getByText('news.example')).toBeVisible();
  await screen.getByRole('button', { name: 'Pause' }).click();
  await expect.element(screen.getByText('Paused')).toBeVisible();
  const asked = router.asked.length;
  await new Promise((r) => setTimeout(r, 3500));
  expect(router.asked.length).toBe(asked);
  await screen.getByRole('button', { name: 'Go on' }).click();
  await expect.poll(() => router.asked.length).toBeGreaterThan(asked);
});

test('only what was blocked, and a search', async () => {
  const screen = await draw();
  await screen.getByRole('radio', { name: 'Blocked' }).click();
  await expect.poll(() => names(screen)).toEqual(['ads.example']);
  await screen.getByRole('radio', { name: 'All' }).click();
  await screen.getByLabelText('Search the log').fill('news');
  await expect.poll(() => names(screen)).toEqual(['news.example']);
  expect(router.asked.at(-1)).toEqual(['news', false]);
  await screen.getByLabelText('Search the log').fill('milk');
  await expect.element(screen.getByText('Nothing in the log for “milk”.')).toBeVisible();
});

test('a log that is turned off, and a router that does not answer', async () => {
  router.items = [];
  router.off = true;
  const screen = await draw();
  await expect.element(screen.getByText(/The query log is off/)).toBeVisible();
  await cleanup();
  router.fails = 'AdGuard Home didn’t give its log. It may still be starting.';
  const again = await draw();
  await expect
    .element(
      again
        .getByRole('alert')
        .getByText(/It may still be starting/)
        .or(again.getByText(/It may still be starting/)),
    )
    .toBeVisible();
});
