import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Stats from '@/features/data-statistics/api';
import type { WeeklyReport } from '@/features/weekly-report/api';
import { WeeklyReportPage } from '@/features/weekly-report/page';

const router = vi.hoisted((): { report: WeeklyReport | undefined; calls: string[] } => ({ report: undefined, calls: [] }));
vi.mock('@/features/data-statistics/api', async (importOriginal) => ({
  ...(await importOriginal<typeof Stats>()),
  loadNames: () => Promise.resolve(new Map([['02:00:00:00:00:01', 'laptop']])),
}));
vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  call: (_: string, method: string) => {
    router.calls.push(method);
    return Promise.resolve(method === 'report' ? router.report : { ok: true });
  },
}));

const radio = vi.hoisted(() => ({ wifi: true }));
vi.mock('@/lib/device', async (importOriginal) => ({ ...(await importOriginal<object>()), useWifi: () => radio.wifi }));

afterEach(async () => {
  await cleanup();
  router.calls = [];
});

const start = new Date('2026-12-21T00:00:00').getTime() / 1000;
const quiet = {
  down: 0,
  up: 0,
  devices: [],
  outages: [],
  offline: 0,
  new_devices: [],
  firewall: 0,
  attackers: 0,
  dns: 0,
  dns_blocked: 0,
  radar: 0,
  weak: [],
  quality: null,
};
const draw = (): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <WeeklyReportPage />
    </TooltipProvider>,
  );

test('this week and the one before, on a phone', async () => {
  await page.viewport(375, 812);
  router.report = {
    enabled: true,
    now: start + 86400,
    week: {
      ...quiet,
      start,
      since: start,
      end: start + 86400,
      down: 5 * 1024 ** 3,
      devices: [{ mac: '02:00:00:00:00:01', down: 5 * 1024 ** 3, up: 0 }],
      outages: [{ start: start + 100, end: start + 8740 }],
      offline: 8640,
      weak: [{ mac: '02:00:00:00:00:02', signal: -82 }],
      firewall: 1200,
    },
    reports: [{ ...quiet, start: start - 604800, since: start - 604800, end: start }],
  };
  const screen = await draw();
  await expect.element(screen.getByText('laptop')).toBeInTheDocument();
  // AdGuard Home gave no numbers, so nothing is said of it
  await expect.element(screen.getByText(/200 by banIP$/)).toBeInTheDocument();
  await expect.element(screen.getByText('90%')).toBeInTheDocument();
  await expect.element(screen.getByText('Weak, -82 dBm')).toBeInTheDocument();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await screen.getByRole('button', { name: 'December 14 – 20' }).click();
  await expect.element(screen.getByText('No outages')).toBeInTheDocument();
  await screen.getByRole('button', { name: 'Delete the reports' }).click();
  expect(router.calls).not.toContain('clear');
  await screen.getByRole('button', { name: 'Delete', exact: true }).click();
  await vi.waitFor(() => {
    expect(router.calls).toContain('clear');
  });
});

test('off, it says how to turn it on', async () => {
  router.report = { enabled: false, now: start, week: null, reports: [] };
  const screen = await draw();
  await expect.element(screen.getByText(/Weekly Report is off/)).toBeVisible();
});

test('a router without Wi-Fi has no Wi-Fi in its report', async () => {
  radio.wifi = false;
  try {
    router.report = {
      enabled: true,
      now: start + 86400,
      week: { ...quiet, start, since: start, end: start + 86400 },
      reports: [],
    };
    const screen = await draw();
    await expect.element(screen.getByText('Security')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Wi-Fi');
  } finally {
    radio.wifi = true;
  }
});
