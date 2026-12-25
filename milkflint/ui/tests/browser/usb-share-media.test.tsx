// Media libraries: folders for TVs, with no network share.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbSharePage } from '@/features/usb-share/page';
import type { UsbStatus } from '@/features/usb-share/schema';
import type * as Ubus from '@/lib/ubus';
import { absent, disk, share, status } from './usb-fixtures';

type Params = Record<string, unknown>;

const router = vi.hoisted(
  (): { status: unknown; answer: ReturnType<typeof vi.fn<(method: string, params: Params) => unknown>> } => ({
    status: undefined,
    answer: vi.fn<(method: string, params: Params) => unknown>(),
  }),
);

vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<typeof Ubus>()),
  call: (_object: string, method: string, params: Params, schema: { parse: (v: unknown) => unknown }) =>
    Promise.resolve(method === 'status' ? router.status : router.answer(method, params)).then((answer) => schema.parse(answer)),
}));

const films = share('mf_media_1', 'Films', '/mnt/usb-3f2a/Films', { type: 'media', access: 'guests', people: [], show: false });
const family = share('mf_2', 'Family', '/mnt/usb-3f2a/Family');
/** 24 December 2026, noon. */
const NOON = new Date(2026, 11, 24, 12).getTime() / 1000;
const FOLDERS = ['Films', 'Films/Old', 'Photos'];

const has = (more: Partial<UsbStatus> = {}): void => {
  router.status = status({
    host: 'milkflint',
    shares: [family, films],
    disks: [{ ...disk, shares: ['mf_2', 'mf_media_1'] }],
    ...more,
  });
};
/** The router lists its folders, does what the page asks, and then it has this. */
const then = (more: Partial<UsbStatus>, folders: Record<string, unknown> = { '': { mode: 'tree', folders: FOLDERS } }): void => {
  router.answer.mockImplementation((method, params) => {
    if (method === 'folder_list') return { ok: true, ...(folders[String(params['path'])] as object) };
    has(more);
    return { ok: true, section: 'mf_media_1' };
  });
};
type Page = Awaited<ReturnType<typeof render>>;
const show = async (): Promise<Page> =>
  render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
const press = (screen: Page, name: string): Promise<void> => screen.getByRole('button', { name, exact: true }).click();
const sent = (method: string): unknown => router.answer.mock.calls.find(([name]) => name === method)?.[1];
const openMedia = async (): Promise<Page> => {
  const screen = await show();
  await press(screen, 'Add a share on Samsung T7');
  await screen.getByRole('radio', { name: /^Media library/ }).click();
  await press(screen, 'Next');
  await expect.element(screen.getByRole('dialog', { name: 'Which folder has your media?' })).toBeVisible();
  return screen;
};
const folder = (screen: Page) => screen.getByLabelText('Folder', { exact: true });

beforeEach(() => {
  has();
  router.answer.mockReset();
  then({});
});
afterEach(cleanup);

test('a media library is the second type, and has 2 steps with no name and no people', async () => {
  const screen = await show();
  await press(screen, 'Add a share on Samsung T7');
  const types = screen.getByRole('radio').elements();
  expect(types.map((type) => type.closest('label')?.textContent)).toEqual([
    'Shared folderOpen, add and change files from computers and phones.',
    'Media libraryPlay videos, music and photos on TVs and players at home.',
    'Time MachineBack up Macs to a folder on this disk.',
  ]);
  await screen.getByRole('radio', { name: /^Media library/ }).click();
  await expect.element(screen.getByText('Add a share on Samsung T7 · Step 1 of 2')).toBeVisible();
  await press(screen, 'Next');
  await expect.element(screen.getByText('Add a share on Samsung T7 · Step 2 of 2')).toBeVisible();
  await expect
    .element(
      screen.getByText(
        'TVs and players on your home network can play these files. No password is needed, and nobody can change the files.',
      ),
    )
    .toBeVisible();
  await expect.element(screen.getByLabelText('Name on the network')).not.toBeInTheDocument();
  await press(screen, 'Start sharing');
  await expect.element(screen.getByText('Choose a folder.')).toBeVisible();
  expect(sent('share_save')).toBeUndefined();
});

test('Start sharing sends the folder, and then the card says what to do on the TV', async () => {
  has({ shares: [family], disks: [{ ...disk, shares: ['mf_2'] }] });
  const screen = await openMedia();
  await folder(screen).selectOptions('p:Films');
  await press(screen, 'Start sharing');
  await expect.element(screen.getByRole('heading', { name: '“Films” is ready for TVs and players' })).toHaveFocus();
  expect(sent('share_save')).toMatchObject({ type: 'media', dev: 'sda', id: disk.id, path: 'Films', make: false });
  await expect
    .element(screen.getByText('On the TV or player, open the media app and choose “MilkFlint”. No password is needed.'))
    .toBeVisible();
  await press(screen, 'Done');
  await expect.element(screen.getByText(/On the TV or player/)).not.toBeInTheDocument();
});

test('an empty disk gets the folder Media', async () => {
  then({}, { '': { mode: 'empty', folders: [] } });
  const screen = await openMedia();
  await expect.element(screen.getByRole('textbox', { name: 'Folder', exact: true })).toHaveValue('Media');
});

test('the folder field says what TVs can also play', async () => {
  has({ shares: [share('mf_2', 'Old', '/mnt/usb-3f2a/Films/Old'), films] });
  const screen = await openMedia();
  await folder(screen).selectOptions('p:Films');
  await expect.element(screen.getByText('This folder is also shared as Films (Media library).')).toBeVisible();
  await expect
    .element(screen.getByText('It includes Old, shared as Old. TVs and players can then also play the files in it.'))
    .toBeVisible();
});

