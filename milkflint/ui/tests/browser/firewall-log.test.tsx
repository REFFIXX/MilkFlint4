import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/firewall-log/api';
import type { FirewallLogRow, FirewallLogSettings, FirewallLogStatus } from '@/features/firewall-log/api';
import { FirewallLogPage } from '@/features/firewall-log/page';

const settings: FirewallLogSettings = {
  enabled: false,
  mode: 'verdict',
  ipv6: true,
  other: false,
  geoAuto: true,
};

const status: FirewallLogStatus = {
  installed: true,
  rules: false,
  zone_found: true,
  port_count: 90,
  geoip: false,
  geo_reason: 'no database',
  geo_stale: false,
  update_state: 'idle',
  update_message: '',
  has_key: false,
  zones: false,
};

const row: FirewallLogRow = {
  time: 'Thu Dec 18 01:00:00 2026',
  verdict: 'blocked',
  source: '203.0.113.8',
  destination: '192.0.2.1',
  port: 22,
  protocol: 'TCP',
  country: '',
  country_code: '',
};

const apiMocks = vi.hoisted(() => ({
  syncLog: vi.fn(() => Promise.resolve()),
  updateGeo: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/hooks/use-apply', () => ({
  useApply: (onApplied?: () => void) => ({
    state: { phase: 'idle' as const },
    apply: async (_changes: unknown, options?: { after?: () => Promise<void> }) => {
      await options?.after?.();
      onApplied?.();
    },
    applyAndMove: () => Promise.resolve(),
    reset: () => undefined,
  }),
}));

vi.mock('@/features/firewall-log/api', async () => {
  const actual = await vi.importActual<typeof Api>('@/features/firewall-log/api');
  return {
    ...actual,
    loadLogSettings: vi.fn(() => Promise.resolve(settings)),
    loadLogStatus: vi.fn(() => Promise.resolve(status)),
    loadLogEvents: vi.fn(() => Promise.resolve({ total: 1, rows: [row], geoip: false })),
    syncLog: apiMocks.syncLog,
    updateGeo: apiMocks.updateGeo,
  };
});

afterEach(async () => {
  await cleanup();
  vi.clearAllMocks();
});

test('Firewall Log shows a dropped connection and saves the switch', async () => {
  const screen = await render(
    <TooltipProvider>
      <FirewallLogPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('heading', { name: 'Firewall Log' })).toBeVisible();
  await expect.element(screen.getByText('203.0.113.8').first()).toBeVisible();
  await expect.element(screen.getByText(/The country database updates about once a month/)).toBeVisible();

  await screen.getByRole('switch', { name: 'Log dropped connections' }).click();
  await expect.element(screen.getByRole('button', { name: /Save & apply/ })).toBeVisible();
  await screen.getByRole('button', { name: /Save & apply/ }).click();
  await vi.waitFor(() => {
    expect(apiMocks.syncLog).toHaveBeenCalledTimes(1);
  });
});
