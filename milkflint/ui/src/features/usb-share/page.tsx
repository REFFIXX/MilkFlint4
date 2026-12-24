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
import { useLoad } from '@/hooks/use-load';
import { formatBytes } from '@/lib/format';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import {
  type UsbShare,
  accountError,
  diskNote,
  diskState,
  diskStateLabel,
  diskSummary,
  folderNameOk,
  formatError,
  formatFailure,
  formatRefusal,
  joinSharePath,
  mountRefusal,
  shareError,
  shareRefusal,
  tvFolders,
} from './model';

const shareSchema = z.object({
  section: z.string().optional(),
  name: z.string(),
  path: z.string(),
  readOnly: z.boolean(),
  guest: z.boolean(),
  users: z.array(z.string()).optional(),
  kind: z.enum(['share', 'timemachine']).optional(),
});

const diskSchema = z.object({
  name: z.string(),
  id: z.string(),
  serial: z.string(),
  label: z.string(),
  bytes: z.number(),
  blank: z.boolean().optional(),
  /** The sections of its shares, also if the disk is not mounted. */
  shares: z.array(z.string()),
  parts: z.array(
    z.object({
      name: z.string(),
      bytes: z.number(),
      mount: z.string(),
      fstype: z.string().optional(),
      label: z.string().optional(),
      ready: z.string().optional(),
    }),
  ),
});

const statusSchema = z.object({
  enabled: z.boolean(),
  dlna: z.boolean(),
  folders: z.boolean(),
  disks: z.array(diskSchema),
  shares: z.array(shareSchema),
  accounts: z.array(z.object({ name: z.string() })).optional(),
  dlna_path: z.string().optional(),
  format: z
    .object({
      state: z.string(),
      message: z.string(),
      mount: z.string(),
    })
    .optional(),
});

const formatStatusSchema = z.object({
  state: z.string(),
  message: z.string(),
  mount: z.string(),
});

/** The router started the format, but something failed. */
class FormatFailedError extends Error {}

/** The format worked, but the router did not mount the disk. */
class NotMountedError extends FormatFailedError {}

/** The format can still be running, but the page does not know. */
class FormatUnknownError extends FormatFailedError {}

function formatTitle(err: unknown): string {
  if (err instanceof NotMountedError) return 'The disk is formatted, but not mounted';
  if (err instanceof FormatUnknownError) return 'The format can still be running';
  return 'The disk is not formatted';
}

async function waitForFormat(): Promise<void> {
  let missed = 0;
  for (let i = 0; i < 600 && missed < 10; i++) {
    // One lost answer does not stop the format on the router.
    const status = await call('milkflint.usb', 'format_status', {}, formatStatusSchema).catch(() => undefined);
    missed = status === undefined ? missed + 1 : 0;
    if (status?.state === 'complete') return;
    if (status?.state === 'error' && status.message === 'mount')
      throw new NotMountedError('Press Mount in the list of disks to use it.');
    if (status?.state === 'error') throw new FormatFailedError(formatFailure(status.message));
    await new Promise((resolve) => {
      window.setTimeout(resolve, 1000);
    });
  }
  throw new FormatUnknownError('Do not unplug the disk. Refresh the page in a minute.');
}

type UsbStatus = z.output<typeof statusSchema>;

function loadStatus(): Promise<UsbStatus> {
  return call('milkflint.usb', 'status', {}, statusSchema);
}

const blank: UsbShare = { name: '', path: '', readOnly: true, guest: false };

