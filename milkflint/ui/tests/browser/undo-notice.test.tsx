// The automatic undo's notice: silent while the router answers, a countdown when it doesn't.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { UndoNotice } from '@/components/undo-notice';
import type * as Ubus from '@/lib/ubus';
import { resumeUndo, watchUndo } from '@/lib/undo';

const call = vi.hoisted(() => vi.fn<(object: string, method: string) => Promise<unknown>>());
vi.mock('@/lib/ubus', async (importOriginal) => ({ ...(await importOriginal<typeof Ubus>()), call }));

afterEach(async () => {
  await cleanup();
  call.mockReset();
});

test('nothing shows while the router answers', async () => {
  call.mockResolvedValue({ in_time: true });
  const screen = await render(<UndoNotice />);
  watchUndo(60, false, 10);
  await vi.waitFor(() => {
    expect(call).toHaveBeenCalledWith('milkflint.undo', 'confirm', {}, expect.anything());
  });
  expect(screen.container.textContent).toBe('');
});

test('a router that does not answer shows the time left, and the notice goes when it answers', async () => {
  call.mockRejectedValueOnce(new Error('unreachable')).mockResolvedValue({ in_time: true });
  const screen = await render(<UndoNotice />);
  watchUndo(180, true, 10);
  await expect.element(screen.getByText('The router doesn’t answer')).toBeVisible();
  await expect.element(screen.getByText(/join it again now/)).toBeVisible();
  await expect.element(screen.getByText(/^(3:00|2:5\d)$/)).toBeVisible();
  await expect.element(screen.getByText('The router doesn’t answer'), { timeout: 4000 }).not.toBeInTheDocument();
});

test('a change that was undone is said once, until it is dismissed', async () => {
  call.mockImplementation((_object, method) =>
    Promise.resolve(method === 'status' ? { left: null, undone: { at: 1, configs: ['network', 'wireless'] } } : { ok: true }),
  );
  const screen = await render(<UndoNotice />);
  await resumeUndo();
  await expect.element(screen.getByText(/put the network and Wi-Fi settings back/)).toBeVisible();
  await screen.getByRole('button', { name: 'Dismiss' }).click();
  expect(call).toHaveBeenCalledWith('milkflint.undo', 'seen', {}, expect.anything());
  await expect.element(screen.getByText('Your last change was undone')).not.toBeInTheDocument();
});
