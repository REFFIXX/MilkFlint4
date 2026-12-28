import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import * as api from '@/features/backup-reset/api';
import { OwnFiles } from '@/features/backup-reset/own-files';

vi.mock('@/features/backup-reset/api', { spy: true });

beforeEach(() => {
  vi.mocked(api.listOwnFiles).mockResolvedValue([
    { path: '/root/scripts', kb: 12 },
    { path: '/root/old', kb: null },
  ]);
  vi.mocked(api.saveOwnFiles).mockImplementation((paths) => Promise.resolve(paths.map((path) => ({ path, kb: 4 }))));
});
afterEach(async () => {
  await cleanup();
  vi.clearAllMocks();
});

test('a folder comes on the list, and another goes', async () => {
  const screen = await render(<OwnFiles disabled={false} />);
  await expect.element(screen.getByText('12 KB')).toBeVisible();
  await expect.element(screen.getByText('not found')).toBeVisible();
  await screen.getByLabelText('File or folder to keep').fill('/etc/ssh/');
  await screen.getByRole('button', { name: 'Keep this' }).click();
  expect(api.saveOwnFiles).toHaveBeenLastCalledWith(['/root/scripts', '/root/old', '/etc/ssh/']);
  await screen.getByRole('button', { name: 'Take /root/old off the list' }).click();
  expect(api.saveOwnFiles).toHaveBeenLastCalledWith(['/root/scripts', '/etc/ssh/']);
  await expect.element(screen.getByText('/root/old')).not.toBeInTheDocument();
});

test('a path that OpenWrt would not keep is refused, with the reason', async () => {
  const screen = await render(<OwnFiles disabled={false} />);
  const field = screen.getByLabelText('File or folder to keep');
  for (const [path, why] of [
    ['scripts', /full path/],
    ['/root/my scripts', /with spaces/],
    ['/tmp/x', /own storage/],
    ['/root/scripts', /on the list/],
  ] as const) {
    await field.fill(path);
    await expect.element(screen.getByText(why)).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Keep this' })).toBeDisabled();
  }
  expect(api.saveOwnFiles).not.toHaveBeenCalled();
});

test('too much for an upgrade is said', async () => {
  vi.mocked(api.listOwnFiles).mockResolvedValue([{ path: '/root', kb: 40 * 1024 }]);
  const screen = await render(<OwnFiles disabled={false} />);
  await expect.element(screen.getByText(/40\.0 MB is a lot/)).toBeVisible();
});
