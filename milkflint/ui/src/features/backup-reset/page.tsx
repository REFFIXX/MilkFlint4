// Backup & reset: save the settings to a file (restoring one is LuCI's, in a
// new tab), restart the router, or erase everything. A factory reset asks
// for "reset" typed out, and says what the router is afterwards: no
// password and Wi-Fi off, so only a cable reaches it.
import {
  BookmarkPlusIcon,
  DownloadIcon,
  LoaderCircleIcon,
  PowerIcon,
  RotateCcwIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UploadIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ApplyState } from '@/hooks/use-apply';
import { reboot } from '@/lib/api/system';
import { LOCALE } from '@/lib/locale';
import { errorMessage } from '@/lib/utils';
import {
  type ConfigSnapshot,
  deleteSnapshot,
  factoryReset,
  listSnapshots,
  MAX_BACKUP_BYTES,
  restoreBackup,
  restoreSnapshot,
  saveBackup,
  saveSnapshot,
  uploadBackup,
  waitForRouterAndReload,
} from './api';
import { BackupFirst } from './backup-first';
import { OwnFiles } from './own-files';

type Busy = 'restarting' | 'resetting' | 'restoring' | undefined;

/** What a factory reset leaves the router as. */
const AFTER_RESET =
  'The router comes back at http://192.168.1.1/ with no admin password and Wi-Fi off. Only a device on a cable can sign in.';

/** One of the page's actions: what it does on the left, its button on the right (below on a phone). */
function Action({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }): ReactElement {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 px-5 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <div className="max-w-prose text-sm text-muted-foreground">{children}</div>
      </div>
      <div className="flex flex-wrap gap-2 md:justify-end">{action}</div>
    </section>
  );
}

