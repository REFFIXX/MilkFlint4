import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbSharePage } from '@/features/usb-share/page';
import type { AbsentDisk, DiskPart, SavedShare, UsbDisk, UsbStatus } from '@/features/usb-share/schema';
import type * as Ubus from '@/lib/ubus';

type Params = Record<string, unknown>;
type Answer = (method: string, params: Params) => unknown;

// What the router says now, and its answer to each method that changes something.
const router = vi.hoisted((): { status: unknown; reads: number; answer: ReturnType<typeof vi.fn<Answer>> } => ({
  status: undefined,
  reads: 0,
  answer: vi.fn<Answer>(),
}));

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (_object: string, method: string, params: Params, schema: { parse: (v: unknown) => unknown }) => {
      if (method === 'status') {
        router.reads++;
        if (router.status === undefined) return Promise.reject(new real.UnreachableError(undefined));
        return Promise.resolve(schema.parse(router.status));
      }
      if (method === 'folders') return Promise.resolve(schema.parse({ folders: ['Photos', 'Backups'] }));
      return Promise.resolve(router.answer(method, params)).then((answer) => schema.parse(answer));
    },
  };
});

const part: DiskPart = {
  name: 'sda1',
  bytes: 1000e9,
  mount: '/mnt/usb-3f2a',
  folder: '/mnt/usb-3f2a',
  used: 388e9,
  total: 985e9,
  free: 597e9,
  fstype: 'ext4',
  label: 'DATA',
  uuid: '3f2a91c0-5b1e-4c77-9a0d-2e6f8b41d3aa',
  healthy: true,
  ready: 'ready',
};
const off = { ...part, mount: '', used: 0, total: 0, free: 0 };
const disk: UsbDisk = {
  name: 'sda',
  id: '125000000 A1B2',
  model: 'Samsung T7',
  ssd: true,
  port: 1,
  serial: 'A1B2',
  label: '',
  bytes: 64_000_000_000,
  blank: false,
  part: 'sda1',
  ejected: false,
  shares: ['mf_1', 'mf_2'],
  parts: [part],
};
const absent: AbsentDisk = {
  key: '8c41d7e2',
  model: 'WD Elements',
  bytes: 4000e9,
  serial: '91C0',
  ssd: false,
  folder: '/mnt/usb-8c41',
  shares: ['mf_3'],
};
const share = (section: string, name: string, path: string): SavedShare => ({
  section,
  name,
  path,
  readOnly: true,
  guest: false,
  users: [],
  kind: 'share',
});
const shares = [
  share('mf_1', 'usb', '/mnt/usb-3f2a'),
  share('mf_2', 'photos', '/mnt/usb-3f2a/Photos'),
  share('mf_3', 'films', '/mnt/usb-8c41/Films'),
  share('cfg2', 'old', '/mnt/'),
  share('', 'byhand', '/srv/files'),
];

const has = (more: Partial<UsbStatus>): void => {
  router.status = {
    host: 'MilkFlint4',
    enabled: true,
    dlna: false,
    folders: true,
    disks: [disk],
    absent: [],
    shares,
    accounts: [{ name: 'anna' }],
    dlna_path: '',
    format: { state: 'idle', message: '', mount: '' },
    ...more,
  };
};

/** Only the timers of the page: the test itself still waits in real time. */
const stopTime = (): void => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
};
const seconds = (n: number): Promise<unknown> => vi.advanceTimersByTimeAsync(n * 1000);

const show = (): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );

beforeEach(() => {
  has({});
  router.reads = 0;
  router.answer.mockReset();
  router.answer.mockImplementation((method) => {
    throw new Error(`no answer for ${method}`);
  });
});

afterEach(async () => {
  await cleanup();
  vi.useRealTimers();
});

test('without a disk, the page says where one shows', async () => {
  has({ disks: [], shares: [] });
  const screen = await show();
  await expect.element(screen.getByText(/^No USB disk found\. Connect one to the router/)).toBeVisible();
  await expect.element(screen.getByText('Connect a USB disk to share it with the devices in your home.')).toBeVisible();
  await expect.element(screen.getByText('Other shares')).not.toBeInTheDocument();
});