test('a media library is no place where people have access', async () => {
  const screen = await show();
  await press(screen, 'Add a share on Samsung T7');
  await press(screen, 'Next');
  await folder(screen).selectOptions('p:Films/Old');
  await expect.element(screen.getByText('Shares Samsung T7 › Films › Old and everything in it.')).toBeVisible();
  await expect.element(screen.getByText(/People with access/)).not.toBeInTheDocument();
  // Its name is not a name on the network, so a share can also have it.
  await folder(screen).selectOptions('p:Films');
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Films');
  await press(screen, 'Next');
  await expect.element(screen.getByRole('dialog', { name: 'Who can open it?' })).toBeVisible();
});

test('its row has Pause, Details and Delete, and says that no password is needed', async () => {
  const screen = await show();
  await expect.element(screen.getByText('Media library · No password')).toBeVisible();
  const row = screen.getByRole('listitem').filter({ hasText: 'Media library' });
  expect(
    row
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['Pause', 'Details', 'Delete…']);
  await cleanup();
  has({ shares: [{ ...films, name: 'Samsung T7', path: '/mnt/usb-3f2a' }] });
  await expect.element((await show()).getByText('Media library, all of Samsung T7 · No password')).toBeVisible();
});

test('pause and resume do not touch the other shares', async () => {
  then({ shares: [family, { ...films, paused: NOON }] });
  const screen = await show();
  await press(screen, 'Pause Films');
  await expect
    .element(screen.getByText('TVs and players cannot play it until you resume. The settings and files stay.'))
    .toBeVisible();
  await expect.element(screen.getByText(/Other shares/)).not.toBeInTheDocument();
  await press(screen, 'Pause');
  await expect.element(screen.getByText('Paused since 24 December. Settings and files are safe.')).toBeVisible();
  expect(sent('share_pause')).toEqual({ section: 'mf_media_1', paused: true });
  router.answer.mockClear();
  then({});
  await press(screen, 'Resume Films');
  await expect.element(screen.getByText('“Films” is on again.')).toBeVisible();
  expect(sent('share_pause')).toEqual({ section: 'mf_media_1', paused: false });
});

test('pause of a share does not warn about a media library, because it does not stop', async () => {
  const screen = await show();
  await press(screen, 'Pause Family');
  await expect.element(screen.getByRole('dialog', { name: 'Pause “Family”?' })).toBeVisible();
  await expect.element(screen.getByText(/Other shares/)).not.toBeInTheDocument();
});

test('delete keeps the files', async () => {
  then({ shares: [family] });
  const screen = await show();
  await press(screen, 'Delete the share Films');
  await expect.element(screen.getByText('The router forgets this share: its folder and its settings.')).toBeVisible();
  await expect.element(screen.getByText(/Other shares/)).not.toBeInTheDocument();
  await press(screen, 'Delete share');
  await expect.element(screen.getByText('“Films” is deleted. Its files are still on Samsung T7.')).toBeVisible();
  expect(sent('share_delete')).toEqual({ section: 'mf_media_1', accounts: [] });
});

test('details say how to play it, and offer a shared folder for the same folder', async () => {
  has({ shares: [{ ...films, name: 'Old', path: '/mnt/usb-3f2a/Films/Old' }] });
  const screen = await show();
  await press(screen, 'Details of Old');
  const dialog = screen.getByRole('dialog');
  await expect.element(dialog.getByText('Samsung T7, folder Films/Old')).toBeVisible();
  await expect.element(dialog.getByText('Not needed. Nobody can change the files.')).toBeVisible();
  await expect.element(dialog.getByText(/choose “MilkFlint”/)).toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  await expect.element(dialog.getByText('Network list')).not.toBeInTheDocument();
  await press(screen, 'Also share it as a Shared folder…');
  await expect.element(screen.getByRole('dialog', { name: 'Which folder do you want to share?' })).toBeVisible();
  await expect.element(screen.getByText('Add a share on Samsung T7 · Step 2 of 4')).toBeVisible();
  await expect.element(folder(screen)).toHaveValue('p:Films/Old');
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Old');
  // The person can still choose another folder.
  await folder(screen).selectOptions('p:Photos');
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Photos');
});

test('the same on a large disk, and for the complete disk', async () => {
  const levels = (folders: string[]): unknown => ({ mode: 'levels', folders });
  then({}, { '': levels(['Films', 'Music']), Films: levels(['New', 'Old']), 'Films/Old': levels([]) });
  has({ shares: [{ ...films, name: 'Old', path: '/mnt/usb-3f2a/Films/Old' }] });
  const screen = await show();
  await press(screen, 'Details of Old');
  await press(screen, 'Also share it as a Shared folder…');
  await expect.element(screen.getByLabelText('Folder inside Films (optional)')).toHaveValue('p:Films/Old');
  await expect.element(screen.getByLabelText('Folder inside Old (optional)')).toHaveValue('');
  await cleanup();
  has({ shares: [{ ...films, name: 'Samsung T7', path: '/mnt/usb-3f2a' }] });
  const again = await show();
  // The card of the disk has a button with the same name.
  await again.getByRole('listitem').getByRole('button', { name: 'Details of Samsung T7' }).click();
  await press(again, 'Also share it as a Shared folder…');
  await expect.element(folder(again)).toHaveValue('d:');
});

test('without its disk, a media library cannot also be a shared folder', async () => {
  has({ disks: [], absent: [{ ...absent, shares: ['mf_media_1'], folder: '/mnt/usb-3f2a' }], shares: [films] });
  const screen = await show();
  await press(screen, 'Details of Films');
  await expect.element(screen.getByRole('button', { name: 'Also share it as a Shared folder…' })).toBeDisabled();
});
