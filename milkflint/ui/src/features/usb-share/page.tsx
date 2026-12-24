// USB disks on either port, plus Samba shares.
// Sharing stays off until the switch is on.
import { LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { AddShare } from './add-share';
import { UsbPortArt } from './art';
import { DiskCard, type DiskCardProps, type ShareJob } from './disk-card';
import type { SaveRequest } from './draft';
import {
  type UsbShare,
  accountError,
  diskName,
  diskSummary,
  folderNameOk,
  formatError,
  formatRefusal,
  joinSharePath,
  shareError,
} from './model';
import {
  type AbsentDisk,
  type SavedShare,
  type UsbDisk,
  type UsbStatus,
  formatStatusSchema,
  shareSaveSchema,
  statusSchema,
} from './schema';

/** The router started the format, but something failed. */
class FormatFailedError extends Error {}

/** The format worked, but the router did not mount the disk. */
class NotMountedError extends FormatFailedError {}

async function waitForFormat(): Promise<void> {
  for (let i = 0; i < 600; i++) {
    const status = await call('milkflint.usb', 'format_status', {}, formatStatusSchema);
    if (status.state === 'complete') return;
    if (status.state === 'error' && status.message === 'mount') throw new NotMountedError('Add a share on its card to use it.');
    if (status.state === 'error')
      throw new FormatFailedError(status.message === '' ? 'Format failed.' : `Format failed: ${status.message}.`);
    await new Promise((resolve) => {
      window.setTimeout(resolve, 1000);
    });
  }
  throw new Error('Format is still running. Refresh the page in a minute.');
}

function loadStatus(): Promise<UsbStatus> {
  return call('milkflint.usb', 'status', {}, statusSchema);
}

/** How often the page looks for a disk that a person connected or unplugged. */
const READ_EVERY_MS = 5000;

const blank: UsbShare = { name: '', path: '', readOnly: true, guest: false };

export function UsbSharePage(): ReactElement {
  const [busyKey, setBusyKey] = useState<string>();
  const busy = busyKey !== undefined;
  /** Why the page does not read the disks now: a format runs, or a card shows a message about a disk that is gone. */
  const [waitFor, setWaitFor] = useState<'format' | 'message'>();
  const { data, error, refresh: reload } = usePoll(loadStatus, READ_EVERY_MS, '', !busy && waitFor === undefined);
  /** The disk that gets a new share, as it was when the dialog opened. */
  const [addTo, setAddTo] = useState<UsbDisk>();
  const [job, setJob] = useState<ShareJob & { disk: string; done: boolean }>();
  const [lastData, setLastData] = useState(data);
  if (data !== lastData) {
    setLastData(data);
    if (data?.format?.state === 'running') setWaitFor('format');
    if (job?.done === true) setJob(undefined);
  }
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [draft, setDraft] = useState<UsbShare>(blank);
  const [editingSection, setEditingSection] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SavedShare>();
  const [formatDisk, setFormatDisk] = useState<UsbDisk>();
  const [formatFs, setFormatFs] = useState<'ext4' | 'exfat'>('ext4');
  const [formatConfirm, setFormatConfirm] = useState('');
  /** The disk that this page formats now. */
  const [workingDisk, setWorkingDisk] = useState('');
  const [shareFolders, setShareFolders] = useState<string[]>([]);
  const [shareMount, setShareMount] = useState('');
  const [shareFolder, setShareFolder] = useState('');
  const folderRequest = useRef(0);
  const shareForm = useRef<HTMLElement>(null);
  const shareName = useRef<HTMLInputElement>(null);
  const formatting = data?.format?.state === 'running';
  const locked = busy || formatting || job !== undefined;

  useEffect(() => {
    if (waitFor !== 'format') return;
    const timer = window.setInterval(() => {
      void call('milkflint.usb', 'format_status', {}, formatStatusSchema)
        .then((status) => {
          // This also reads the disks at once.
          if (status.state !== 'running') setWaitFor(undefined);
        })
        .catch(() => undefined);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [waitFor]);
  const [accountName, setAccountName] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const accountProblem = accountName === '' && accountPassword === '' ? undefined : accountError(accountName, accountPassword);
  const problem = shareError(draft);
  const formatShares = (data?.shares ?? []).filter((share) => (formatDisk?.shares ?? []).includes(share.section ?? ''));
  const formatProblem = formatDisk === undefined ? undefined : formatError(formatDisk.name, formatFs, formatConfirm);

  const startDraft = (share: UsbShare, section = ''): void => {
    setDraft(share);
    setEditingSection(section);
    setShareMount('');
    setShareFolder('');
    setShareFolders([]);
  };

  /** Choose the disk of the draft, and read its folders. */
  const chooseMount = (mount: string): void => {
    setShareMount(mount);
    setShareFolder('');
    setShareFolders([]);
    const request = ++folderRequest.current;
    if (mount === '') return;
    setDraft((now) => ({ ...now, path: mount }));
    void call('milkflint.usb', 'folders', { path: mount }, z.object({ folders: z.array(z.string()) }))
      .then((res) => {
        if (request !== folderRequest.current) return;
        setShareFolders(res.folders.filter(folderNameOk).sort((a, b) => a.localeCompare(b)));
      })
      .catch(() => {
        if (request !== folderRequest.current) return;
        setShareFolders([]);
      });
  };

  const showShareForm = (): void => {
    shareForm.current?.scrollIntoView({ block: 'start' });
    shareName.current?.focus({ preventScroll: true });
  };

  const run = async (key: string, fn: () => Promise<unknown>, doneNote?: string): Promise<void> => {
    setBusyKey(key);
    setToast({ phase: 'applying' });
    try {
      await fn();
      setToast({ phase: 'done', nothingChanged: false, note: doneNote });
      reload();
    } catch (err) {
      const started = err instanceof FormatFailedError;
      if (started) {
        setFormatDisk(undefined);
        reload();
      }
      const title = err instanceof NotMountedError ? 'The disk is formatted, but not mounted' : 'The disk is not formatted';
      const hint = started
        ? 'Look at the list of shares. A format deletes the shares of the disk.'
        : 'The router settings did not change.';
      const format = { title, hint };
      setToast({ phase: 'failed', message: errorMessage(err), ...(key.startsWith('format:') ? format : {}) });
    } finally {
      setBusyKey(undefined);
      setWorkingDisk('');
    }
  };

  /** Make a share. Answers with why the router refused, or ''. */
  const saveNewShare = async (request: SaveRequest): Promise<string> => {
    setBusyKey('share_save');
    setToast({ phase: 'idle' });
    setJob({ disk: request.id, makesFolder: request.make, startedAt: Date.now(), done: false });
    let refused = '';
    try {
      const res = await call('milkflint.usb', 'share_save', { ...request }, shareSaveSchema);
      if (!res.ok) refused = res.error ?? 'Could not save the share.';
    } catch (err) {
      refused = errorMessage(err);
    }
    if (refused === '') setAddTo(undefined);
    // The card shows the job until the page has read the new share.
    setJob((now) => (refused === '' && now !== undefined ? { ...now, done: true } : undefined));
    setBusyKey(undefined);
    return refused;
  };

  const eject: DiskCardProps['onEject'] = async (disk) => {
    setBusyKey(`eject:${disk.name}`);
    setToast({ phase: 'applying' });
    try {
      const res = await call(
        'milkflint.usb',
        'eject',
        { dev: disk.name, id: disk.id },
        z.object({ ok: z.boolean(), error: z.string().optional() }),
      );
      if (res.error === 'busy') throw new Error('A disk format is still running.');
      if (!res.ok && res.error !== 'in_use' && res.error !== 'changed') throw new Error(`Could not eject ${diskName(disk)}.`);
      setToast({ phase: 'idle' });
      if (res.error === 'changed') {
        // Read the disks again only after the person closes the message on the card.
        setWaitFor('message');
        return 'changed';
      }
      reload();
      return res.error === 'in_use' ? 'in_use' : undefined;
    } catch (err) {
      setToast({ phase: 'failed', message: errorMessage(err) });
      return undefined;
    } finally {
      setBusyKey(undefined);
    }
  };

  const forget = (disk: AbsentDisk): void => {
    void run(`forget:${disk.key}`, async () => {
      const res = await call(
        'milkflint.usb',
        'forget',
        { key: disk.key },
        z.object({ ok: z.boolean(), error: z.string().optional() }),
      );
      if (res.error === 'busy') throw new Error('A disk format is still running.');
      if (res.error === 'changed') reload();
      if (!res.ok) throw new Error(`Could not forget ${diskName(disk)}.`);
    });
  };

  const editShare = (share: SavedShare): void => {
    startDraft(
      {
        name: share.name,
        path: share.path,
        readOnly: share.readOnly,
        guest: share.guest,
        users: share.users ?? [],
        kind: share.kind ?? 'share',
      },
      share.section,
    );
    showShareForm();
  };

  const connected = data?.disks ?? [];
  /** The same disk can get another name when it is connected again. */
  const addToNow = connected.find((disk) => disk.id === addTo?.id && !disk.ejected);
  const absent = (data?.absent ?? []).filter((disk) => disk.shares.length > 0);
  const onDisks = [...connected, ...absent].flatMap((disk) => disk.shares);
  const otherShares = (data?.shares ?? []).filter((share) => !onDisks.includes(share.section ?? ''));
  const cardProps = {
    shares: data?.shares ?? [],
    sharing: data?.enabled ?? false,
    locked,
    onAddShare: setAddTo,
    onFormat: (disk) => {
      setFormatDisk(disk);
      setFormatFs('ext4');
      setFormatConfirm('');
    },
    onEject: eject,
    onForget: forget,
    onEdit: editShare,
    onDelete: setPendingDelete,
    onCheckAgain: () => {
      setWaitFor(undefined);
      reload();
    },
  } satisfies Omit<DiskCardProps, 'disk'>;

  return (
    <>
      <PageHeader
        title="USB sharing"
        description={
          data !== undefined && connected.length + absent.length === 0
            ? 'Connect a USB disk to share it with the devices in your home.'
            : 'Share your disks with the devices in your home.'
        }
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {(formatting || workingDisk !== '') && (
          <Alert>
            <AlertTitle>Formatting a USB disk</AlertTitle>
            <AlertDescription>
              Wait until that finishes before mounting a disk, changing shares, or turning sharing on.
            </AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {connected.map((disk) => (
              <DiskCard
                key={`${disk.name} ${disk.id}`}
                disk={disk}
                working={workingDisk === disk.name}
                job={job?.disk === disk.id ? job : undefined}
                {...cardProps}
              />
            ))}
            {absent.map((disk) => (
              <DiskCard key={disk.key} disk={disk} {...cardProps} />
            ))}
            {connected.length < 2 && (
              <div className="flex items-center gap-3.5 rounded-xl border-2 border-dashed border-rule px-5 py-4 text-sm text-muted-foreground">
                <UsbPortArt className="size-4.5 shrink-0" />
                <span>
                  {connected.length === 1
                    ? 'One USB port is free. Connect another disk and it shows here.'
                    : 'No USB disk found. Connect one to the router and it shows here in a few seconds. Some large disks need their own power supply.'}
                </span>
              </div>
            )}
            <Card>
              <CardContent>
                <Field
                  id="usb-on"
                  label="Network sharing"
                  {...explain(
                    'Starts Samba so computers can open the shares. Off on a new install: Samba does not run until you turn this on. Guest access lets anyone on the LAN in without a password, so leave it off unless you mean that.',
                    ['milkflint.usb.sharing', 'samba4.@sambashare[0].path'],
                  )}
                >
                  <Switch
                    id="usb-on"
                    checked={data.enabled}
                    disabled={locked}
                    onCheckedChange={(v) => {
                      void run(
                        'enabled',
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'set_enabled',
                            { enabled: v },
                            z.object({ enabled: z.boolean(), error: z.string().optional() }),
                          );
                          if (res.error === 'busy') throw new Error('A disk format is still running.');
                        },
                        v ? 'Network sharing enabled.' : 'Network sharing turned off.',
                      );
                    }}
                  />
                </Field>
                <Field
                  id="usb-dlna"
                  label="DLNA for TVs"
                  {...explain(
                    'Starts MiniDLNA so a TV, including a Tizen TV with a community media app, can browse the USB folders. Computers keep using Samba above. Off until you turn this on. It asks for no account, so it uses only shares that allow guests, or the folder that you choose below. With no folder it stays stopped, so it does not advertise an empty library. The name TVs see is MilkFlint.',
                    ['milkflint.usb.dlna'],
                  )}
                >
                  <Switch
                    id="usb-dlna"
                    checked={data.dlna}
                    disabled={locked}
                    onCheckedChange={(v) => {
                      void run(
                        'dlna',
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'set_dlna',
                            { enabled: v, path: data.dlna_path ?? '' },
                            z.object({ dlna: z.boolean(), ready: z.boolean(), error: z.string().optional() }),
                          );
                          if (res.error === 'busy') throw new Error('A disk format is still running.');
                        },
                        v ? 'DLNA enabled.' : 'DLNA turned off.',
                      );
                    }}
                  />
                </Field>
                {data.dlna && !data.folders && (
                  <p className="text-sm text-warning">
                    DLNA is on, but no share allows guests. Add one, or choose a folder for TVs, then it starts.
                  </p>
                )}
                {data.dlna && data.folders && (
                  <p className="text-sm text-muted-foreground">TVs on the LAN can browse those folders as MilkFlint.</p>
                )}
                <Field
                  id="usb-dlna-path"
                  label="Folder for TVs"
                  {...explain(
                    'MiniDLNA publishes this folder. Every device on the network can then read it. Leave it empty to use the shares that allow guests.',
                    ['milkflint.usb.dlna_path', 'minidlna.config.media_dir'],
                  )}
                >
                  <select
                    id="usb-dlna-path"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                    value={data.dlna_path ?? ''}
                    disabled={locked}
                    onChange={(event) => {
                      const path = event.target.value;
                      void run(
                        'dlna-path',
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'set_dlna',
                            { enabled: data.dlna, path },
                            z.object({ dlna: z.boolean(), ready: z.boolean(), error: z.string().optional() }),
                          );
                          if (res.error === 'busy') throw new Error('A disk format is still running.');
                        },
                        path === '' ? 'TVs will use the shares that allow guests.' : `TVs will browse ${path}.`,
                      );
                    }}
                  >
                    <option value="">Shares that allow guests</option>
                    {data.disks.flatMap((disk) =>
                      disk.parts
                        .filter((part) => part.mount !== '')
                        .map((part) => (
                          <option key={part.name} value={part.mount}>
                            {part.mount}
                          </option>
                        )),
                    )}
                    {data.shares.map((share) => (
                      <option key={`${share.name}-${share.path}`} value={share.path}>
                        {share.name} · {share.path}
                      </option>
                    ))}
                  </select>
                </Field>
              </CardContent>
            </Card>
            <Card ref={shareForm}>
              <CardContent className="flex flex-col gap-3">
                <h2 className="font-medium">Samba shares</h2>
                <Field
                  id="usb-kind"
                  label="Share type"
                  {...explain(
                    'A shared folder is for computers and phones. Time Machine is for Mac backups: it needs an ext4 disk and at least one share account.',
                    ['samba4.@sambashare[0].timemachine', 'samba4.@samba[0].macos'],
                  )}
                >
                  <select
                    id="usb-kind"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                    value={draft.kind ?? 'share'}
                    onChange={(event) => {
                      const kind = event.target.value === 'timemachine' ? 'timemachine' : 'share';
                      setDraft({
                        ...draft,
                        kind,
                        readOnly: kind === 'timemachine' ? false : draft.readOnly,
                        guest: kind === 'timemachine' ? false : draft.guest,
                      });
                    }}
                  >
                    <option value="share">Shared folder</option>
                    <option value="timemachine">Time Machine</option>
                  </select>
                </Field>
                <Field
                  id="usb-name"
                  label="Share name"
                  {...explain('The name computers see on the network.', ['samba4.@sambashare[0].name'])}
                >
                  <Input
                    ref={shareName}
                    id="usb-name"
                    value={draft.name}
                    onChange={(e) => {
                      setDraft({ ...draft, name: e.target.value });
                    }}
                  />
                </Field>
                <Field
                  id="usb-mount"
                  label="Disk"
                  {...explain('A mounted USB partition. Choose the whole disk, or a folder on it.', [
                    'samba4.@sambashare[0].path',
                  ])}
                >
                  <select
                    id="usb-mount"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                    value={shareMount}
                    onChange={(event) => {
                      chooseMount(event.target.value);
                    }}
                  >
                    <option value="">Choose a mounted disk</option>
                    {data.disks.flatMap((disk) =>
                      disk.parts
                        .filter((part) => part.mount !== '')
                        .map((part) => (
                          <option key={part.name} value={part.mount}>
                            {part.label !== undefined && part.label !== '' ? `${part.label} (${part.mount})` : part.mount}
                          </option>
                        )),
                    )}
                  </select>
                </Field>
                {shareMount !== '' && (
                  <Field id="usb-folder" label="Folder on the disk" hint="Leave as the whole disk, or pick a folder.">
                    <select
                      id="usb-folder"
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                      value={shareFolder}
                      onChange={(event) => {
                        const folder = event.target.value;
                        setShareFolder(folder);
                        setDraft({ ...draft, path: joinSharePath(shareMount, folder) });
                      }}
                    >
                      <option value="">Whole disk</option>
                      {shareFolders.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field
                  id="usb-path"
                  label="Folder path"
                  {...explain('A folder under /mnt/. The pickers above fill this in; you can still type a path.', [
                    'samba4.@sambashare[0].path',
                  ])}
                >
                  <Input
                    id="usb-path"
                    value={draft.path}
                    onChange={(e) => {
                      setDraft({ ...draft, path: e.target.value });
                    }}
                  />
                </Field>
                <Field
                  id="usb-ro"
                  label="Read only"
                  {...explain('On: the LAN can look but not change files. Off: they can add and delete.', [
                    'samba4.@sambashare[0].read_only',
                  ])}
                >
                  <Switch
                    id="usb-ro"
                    checked={draft.readOnly}
                    onCheckedChange={(v) => {
                      setDraft({ ...draft, readOnly: v });
                    }}
                  />
                </Field>
                <Field
                  id="usb-guest"
                  label="Allow guests"
                  {...explain(
                    'On: no password. Off: only a router account can connect. Leave this off on a network you do not fully trust.',
                    ['samba4.@sambashare[0].guest_ok'],
                  )}
                >
                  <Switch
                    id="usb-guest"
                    checked={draft.guest}
                    onCheckedChange={(v) => {
                      setDraft({ ...draft, guest: v });
                    }}
                  />
                </Field>
                {(data.accounts ?? []).length > 0 && (
                  <Field
                    id="usb-share-users"
                    label="Accounts that can open this share"
                    {...explain(
                      'Leave all unchecked to keep the old behaviour: any router account, or guests if that switch is on.',
                      ['samba4.@sambashare[0].users'],
                    )}
                  >
                    <div className="flex flex-col gap-2">
                      {(data.accounts ?? []).map((account) => {
                        const checked = (draft.users ?? []).includes(account.name);
                        return (
                          <label key={account.name} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const current = draft.users ?? [];
                                setDraft({
                                  ...draft,
                                  users: checked ? current.filter((name) => name !== account.name) : [...current, account.name],
                                });
                              }}
                            />
                            {account.name}
                          </label>
                        );
                      })}
                    </div>
                  </Field>
                )}
                {draft.kind === 'timemachine' && (
                  <p className="text-sm text-muted-foreground">
                    On the Mac, open System Settings → General → Time Machine, add this share, and turn on Encrypt Backup. Time
                    Machine needs an ext4 disk.
                  </p>
                )}
                {problem !== undefined && draft !== blank && <p className="text-sm text-destructive">{problem}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="w-fit"
                    disabled={locked || problem !== undefined}
                    onClick={() => {
                      const isEdit = editingSection !== '';
                      const savedName = draft.name;
                      void run(
                        'save',
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'save_share',
                            {
                              ...draft,
                              section: editingSection,
                              remove: false,
                              users: (draft.users ?? []).join(' '),
                              kind: draft.kind ?? 'share',
                            },
                            z.object({ ok: z.boolean(), error: z.string().optional() }),
                          );
                          if (res.error === 'busy') throw new Error('A disk format is still running.');
                          if (!res.ok) throw new Error(`Could not save share “${savedName}”.`);
                          startDraft(blank);
                        },
                        isEdit ? `Share “${savedName}” updated.` : `Share “${savedName}” added.`,
                      );
                    }}
                  >
                    {busyKey === 'save' && <LoaderCircleIcon className="animate-spin" />}
                    {busyKey === 'save' ? 'Saving…' : editingSection !== '' ? 'Save share' : 'Add share'}
                  </Button>
                  {editingSection !== '' && (
                    <Button
                      variant="outline"
                      disabled={locked}
                      onClick={() => {
                        startDraft(blank);
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-3">
                <h2 className="font-medium">Share accounts</h2>
                <p className="text-sm text-muted-foreground">
                  People sign in with these names. Passwords stay on the router and are never shown again.
                </p>
                {(data.accounts ?? []).length === 0 && <p className="text-sm text-muted-foreground">No share account yet.</p>}
                {(data.accounts ?? []).map((account) => (
                  <div key={account.name} className="flex items-center justify-between gap-2 border-t pt-2 text-sm">
                    <span>{account.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={locked}
                      onClick={() => {
                        void run(
                          `account-del:${account.name}`,
                          async () => {
                            const res = await call(
                              'milkflint.usb',
                              'delete_account',
                              { name: account.name },
                              z.object({ ok: z.boolean(), error: z.string().optional() }),
                            );
                            if (res.error === 'busy') throw new Error('A disk format is still running.');
                            if (!res.ok) throw new Error(`Could not remove ${account.name}.`);
                          },
                          `Account “${account.name}” removed.`,
                        );
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                <Field
                  id="usb-account-name"
                  label="Account name"
                  {...explain('A short lowercase name, such as anna. This is not the router admin login.', ['samba4 smbpasswd'])}
                >
                  <Input
                    id="usb-account-name"
                    value={accountName}
                    autoComplete="off"
                    onChange={(event) => {
                      setAccountName(event.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="usb-account-password"
                  label="Account password"
                  {...explain('At least 8 characters. Do not reuse the router admin password.', ['samba4 smbpasswd'])}
                >
                  <Input
                    id="usb-account-password"
                    type="password"
                    value={accountPassword}
                    autoComplete="new-password"
                    onChange={(event) => {
                      setAccountPassword(event.target.value);
                    }}
                  />
                </Field>
                {accountProblem !== undefined && <p className="text-sm text-destructive">{accountProblem}</p>}
                <Button
                  className="w-fit"
                  disabled={locked || accountProblem !== undefined || accountName === ''}
                  onClick={() => {
                    const name = accountName;
                    void run(
                      'account-save',
                      async () => {
                        const res = await call(
                          'milkflint.usb',
                          'save_account',
                          { name, password: accountPassword },
                          z.object({ ok: z.boolean(), error: z.string().optional() }),
                        );
                        if (res.error === 'busy') throw new Error('A disk format is still running.');
                        if (!res.ok) throw new Error(`Could not save account “${name}”.`);
                        setAccountName('');
                        setAccountPassword('');
                      },
                      `Account “${name}” saved.`,
                    );
                  }}
                >
                  Save account
                </Button>
              </CardContent>
            </Card>
            {otherShares.length > 0 && (
              <Card aria-labelledby="usb-other">
                <CardContent className="flex flex-col gap-3">
                  <h2 id="usb-other" className="font-medium">
                    Other shares
                  </h2>
                  <ul className="flex flex-col gap-2 text-sm">
                    {otherShares.map((share) => (
                      <li
                        key={`${share.section ?? ''} ${share.name} ${share.path}`}
                        className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
                      >
                        <div className="min-w-0">
                          <b className="break-words">{share.name}</b>
                          <span className="block break-words text-muted-foreground">{share.path}</span>
                        </div>
                        {(share.section ?? '') !== '' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete the share ${share.name}`}
                            disabled={locked}
                            onClick={() => {
                              setPendingDelete(share);
                            }}
                          >
                            Delete
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            <p className="text-sm text-muted-foreground">Only USB disks show here. The router’s own storage is never offered.</p>
            {addTo !== undefined && (
              <AddShare
                disk={addToNow ?? addTo}
                connected={addToNow !== undefined}
                status={data}
                onSave={saveNewShare}
                onClose={() => {
                  setAddTo(undefined);
                }}
              />
            )}
            <Dialog
              open={formatDisk !== undefined}
              onOpenChange={(open) => {
                if (!open && busyKey === undefined) setFormatDisk(undefined);
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Format {formatDisk?.name ?? 'this disk'}?</DialogTitle>
                  <DialogDescription>
                    This deletes every file on the disk and makes one new partition. Type the disk name to confirm.
                  </DialogDescription>
                </DialogHeader>
                {formatDisk !== undefined && <p className="text-sm break-words">{diskSummary(formatDisk)}</p>}
                {formatShares.length > 0 && (
                  <p className="text-sm break-words">
                    This also deletes the shares of this disk: {formatShares.map((share) => share.name).join(', ')}.
                  </p>
                )}
                <Field
                  id="usb-format-fs"
                  label="Format"
                  {...explain(
                    'ext4 is the best choice for this router, including Time Machine. exFAT also opens on Windows and Mac computers, but it cannot hold Time Machine backups.',
                    ['milkflint.usb.format'],
                  )}
                >
                  <select
                    id="usb-format-fs"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                    value={formatFs}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === 'ext4' || value === 'exfat') setFormatFs(value);
                    }}
                  >
                    <option value="ext4">ext4 — for this router</option>
                    <option value="exfat">exFAT — also for PCs</option>
                  </select>
                </Field>
                <Field id="usb-format-confirm" label={`Type ${formatDisk?.name ?? ''} to confirm`}>
                  <Input
                    id="usb-format-confirm"
                    value={formatConfirm}
                    autoComplete="off"
                    onChange={(event) => {
                      setFormatConfirm(event.target.value);
                    }}
                  />
                </Field>
                {formatProblem !== undefined && <p className="text-sm text-destructive">{formatProblem}</p>}
                <DialogFooter>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setFormatDisk(undefined);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy || formatProblem !== undefined || formatDisk === undefined}
                    onClick={() => {
                      if (formatDisk === undefined) return;
                      const { name: dev, id } = formatDisk;
                      void run(
                        `format:${dev}`,
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'format',
                            { dev, fs: formatFs, confirm: formatConfirm, id },
                            z.object({
                              ok: z.boolean(),
                              started: z.boolean().optional(),
                              error: z.string().optional(),
                            }),
                          );
                          if (res.error === 'changed') {
                            setFormatDisk(undefined);
                            reload();
                          }
                          if (!res.ok) throw new Error(formatRefusal(dev, res.error));
                          setWorkingDisk(dev);
                          await waitForFormat();
                          setFormatDisk(undefined);
                        },
                        `${dev} formatted and mounted.`,
                      );
                    }}
                  >
                    {busyKey === `format:${formatDisk?.name ?? ''}` ? 'Formatting…' : 'Format disk'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog
              open={pendingDelete !== undefined}
              onOpenChange={(open) => {
                if (!open && busyKey === undefined) setPendingDelete(undefined);
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete share “{pendingDelete?.name ?? ''}”?</DialogTitle>
                  <DialogDescription>
                    Removes the Samba share entry for {pendingDelete?.path ?? ''}. Files on the USB drive are not deleted.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setPendingDelete(undefined);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      const share = pendingDelete;
                      if (share === undefined) return;
                      const section = share.section ?? '';
                      setPendingDelete(undefined);
                      void run(
                        `delete:${section}`,
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'save_share',
                            {
                              section,
                              name: share.name,
                              path: share.path,
                              readOnly: share.readOnly,
                              guest: share.guest,
                              remove: true,
                            },
                            z.object({ ok: z.boolean(), error: z.string().optional() }),
                          );
                          if (res.error === 'busy') throw new Error('A disk format is still running.');
                          if (!res.ok) throw new Error(`Could not remove share “${share.name}”.`);
                          if (editingSection === section) {
                            startDraft(blank);
                          }
                        },
                        `Share “${share.name}” removed.`,
                      );
                    }}
                  >
                    Delete share
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </div>
    </>
  );
}