test('connected disks come first, then absent disks with shares, then the free port', async () => {
  has({ absent: [absent, { ...absent, key: '1234', model: 'Old stick', shares: [] }] });
  const screen = await show();
  await expect.element(screen.getByRole('heading', { name: 'USB sharing', level: 1 })).toBeVisible();
  await expect.element(screen.getByText('Share your disks with the devices in your home.')).toBeVisible();
  await expect.element(screen.getByText('One USB port is free. Connect another disk and it shows here.')).toBeVisible();
  await expect.element(screen.getByText('Old stick')).not.toBeInTheDocument();
  const headings = screen
    .getByRole('heading', { level: 2 })
    .elements()
    .map((heading) => heading.textContent);
  expect(headings).toEqual([
    'Samsung T7',
    'WD Elements',
    'Who can reach the shares',
    'Samba shares',
    'Share accounts',
    'Other shares',
  ]);
  await expect.element(screen.getByText('Only USB disks show here. The router’s own storage is never offered.')).toBeVisible();
  await expect.element(screen.getByLabelText('Folder for TVs')).toBeVisible();
  await expect.element(screen.getByText('Accounts that can open this share')).toBeVisible();
});

test('with a disk on both ports, no port is free', async () => {
  has({ disks: [disk, { ...disk, name: 'sdb', id: '62500000', model: '', port: 2, shares: [] }] });
  const screen = await show();
  await expect.element(screen.getByRole('heading', { name: 'USB disk', exact: true })).toBeVisible();
  await expect.element(screen.getByText(/One USB port is free/)).not.toBeInTheDocument();
});

test('eject names the disk that the card shows, and then it can be unplugged', async () => {
  router.answer.mockImplementation(() => {
    has({ disks: [{ ...disk, ejected: true, parts: [off] }] });
    return { ok: true };
  });
  const screen = await show();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByText('You can unplug Samsung T7 now.')).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('eject', { dev: 'sda', id: '125000000 A1B2' });
});

test('a disk in use is not ejected, and eject can be tried again', async () => {
  router.answer.mockReturnValue({ ok: false, error: 'in_use' });
  const screen = await show();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByRole('dialog', { name: 'A device is using this disk now' })).toBeVisible();
  await expect.element(screen.getByText('Safe to unplug')).not.toBeInTheDocument();
  await expect.element(screen.getByText('Couldn’t save')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Try again' }).click();
  await vi.waitFor(() => {
    expect(router.answer).toHaveBeenCalledTimes(2);
  });
  await expect.element(screen.getByRole('dialog', { name: 'A device is using this disk now' })).toBeVisible();
});

test('the message about a disconnected disk stays until the person closes it', async () => {
  stopTime();
  router.answer.mockImplementation(() => {
    has({ disks: [] });
    return { ok: false, error: 'changed' };
  });
  const screen = await show();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByText('The disk was disconnected. Connect it again to continue.')).toBeVisible();
  await seconds(20);
  await expect.element(screen.getByText('The disk was disconnected. Connect it again to continue.')).toBeVisible();
  await screen.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(screen.getByText(/^No USB disk found/)).toBeVisible();
});

test('eject closes its dialog when a format runs or the router does not answer', async () => {
  router.answer.mockReturnValueOnce({ ok: false, error: 'busy' });
  const screen = await show();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByText('A disk format is still running.')).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByText('no answer for eject')).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('forget names the absent disk by its key', async () => {
  has({ absent: [absent] });
  router.answer.mockImplementation(() => {
    has({ absent: [], shares: shares.slice(0, 2) });
    return { ok: true };
  });
  const screen = await show();
  await screen.getByRole('button', { name: 'Forget WD Elements' }).click();
  await screen.getByRole('button', { name: 'Forget this disk' }).click();
  await expect.element(screen.getByRole('heading', { name: 'WD Elements' })).not.toBeInTheDocument();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('forget', { key: '8c41d7e2' });
});

test('add a share on a mounted disk opens the form with that disk, and mounts nothing', async () => {
  const screen = await show();
  await screen.getByRole('button', { name: 'Add a share on Samsung T7' }).click();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveFocus();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toBeInViewport();
  await expect.element(screen.getByLabelText('Disk', { exact: true })).toHaveValue('/mnt/usb-3f2a');
  await expect.element(screen.getByLabelText('Folder path')).toHaveValue('/mnt/usb-3f2a');
  await expect.element(screen.getByRole('option', { name: 'Photos' })).toBeInTheDocument();
  expect(router.answer).not.toHaveBeenCalled();
});

