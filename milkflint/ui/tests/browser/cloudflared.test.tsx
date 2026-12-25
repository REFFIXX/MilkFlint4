// The Cloudflare Tunnel page: install, paste a token, turn on, read the error.
// The pretend router answers milkflint.cloudflared.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CloudflaredPage } from '@/features/cloudflared/page';
import type * as Ubus from '@/lib/ubus';

const TOKEN = btoa('{"a":"0123","t":"11111111-2222-3333-4444-555555555555","s":"c2VjcmV0"}');
const fresh = {
  installed: false,
  installing: false,
  install_error: '',
  enabled: false,
  has_token: false,
  tunnel: '',
  state: 'off',
  connections: 0,
  error_time: 0,
  error_text: '',
};
const router = vi.hoisted(() => ({ status: {}, refuse: '', sent: [] as unknown[] }));

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (object: string, method: string, params: Record<string, unknown>, schema: { parse: (v: unknown) => unknown }) => {
      if (object !== 'milkflint.cloudflared') throw new real.UbusError(object, method, real.UbusStatus.methodNotFound);
      if (method !== 'status') router.sent.push([method, params]);
      if (router.refuse === '') {
        if (method === 'install') Object.assign(router.status, { installing: true });
        if (method === 'set_enabled') {
          const on = params['enabled'] === true;
          Object.assign(router.status, { enabled: on, state: on ? 'connected' : 'off', connections: on ? 4 : 0 });
        }
        if (method === 'set_token') {
          const has = params['token'] !== '';
          Object.assign(router.status, { has_token: has, tunnel: has ? '11111111-2222-3333-4444-555555555555' : '' });
          if (!has) Object.assign(router.status, { enabled: false, state: 'off' });
        }
      }
      return Promise.resolve(schema.parse({ ...router.status, refused: router.refuse }));
    },
  };
});

beforeEach(() => {
  router.status = { ...fresh };
  router.refuse = '';
  router.sent = [];
});

afterEach(async () => {
  await cleanup();
});

async function draw(status: Record<string, unknown> = {}): Promise<Awaited<ReturnType<typeof render>>> {
  Object.assign(router.status, status);
  const screen = await render(
    <TooltipProvider>
      <CloudflaredPage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByRole('heading', { name: 'Cloudflare Tunnel', level: 1 })).toBeVisible();
  return screen;
}

test('without the program the switch is locked and the page offers the install', async () => {
  const screen = await draw();
  await expect.element(screen.getByRole('switch', { name: 'Cloudflare Tunnel' })).toBeDisabled();
  await screen.getByRole('button', { name: 'Install cloudflared' }).click();
  await expect.element(screen.getByRole('button', { name: 'Installing…' })).toBeDisabled();
  expect(router.sent).toEqual([['install', {}]]);
});

test('the token is taken from the pasted command, the field is emptied, and the tunnel turns on', async () => {
  const screen = await draw({ installed: true });
  const toggle = screen.getByRole('switch', { name: 'Cloudflare Tunnel' });
  await expect.element(toggle).toBeDisabled();
  const field = screen.getByLabelText('Tunnel token');
  await expect.element(field).toHaveAttribute('type', 'password');

  await field.fill('not a token');
  await screen.getByRole('button', { name: 'Save token' }).click();
  await expect.element(screen.getByText('That is not a tunnel token.', { exact: false })).toBeVisible();
  expect(router.sent).toEqual([]);

  await field.fill(`sudo cloudflared service install ${TOKEN}`);
  await screen.getByRole('button', { name: 'Save token' }).click();
  await expect.element(screen.getByText('Saved for tunnel 11111111-2222-3333-4444-555555555555')).toBeVisible();
  await expect.element(field).toHaveValue('');
  expect(router.sent).toEqual([['set_token', { token: TOKEN }]]);

  await toggle.click();
  await expect.element(screen.getByText('4 connections to Cloudflare.', { exact: false })).toBeVisible();
});

test('a token the router refuses stays in the field', async () => {
  const screen = await draw({ installed: true });
  router.refuse = 'bad_token';
  const field = screen.getByLabelText('Tunnel token');
  await field.fill(TOKEN);
  await screen.getByRole('button', { name: 'Save token' }).click();
  await expect.element(screen.getByRole('alert').getByText('That is not a tunnel token.', { exact: false })).toBeVisible();
  await expect.element(field).toHaveValue(TOKEN);
});

test('a tunnel that cannot connect shows the last error and what to do', async () => {
  const screen = await draw({
    installed: true,
    enabled: true,
    has_token: true,
    state: 'failing',
    error_time: 1_798_158_558,
    error_text: 'Register tunnel error from server side error="Failed to get tunnel" connIndex=0 event=0 ip=198.41.192.227',
  });
  await expect.element(screen.getByText('Cannot connect', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('Register tunnel error from server side: Failed to get tunnel')).toBeVisible();
  await expect.element(screen.getByText('Cloudflare does not accept this token.', { exact: false })).toBeVisible();
});

test('after an upgrade the page asks for the install again, and the tunnel can still be turned off', async () => {
  const screen = await draw({ enabled: true, has_token: true, state: 'stopped' });
  await expect.element(screen.getByText('Install cloudflared again')).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Cloudflare Tunnel' })).toBeEnabled();
});

test('removing the token asks first and turns the tunnel off', async () => {
  const screen = await draw({ installed: true, enabled: true, has_token: true, state: 'connected', connections: 4 });
  await screen.getByRole('button', { name: 'Remove token' }).click();
  const dialog = screen.getByRole('dialog', { name: 'Remove the tunnel token?' });
  await expect.element(dialog).toBeVisible();
  expect(router.sent).toEqual([]);
  await dialog.getByRole('button', { name: 'Remove token' }).click();
  await expect.element(screen.getByText('The tunnel is off.', { exact: false })).toBeVisible();
  expect(router.sent).toEqual([['set_token', { token: '' }]]);
});
