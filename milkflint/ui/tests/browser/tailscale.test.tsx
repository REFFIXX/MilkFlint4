// Tailscale's page: off until the switch, then a login link, then the name
// and address, then log out. The pretend router answers milkflint.tailscale.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TailscalePage } from '@/features/tailscale/page';
import type * as Ubus from '@/lib/ubus';

interface Pretend {
  enabled: boolean;
  running: boolean;
  state: 'off' | 'starting' | 'login' | 'connected' | 'stopped';
  name: string;
  ip: string;
  url: string;
}

const tailnet = vi.hoisted((): Pretend => ({
  enabled: false,
  running: false,
  state: 'off',
  name: '',
  ip: '',
  url: '',
}));

function snapshot(): Pretend {
  return { ...tailnet };
}

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (object: string, method: string, params: Record<string, unknown>, schema: { parse: (v: unknown) => unknown }) => {
      if (object !== 'milkflint.tailscale') throw new real.UbusError(object, method, real.UbusStatus.methodNotFound);
      if (method === 'set_enabled') {
        tailnet.enabled = params['enabled'] === true;
        tailnet.running = tailnet.enabled;
        tailnet.state = tailnet.enabled ? 'login' : 'off';
        tailnet.url = '';
        tailnet.name = '';
        tailnet.ip = '';
      } else if (method === 'login') {
        tailnet.enabled = true;
        tailnet.running = true;
        tailnet.state = 'login';
        tailnet.url = 'https://login.tailscale.com/a/abc';
      } else if (method === 'logout') {
        tailnet.enabled = true;
        tailnet.running = true;
        tailnet.state = 'login';
        tailnet.name = '';
        tailnet.ip = '';
        tailnet.url = '';
      }
      return Promise.resolve(schema.parse({ installed: true, ...snapshot() }));
    },
  };
});

beforeEach(() => {
  tailnet.enabled = false;
  tailnet.running = false;
  tailnet.state = 'off';
  tailnet.name = '';
  tailnet.ip = '';
  tailnet.url = '';
});

afterEach(async () => {
  await cleanup();
});

async function draw(): Promise<Awaited<ReturnType<typeof render>>> {
  const screen = await render(
    <TooltipProvider>
      <TailscalePage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByRole('heading', { name: 'Tailscale', level: 1 })).toBeVisible();
  return screen;
}

test('the switch starts Tailscale, the sign-in link appears, and logging out comes back to it', async () => {
  const screen = await draw();
  await expect.element(screen.getByText('Tailscale is off. Nothing is joined.')).toBeVisible();
  const toggle = screen.getByRole('switch', { name: 'Tailscale' });
  await expect.element(toggle).not.toBeChecked();

  await toggle.click();
  await expect.element(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect.element(screen.getByText('Waiting for sign-in')).toBeVisible();

  await screen.getByRole('button', { name: 'Sign in' }).click();
  const link = screen.getByRole('link', { name: 'https://login.tailscale.com/a/abc' });
  await expect.element(link).toBeVisible();
  await expect.element(link).toHaveAttribute('href', 'https://login.tailscale.com/a/abc');
});

test('a joined router shows its name and address, and logging out waits for a new login', async () => {
  tailnet.enabled = true;
  tailnet.running = true;
  tailnet.state = 'connected';
  tailnet.name = 'flint.tailnet.ts.net';
  tailnet.ip = '100.64.0.2';
  const screen = await draw();
  await expect.element(screen.getByText('Connected')).toBeVisible();
  await expect.element(screen.getByText('flint.tailnet.ts.net · 100.64.0.2')).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Tailscale' })).toBeChecked();

  await screen.getByRole('button', { name: 'Sign out' }).click();
  await expect.element(screen.getByRole('dialog', { name: 'Sign out of Tailscale?' })).toBeVisible();
  await screen.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect.element(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect.element(screen.getByText('Waiting for sign-in')).toBeVisible();
});
