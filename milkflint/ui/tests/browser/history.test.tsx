import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { HistoryPage } from '@/features/history/page';

const router = vi.hoisted((): { steps: unknown[]; back: unknown; calls: string[] } => ({ steps: [], back: {}, calls: [] }));
vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  call: (_: string, method: string, params: Record<string, unknown>) => {
    router.calls.push(`${method} ${JSON.stringify(params)}`);
    if (method === 'list') return Promise.resolve({ steps: [...router.steps] });
    if (method === 'go_back') return Promise.resolve(router.back);
    if (method === 'changes')
      return Promise.resolve({
        changes: [
          {
            config: 'wireless',
            section: 'default_radio1',
            kind: 'changed',
            options: [
              { name: 'ssid', from: 'Home', to: 'Home of a family with a very long name for its Wi-Fi', secret: false },
              { name: 'key', from: null, to: null, secret: true },
            ],
          },
          {
            config: 'firewall',
            section: 'rule: Printer',
            kind: 'removed',
            options: [{ name: 'target', from: 'ACCEPT', to: null, secret: false }],
          },
        ],
      });
    return Promise.resolve({ ok: true, in_time: true });
  },
}));

afterEach(async () => {
  await cleanup();
  router.calls = [];
});

const now = Date.now() / 1000;
const steps = [
  { id: 1, at: now - 200000, page: '', configs: ['network'] },
  { id: 2, at: now - 90000, page: 'firewall', configs: ['firewall'] },
  { id: 3, at: now - 60, page: 'wifi', configs: ['wireless', 'network', 'firewall', 'dhcp'] },
];
const draw = (): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <div className="p-4">
        <HistoryPage />
      </div>
    </TooltipProvider>,
  );

for (const [width, name] of [
  [375, 'phone'],
  [1200, 'computer'],
] as const)
  test(`the newest step first, and what it changed, on a ${name}`, async () => {
    await page.viewport(width, 800);
    router.steps = steps;
    await draw();
    await expect.element(page.getByText('Changed outside this page')).toBeVisible();
    const titles = [...document.querySelectorAll('li button[aria-expanded] .font-medium')].map((e) => e.textContent);
    expect(titles).toEqual(['Networks & Radios', 'Firewall', 'Changed outside this page']);
    await page.getByRole('button', { expanded: false }).first().click();
    await expect.element(page.getByText('changed (not shown)')).toBeVisible();
    await expect.element(page.getByText('was ACCEPT')).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  });

test('going back asks first, and says how much goes with it', async () => {
  router.steps = steps;
  router.back = { ok: true, configs: ['firewall'], seconds: 60 };
  await draw();
  await page.getByRole('button', { name: /Go back to before Firewall/ }).click();
  await expect.element(page.getByText(/This undoes the change and the newer change above it/)).toBeVisible();
  expect(router.calls.some((c) => c.startsWith('go_back'))).toBe(false);
  await page.getByRole('button', { name: 'Go back', exact: true }).last().click();
  await expect.element(page.getByText(/back as they were/)).toBeVisible();
  expect(router.calls).toContain('go_back {"id":2}');
});

test('the router says why it can not', async () => {
  router.steps = steps;
  router.back = { error: 'This step is from before the last upgrade. Its settings may not fit this version.' };
  await draw();
  await page.getByRole('button', { name: /Go back to before Networks/ }).click();
  await page.getByRole('button', { name: 'Go back', exact: true }).last().click();
  await expect.element(page.getByText(/before the last upgrade/)).toBeVisible();
});

test('nothing yet', async () => {
  router.steps = [];
  await draw();
  await expect.element(page.getByText('Nothing changed yet')).toBeVisible();
});
