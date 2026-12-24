import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbSharePage } from '@/features/usb-share/page';
import type * as Ubus from '@/lib/ubus';

const format = vi.hoisted(() => vi.fn<(params: Record<string, unknown>) => unknown>());

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (object: string, method: string, params: Record<string, unknown>, schema: { parse: (v: unknown) => unknown }) => {
      if (object === 'milkflint.usb' && method === 'status') {
        return Promise.resolve(
          schema.parse({
            host: 'MilkFlint4',
            enabled: false,
            dlna: false,
            folders: true,
            disks: [
              {
                name: 'sda',
                id: '125000000 A1B2',
                model: 'Samsung T7',
                ssd: true,
                port: 1,
                part: 'sda1',
                serial: 'A1B2',
                label: '',
                bytes: 64_000_000_000,
                blank: false,
                shares: ['mf_1', 'mf_2'],
                parts: [
                  {
                    name: 'sda1',
                    bytes: 63_000_000_000,
                    mount: '/mnt/usb-3f2a',
                    folder: '/mnt/usb-3f2a',
                    used: 20_000_000_000,
                    total: 62_000_000_000,
                    free: 39_000_000_000,
                    fstype: 'ext4',
                    label: 'DATA',
                    uuid: '3f2a91c0-5b1e-4c77-9a0d-2e6f8b41d3aa',
                    healthy: true,
                    ready: 'ready',
                  },
                ],
              },
              {
                name: 'sdb',
                id: '62500000',
                model: '',
                ssd: false,
                port: 2,
                part: '',
                serial: '',
                label: 'STICK',
                bytes: 32_000_000_000,
                blank: false,
                shares: [],
                parts: [],
              },
            ],
            absent: [],
            shares: [
              { section: 'mf_1', name: 'usb', path: '/mnt/usb-3f2a', readOnly: true, guest: false, users: [], kind: 'share' },
              {
                section: 'mf_2',
                name: 'photos',
                path: '/mnt/usb-3f2a/Photos',
                readOnly: true,
                guest: true,
                users: [],
                kind: 'share',
              },
              { section: 'cfg2', name: 'old', path: '/mnt/', readOnly: true, guest: false, users: [], kind: 'share' },
            ],
            accounts: [{ name: 'anna' }],
            dlna_path: '',
            format: { state: 'idle', message: '', mount: '' },
          }),
        );
      }
      if (object === 'milkflint.usb' && method === 'format') {
        return Promise.resolve(schema.parse(format(params)));
      }
      if (object === 'milkflint.usb' && method === 'format_status') {
        return Promise.resolve(schema.parse({ state: 'error', message: 'mount', mount: '' }));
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

test('format sends the disk that the dialog shows, and says when it changed', async () => {
  format.mockReturnValueOnce({ ok: false, error: 'changed' });
  const screen = await render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
  await screen.getByRole('button', { name: 'Format…' }).first().click();
  await expect.element(screen.getByText('sda · 59.6 GB · DATA · serial number A1B2')).toBeVisible();
  await expect.element(screen.getByText('This also deletes the shares of this disk: usb, photos.')).toBeVisible();
  await screen.getByLabelText('Type sda to confirm').fill('sda');
  await screen.getByRole('button', { name: 'Format disk' }).click();
  await expect.element(screen.getByText(/Nothing was erased/)).toBeVisible();
  await expect.element(screen.getByText(/The router settings did not change/)).toBeVisible();
  await expect.element(screen.getByText('The disk is not formatted')).toBeVisible();
  await expect.element(screen.getByText(/previous working config/)).not.toBeInTheDocument();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(format).toHaveBeenCalledExactlyOnceWith({ dev: 'sda', fs: 'ext4', confirm: 'sda', id: '125000000 A1B2' });
});

test('a format that worked is not called a failed format when only the mount failed', async () => {
  format.mockReturnValueOnce({ ok: true, started: true });
  const screen = await render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
  await screen.getByRole('button', { name: 'Format…' }).first().click();
  await screen.getByLabelText('Type sda to confirm').fill('sda');
  await screen.getByRole('button', { name: 'Format disk' }).click();
  await expect.element(screen.getByText('The disk is formatted, but not mounted')).toBeVisible();
  await expect.element(screen.getByText('The disk is not formatted')).not.toBeInTheDocument();
  await expect.element(screen.getByText(/A format deletes the shares/)).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('a new share starts with no name and no folder, and an old share of every disk can be changed', async () => {
  const screen = await render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveValue('');
  await expect.element(screen.getByLabelText('Folder path')).toHaveValue('');
  await expect.element(screen.getByRole('button', { name: 'Add share' })).toBeDisabled();
  await screen.getByRole('button', { name: 'Edit' }).last().click();
  await expect.element(screen.getByText(/This covers every disk/)).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Save share' })).toBeDisabled();
  await screen.getByLabelText('Disk', { exact: true }).selectOptions('/mnt/usb-3f2a');
  await expect.element(screen.getByRole('button', { name: 'Save share' })).toBeEnabled();
});
