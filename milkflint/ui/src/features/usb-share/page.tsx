// USB disks on either port, plus Samba (and matching NFS) shares.
// Sharing stays off until the switch is on.
import { LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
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
import { type UsbShare, shareError } from './model';

const shareSchema = z.object({
  section: z.string().optional(),
  name: z.string(),
  path: z.string(),
  readOnly: z.boolean(),
  guest: z.boolean(),
});

const diskSchema = z.object({
  name: z.string(),
  bytes: z.number(),
  parts: z.array(z.object({ name: z.string(), bytes: z.number(), mount: z.string() })),
});

const statusSchema = z.object({
  enabled: z.boolean(),
  dlna: z.boolean(),
  folders: z.boolean(),
  disks: z.array(diskSchema),
  shares: z.array(shareSchema),
});

type UsbStatus = z.output<typeof statusSchema>;

function loadStatus(): Promise<UsbStatus> {
  return call('milkflint.usb', 'status', {}, statusSchema);
}

const blank: UsbShare = { name: 'usb', path: '/mnt/', readOnly: true, guest: false };

export function UsbSharePage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStatus);
  const [busyKey, setBusyKey] = useState<string>();
  const busy = busyKey !== undefined;
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [draft, setDraft] = useState<UsbShare>(blank);
  const [editingSection, setEditingSection] = useState('');
  const [pendingDelete, setPendingDelete] = useState<z.output<typeof shareSchema>>();
  const problem = shareError(draft);

  const run = async (key: string, fn: () => Promise<unknown>, doneNote?: string): Promise<void> => {
    setBusyKey(key);
    setToast({ phase: 'applying' });
    try {
      await fn();
      setToast({ phase: 'done', nothingChanged: false, note: doneNote });
      reload();
    } catch (err) {
      setToast({ phase: 'failed', message: errorMessage(err) });
    } finally {
      setBusyKey(undefined);
    }
  };

  return (
    <>
      <PageHeader title="USB sharing" description="Network shares and DLNA for attached USB drives." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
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
                    'Starts Samba so computers can open the shares below, and exports the same folders with NFS. Off on a new install: neither service runs until you turn this on. Guest access lets anyone on the LAN in without a password, so leave it off unless you mean that.',
                    ['milkflint.usb.sharing', 'samba4.@sambashare[0].path'],
                  )}
                >
                  <Switch
                    id="usb-on"
                    checked={data.enabled}
                    disabled={busy}
                    onCheckedChange={(v) => {
                      void run(
                        'enabled',
                        () => call('milkflint.usb', 'set_enabled', { enabled: v }, z.object({ enabled: z.boolean() })),
                        v ? 'Network sharing enabled.' : 'Network sharing turned off.',
                      );
                    }}
                  />
                </Field>
                <Field
                  id="usb-dlna"
                  label="DLNA for TVs"
                  {...explain(
                    'Starts MiniDLNA so a TV, including a Tizen TV with a community media app, can browse the USB folders. Computers keep using Samba above. Off until you turn this on. It needs a folder under /mnt/, from a share or a mounted disk. With no folder it stays stopped, so it does not advertise an empty library. The name TVs see is MilkFlint.',
                    ['milkflint.usb.dlna'],
                  )}
                >
                  <Switch
                    id="usb-dlna"
                    checked={data.dlna}
                    disabled={busy}
                    onCheckedChange={(v) => {
                      void run(
                        'dlna',
                        () =>
                          call('milkflint.usb', 'set_dlna', { enabled: v }, z.object({ dlna: z.boolean(), ready: z.boolean() })),
                        v ? 'DLNA enabled.' : 'DLNA turned off.',
                      );
                    }}
                  />
                </Field>
                {data.dlna && !data.folders && (
                  <p className="text-sm text-warning">
                    DLNA is on, but there is no folder under /mnt/ yet. Mount a disk or add a share, then it starts.
                  </p>
                )}
                {data.dlna && data.folders && (
                  <p className="text-sm text-muted-foreground">TVs on the LAN can browse those folders as MilkFlint.</p>
                )}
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
                      <p>
                        {disk.name} · {formatBytes(disk.bytes)}
                      </p>
                      {disk.parts.map((part) => (
                        <div key={part.name} className="flex items-center justify-between gap-3">
                          <span>
                            {part.name} · {formatBytes(part.bytes)}
                            {part.mount !== '' ? ` · ${part.mount}` : ' · not mounted'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              const mounting = part.mount === '';
                              void run(
                                `mount:${part.name}`,
                                async () => {
                                  const res = await call(
                                    'milkflint.usb',
                                    'mount',
                                    { dev: part.name, on: mounting },
                                    z.object({ ok: z.boolean(), mount: z.string() }),
                                  );
                                  if (!res.ok) throw new Error(`Could not ${mounting ? 'mount' : 'unmount'} ${part.name}.`);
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
                <h2 className="font-medium">Samba shares</h2>
                {data.shares.length === 0 && <p className="text-sm text-muted-foreground">No share yet.</p>}
                {data.shares.map((share) => (
                  <div
                    key={share.section !== undefined && share.section !== '' ? share.section : `${share.name}-${share.path}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm first:border-t-0 first:pt-0"
                  >
                    <span>
                      {share.name} · {share.path} · {share.readOnly ? 'read only' : 'read and write'} ·{' '}
                      {share.guest ? 'guests allowed' : 'account required'}
                    </span>
                    {share.section !== undefined && share.section !== '' && (
                      <span className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setEditingSection(share.section ?? '');
                            setDraft({
                              name: share.name,
                              path: share.path,
                              readOnly: share.readOnly,
                              guest: share.guest,
                            });
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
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
                  id="usb-path"
                  label="Folder"
                  {...explain('A folder under /mnt/, usually the mount point of a USB partition such as /mnt/sda1.', [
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
                {problem !== undefined && <p className="text-sm text-destructive">{problem}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="w-fit"
                    disabled={busy || problem !== undefined}
                    onClick={() => {
                      const isEdit = editingSection !== '';
                      const savedName = draft.name;
                      void run(
                        'save',
                        async () => {
                          const res = await call(
                            'milkflint.usb',
                            'save_share',
                            { ...draft, section: editingSection, remove: false },
                            z.object({ ok: z.boolean() }),
                          );
                          if (!res.ok) throw new Error(`Could not save share “${savedName}”.`);
                          setEditingSection('');
                          setDraft(blank);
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
                      disabled={busy}
                      onClick={() => {
                        setEditingSection('');
                        setDraft(blank);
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
                            z.object({ ok: z.boolean() }),
                          );
                          if (!res.ok) throw new Error(`Could not remove share “${share.name}”.`);
                          if (editingSection === section) {
                            setEditingSection('');
                            setDraft(blank);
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