export function BackupResetPage(): ReactElement {
  const [dialog, setDialog] = useState<'restart' | 'reset' | 'restore'>();
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState<{ title: string; message: string }>();
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [saving, setSaving] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [restoreFile, setRestoreFile] = useState<File>();
  const restoreInput = useRef<HTMLInputElement>(null);
  const [snapshots, setSnapshots] = useState<ConfigSnapshot[]>([]);
  const [snapLoading, setSnapLoading] = useState(true);
  const [snapLoadError, setSnapLoadError] = useState<string>();
  const [snapLabel, setSnapLabel] = useState('');
  const [snapAction, setSnapAction] = useState<string>();
  const [snapRestore, setSnapRestore] = useState<ConfigSnapshot>();
  const [snapDelete, setSnapDelete] = useState<ConfigSnapshot>();

  const loadSnaps = (): void => {
    setSnapLoading(true);
    setSnapLoadError(undefined);
    void listSnapshots()
      .then((list) => {
        setSnapshots(list);
      })
      .catch((err: unknown) => {
        setSnapLoadError(errorMessage(err));
      })
      .finally(() => {
        setSnapLoading(false);
      });
  };

  useEffect(() => {
    let cancelled = false;
    void listSnapshots()
      .then((list) => {
        if (!cancelled) setSnapshots(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setSnapLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setSnapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveSnapshot = async (): Promise<void> => {
    const label = snapLabel.trim();
    const willEvict = snapshots.length >= 5;
    setError(undefined);
    setSnapAction('save');
    setToast({ phase: 'applying' });
    try {
      setSnapshots(await saveSnapshot(label));
      setSnapLabel('');
      setSnapLoadError(undefined);
      setToast({
        phase: 'done',
        nothingChanged: false,
        note: willEvict
          ? `Snapshot saved${label !== '' ? ` (“${label}”)` : ''}. The oldest snapshot was removed to keep the last 5.`
          : `Snapshot saved${label !== '' ? ` (“${label}”)` : ''}.`,
      });
    } catch (err) {
      const msg = errorMessage(err);
      setError({ title: 'Snapshot failed', message: msg });
      setToast({ phase: 'failed', title: 'Snapshot failed', message: msg });
    } finally {
      setSnapAction(undefined);
    }
  };

  const handleDeleteSnapshot = async (): Promise<void> => {
    if (snapDelete === undefined) return;
    const target = snapDelete;
    setSnapDelete(undefined);
    setError(undefined);
    setSnapAction(target.id);
    setToast({ phase: 'applying' });
    try {
      setSnapshots(await deleteSnapshot(target.id));
      setToast({ phase: 'done', nothingChanged: false, note: `Deleted snapshot “${target.label}”.` });
    } catch (err) {
      const msg = errorMessage(err);
      setError({ title: 'Snapshot failed', message: msg });
      setToast({ phase: 'failed', title: 'Snapshot failed', message: msg });
    } finally {
      setSnapAction(undefined);
    }
  };

  const handleRestoreSnapshot = async (): Promise<void> => {
    if (snapRestore === undefined) return;
    const id = snapRestore.id;
    setSnapRestore(undefined);
    setBusy('restoring');
    setError(undefined);
    setToast({ phase: 'idle' });
    try {
      await restoreSnapshot(id);
    } catch (err) {
      setBusy(undefined);
      setError({ title: 'Snapshot restore failed', message: errorMessage(err) });
      return;
    }
    await waitForRouterAndReload();
  };

  const backup = async (): Promise<void> => {
    setError(undefined);
    setToast({ phase: 'idle' });
    setSaving(true);
    try {
      await saveBackup();
    } catch (err) {
      setError({ title: 'Backup or restore failed', message: errorMessage(err) });
    }
    setSaving(false);
  };

  const run = async (what: 'restart' | 'reset'): Promise<void> => {
    setDialog(undefined);
    setBusy(what === 'restart' ? 'restarting' : 'resetting');
    try {
      await (what === 'restart' ? reboot() : factoryReset());
    } catch {
      // the router may drop the connection while answering
    }
    await waitForRouterAndReload();
  };

  const restore = async (): Promise<void> => {
    if (restoreFile === undefined) return;
    setDialog(undefined);
    setBusy('restoring');
    setError(undefined);
    setToast({ phase: 'idle' });
    try {
      await uploadBackup(restoreFile);
      await restoreBackup();
    } catch (err) {
      setBusy(undefined);
      setError({ title: 'Backup or restore failed', message: errorMessage(err) });
      return;
    }
    await waitForRouterAndReload();
  };

  const chooseRestore = (file: File | undefined): void => {
    if (file === undefined) return;
    setError(undefined);
    setToast({ phase: 'idle' });
    if (file.size > MAX_BACKUP_BYTES) {
      setError({
        title: 'Backup or restore failed',
        message: 'This backup is larger than 32 MB. Choose a smaller configuration backup.',
      });
      return;
    }
    if (!file.name.toLowerCase().endsWith('.tar.gz') && !file.name.toLowerCase().endsWith('.tgz')) {
      setError({
        title: 'Backup or restore failed',
        message: 'Choose an OpenWrt configuration backup ending in .tar.gz or .tgz.',
      });
      return;
    }
    setRestoreFile(file);
    setDialog('restore');
  };

  return (
    <>
      <PageHeader
        title="Backup & Reset"
        description="Save your settings to a file, restart the router, or go back to factory settings."
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {busy !== undefined && (
          <Alert variant="info" role="status">
            <LoaderCircleIcon className="animate-spin" />
            <AlertTitle>
              {busy === 'restarting'
                ? 'Restarting…'
                : busy === 'restoring'
                  ? 'Restoring settings…'
                  : 'Resetting to factory settings…'}
            </AlertTitle>
            <AlertDescription>
              {busy === 'restarting'
                ? 'This usually takes about a minute. The page reloads when the router is back.'
                : busy === 'restoring'
                  ? 'The router is applying the backup and restarting. The page reloads when it is back.'
                  : `${AFTER_RESET} Plug in a cable to set it up again.`}
            </AlertDescription>
          </Alert>
        )}
        {error !== undefined && (
          <Alert variant="destructive" role="alert">
            <TriangleAlertIcon />
            <AlertTitle>{error.title}</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
        <Card className="gap-0 divide-y py-0">
          <Action
            title="Backup & restore"
            action={
              <>
                <Button variant="outline" onClick={() => void backup()} disabled={busy !== undefined || saving}>
                  {saving ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />} Download backup
                </Button>
                <Button variant="ghost" onClick={() => restoreInput.current?.click()} disabled={busy !== undefined || saving}>
                  <UploadIcon /> Restore backup
                </Button>
                <input
                  ref={restoreInput}
                  type="file"
                  accept=".tar.gz,.tgz,application/gzip"
                  className="sr-only"
                  onChange={(event) => {
                    chooseRestore(event.currentTarget.files?.[0]);
                    event.currentTarget.value = '';
                  }}
                />
              </>
            }
          >
            <p>All your settings in one file, passwords included. Keep a copy before big changes.</p>
            <p className="mt-1">Restores an OpenWrt configuration archive (.tar.gz) made with Backup on a compatible router.</p>
          </Action>
          <Action title="Your own files" action={null}>
            <p>
              Upgrades keep your settings but delete everything else you put on the router, such as scripts in{' '}
              <code className="font-mono">/root</code>. Add the files and folders that backups and upgrades should keep.
            </p>
            <OwnFiles disabled={busy !== undefined} />
          </Action>
          <Action
            title="On-router snapshots"
            action={
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (busy === undefined && snapAction === undefined) void handleSaveSnapshot();
                }}
              >
                <Input
                  aria-label="Snapshot label"
                  placeholder="Snapshot label (optional)"
                  value={snapLabel}
                  maxLength={48}
                  className="w-56"
                  disabled={busy !== undefined || snapAction !== undefined}
                  onChange={(e) => {
                    setSnapLabel(e.target.value);
                  }}
                />
                <Button type="submit" variant="outline" disabled={busy !== undefined || snapAction !== undefined}>
                  {snapAction === 'save' ? <LoaderCircleIcon className="animate-spin" /> : <BookmarkPlusIcon />} Save snapshot
                </Button>
              </form>
            }
          >
            <p>
              Keeps up to 5 snapshots of <code className="font-mono">/etc/config</code> on the router, also across upgrades, so
              you can go back after a risky change. A snapshot holds only the settings, not your own files.
              {snapshots.length >= 5 && ' Saving a new snapshot replaces the oldest one.'}
            </p>
            {snapLoadError !== undefined ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-destructive">
                <span>Could not load saved snapshots: {snapLoadError}</span>
                <Button type="button" size="sm" variant="outline" onClick={loadSnaps}>
                  Retry
                </Button>
              </div>
            ) : snapLoading ? (
              <p className="mt-2 text-xs text-muted-foreground">Loading saved snapshots…</p>
            ) : snapshots.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">No saved snapshots yet.</p>
            ) : (
              <ul className="mt-3 divide-y rounded-lg border">
                {snapshots.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{s.label}</p>
                      <p className="text-muted-foreground tabular">
                        {new Date(s.created * 1000).toLocaleString(LOCALE, {
                          dateStyle: 'medium',
                          timeStyle: 'medium',
                          hourCycle: 'h23',
                        })}{' '}
                        · {Math.max(1, Math.round(s.size / 1024))} KB
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== undefined || snapAction !== undefined}
                        onClick={() => {
                          setSnapRestore(s);
                        }}
                      >
                        Restore
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete snapshot ${s.label}`}
                        disabled={busy !== undefined || snapAction !== undefined}
                        onClick={() => {
                          setSnapDelete(s);
                        }}
                      >
                        {snapAction === s.id ? (
                          <LoaderCircleIcon className="size-4 animate-spin" />
                        ) : (
                          <Trash2Icon className="size-4" />
                        )}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Action>
          <Action
            title="Restart"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setDialog('restart');
                }}
                disabled={busy !== undefined}
              >
                <PowerIcon /> Restart router
              </Button>
            }
          >
            Internet and Wi-Fi drop for about a minute. Settings are kept; you’ll need to sign in again.
          </Action>
          <Action
            title="Factory reset"
            action={
              <Button
                variant="destructive"
                onClick={() => {
                  setConfirmText('');
                  setDialog('reset');
                }}
                disabled={busy !== undefined}
              >
                <RotateCcwIcon /> Reset to factory settings
              </Button>
            }
          >
            Erases every setting and goes back to how the router was after the firmware was installed. {AFTER_RESET}
          </Action>
        </Card>
      </div>

      <Dialog
        open={snapDelete !== undefined}
        onOpenChange={(open) => {
          if (!open) setSnapDelete(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete snapshot “{snapDelete?.label}”?</DialogTitle>
            <DialogDescription>Removes this snapshot from the router. Your current settings don’t change.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setSnapDelete(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                void handleDeleteSnapshot();
              }}
            >
              Delete snapshot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={snapRestore !== undefined}
        onOpenChange={(open) => {
          if (!open) setSnapRestore(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore snapshot “{snapRestore?.label}”?</DialogTitle>
            <DialogDescription>
              Replaces <code className="font-mono">/etc/config</code> with this snapshot from{' '}
              {snapRestore !== undefined
                ? new Date(snapRestore.created * 1000).toLocaleString(LOCALE, {
                    dateStyle: 'medium',
                    timeStyle: 'medium',
                    hourCycle: 'h23',
                  })
                : ''}{' '}
              and restarts the router.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setSnapRestore(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                void handleRestoreSnapshot();
              }}
            >
              Restore and restart
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog !== undefined}
        onOpenChange={(open) => {
          if (!open) setDialog(undefined);
        }}
      >
        <DialogContent>
          {dialog === 'reset' ? (
            <>
              <DialogHeader>
                <DialogTitle>Erase all settings?</DialogTitle>
                <DialogDescription>
                  This can’t be undone except by restoring a backup. Type{' '}
                  <span className="font-mono font-semibold text-foreground">reset</span> to confirm.
                </DialogDescription>
              </DialogHeader>
              <Note tone="warning" icon={<TriangleAlertIcon />} title="Afterward Wi-Fi is off">
                {AFTER_RESET}
              </Note>
              <BackupFirst />
              <div className="flex flex-col gap-2">
                <Label htmlFor="confirm-reset">Type reset to confirm</Label>
                <Input
                  id="confirm-reset"
                  autoComplete="off"
                  value={confirmText}
                  onChange={(e) => {
                    setConfirmText(e.target.value);
                  }}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={confirmText.trim().toLowerCase() !== 'reset'}
                  onClick={() => void run('reset')}
                >
                  Erase and restart
                </Button>
              </DialogFooter>
            </>
          ) : dialog === 'restore' ? (
            <>
              <DialogHeader>
                <DialogTitle>Restore this configuration?</DialogTitle>
                <DialogDescription>
                  {restoreFile?.name ?? 'The selected backup'} will replace the router’s current settings. The firmware itself is
                  not changed.
                </DialogDescription>
              </DialogHeader>
              <Note tone="warning" icon={<TriangleAlertIcon />} title="Check the backup before restoring">
                Use a backup from this router or a compatible MilkFlint/OpenWrt build. The router restarts afterward.
              </Note>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button variant="destructive" disabled={restoreFile === undefined} onClick={() => void restore()}>
                  Restore and restart
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Restart the router?</DialogTitle>
                <DialogDescription>The internet and Wi-Fi drop for about a minute while it restarts.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={() => void run('restart')}>Restart</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