test('add a share mounts the disk first if it is not mounted', async () => {
  has({ disks: [{ ...disk, shares: [], parts: [off] }], shares: [] });
  router.answer.mockImplementation(() => {
    has({ disks: [{ ...disk, shares: [] }], shares: [] });
    return { ok: true, mount: '/mnt/usb-3f2a' };
  });
  const screen = await show();
  await screen.getByRole('button', { name: 'Add a share…' }).click();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveFocus();
  await expect.element(screen.getByLabelText('Disk', { exact: true })).toHaveValue('/mnt/usb-3f2a');
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('mount', { dev: 'sda1', on: true });
});

test('the share form stays as it is when the disk cannot be mounted', async () => {
  has({ disks: [{ ...disk, shares: [], parts: [off] }], shares: [] });
  router.answer.mockReturnValue({ ok: false, mount: '' });
  const screen = await show();
  await screen.getByRole('button', { name: 'Add a share…' }).click();
  await expect.element(screen.getByText('Could not mount sda1.')).toBeVisible();
  await expect.element(screen.getByLabelText('Folder path')).toHaveValue('');
});

test('edit on a card opens its share in the form', async () => {
  router.answer.mockReturnValue({ ok: true });
  const screen = await show();
  await screen.getByRole('button', { name: 'Edit photos' }).click();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveFocus();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveValue('photos');
  await expect.element(screen.getByLabelText('Folder path')).toHaveValue('/mnt/usb-3f2a/Photos');
  await screen.getByRole('button', { name: 'Save share' }).click();
  await expect.element(screen.getByText('Share “photos” updated.')).toBeVisible();
  expect(router.answer.mock.calls[0]?.[0]).toBe('save_share');
  expect(router.answer.mock.calls[0]?.[1]).toMatchObject({ section: 'mf_2', name: 'photos', remove: false });
});

test('delete on a card asks first, and removes that share', async () => {
  router.answer.mockReturnValue({ ok: true });
  const screen = await show();
  await screen.getByRole('button', { name: 'Delete the share photos' }).click();
  await expect.element(screen.getByText('Delete share “photos”?')).toBeVisible();
  expect(router.answer).not.toHaveBeenCalled();
  await screen.getByRole('button', { name: 'Delete share', exact: true }).click();
  await expect.element(screen.getByText('Share “photos” removed.')).toBeVisible();
  expect(router.answer.mock.calls[0]?.[1]).toMatchObject({ section: 'mf_2', name: 'photos', remove: true });
});

test('a share on no disk is under Other shares, and one without a section cannot be deleted', async () => {
  has({ absent: [absent] });
  router.answer.mockReturnValue({ ok: true });
  const screen = await show();
  const other = screen.getByRole('region', { name: 'Other shares' });
  await expect.element(other).toHaveTextContent('Other sharesold/mnt/Deletebyhand/srv/files');
  await other.getByRole('button', { name: 'Delete the share old' }).click();
  await screen.getByRole('button', { name: 'Delete share', exact: true }).click();
  await expect.element(screen.getByText('Share “old” removed.')).toBeVisible();
  expect(router.answer.mock.calls[0]?.[1]).toMatchObject({ section: 'cfg2', remove: true });
});

test('check again reads the disks again', async () => {
  has({ disks: [{ ...disk, part: '', shares: [], parts: [{ ...off, fstype: '' }] }], shares: [] });
  const screen = await show();
  await expect.element(screen.getByText('Cannot open')).toBeVisible();
  has({ disks: [{ ...disk, shares: [] }], shares: [] });
  await screen.getByRole('button', { name: 'Check again' }).click();
  await expect.element(screen.getByRole('heading', { name: 'This disk is ready' })).toBeVisible();
});

/** Open the format dialog from the details of the disk, and start the format. */
const startFormat = async (screen: Awaited<ReturnType<typeof show>>): Promise<void> => {
  await screen.getByRole('button', { name: 'Details of Samsung T7' }).click();
  await screen.getByText('Advanced').click();
  await screen.getByRole('button', { name: 'Format this disk…' }).click();
  await expect.element(screen.getByText('sda · 59.6 GB · DATA · serial number A1B2')).toBeVisible();
  await expect.element(screen.getByText('This also deletes the shares of this disk: usb, photos.')).toBeVisible();
  await screen.getByLabelText('Type sda to confirm').fill('sda');
  await screen.getByRole('button', { name: 'Format disk' }).click();
};

