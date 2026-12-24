import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbSharePage } from '@/features/usb-share/page';
import type * as Ubus from '@/lib/ubus';

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (object: string, method: string, _params: Record<string, unknown>, schema: { parse: (v: unknown) => unknown }) => {
      if (object === 'milkflint.usb' && method === 'status') {
        return Promise.resolve(
          schema.parse({
            enabled: false,
            dlna: false,
            folders: true,
            disks: [
              {
                name: 'sda',
                bytes: 64_000_000_000,
                blank: false,
                parts: [
                  { name: 'sda1', bytes: 63_000_000_000, mount: '/mnt/sda1', fstype: 'ext4', label: 'DATA', ready: 'ready' },
                ],
              },
              { name: 'sdb', bytes: 32_000_000_000, blank: false, parts: [] },
            ],
            shares: [{ section: 'cfg1', name: 'usb', path: '/mnt/sda1', readOnly: true, guest: false, users: [], kind: 'share' }],
            accounts: [{ name: 'anna' }],
            dlna_path: '',
            format: { state: 'idle', message: '', mount: '' },
          }),
        );
      }
      if (object === 'milkflint.usb' && method === 'folders') {
        return Promise.resolve(schema.parse({ folders: ['Photos', 'Backups'] }));
      }
      throw new real.UbusError(object, method, real.UbusStatus.methodNotFound);
    },
  };
});

afterEach(async () => {
  await cleanup();
});

test('USB sharing shows disk state, accounts, and format', async () => {
  const screen = await render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByRole('heading', { name: 'USB sharing', level: 1 })).toBeVisible();
  await expect.element(screen.getByText(/sda1 · .*ext4 · DATA · Ready/)).toBeVisible();
  await expect.element(screen.getByText(/sdb · .* · Not empty/)).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Format…' }).first()).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Remove' })).toBeVisible();
  await expect.element(screen.getByText('Accounts that can open this share')).toBeVisible();
  await expect.element(screen.getByLabelText('Folder for TVs')).toBeVisible();
  await expect.element(screen.getByLabelText('Share type')).toBeVisible();
});
