// What a person can do with a share that is there: connect, pause, edit, delete, and its accounts.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbSharePage } from '@/features/usb-share/page';
import type { SavedShare, UsbStatus } from '@/features/usb-share/schema';
import type * as Ubus from '@/lib/ubus';
import { absent, disk, part, share, status } from './usb-fixtures';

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

const backups = share('mf_1', 'TimeMachine', '/mnt/usb-3f2a/TimeMachine', {
  type: 'tm',
  people: [{ name: 'backup', write: true }],
});
const family = share('mf_2', 'Family', '/mnt/usb-3f2a/Family', {
  people: [
    { name: 'anna', write: true },
    { name: 'ben', write: false },
  ],
});
/** 24 December 2026, noon. */
const NOON = new Date(2026, 11, 24, 12).getTime() / 1000;

const has = (more: Partial<UsbStatus> = {}): void => {
  router.status = status({
    host: 'milkflint',
    shares: [backups, family],
    accounts: ['backup', 'anna', 'ben', 'cleo'].map((name) => ({ name })),
    ...more,
  });
};
/** The router does what the page asks, and then it has this. */
const then = (more: Partial<UsbStatus>): void => {
  router.answer.mockImplementation(() => {
    has(more);
    return { ok: true, section: 'mf_2' };
  });
};
const withFamily = (more: Partial<SavedShare>): Partial<UsbStatus> => ({ shares: [backups, { ...family, ...more }] });

type Page = Awaited<ReturnType<typeof render>>;
const show = async (): Promise<Page> =>
  render(
    <TooltipProvider>
      <UsbSharePage />
    </TooltipProvider>,
  );
const press = (screen: Page, name: string): Promise<void> => screen.getByRole('button', { name, exact: true }).click();
const more = async (screen: Page, name: string, action: string): Promise<void> => {
  await screen.getByLabelText(`More for ${name}`).click();
  await press(screen, action);
};
const edit = async (more: Partial<UsbStatus> = {}, name = 'Family'): Promise<Page> => {
  has(more);
  const screen = await show();
  await press(screen, `Edit ${name}`);
  await expect.element(screen.getByRole('dialog', { name: `Edit “${name}”` })).toBeVisible();
  return screen;
};
const sent = (method: string): unknown => router.answer.mock.calls.find(([name]) => name === method)?.[1];

beforeEach(() => {
  has();
  router.answer.mockReset();
  router.answer.mockImplementation((method) => {
    throw new Error(`no answer for ${method}`);
  });
});
afterEach(cleanup);

test('the line under the title says if sharing is on', async () => {
  has({
    shares: [backups, family, share('mf_3', 'Films', '/mnt/usb-3f2a/Films', { paused: NOON })],
    disks: [{ ...disk, shares: ['mf_1', 'mf_2', 'mf_3'] }],
  });
  const screen = await show();
  await expect.element(screen.getByText('Sharing is on')).toBeVisible();
  await expect.element(screen.getByText('2 active, 1 paused')).toBeVisible();
});

test('without an active share, sharing is not on', async () => {
  has({ shares: [{ ...family, paused: NOON }] });
  const screen = await show();
  await expect.element(screen.getByText('All shares are paused.')).toBeVisible();
  await cleanup();
  has({ disks: [], absent: [{ ...absent, shares: ['mf_2'] }], shares: [family] });
  await expect.element((await show()).getByText('No share is active now.')).toBeVisible();
});

