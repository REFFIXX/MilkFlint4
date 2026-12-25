// A device's own page, and Smart Queue's measurement: what a press sends to the router.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/clients/api';
import { ClientsPage } from '@/features/clients/page';
import { MeasureCard } from '@/features/sqm/measure-card';
import type * as Uci from '@/lib/api/uci';

const mac = '02:00:00:00:00:01';
interface Router {
  staged: unknown[];
  calls: { object: string; method: string; params: unknown }[];
  paused: Record<string, number>;
  measured: unknown[];
}
const router = vi.hoisted((): Router => ({ staged: [], calls: [], paused: {}, measured: [] }));

vi.mock('@/features/clients/api', async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  loadClients: () =>
    Promise.resolve({
      data: {
        devices: [{ mac, name: 'laptop', ip: '192.168.1.20', online: true, network: 'lan' }],
        subnets: [],
        vlanLabels: {},
        routerIp: '192.168.1.1',
        prefix: 24,
      },
      counters: undefined,
    }),
}));
vi.mock('@/lib/api/uci', async (importOriginal) => ({
  ...(await importOriginal<typeof Uci>()),
  getConfig: () => Promise.resolve([]),
  stage: (changes: unknown[]) => {
    router.staged.push(...changes);
    return Promise.resolve();
  },
  applyUnchecked: () => Promise.resolve(true),
}));
vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  call: (object: string, method: string, params: Record<string, unknown>) => {
    router.calls.push({ object, method, params });
    switch (`${object} ${method}`) {
      case 'milkflint.devicecontrol status':
        return Promise.resolve({ now: 1000, offset: 0, paused: router.paused, extra: {} });
      case 'milkflint.devicecontrol pause':
        router.paused = { [mac]: 0 };
        return Promise.resolve({ ok: true });
      case 'milkflint.traffic usage':
        return Promise.resolve({
          columns: ['mac', 'ip', 'conns', 'rx_bytes', 'tx_bytes'],
          data: [
            [mac, '192.168.1.20', 3, 3_000_000_000, 1_000_000_000],
            ['02:00:00:00:00:09', '192.168.1.9', 3, 9e12, 0],
          ],
        });
      case 'milkflint.contentfilter querylog':
        return Promise.resolve({
          ok: true,
          items: [1, 2].map(() => ({
            time: 't',
            domain: 'ads.example',
            client_ip: 'x',
            client_name: 'x',
            reason: 'FilteredBlackList',
          })),
        });
      case 'milkflint.sqm sync':
        return Promise.resolve({ enabled: false });
      case 'milkflint.sqm measure':
        return Promise.resolve({ ok: true });
      case 'milkflint.sqm measured':
        return Promise.resolve({ result: router.measured.shift() ?? null });
      default:
        return Promise.reject(new Error(`no ${object} ${method} in this test`));
    }
  },
}));

beforeEach(() => {
  router.staged = [];
  router.calls = [];
  router.paused = {};
  window.location.hash = `#/clients/${mac}`;
});
afterEach(async () => {
  await cleanup();
  window.location.hash = '';
});

const draw = (): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <ClientsPage />
    </TooltipProvider>,
  );

test('a device has its data, blocked sites and state on one page, on a phone too', async () => {
  await page.viewport(375, 812);
  const screen = await draw();
  await expect.element(screen.getByRole('heading', { name: 'laptop', level: 1 })).toBeVisible();
  await expect.element(screen.getByText('ads.example')).toBeInTheDocument();
  await expect.element(screen.getByText('2 times')).toBeInTheDocument();
  await expect.element(screen.getByText(/^2\.8 GB down, /)).toBeInTheDocument();
  expect(router.calls.find((c) => c.method === 'querylog')?.params).toMatchObject({ mac });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
});

test('it fits a wide screen', async () => {
  await page.viewport(1280, 900);
  const screen = await draw();
  await expect.element(screen.getByText('ads.example')).toBeInTheDocument();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
});

test('a speed limit is saved, and the router makes it work with the offload', async () => {
  const screen = await draw();
  await screen.getByLabelText('Download').fill('25');
  await screen.getByRole('button', { name: 'Save limit' }).click();
  await vi.waitFor(() => {
    expect(router.calls.some((c) => c.object === 'milkflint.sqm' && c.method === 'sync')).toBe(true);
  });
  expect(router.staged).toEqual([
    {
      op: 'add',
      config: 'milkflint',
      type: 'device_limit',
      name: 'limit_020000000001',
      values: { mac, down: '25000', up: '0' },
    },
  ]);
});

test('a pause goes to the router, and the page then offers Resume', async () => {
  const screen = await draw();
  await screen.getByRole('button', { name: 'Pause until I resume' }).click();
  await expect.element(screen.getByRole('button', { name: 'Resume' })).toBeVisible();
  expect(router.calls.find((c) => c.method === 'pause')?.params).toEqual({ macs: [mac], until: 0 });
});

test('a device the router does not know says so', async () => {
  window.location.hash = '#/clients/02:ff:ff:ff:ff:ff';
  const screen = await draw();
  await expect.element(screen.getByRole('heading', { name: 'Unknown device' })).toBeVisible();
});

test('a measurement suggests limits, and nothing is used before a press', async () => {
  router.measured = [
    { phase: 'done', at: 5, down: 1, up: 1 },
    { phase: 'down', at: 100 },
    { phase: 'done', at: 120, down: 100_000, up: 20_000, idle_ms: 10, down_ms: 90, up_ms: 200 },
  ];
  const use = vi.fn();
  const screen = await render(<MeasureCard disabled={false} onUse={use} />);
  await screen.getByRole('button', { name: 'Measure' }).click();
  await expect.element(screen.getByText(/190 ms longer/), { timeout: 8000 }).toBeVisible();
  expect(use).not.toHaveBeenCalled();
  await screen.getByRole('button', { name: 'Turn on with these limits' }).click();
  expect(use).toHaveBeenCalledWith('90', '18');
});
