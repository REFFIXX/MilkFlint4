import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DiskCard, type DiskCardProps } from '@/features/usb-share/disk-card';
import { NetworkCard } from '@/features/usb-share/network-card';
import type { AbsentDisk, DiskPart, SavedShare, UsbDisk } from '@/features/usb-share/schema';

const part: DiskPart = {
  name: 'sda1',
  bytes: 1000e9,
  mount: '/mnt/usb-3f2a91c0',
  folder: '/mnt/usb-3f2a91c0',
  used: 388e9,
  total: 985e9,
  free: 597e9,
  fstype: 'ext4',
  label: 'HOLIDAY',
  uuid: '3f2a91c0-5b1e-4c77-9a0d-2e6f8b41d3aa',
  healthy: true,
  ready: 'ready',
};
const disk: UsbDisk = {
  name: 'sda',
  id: '1953525168 S5T7NX0R4F2A',
  model: 'Samsung T7',
  ssd: true,
  port: 1,
  serial: 'S5T7NX0R4F2A',
  label: '',
  bytes: 1000e9,
  blank: false,
  part: 'sda1',
  ejected: false,
  shares: [],
  parts: [part],
};
const absent: AbsentDisk = {
  key: '3f2a91c0',
  model: 'Samsung T7',
  bytes: 1000e9,
  serial: '4F2A',
  ssd: true,
  folder: '/mnt/usb-3f2a91c0',
  shares: ['mf_1', 'mf_2'],
};
const shares: SavedShare[] = [
  {
    section: 'mf_1',
    name: 'TimeMachine',
    path: '/mnt/usb-3f2a91c0/TimeMachine',
    readOnly: false,
    guest: false,
    users: ['backup'],
    kind: 'timemachine',
    type: 'tm',
    access: 'accounts',
    people: [{ name: 'backup', write: true }],
    guestWrite: false,
    show: true,
    paused: 0,
    missing: false,
  },
  {
    section: 'mf_2',
    name: 'Family',
    path: '/mnt/usb-3f2a91c0/Family',
    readOnly: false,
    guest: false,
    users: ['anna', 'ben'],
    kind: 'share',
    type: 'shared',
    access: 'accounts',
    people: [
      { name: 'anna', write: true },
      { name: 'ben', write: true },
    ],
    guestWrite: false,
    show: true,
    paused: 0,
    missing: false,
  },
  {
    section: 'mf_3',
    name: 'Films',
    path: '/mnt/usb-8c41d7e2/Films',
    readOnly: true,
    guest: true,
    users: [],
    kind: 'share',
    type: 'shared',
    access: 'guests',
    people: [],
    guestWrite: false,
    show: true,
    paused: 0,
    missing: false,
  },
];
const shared: UsbDisk = { ...disk, shares: ['mf_1', 'mf_2'] };

const card = (of: UsbDisk | AbsentDisk, more: Partial<DiskCardProps> = {}): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <DiskCard
        disk={of}
        shares={shares}
        sharing
        onAddShare={vi.fn()}
        onFormat={vi.fn()}
        onEject={() => Promise.resolve(undefined)}
        onForget={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onCheckAgain={vi.fn()}
        {...more}
      />
    </TooltipProvider>,
  );

afterEach(async () => {
  await cleanup();
  await page.viewport(1400, 1000);
});