test('pause asks first, then offers Resume', async () => {
  then(withFamily({ paused: NOON }));
  const screen = await show();
  await press(screen, 'Pause Family');
  await expect.element(screen.getByRole('dialog', { name: 'Pause “Family”?' })).toBeVisible();
  await expect
    .element(screen.getByText('Devices cannot open it until you resume. The settings, accounts and files stay.'))
    .toBeVisible();
  await expect.element(screen.getByText('Other shares on this router disconnect for a few seconds.')).toBeVisible();
  expect(router.answer).not.toHaveBeenCalled();
  await press(screen, 'Pause');
  await expect.element(screen.getByText('“Family” is paused.')).toBeVisible();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('share_pause', { section: 'mf_2', paused: true });
  await expect.element(screen.getByText('Paused since 24 December. Settings and files are safe.')).toBeVisible();
  await expect.element(screen.getByText('Family', { exact: true })).toHaveFocus();
  await expect.element(screen.getByRole('button', { name: 'How to connect to Family' })).not.toBeInTheDocument();

  // Another share is active, so Resume asks first.
  router.answer.mockClear();
  then({});
  await press(screen, 'Resume Family');
  await expect.element(screen.getByText('Other shares disconnect for a few seconds.')).toBeVisible();
  await press(screen, 'Resume');
  await expect.element(screen.getByText('“Family” is on again.')).toBeVisible();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('share_pause', { section: 'mf_2', paused: false });
});

test('resume does not ask if no other share is active', async () => {
  has({ shares: [{ ...family, paused: 1 }] });
  then({ shares: [family] });
  const screen = await show();
  await expect.element(screen.getByText('Paused. Settings and files are safe.')).toBeVisible();
  await press(screen, 'Resume Family');
  await expect.element(screen.getByText('“Family” is on again.')).toBeVisible();
  await press(screen, 'Hide this message');
  await expect.element(screen.getByText('“Family” is on again.')).not.toBeInTheDocument();
});

