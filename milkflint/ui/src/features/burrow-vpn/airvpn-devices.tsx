import { LoaderCircleIcon, PlusIcon, RefreshCwIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/utils';
import { type AirvpnDevice, createAirvpnDevice, removeAirvpnDevice, renameAirvpnDevice, restoreAirvpnDevice } from './api';

const AIRVPN_DEVICE_CAP = 10;

interface AirvpnDevicesPanelProps {
  accountId: string;
  devices: AirvpnDevice[] | undefined;
  error: string | undefined;
  disabled: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (note: string) => void;
  onError: (message: string) => void;
}

function deviceDisplayName(device: AirvpnDevice): string {
  const base = device.name.trim() !== '' ? device.name : device.id;
  return device.name_unique === false ? `${base} (…${device.id.slice(-6)})` : base;
}

function deviceStatusLabel(device: AirvpnDevice): string {
  if (device.removing === true) return 'Removing';
  if (device.status === 'create') return 'Creating…';
  return 'Ready';
}

export function AirvpnDevicesPanel({
  accountId,
  devices,
  error,
  disabled,
  onRefresh,
  onNotify,
  onError,
}: AirvpnDevicesPanelProps): ReactElement {
  const [busy, setBusy] = useState<string>();
  const [newName, setNewName] = useState('');
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [removeTarget, setRemoveTarget] = useState<AirvpnDevice>();
  const [removeErr, setRemoveErr] = useState<string>();

  const runAction = async (key: string, action: () => Promise<void>, note: string): Promise<boolean> => {
    setBusy(key);
    try {
      await action();
      onNotify(note);
    } catch (err) {
      onError(errorMessage(err));
      return false;
    } finally {
      setBusy(undefined);
    }
    try {
      await onRefresh();
    } catch (err) {
      onError(`${note} Refresh failed: ${errorMessage(err)}`);
    }
    return true;
  };

  const count = devices?.length ?? 0;
  const atCap = count >= AIRVPN_DEVICE_CAP;

  return (
    <div className="mt-4 rounded-lg border bg-card/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">AirVPN devices</h3>
          <p className="text-xs text-muted-foreground">
            Each AirVPN tunnel binds exclusively to one device ({String(count)}/{String(AIRVPN_DEVICE_CAP)} used). Burrow never
            deletes devices automatically.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || busy !== undefined}
          onClick={() => {
            setBusy('refresh');
            void onRefresh()
              .catch((err: unknown) => {
                onError(errorMessage(err));
              })
              .finally(() => {
                setBusy(undefined);
              });
          }}
        >
          <RefreshCwIcon className={busy === 'refresh' ? 'animate-spin' : undefined} /> Reload devices
        </Button>
      </div>

      {error !== undefined && <p className="mt-2 text-xs text-destructive">{error}</p>}

      <div className="mt-3 grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <Field
          id={`airvpn-new-device-${accountId}`}
          label="New device name (optional)"
          hint="Leave blank to let Burrow generate a name. AirVPN may take up to a minute to mark a new device ready."
        >
          <Input
            id={`airvpn-new-device-${accountId}`}
            maxLength={64}
            value={newName}
            placeholder="flint4-home"
            onChange={(event) => {
              setNewName(event.target.value);
            }}
          />
        </Field>
        <Button
          className="md:mb-3.5"
          disabled={disabled || busy !== undefined || atCap}
          onClick={() => {
            void runAction(
              'create',
              async () => {
                await createAirvpnDevice(accountId, newName);
                setNewName('');
              },
              'AirVPN device requested. Reload in a moment if it still shows Creating.',
            );
          }}
        >
          {busy === 'create' ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />} Add device
        </Button>
      </div>

      {devices === undefined ? (
        <p className="mt-3 text-xs text-muted-foreground">Loading AirVPN devices…</p>
      ) : devices.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">No AirVPN devices on this account yet. Add one above first.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          {devices.map((device) => {
            const draft = nameDrafts[device.id] ?? device.name;
            const dirty = draft.trim() !== '' && draft.trim() !== device.name;
            const lockedByInstance = device.used_by !== undefined && device.used_by !== null && device.used_by !== '';
            const isRemoving = device.removing === true;
            const isCreating = device.status === 'create';
            return (
              <div key={device.id} className="flex flex-col gap-2 rounded-md border bg-background/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{deviceDisplayName(device)}</p>
                    <p className="text-xs text-muted-foreground">
                      ID: {device.id}
                      {lockedByInstance ? ` · In use by ${device.used_by}` : ''}
                    </p>
                  </div>
                  <span className="rounded-full border px-2 py-0.5 text-xs font-medium">{deviceStatusLabel(device)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isRemoving && (
                    <>
                      <Input
                        aria-label={`Rename AirVPN device ${deviceDisplayName(device)}`}
                        className="h-8 max-w-xs text-xs"
                        maxLength={64}
                        value={draft}
                        disabled={disabled || busy !== undefined || isCreating}
                        onChange={(event) => {
                          setNameDrafts((prev) => ({ ...prev, [device.id]: event.target.value }));
                        }}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={disabled || busy !== undefined || isCreating || !dirty}
                        onClick={() => {
                          void runAction(
                            `rename:${device.id}`,
                            async () => {
                              await renameAirvpnDevice(accountId, device.id, draft);
                              setNameDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== device.id)));
                            },
                            'AirVPN device renamed.',
                          );
                        }}
                      >
                        {busy === `rename:${device.id}` && <LoaderCircleIcon className="animate-spin" />}
                        Rename
                      </Button>
                    </>
                  )}
                  {isRemoving && device.restorable === true && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={disabled || busy !== undefined}
                      onClick={() => {
                        void runAction(
                          `restore:${device.id}`,
                          () => restoreAirvpnDevice(accountId, device.id),
                          'AirVPN device restored.',
                        );
                      }}
                    >
                      {busy === `restore:${device.id}` ? <LoaderCircleIcon className="animate-spin" /> : <RotateCcwIcon />}
                      Restore
                    </Button>
                  )}
                  {!isRemoving && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled || busy !== undefined || lockedByInstance}
                      title={lockedByInstance ? `In use by tunnel ${device.used_by ?? ''}` : 'Remove device from AirVPN'}
                      onClick={() => {
                        setRemoveErr(undefined);
                        setRemoveTarget(device);
                      }}
                    >
                      <Trash2Icon /> Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={removeTarget !== undefined}
        onOpenChange={(open) => {
          if (!open && busy === undefined) {
            setRemoveTarget(undefined);
            setRemoveErr(undefined);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove AirVPN device?</DialogTitle>
            <DialogDescription>
              {removeTarget !== undefined
                ? `This removes “${deviceDisplayName(removeTarget)}” from your AirVPN account and cannot be undone.`
                : 'This operation cannot be undone.'}
            </DialogDescription>
          </DialogHeader>
          {removeErr !== undefined && <p className="text-sm text-destructive">{removeErr}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy !== undefined}
              onClick={() => {
                setRemoveTarget(undefined);
                setRemoveErr(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy !== undefined || removeTarget === undefined}
              onClick={() => {
                if (removeTarget === undefined) return;
                const target = removeTarget;
                setBusy(`remove:${target.id}`);
                setRemoveErr(undefined);
                void removeAirvpnDevice(accountId, target.id)
                  .then(() => {
                    setRemoveTarget(undefined);
                    onNotify('AirVPN device removed.');
                    return onRefresh().catch((err: unknown) => {
                      onError(`Device removed, but refresh failed: ${errorMessage(err)}`);
                    });
                  })
                  .catch((err: unknown) => {
                    setRemoveErr(errorMessage(err));
                  })
                  .finally(() => {
                    setBusy(undefined);
                  });
              }}
            >
              {busy !== undefined && busy.startsWith('remove:') && <LoaderCircleIcon className="animate-spin" />}
              Remove device
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