test('an empty disk asks for a format first', async () => {
  const onFormat = vi.fn();
  const blank = { ...disk, blank: true, part: '', parts: [] };
  const screen = await card(blank, { onFormat });
  await expect.element(screen.getByText('New', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('heading', { name: 'This disk is empty' })).toBeVisible();
  await expect.element(screen.getByText('Format it before you use it.')).toBeVisible();
  await expect.element(screen.getByText(/Add a share/)).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Format this disk…' }).click();
  expect(onFormat).toHaveBeenCalledExactlyOnceWith(blank);
});

test('a disk with files and no share shows the steps, and offers a share', async () => {
  const onAddShare = vi.fn();
  const screen = await card(disk, { onAddShare });
  await expect.element(screen.getByText('Ready', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('heading', { name: 'This disk is ready' })).toBeVisible();
  await expect.element(screen.getByText('HOLIDAY · 597 GB free')).toBeVisible();
  const steps = screen.getByRole('list', { name: 'Setup of Samsung T7' });
  await expect.element(steps).toHaveTextContent('Connected: yesPrepared: yesShared: not yet');
  await expect.element(screen.getByRole('meter')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Add a share…' }).click();
  expect(onAddShare).toHaveBeenCalledExactlyOnceWith(disk);
});

test('a disk that is formatted and has no files says so', async () => {
  const screen = await card({ ...disk, parts: [{ ...part, used: 1e9, free: 984e9 }] });
  await expect.element(screen.getByRole('heading', { name: 'Next: add a share' })).toBeVisible();
  await expect.element(screen.getByText('The disk is empty and ready.')).toBeVisible();
  await expect.element(screen.getByText('Empty · 984 GB free')).toBeVisible();
});

test('a disk that is not mounted shows no free space', async () => {
  const screen = await card({ ...disk, parts: [{ ...part, mount: '', used: 0, total: 0, free: 0 }] });
  await expect.element(screen.getByRole('heading', { name: 'This disk is ready' })).toBeVisible();
  await expect.element(screen.getByText('HOLIDAY', { exact: true })).toBeVisible();
  await expect.element(screen.getByText(/ free/)).not.toBeInTheDocument();
});

test('a disk with shares that is not mounted has no space bar', async () => {
  const screen = await card({ ...shared, parts: [{ ...part, mount: '', used: 0, total: 0, free: 0 }] });
  await expect.element(screen.getByText('Family', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('meter')).not.toBeInTheDocument();
});

test('a disk with shares shows its space and its own shares, without technical names', async () => {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const screen = await card(shared, { onEdit, onDelete });
  await expect.element(screen.getByText('Connected', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('meter', { name: 'Space on Samsung T7' })).toHaveTextContent('597 GB free');
  await expect.element(screen.getByText('Serial ends in 4F2A')).toBeVisible();
  await expect.element(screen.getByText('USB port 1')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Eject Samsung T7' })).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Details of Samsung T7' })).toBeVisible();
  await expect.element(screen.getByText('Time Machine · backup')).toBeVisible();
  await expect.element(screen.getByText('Shared folder · anna, ben')).toBeVisible();
  await expect.element(screen.getByText('Films')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('button', { name: 'Add a share on Samsung T7' })).toBeVisible();
  expect(screen.container.textContent).not.toMatch(/\/mnt\/|sda1/);
  await screen.getByRole('button', { name: 'Edit Family' }).click();
  await screen.getByRole('button', { name: 'Delete the share Family' }).click();
  expect(onEdit).toHaveBeenCalledExactlyOnceWith(shares[1]);
  expect(onDelete).toHaveBeenCalledExactlyOnceWith(shares[1]);
});

test('the shares are off while the sharing switch is off', async () => {
  const screen = await card(shared, { sharing: false });
  await expect.element(screen.getByText('Off', { exact: true }).first()).toBeVisible();
  await expect.element(screen.getByText('On', { exact: true })).not.toBeInTheDocument();
});

test('a disk that the router cannot open can be checked again or erased', async () => {
  const onCheckAgain = vi.fn();
  const screen = await card(
    { ...disk, part: '', parts: [{ ...part, mount: '', fstype: '', ready: 'unreadable' }] },
    { onCheckAgain },
  );
  await expect.element(screen.getByText('Cannot open', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Erase and format…' })).toBeVisible();
  await expect.element(screen.getByText(/Add a share/)).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Check again' }).click();
  expect(onCheckAgain).toHaveBeenCalledOnce();
});

test('an ejected disk can be unplugged', async () => {
  const off = { ...part, mount: '', used: 0, total: 0, free: 0 };
  const screen = await card({ ...shared, ejected: true, parts: [off] });
  await expect.element(screen.getByText('Safe to unplug', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('You can unplug Samsung T7 now.')).toBeVisible();
  await expect.element(screen.getByText('Not connected', { exact: true }).first()).toBeVisible();
  await expect.element(screen.getByRole('meter')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('button', { name: /Eject/ })).not.toBeInTheDocument();
});

test('an absent disk keeps its shares, and can be forgotten', async () => {
  const onForget = vi.fn();
  const screen = await card(absent, { onForget });
  await expect.element(screen.getByText('Not connected', { exact: true }).first()).toBeVisible();
  await expect.element(screen.getByText('TimeMachine', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('Family', { exact: true })).toBeVisible();
  await expect.element(screen.getByText(/USB port/)).not.toBeInTheDocument();
  await expect.element(screen.getByRole('meter')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('button', { name: /Eject/ })).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Forget Samsung T7' }).click();
  await expect
    .element(screen.getByText(/The router removes the disk and its shares \(TimeMachine, Family\) from its settings\./))
    .toBeVisible();
  await screen.getByRole('button', { name: 'Forget this disk' }).click();
  expect(onForget).toHaveBeenCalledExactlyOnceWith(absent);
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('an NTFS disk is like any other disk, with a warning symbol after its name', async () => {
  const screen = await card({ ...disk, parts: [{ ...part, fstype: 'ntfs', healthy: false }] });
  await expect.element(screen.getByText('Ready', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('Its files stay when you share it.')).toBeVisible();
  await expect.element(screen.getByText(/Read only/)).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'About the format of this disk' }).click();
  await expect
    .element(screen.getByRole('tooltip'))
    .toHaveTextContent(
      'This disk uses a Windows file system (NTFS). Reliability on this router is not guaranteed. Keep a copy of important files.',
    );
});

test('eject asks first, and says when a device uses the disk', async () => {
  const onEject = vi.fn<DiskCardProps['onEject']>().mockResolvedValueOnce('in_use').mockResolvedValueOnce(undefined);
  const screen = await card(shared, { onEject });
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await expect.element(screen.getByRole('dialog', { name: 'Eject Samsung T7?' })).toBeVisible();
  await expect.element(screen.getByText('Its files will not be available on the network.')).toBeVisible();
  expect(onEject).not.toHaveBeenCalled();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByRole('dialog', { name: 'A device is using this disk now' })).toBeVisible();
  await expect.element(screen.getByText('Safe to unplug')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Try again' }).click();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(onEject).toHaveBeenCalledTimes(2);
  expect(onEject).toHaveBeenLastCalledWith(shared);
});

test('eject says when the disk was disconnected, and looks at the disks again after that', async () => {
  const onCheckAgain = vi.fn();
  const screen = await card(shared, { onEject: () => Promise.resolve('changed'), onCheckAgain });
  await screen.getByRole('button', { name: 'Eject Samsung T7' }).click();
  await screen.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.element(screen.getByText('The disk was disconnected. Connect it again to continue.')).toBeVisible();
  expect(onCheckAgain).not.toHaveBeenCalled();
  await screen.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(onCheckAgain).toHaveBeenCalledOnce();
});

test('the technical names are only in the details', async () => {
  const onFormat = vi.fn();
  const screen = await card(shared, { onFormat });
  await screen.getByRole('button', { name: 'Details of Samsung T7' }).click();
  const dialog = screen.getByRole('dialog', { name: 'Samsung T7' });
  await expect.element(dialog.getByText('388 GB used, 597 GB free')).toBeVisible();
  await expect.element(dialog.getByText('Ends in 4F2A')).toBeVisible();
  await expect
    .element(dialog.getByText('No errors found by the file system. This is not a full test of the disk.'))
    .toBeVisible();
  await dialog.getByText('Technical details').click();
  await expect.element(dialog.getByText(/sda1/)).toBeVisible();
  await expect.element(dialog.getByText(/\/mnt\/usb-3f2a91c0/)).toBeVisible();
  await dialog.getByText('Advanced').click();
  await dialog.getByRole('button', { name: 'Format this disk…' }).click();
  expect(onFormat).toHaveBeenCalledExactlyOnceWith(shared);
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('a disk with no serial number and no known port leaves those lines out', async () => {
  const screen = await card({ ...disk, model: '', serial: '', port: 0 });
  await expect.element(screen.getByRole('heading', { name: 'USB disk' })).toBeVisible();
  await expect.element(screen.getByText(/Serial|USB port/)).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Details of USB disk' }).click();
  await expect.element(screen.getByText('Size')).toBeVisible();
  await expect.element(screen.getByText(/Serial number|USB port/)).not.toBeInTheDocument();
});

test('the buttons are off while the router works, and a format shows on its disk', async () => {
  const screen = await card(shared, { locked: true, working: true });
  await expect.element(screen.getByText('Working', { exact: true })).toBeVisible();
  for (const button of screen.getByRole('button').elements()) expect(button).toBeDisabled();
});

test('the drawing is beside the disk on a wide page, and above it on a phone', async () => {
  const screen = await card(shared);
  const place = (): { art: DOMRect; name: DOMRect } => ({
    art: screen.getByRole('button', { name: 'Eject Samsung T7' }).element().getBoundingClientRect(),
    name: screen.getByRole('heading', { name: 'Samsung T7' }).element().getBoundingClientRect(),
  });
  expect(place().art.right).toBeLessThan(place().name.left);
  await page.viewport(390, 844);
  expect(place().art.bottom).toBeLessThan(place().name.top);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

test('only the home network can reach the shares', async () => {
  const screen = await render(<NetworkCard />);
  await expect.element(screen.getByRole('heading', { name: 'Who can reach the shares' })).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Home network' })).toBeChecked();
  expect(screen.getByText('Coming soon').elements()).toHaveLength(3);
  for (const zone of screen.getByRole('switch').elements()) expect(zone).toBeDisabled();
});