test('while the router works, the shares have no buttons', async () => {
  let done: (answer: unknown) => void = () => undefined;
  router.answer.mockReturnValue(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  const screen = await show();
  await press(screen, 'Pause Family');
  await press(screen, 'Pause');
  await expect.element(screen.getByText('Applying…').first()).toBeVisible();
  await expect.element(screen.getByText('This takes a few seconds.').first()).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Edit Family' })).not.toBeInTheDocument();
  done({ ok: false, error: 'busy' });
  await expect.element(screen.getByText('A disk format is still running.')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Edit Family' })).toBeVisible();
});

test('edit without a change does not call the router', async () => {
  const screen = await edit();
  await expect.element(screen.getByRole('heading', { name: 'Edit “Family”' })).toHaveFocus();
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Family');
  await expect.element(screen.getByText('Family, on Samsung T7')).toBeVisible();
  await expect.element(screen.getByText('To share another folder, add a new share.')).toBeVisible();
  await expect.element(screen.getByLabelText('Access for anna')).toHaveValue('1');
  await expect.element(screen.getByLabelText('Access for ben')).toHaveValue('0');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Nothing changed.')).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.answer).not.toHaveBeenCalled();
});

test('edit takes a person off the share, and says it', async () => {
  then(withFamily({ people: [{ name: 'anna', write: true }] }));
  const screen = await edit();
  await press(screen, 'Remove ben from this share');
  await expect.element(screen.getByText('ben cannot open “Family” after you save.')).toBeVisible();
  await press(screen, 'Save');
  await expect.element(screen.getByText('Saved. Devices can connect again.')).toBeVisible();
  expect(sent('share_save')).toEqual({
    section: 'mf_2',
    dev: '',
    id: '',
    path: '',
    make: false,
    type: 'shared',
    name: 'Family',
    access: 'accounts',
    people: [{ name: 'anna', write: true, password: '' }],
    guestWrite: false,
    show: true,
  });
});

test('edit gives a person a new password, and names the other shares of the account', async () => {
  then({});
  const screen = await edit({ shares: [{ ...backups, people: [{ name: 'anna', write: true }] }, family] });
  await press(screen, 'Change the password of anna');
  await expect
    .element(
      screen.getByText('anna uses this account for: TimeMachine, Family. Devices must sign in again with the new password.'),
    )
    .toBeVisible();
  await screen.getByLabelText('New password for anna').fill('short');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Use at least 8 characters.')).toBeVisible();
  await screen.getByLabelText('New password for anna').fill('long-enough');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Saved. Devices can connect again.')).toBeVisible();
  expect(sent('share_save')).toMatchObject({
    people: [
      { name: 'anna', password: 'long-enough' },
      { name: 'ben', password: '' },
    ],
  });
});

test('edit needs a person, or a pause', async () => {
  const screen = await edit();
  await press(screen, 'Remove anna from this share');
  await press(screen, 'Remove ben from this share');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Choose at least one person. Or pause the share.')).toBeVisible();
  await press(screen, 'Add a person');
  await expect.element(screen.getByLabelText('Account', { exact: true })).toHaveFocus();
});

test('a new name warns about saved connections, and for Time Machine about the backup disk', async () => {
  then({ shares: [{ ...backups, name: 'Mac' }, family] });
  const screen = await edit();
  await screen.getByLabelText('Name on the network').fill('Home');
  await expect
    .element(
      screen.getByText(
        'Saved connections to “Family” stop working. Devices must connect again with the new name. The folder on the disk keeps its name.',
      ),
    )
    .toBeVisible();
  await press(screen, 'Cancel');
  await press(screen, 'Edit TimeMachine');
  await expect.element(screen.getByText('Who can open it?')).not.toBeInTheDocument();
  await screen.getByLabelText('Name on the network').fill('Mac');
  await expect.element(screen.getByText('The Mac loses its backup disk.')).toBeVisible();
  router.answer.mockImplementation(() => {
    has({ shares: [{ ...backups, name: 'Mac' }, family] });
    return { ok: true, section: 'mf_1' };
  });
  await press(screen, 'Save');
  await expect.element(screen.getByRole('heading', { name: 'Next: add the disk on your Mac' })).toBeVisible();
});

test('a refused change opens the dialog again, with what the person typed', async () => {
  router.answer.mockReturnValue({ ok: false, error: 'name' });
  const screen = await edit();
  await screen.getByLabelText('Name on the network').fill('Home');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Another share has this name. It can be paused. Choose another.')).toBeVisible();
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Home');
});

test('a paused share can be changed, and stays paused', async () => {
  then(withFamily({ paused: NOON, show: false }));
  const screen = await edit(withFamily({ paused: NOON }));
  await expect.element(screen.getByText('The share is paused. The changes apply after you resume.')).toBeVisible();
  await screen.getByRole('switch', { name: 'Show this share in the network list' }).click();
  await press(screen, 'Save');
  await expect.element(screen.getByText('Saved. The changes apply after you resume.')).toBeVisible();
});

test('a share whose folder is gone gets a folder again', async () => {
  router.answer.mockImplementation((method) => {
    if (method === 'folder_list') return { ok: true, mode: 'tree', folders: ['Photos'], more: false, skipped: false };
    has();
    return { ok: true, section: 'mf_2' };
  });
  has(withFamily({ missing: true }));
  const screen = await show();
  await expect.element(screen.getByText('Folder not found')).toBeVisible();
  await expect.element(screen.getByText('The folder Family is not on the disk.')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Pause Family' })).not.toBeInTheDocument();
  await press(screen, 'Edit Family');
  await expect.element(screen.getByText('The folder Family is not on the disk. Choose the folder again.')).toBeVisible();
  await screen.getByLabelText('Folder', { exact: true }).selectOptions('p:Photos');
  await expect.element(screen.getByLabelText('Name on the network')).toHaveValue('Family');
  await press(screen, 'Save');
  await expect.element(screen.getByText('Saved. Devices can connect again.')).toBeVisible();
  expect(sent('share_save')).toMatchObject({ section: 'mf_2', dev: 'sda', id: '125000000 A1B2', path: 'Photos', make: false });
});

test('delete keeps the files, and can remove the account', async () => {
  then({ shares: [backups], accounts: [{ name: 'backup' }, { name: 'anna' }] });
  has({ shares: [backups, family, share('mf_3', 'Old', '/mnt/usb-9999/Old')] });
  const screen = await show();
  await more(screen, 'Family', 'Delete the share Family');
  await expect.element(screen.getByRole('dialog', { name: 'Delete the share “Family”?' })).toBeVisible();
  await expect.element(screen.getByText('The files stay on the disk, in the folder Family.')).toBeVisible();
  // anna is also in the share Old.
  await expect.element(screen.getByRole('checkbox')).toHaveAccessibleName('Also remove the account ben. No other share uses it.');
  await screen.getByRole('checkbox').click();
  await press(screen, 'Delete share');
  await expect.element(screen.getByText('“Family” is deleted. Its files are still on Samsung T7.')).toBeVisible();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('share_delete', { section: 'mf_2', accounts: ['ben'] });
});

test('delete offers a pause instead', async () => {
  const screen = await show();
  await more(screen, 'Family', 'Delete the share Family');
  await press(screen, 'Pause instead');
  await expect.element(screen.getByRole('dialog', { name: 'Pause “Family”?' })).toBeVisible();
});

test('the menu of a share closes with Escape and with a press outside it', async () => {
  const screen = await show();
  const details = screen.getByRole('button', { name: 'Details of Family' });
  await screen.getByLabelText('More for Family').click();
  await expect.element(details).toBeVisible();
  await screen.getByRole('heading', { name: 'USB sharing' }).click();
  await expect.element(details).not.toBeInTheDocument();
  await screen.getByLabelText('More for Family').click();
  await expect.element(details).toBeVisible();
  details.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await expect.element(details).not.toBeInTheDocument();
  await expect.element(screen.getByLabelText('More for Family')).toHaveFocus();
});

test('how to connect gives the addresses, and not the password of an old account', async () => {
  const screen = await show();
  await press(screen, 'How to connect to Family');
  const dialog = screen.getByRole('dialog', { name: 'Connect to “Family”' });
  await expect.element(dialog.getByText('smb://milkflint.local/Family')).toBeVisible();
  await expect.element(dialog.getByText('\\\\milkflint\\Family')).toBeVisible();
  await expect.element(dialog.getByText('Sign in with:')).toBeVisible();
  expect(dialog.getByText('Use the password of this account.').elements()).toHaveLength(2);
  expect(dialog.element().textContent).not.toMatch(/••/);
});

test('an address can be copied on a page without https, as on the router', async () => {
  vi.stubGlobal('isSecureContext', false);
  let copied = '';
  const listen = (): void => {
    if (document.activeElement instanceof HTMLTextAreaElement) copied = document.activeElement.value;
  };
  document.addEventListener('copy', listen);
  const screen = await show();
  await press(screen, 'How to connect to Family');
  await press(screen, 'Copy the Mac address');
  await expect.element(screen.getByText('Copied')).toBeVisible();
  expect(copied).toBe('smb://milkflint.local/Family');
  await expect.element(screen.getByRole('button', { name: 'Copy the Mac address' })).toHaveFocus();
  document.removeEventListener('copy', listen);
  vi.unstubAllGlobals();
});

test('how to connect tells what guests can do', async () => {
  has(withFamily({ access: 'both', show: false }));
  const screen = await show();
  await press(screen, 'How to connect to Family');
  await expect
    .element(screen.getByText('Everyone on your home network can open the files without a password. To change files, sign in:'))
    .toBeVisible();
  await expect.element(screen.getByText('This share is not in the network list. Type the address.')).toBeVisible();
  await press(screen, 'Close');
  await cleanup();
  has(withFamily({ access: 'guests', people: [], guestWrite: true }));
  const again = await show();
  await press(again, 'How to connect to Family');
  await expect
    .element(again.getByText('No password is needed. Everyone on your home network can open and change the files.'))
    .toBeVisible();
});

test('after a new share, the card shows how to connect, with the new password', async () => {
  has({ shares: [], disks: [{ ...disk, shares: [], parts: [{ ...part, used: 1e9 }] }] });
  router.answer.mockImplementation((method) => {
    if (method === 'folder_list') return { ok: true, mode: 'empty', folders: [], more: false, skipped: false };
    has({ shares: [{ ...family, people: [{ name: 'dora', write: true }] }], disks: [{ ...disk, shares: ['mf_2'] }] });
    return { ok: true, section: 'mf_2' };
  });
  const screen = await show();
  await press(screen, 'Add a share…');
  await press(screen, 'Next');
  await screen.getByRole('textbox', { name: 'Folder', exact: true }).fill('Family');
  await press(screen, 'Next');
  await press(screen, 'Next');
  await screen.getByLabelText('Name of the new account').fill('dora');
  await screen.getByLabelText('Password', { exact: true }).fill('a-new-password');
  await press(screen, 'Start sharing');
  await expect.element(screen.getByRole('heading', { name: '“Family” is ready. This is how devices connect' })).toHaveFocus();
  await expect.element(screen.getByText('••••••••')).toBeVisible();
  await press(screen, 'Show or hide the password');
  await expect.element(screen.getByText('a-new-password')).toBeVisible();
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  await press(screen, 'Copy the password');
  expect(copied).toHaveBeenCalledExactlyOnceWith('a-new-password');
  await expect.element(screen.getByText('Copied')).toBeVisible();
  await press(screen, 'Done');
  await expect.element(screen.getByText('smb://milkflint.local/Family')).not.toBeInTheDocument();
  // Also later, until the page is loaded again.
  await press(screen, 'How to connect to Family');
  await expect.element(screen.getByText('••••••••')).toBeVisible();
});

test('details of a share say what it is and who can open it', async () => {
  has(withFamily({ access: 'both' }));
  const screen = await show();
  await more(screen, 'Family', 'Details of Family');
  const dialog = screen.getByRole('dialog');
  await expect.element(dialog.getByText('Samsung T7, folder Family')).toBeVisible();
  await expect.element(dialog.getByText('anna can change files · ben can only read · guests can only read')).toBeVisible();
  await expect.element(dialog.getByText('Shows this share')).toBeVisible();
  await dialog.getByText('Technical details').click();
  await expect.element(dialog.getByText(/\/mnt\/usb-3f2a\/Family/)).toBeVisible();
  expect(dialog.element().textContent).not.toContain('Connected now');
});

test('the accounts say which shares use them', async () => {
  has({ shares: [backups, { ...family, paused: NOON }] });
  const screen = await show();
  const accounts = screen.getByRole('region', { name: 'Accounts' });
  await expect
    .element(accounts)
    .toHaveTextContent(
      'Accountsbackup · TimeMachine (backups)Removeanna · Family (paused)Removeben · Family (paused)Removecleo · Not used by a shareRemove',
    );
});

test('an account in use stays, and another one can be removed', async () => {
  then({ accounts: [{ name: 'anna' }] });
  const screen = await show();
  await press(screen, 'Remove the account anna');
  await expect.element(screen.getByRole('dialog', { name: 'anna is in use' })).toBeVisible();
  await expect.element(screen.getByText('anna is used by Family. Take anna off this share first.')).toBeVisible();
  await press(screen, 'Close');
  expect(router.answer).not.toHaveBeenCalled();
  await press(screen, 'Remove the account cleo');
  await expect.element(screen.getByText('Its files stay on the disk.')).toBeVisible();
  await press(screen, 'Remove');
  await expect.element(screen.getByText('The account cleo is removed.')).toBeVisible();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('delete_account', { name: 'cleo' });
});

test('a share on no disk is under Other shares, with only Delete', async () => {
  has({ shares: [family, share('cfg2', 'old', '/mnt/sda1'), share('', 'byhand', '/srv/files')] });
  then({ shares: [family] });
  const screen = await show();
  const other = screen.getByRole('region', { name: 'Other shares' });
  await expect.element(other).toHaveTextContent('Other sharesold/mnt/sda1Deletebyhand/srv/files');
  await other.getByRole('button', { name: 'Delete the share old' }).click();
  await expect.element(screen.getByText('The files stay on the disk, in the folder /mnt/sda1.')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Pause instead' })).not.toBeInTheDocument();
  await press(screen, 'Delete share');
  await expect.element(screen.getByText('“old” is deleted. Its files are still on the disk.')).toBeVisible();
  expect(router.answer).toHaveBeenCalledExactlyOnceWith('share_delete', { section: 'cfg2', accounts: [] });
});

test('the old form and its switch are gone', async () => {
  const screen = await show();
  await expect.element(screen.getByText('Family', { exact: true })).toBeVisible();
  for (const text of ['Network sharing', 'Samba shares', 'Share accounts'])
    await expect.element(screen.getByText(text)).not.toBeInTheDocument();
  await expect.element(screen.getByLabelText('Folder for TVs')).toBeVisible();
});