test('format sends the disk that the dialog shows, and says when it changed', async () => {
  router.answer.mockReturnValueOnce({ ok: false, error: 'changed' });
  const screen = await show();
  await startFormat(screen);
  await expect.element(screen.getByText(/Nothing was erased/)).toBeVisible();
  await expect.element(screen.getByText(/The router settings did not change/)).toBeVisible();
  await expect.element(screen.getByText('The disk is not formatted')).toBeVisible();
  await expect.element(screen.getByText(/previous working config/)).not.toBeInTheDocument();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('format', {
    dev: 'sda',
    fs: 'ext4',
    confirm: 'sda',
    id: '125000000 A1B2',
  });
});

test('a format that worked is not called a failed format when only the mount failed', async () => {
  router.answer.mockImplementation((method) =>
    method === 'format' ? { ok: true, started: true } : { state: 'error', message: 'mount', mount: '' },
  );
  const screen = await show();
  await startFormat(screen);
  await expect.element(screen.getByText('The disk is formatted, but not mounted')).toBeVisible();
  await expect.element(screen.getByText('The disk is not formatted')).not.toBeInTheDocument();
  await expect.element(screen.getByText(/A format deletes the shares/)).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('while the page formats a disk, its card says so', async () => {
  let state = 'running';
  router.answer.mockImplementation((method) =>
    method === 'format' ? { ok: true, started: true } : { state, message: '', mount: '' },
  );
  const screen = await show();
  await startFormat(screen);
  await expect.element(screen.getByText('Working', { exact: true })).toBeInTheDocument();
  await expect.element(screen.getByText('Formatting a USB disk')).toBeInTheDocument();
  // The dialog hides the page from screen readers, so look at the button itself.
  expect(screen.container.querySelector('[aria-label="Eject Samsung T7"]')).toBeDisabled();
  // End the format, or the page asks for its state during the next tests too.
  state = 'complete';
  await expect.element(screen.getByText('sda formatted and mounted.')).toBeVisible();
  await expect.element(screen.getByText('Working', { exact: true })).not.toBeInTheDocument();
});

test('after a reload the page does not know which disk is formatted, so all buttons are off', async () => {
  has({ format: { state: 'running', message: 'Formatting', mount: '' } });
  router.answer.mockReturnValue({ state: 'running', message: 'Formatting', mount: '' });
  const screen = await show();
  await expect.element(screen.getByText('Formatting a USB disk')).toBeVisible();
  await expect.element(screen.getByText('Working', { exact: true })).not.toBeInTheDocument();
  for (const name of ['Eject Samsung T7', 'Details of Samsung T7', 'Edit usb', 'Add a share on Samsung T7'])
    await expect.element(screen.getByRole('button', { name })).toBeDisabled();
});

test('a new share starts with no name and no folder', async () => {
  const screen = await show();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveValue('');
  await expect.element(screen.getByLabelText('Folder path')).toHaveValue('');
  await expect.element(screen.getByRole('button', { name: 'Add share', exact: true })).toBeDisabled();
});

test('a disk shows by itself after a person connects it', async () => {
  stopTime();
  has({ disks: [], shares: [] });
  const screen = await show();
  await expect.element(screen.getByText(/^No USB disk found/)).toBeVisible();
  has({ disks: [{ ...disk, shares: [] }], shares: [] });
  await seconds(5);
  await expect.element(screen.getByRole('heading', { name: 'Samsung T7' })).toBeVisible();
});

test('an ejected disk goes away by itself after a person unplugs it', async () => {
  stopTime();
  has({ disks: [{ ...disk, ejected: true, shares: [], parts: [off] }], shares: [] });
  const screen = await show();
  await expect.element(screen.getByText('Safe to unplug')).toBeVisible();
  has({ disks: [], shares: [] });
  await seconds(5);
  await expect.element(screen.getByText(/^No USB disk found/)).toBeVisible();
  await expect.element(screen.getByRole('heading', { name: 'Samsung T7' })).not.toBeInTheDocument();
});

test('an ejected disk with shares is not connected after a person unplugs it', async () => {
  stopTime();
  has({ disks: [{ ...disk, ejected: true, parts: [off] }] });
  const screen = await show();
  await expect.element(screen.getByText('Safe to unplug')).toBeVisible();
  has({ disks: [], absent: [{ ...absent, model: 'Samsung T7', shares: disk.shares }] });
  await seconds(5);
  await expect.element(screen.getByRole('button', { name: 'Forget Samsung T7' })).toBeVisible();
  await expect.element(screen.getByText('Safe to unplug')).not.toBeInTheDocument();
});

test('what a person types and opens stays when the page reads the disks again', async () => {
  stopTime();
  const screen = await show();
  await screen.getByLabelText('Share name', { exact: true }).fill('holiday');
  await screen.getByLabelText('Account name').fill('ben');
  await screen.getByRole('button', { name: 'Details of Samsung T7' }).click();
  await screen.getByText('Technical details').click();
  has({ disks: [{ ...disk, parts: [{ ...part, used: 488e9, free: 497e9 }] }] });
  await seconds(5);
  await expect.element(screen.getByText('488 GB used, 497 GB free')).toBeVisible();
  await expect.element(screen.getByText(/Partition: \/dev\/sda1/)).toBeVisible();
  await screen.getByRole('button', { name: 'Close' }).click();
  await expect.element(screen.getByLabelText('Share name', { exact: true })).toHaveValue('holiday');
  await expect.element(screen.getByLabelText('Account name')).toHaveValue('ben');
});

test('an open format dialog keeps the disk that it showed', async () => {
  stopTime();
  router.answer.mockReturnValueOnce({ ok: false, error: 'changed' });
  const screen = await show();
  await screen.getByRole('button', { name: 'Details of Samsung T7' }).click();
  await screen.getByText('Advanced').click();
  await screen.getByRole('button', { name: 'Format this disk…' }).click();
  await screen.getByLabelText('Type sda to confirm').fill('sda');
  has({ disks: [{ ...disk, id: '999 ZZZZ', model: 'Other disk', serial: 'ZZZZ', shares: [] }] });
  await seconds(5);
  await vi.waitFor(() => {
    expect(screen.container.textContent).toContain('Other disk');
  });
  await expect.element(screen.getByText('sda · 59.6 GB · DATA · serial number A1B2')).toBeVisible();
  await screen.getByRole('button', { name: 'Format disk' }).click();
  await expect.element(screen.getByText(/Nothing was erased/)).toBeVisible();
  expect(router.answer.mock.calls[0]?.[1]).toMatchObject({ dev: 'sda', id: '125000000 A1B2' });
});

test('the page stays when the router does not answer for a moment', async () => {
  stopTime();
  const screen = await show();
  await expect.element(screen.getByRole('heading', { name: 'Samsung T7' })).toBeVisible();
  router.status = undefined;
  await seconds(5);
  expect(router.reads).toBe(2);
  await expect.element(screen.getByRole('heading', { name: 'Samsung T7' })).toBeVisible();
  has({ disks: [], shares: [] });
  await seconds(5);
  await expect.element(screen.getByText(/^No USB disk found/)).toBeVisible();
});

test('the page does not read the disks while it ejects one, and reads them at once after that', async () => {
  stopTime();
  let done: (answer: unknown) => void = () => undefined;
  router.answer.mockReturnValueOnce(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  const screen = await show();
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  const before = router.reads;
  await seconds(20);
  expect(router.reads).toBe(before);
  has({ disks: [{ ...disk, ejected: true, parts: [off] }] });
  done({ ok: true });
  await expect.element(screen.getByText('Safe to unplug')).toBeVisible();
  expect(router.reads).toBe(before + 1);
});

test('while a format runs the page asks only for the format, and reads the disks when it ends', async () => {
  stopTime();
  has({ format: { state: 'running', message: 'Formatting', mount: '' } });
  let state = 'running';
  router.answer.mockImplementation(() => ({ state, message: '', mount: '' }));
  const screen = await show();
  await expect.element(screen.getByText('Formatting a USB disk')).toBeVisible();
  await seconds(20);
  expect(router.reads).toBe(1);
  state = 'complete';
  has({ disks: [{ ...disk, shares: [] }], shares: [] });
  await seconds(1);
  await expect.element(screen.getByRole('heading', { name: 'This disk is ready' })).toBeVisible();
  await expect.element(screen.getByText('Formatting a USB disk')).not.toBeInTheDocument();
});