export function UsbSharePage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStatus);
  const [busyKey, setBusyKey] = useState<string>();
  const busy = busyKey !== undefined;
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [draft, setDraft] = useState<UsbShare>(blank);
  const [editingSection, setEditingSection] = useState('');
  const [pendingDelete, setPendingDelete] = useState<z.output<typeof shareSchema>>();
  const [formatDisk, setFormatDisk] = useState<z.output<typeof diskSchema>>();
  const [formatFs, setFormatFs] = useState<'ext4' | 'exfat'>('ext4');
  const [formatConfirm, setFormatConfirm] = useState('');
  const [shareFolders, setShareFolders] = useState<string[]>([]);
  const [shareMount, setShareMount] = useState('');
  const [shareFolder, setShareFolder] = useState('');
  const folderRequest = useRef(0);
  const formatting = data?.format?.state === 'running';
  const locked = busy || formatting;

  useEffect(() => {
    if (!formatting) return;
    const timer = window.setInterval(() => {
      void call('milkflint.usb', 'format_status', {}, formatStatusSchema)
        .then((status) => {
          if (status.state !== 'running') reload();
        })
        .catch(() => undefined);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [formatting, reload]);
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
      const hint = started
        ? 'Look at the list of shares. A format deletes the shares of the disk.'
        : 'The router settings did not change.';
      const format = { title: formatTitle(err), hint };
      setToast({ phase: 'failed', message: errorMessage(err), ...(key.startsWith('format:') ? format : {}) });
    } finally {
      setBusyKey(undefined);
    }
  };

  return (
    <>
      <PageHeader title="USB sharing" description="Network shares and DLNA for attached USB drives." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {formatting && (
          <Alert>
            <AlertTitle>Formatting a USB disk</AlertTitle>
            <AlertDescription>
              Wait until that finishes before mounting a disk, changing shares, or turning sharing on.
            </AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Card>
              <CardContent>
                <Field
                  id="usb-on"
                  label="Network sharing"
                  {...explain(
                    'Starts Samba so computers can open the shares below. Off on a new install: Samba does not run until you turn this on. Guest access lets anyone on the LAN in without a password, so leave it off unless you mean that.',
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
                          if (res.error !== undefined) throw new Error('Choose one disk, or a folder on it.');
                        },
                        path === '' ? 'TVs will use the shares that allow guests.' : `TVs will browse ${path}.`,
                      );
                    }}
                  >
                    <option value="">Shares that allow guests</option>
                    {tvFolders(
                      data.dlna_path ?? '',
                      data.disks.flatMap((disk) => disk.parts.map((part) => part.mount).filter((mount) => mount !== '')),
                      data.shares,
                    ).map(({ path, label }) => (
                      <option key={path} value={path}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-3">
                <h2 className="font-medium">Disks</h2>
                {data.disks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No USB disk is plugged in.</p>
                ) : (
                  data.disks.map((disk) => (
                    <div key={disk.name} className="flex flex-col gap-2 border-t pt-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p>
                          {disk.name} · {formatBytes(disk.bytes)}
                          {diskNote(disk) !== '' ? ` · ${diskNote(disk)}` : ''}
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={locked}
                          onClick={() => {
                            setFormatDisk(disk);
                            setFormatFs('ext4');
                            setFormatConfirm('');
                          }}
                        >
                          Format…
                        </Button>
                      </div>
                      {disk.parts.map((part) => (
                        <div key={part.name} className="flex items-center justify-between gap-3">
                          <span>
                            {part.name} · {formatBytes(part.bytes)}
                            {part.fstype !== undefined && part.fstype !== '' ? ` · ${part.fstype}` : ''}
                            {part.label !== undefined && part.label !== '' ? ` · ${part.label}` : ''}
                            {` · ${diskStateLabel(diskState(part))}`}
                            {part.mount !== '' ? ` · ${part.mount}` : ' · not mounted'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={locked}
                            onClick={() => {
                              const mounting = part.mount === '';
                              void run(
                                `mount:${part.name}`,
                                async () => {
                                  const res = await call(
                                    'milkflint.usb',
                                    'mount',
                                    { dev: part.name, on: mounting },
                                    z.object({ ok: z.boolean(), mount: z.string(), error: z.string().optional() }),
                                  );
                                  if (res.error === 'busy') throw new Error('A disk format is still running.');
                                  if (!res.ok) throw new Error(mountRefusal(part.name, mounting, res.error));
                                },
                                mounting ? `${part.name} mounted.` : `${part.name} unmounted.`,
                              );
                            }}
                          >
                            {busyKey === `mount:${part.name}` && <LoaderCircleIcon className="animate-spin" />}
                            {busyKey === `mount:${part.name}`
                              ? part.mount === ''
                                ? 'Mounting…'
                                : 'Unmounting…'
                              : part.mount === ''
                                ? 'Mount'
                                : 'Unmount'}
                          </Button>
                        </div>
                      ))}
                    </div>
                  ))
                )}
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
                            if (res.error === 'used')
                              throw new Error(`${account.name} can still open a share. Edit that share first.`);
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
            <Card>
              <CardContent className="flex flex-col gap-3">
                <h2 className="font-medium">Samba shares</h2>
                {data.shares.length === 0 && <p className="text-sm text-muted-foreground">No share yet.</p>}
                {data.shares.map((share) => (
                  <div
                    key={share.section !== undefined && share.section !== '' ? share.section : `${share.name}-${share.path}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm first:border-t-0 first:pt-0"
                  >
                    <span>
                      {share.name} · {share.path} · {share.readOnly ? 'read only' : 'read and write'} ·{' '}
                      {share.guest && (share.users ?? []).length === 0 ? 'guests allowed' : 'account required'}
                    </span>
                    {share.section !== undefined && share.section !== '' && (
                      <span className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={locked}
                          onClick={() => {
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
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={locked}
                          onClick={() => {
                            setPendingDelete(share);
                          }}
                        >
                          {busyKey === `delete:${share.section ?? ''}` && <LoaderCircleIcon className="animate-spin" />}
                          {busyKey === `delete:${share.section ?? ''}` ? 'Deleting…' : 'Delete'}
                        </Button>
                      </span>
                    )}
                  </div>
                ))}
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
                      const mount = event.target.value;
                      setShareMount(mount);
                      setShareFolder('');
                      setShareFolders([]);
                      if (mount !== '') setDraft({ ...draft, path: mount });
                      if (mount === '') return;
                      const request = ++folderRequest.current;
                      void call('milkflint.usb', 'folders', { path: mount }, z.object({ folders: z.array(z.string()) }))
                        .then((res) => {
                          if (request !== folderRequest.current) return;
                          setShareFolders(res.folders.filter(folderNameOk).sort((a, b) => a.localeCompare(b)));
                        })
                        .catch(() => {
                          if (request !== folderRequest.current) return;
                          setShareFolders([]);
                        });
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
                          if (!res.ok) throw new Error(shareRefusal(savedName, res.error));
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
            <Alert>
              <AlertTitle>Where the files live</AlertTitle>
              <AlertDescription>
                USB shares are separate from internal storage. AdGuard Home does not require a USB drive.
              </AlertDescription>
            </Alert>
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
