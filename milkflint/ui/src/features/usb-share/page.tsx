// The disks on the USB ports, and the shares on them. Sharing is on while a share is active.
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { ApplyState } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { AccountsCard } from './accounts-card';
import { AddShare } from './add-share';
import { UsbPortArt } from './art';
import { Connect, ConnectTv, type Passwords } from './connect';
import { DiskCard, type DiskCardProps } from './disk-card';
import { type SaveRequest, refusalText } from './draft';
import { FormatDialog, type FormatRequest } from './format-dialog';
import { ACCOUNTS_TITLE, type SharePlace, diskName, diskTitleId, folderOf, isFormatted, shareTitleId } from './model';
import { Actions, CardDialog } from './parts';
import type { ShareJob } from './progress';
import {
  type AbsentDisk,
  type FormatStatus,
  type SavedShare,
  type UsbDisk,
  type UsbStatus,
  changeSchema,
  formatStatusSchema,
  statusSchema,
} from './schema';
import { AccountDialog, DeleteDialog, DetailsDialog, EditDialog, PauseDialog, ResumeDialog } from './share-dialogs';
import type { ShareAction } from './share-row';

function loadStatus(): Promise<UsbStatus> {
  return call('milkflint.usb', 'status', {}, statusSchema);
}

/** How often the page looks for a disk that a person connected or unplugged. */
const READ_EVERY_MS = 5000;

/** Ask the router for a change. Answers with why it refused, or ''. */
async function askFor(method: string, params: Record<string, unknown>): Promise<{ refused: string; section: string }> {
  try {
    const { ok, error, section = '' } = await call('milkflint.usb', method, params, changeSchema);
    return { refused: ok ? '' : (error ?? 'The router did not make this change.'), section };
  } catch (err) {
    return { refused: errorMessage(err), section: '' };
  }
}

export function UsbSharePage(): ReactElement {
  const [busyKey, setBusyKey] = useState<string>();
  const busy = busyKey !== undefined;
  /** Why the page does not read the disks now: a format runs, or a card shows a message about a disk that is gone. */
  const [waitFor, setWaitFor] = useState<'format' | 'message'>();
  const { data, error, refresh: reload } = usePoll(loadStatus, READ_EVERY_MS, '', !busy && waitFor === undefined);
  /** The disk that gets a new share, as it was when the dialog opened. */
  const [addTo, setAddTo] = useState<{ disk: UsbDisk; at?: readonly string[] }>();
  const [job, setJob] = useState<ShareJob & { disk: string; done: boolean }>();
  /** now: the router changes a share. read: it did, and the page must still read the shares. */
  const [applying, setApplying] = useState<'now' | 'read'>();
  const [dialog, setDialog] = useState<{ action: ShareAction; section: string } | { action: 'account'; account: string }>();
  const [message, setMessage] = useState<{
    text: string;
    resume?: SavedShare | undefined;
    /** The name of a disk that is ready for a share. */
    addTo?: string;
  }>();
  /** The share that was made last. Its card says what to do next. */
  const [newest, setNewest] = useState('');
  const [passwords, setPasswords] = useState<Passwords>({});
  /** The title that gets the focus when the page has read the shares again. */
  const focusOn = useRef('');
  /** The format that runs, as the router said it last. It is newer than data. */
  const [live, setLive] = useState<FormatStatus>();
  const [lastData, setLastData] = useState(data);
  if (data !== lastData) {
    setLastData(data);
    if (data?.format?.state === 'running') setWaitFor('format');
    setLive(undefined);
    if (job?.done === true) setJob(undefined);
    if (applying === 'read') setApplying(undefined);
  }
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [formatDisk, setFormatDisk] = useState<UsbDisk>();
  const lastFormat = live ?? data?.format;
  const formatting = lastFormat?.state === 'running';
  /** A format that ended well shows only until the page has read the disks again. */
  const format = formatting || lastFormat?.state === 'error' || live !== undefined ? lastFormat : undefined;
  const locked = busy || formatting || job !== undefined || applying !== undefined;

  useEffect(() => {
    if (waitFor !== 'format') return;
    let ended = false;
    const ask = (): void => {
      void call('milkflint.usb', 'format_status', {}, formatStatusSchema)
        .then((status) => {
          if (ended) return;
          setLive(status);
          if (status.state === 'running') return;
          ended = true;
          // This also reads the disks at once.
          setWaitFor(undefined);
          if (status.state !== 'complete') return;
          setMessage({ text: `${diskName({ model: '', ...status.disk })} is empty and ready.`, addTo: status.dev });
          focusOn.current = diskTitleId({ name: status.dev });
        })
        .catch(() => undefined);
    };
    // Not at once: when the two answers do not agree about a format that runs,
    // the page would ask again and again without a pause.
    const timer = window.setInterval(ask, 1000);
    return () => {
      ended = true;
      window.clearInterval(timer);
    };
  }, [waitFor]);

  useEffect(() => {
    if (focusOn.current !== '') document.getElementById(focusOn.current)?.focus();
    focusOn.current = '';
  }, [data]);

  const run = async (key: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusyKey(key);
    setToast({ phase: 'applying' });
    try {
      await fn();
      setToast({ phase: 'done', nothingChanged: false });
      reload();
    } catch (err) {
      setToast({ phase: 'failed', message: errorMessage(err) });
    } finally {
      setBusyKey(undefined);
    }
  };

  const startFormat = async (request: FormatRequest): Promise<string> => {
    setBusyKey('format');
    setToast({ phase: 'idle' });
    setMessage(undefined);
    const { refused } = await askFor('format', request);
    if (refused === '') {
      setFormatDisk(undefined);
      setLive({ state: 'running', dev: request.dev, steps: ['check'], at: 0, seconds: 0, error: '' });
      setWaitFor('format');
    }
    setBusyKey(undefined);
    return refused;
  };

  /** Forget the format that stopped. The page then reads the disks at once. */
  const closeFormat = async (): Promise<void> => {
    setBusyKey('format_close');
    const { refused } = await askFor('format_close', {});
    if (refused !== '') setToast({ phase: 'failed', message: refusalText(refused) });
    setBusyKey(undefined);
  };

  const keepPasswords = (request: SaveRequest): void => {
    const made = request.people.filter((person) => person.password !== '');
    setPasswords((now) => made.reduce<Passwords>((all, { name, password }) => ({ ...all, [name]: password }), now));
  };

  const addShare = async (request: SaveRequest): Promise<string> => {
    setBusyKey('share_save');
    setToast({ phase: 'idle' });
    setMessage(undefined);
    setJob({ disk: request.id, makesFolder: request.make, startedAt: Date.now(), done: false });
    const { refused, section } = await askFor('share_save', { ...request });
    if (refused === '') {
      setAddTo(undefined);
      setNewest(section);
      keepPasswords(request);
    }
    // The card shows the job until the page has read the new share.
    setJob((now) => (refused === '' && now !== undefined ? { ...now, done: true } : undefined));
    setBusyKey(undefined);
    return refused;
  };

  /** Change a share or an account. After that, the page says what it did. */
  const change = async (
    method: string,
    params: Record<string, unknown>,
    after: { text: string; focus: string; resume?: SavedShare },
  ): Promise<string> => {
    setBusyKey(method);
    setApplying('now');
    setToast({ phase: 'idle' });
    setMessage(undefined);
    const { refused } = await askFor(method, params);
    setBusyKey(undefined);
    setApplying(refused === '' ? 'read' : undefined);
    if (refused === '') {
      setMessage({ text: after.text, resume: after.resume });
      focusOn.current = after.focus;
    }
    return refused;
  };

  /** The same, for a dialog that closes at once. */
  const changeNow = (...args: Parameters<typeof change>): void => {
    setDialog(undefined);
    void change(...args).then((refused) => {
      if (refused !== '') setToast({ phase: 'failed', message: refusalText(refused) });
    });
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

  const connected = data?.disks ?? [];
  /** The same disk can get another name when it is connected again. */
  const addToNow = connected.find((disk) => disk.id === addTo?.disk.id && !disk.ejected);
  const remembered = (data?.absent ?? []).filter((disk) => disk.shares.length > 0);
  /** The disk of a format can go away, and the router does not remember an erased disk. */
  const lost: AbsentDisk[] =
    format?.disk && ![...connected, ...remembered].some((disk) => isFormatted(disk, format))
      ? [{ ...format.disk, key: 'format', folder: '', shares: [] }]
      : [];
  const absent = [...lost, ...remembered];
  const formatOf = (disk: UsbDisk | AbsentDisk): FormatStatus | undefined =>
    format !== undefined && disk === [...connected, ...absent].find((d) => isFormatted(d, format)) ? format : undefined;
  const shares = data?.shares ?? [];
  /** The disk of a share, connected or not. undefined for a share on no disk. */
  const placeOf = (share: SavedShare): SharePlace | undefined => {
    const disk = [...connected, ...absent].find((d) => d.shares.includes(share.section ?? ''));
    if (disk === undefined) return undefined;
    const folder = 'key' in disk ? disk.folder : (disk.parts.find((part) => part.name === disk.part)?.folder ?? '');
    return { name: diskName(disk), folder, plugged: !('key' in disk) && !disk.ejected };
  };
  const otherShares = shares.filter((share) => placeOf(share) === undefined);
  const isPlugged = (share: SavedShare): boolean => placeOf(share)?.plugged === true;
  const active = shares.filter((share) => share.paused === 0 && isPlugged(share));
  const paused = shares.filter((share) => share.paused !== 0 && isPlugged(share));
  /** Does another share stop when this one changes? A media library does not use Samba. */
  const hasOtherActive = (share: SavedShare): boolean =>
    share.type !== 'media' && active.some((other) => other.type !== 'media' && other.section !== share.section);

  const setPaused = (share: SavedShare, pause: boolean): void => {
    const on = isPlugged(share) ? 'is on again' : 'is not paused now';
    changeNow(
      'share_pause',
      { section: share.section, paused: pause },
      {
        text: `“${share.name}” ${pause ? 'is paused' : on}.`,
        focus: shareTitleId(share.section ?? ''),
        ...(pause ? { resume: share } : {}),
      },
    );
    if (pause && newest === share.section) setNewest('');
  };
  const onAction = (action: ShareAction, share: SavedShare): void => {
    if (action === 'resume' && !hasOtherActive(share)) setPaused(share, false);
    else setDialog({ action, section: share.section ?? '' });
  };
  /** Add a shared folder for the folder of a media library. undefined without its disk. */
  const alsoShare = (share: SavedShare): (() => void) | undefined => {
    const disk = connected.find((d) => !d.ejected && d.shares.includes(share.section ?? ''));
    if (disk === undefined) return undefined;
    return () => {
      setDialog(undefined);
      setAddTo({
        disk,
        at: folderOf(share, placeOf(share)?.folder ?? '')
          .split('/')
          .filter(Boolean),
      });
    };
  };
  const closeDialog = (): void => {
    setDialog(undefined);
  };

  const cardProps = {
    shares,
    locked,
    applying: applying !== undefined,
    onAddShare: (disk) => {
      setAddTo({ disk });
    },
    onFormat: setFormatDisk,
    onCloseFormat: () => {
      const disk = [...connected, ...absent].find((d) => formatOf(d) !== undefined);
      if (disk !== undefined) focusOn.current = diskTitleId(disk);
      void closeFormat();
    },
    onRetryFormat: (disk) => {
      setFormatDisk(disk);
      void closeFormat();
    },
    onEject: eject,
    onForget: forget,
    onAction,
    onCheckAgain: () => {
      setWaitFor(undefined);
      reload();
    },
  } satisfies Omit<DiskCardProps, 'disk'>;

  /** What to do next with the newest share, on the card of its disk. */
  const nextFor = (disk: UsbDisk): ReactNode => {
    const share = shares.find((s) => s.section === newest && s.paused === 0 && disk.shares.includes(newest));
    if (data === undefined || share === undefined) return undefined;
    return (
      <NextStep
        title={
          {
            shared: `“${share.name}” is ready. This is how devices connect`,
            media: `“${share.name}” is ready for TVs and players`,
            tm: 'Next: add the disk on your Mac',
          }[share.type]
        }
        onDone={() => {
          setNewest('');
          document.getElementById(diskTitleId(disk))?.focus();
        }}
      >
        {share.type === 'media' ? (
          <ConnectTv onAlso={alsoShare(share)} />
        ) : (
          <Connect share={share} host={data.host} passwords={passwords} onCard />
        )}
      </NextStep>
    );
  };

  const shareDialog = (status: UsbStatus): ReactNode => {
    if (dialog === undefined) return null;
    if (dialog.action === 'account')
      return (
        <AccountDialog
          account={dialog.account}
          shares={shares}
          onRemove={() => {
            const { account } = dialog;
            changeNow('delete_account', { name: account }, { text: `The account ${account} is removed.`, focus: ACCOUNTS_TITLE });
          }}
          onClose={closeDialog}
        />
      );
    const share = shares.find((s) => s.section === dialog.section);
    if (share === undefined) return null;
    const place = placeOf(share);
    const section = dialog.section;
    const disk = connected.find((d) => d.shares.includes(section));
    const open = (action: ShareAction) => (): void => {
      setDialog({ action, section });
    };
    if (dialog.action === 'delete')
      return (
        <DeleteDialog
          share={share}
          disk={place}
          shares={shares}
          others={hasOtherActive(share)}
          onPauseInstead={open('pause')}
          onDelete={(accounts) => {
            const on = [...connected, ...absent].find((d) => d.shares.includes(section));
            changeNow(
              'share_delete',
              { section, accounts },
              {
                text: `“${share.name}” is deleted. Its files are still on ${place?.name ?? 'the disk'}.`,
                focus: on === undefined ? '' : diskTitleId(on),
              },
            );
          }}
          onClose={closeDialog}
        />
      );
    if (place === undefined) return null;
    switch (dialog.action) {
      case 'connect':
        return (
          <CardDialog open step={0} onClose={closeDialog} title={`Connect to “${share.name}”`}>
            <Connect share={share} host={status.host} passwords={passwords} />
            <Actions>
              <Button className="border border-transparent" onClick={closeDialog}>
                Close
              </Button>
            </Actions>
          </CardDialog>
        );
      case 'pause':
        return (
          <PauseDialog
            share={share}
            others={hasOtherActive(share)}
            onPause={() => {
              setPaused(share, true);
            }}
            onClose={closeDialog}
          />
        );
      case 'resume':
        return (
          <ResumeDialog
            share={share}
            onResume={() => {
              setPaused(share, false);
            }}
            onClose={closeDialog}
          />
        );
      case 'details':
        return (
          <DetailsDialog
            share={share}
            disk={place}
            host={status.host}
            onEdit={open('edit')}
            onAlso={alsoShare(share)}
            onClose={closeDialog}
          />
        );
      case 'edit':
        return (
          <EditDialog
            key={section}
            share={share}
            disk={disk}
            place={place}
            status={status}
            onSame={() => {
              closeDialog();
              setMessage({ text: 'Nothing changed.' });
            }}
            onSave={async (request) => {
              const text =
                share.paused === 0 ? 'Saved. Devices can connect again.' : 'Saved. The changes apply after you resume.';
              const refused = await change('share_save', { ...request }, { text, focus: shareTitleId(section) });
              if (refused !== '') return refused;
              closeDialog();
              keepPasswords(request);
              // The Mac needs the new name.
              if (share.type === 'tm' && share.paused === 0 && request.name !== share.name) setNewest(section);
              return '';
            }}
            onDelete={open('delete')}
            onClose={closeDialog}
          />
        );
    }
  };

  return (
    <>
      <PageHeader
        title="USB Sharing"
        description={
          data !== undefined && connected.length + absent.length === 0
            ? 'Connect a USB disk to share it with the devices in your home.'
            : 'Share your disks with the devices in your home.'
        }
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {shares.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
                {active.length > 0 ? (
                  <>
                    <Badge variant="success">Sharing is on</Badge>
                    <span className="text-xs">
                      {active.length} active{paused.length > 0 ? `, ${paused.length} paused` : ''}
                    </span>
                  </>
                ) : (
                  <Badge variant="secondary" className="before:size-1.5 before:rounded-full before:bg-current">
                    {shares.every((share) => share.paused !== 0) ? 'All shares are paused.' : 'No share is active now.'}
                  </Badge>
                )}
              </div>
            )}
            {connected.map((disk) => (
              <DiskCard
                key={`${disk.name} ${disk.id}`}
                disk={disk}
                format={formatOf(disk)}
                job={job?.disk === disk.id ? job : undefined}
                next={nextFor(disk)}
                {...cardProps}
              />
            ))}
            {absent.map((disk) => (
              <DiskCard key={disk.key} disk={disk} format={formatOf(disk)} {...cardProps} />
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
            {(data.accounts ?? []).length > 0 && (
              <AccountsCard
                accounts={(data.accounts ?? []).map((account) => account.name)}
                shares={shares}
                locked={locked}
                onRemove={(account) => {
                  setDialog({ action: 'account', account });
                }}
              />
            )}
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
                              setDialog({ action: 'delete', section: share.section ?? '' });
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
            <p className="text-sm text-muted-foreground">Only USB disks show here, never the router’s own storage.</p>
            {message !== undefined && (
              <div
                role="status"
                className="sticky bottom-3 z-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg bg-foreground px-4 py-2.5 text-sm text-background shadow-lg"
              >
                <p className="break-words">{message.text}</p>
                <span className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
                  {message.resume !== undefined && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="border border-current text-background hover:bg-background/20"
                      aria-label={`Resume ${message.resume.name} now`}
                      disabled={locked}
                      onClick={() => {
                        const share = shares.find((s) => s.section === message.resume?.section);
                        setMessage(undefined);
                        if (share !== undefined) onAction('resume', share);
                      }}
                    >
                      Resume
                    </Button>
                  )}
                  {connected.some((disk) => disk.name === message.addTo) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="border border-current text-background hover:bg-background/20"
                      disabled={locked}
                      onClick={() => {
                        const disk = connected.find((d) => d.name === message.addTo);
                        setMessage(undefined);
                        if (disk !== undefined) setAddTo({ disk });
                      }}
                    >
                      Add a share
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="border border-transparent text-background hover:bg-background/20"
                    aria-label="Hide this message"
                    onClick={() => {
                      setMessage(undefined);
                    }}
                  >
                    Hide
                  </Button>
                </span>
              </div>
            )}
            {shareDialog(data)}
            {addTo !== undefined && (
              <AddShare
                disk={addToNow ?? addTo.disk}
                at={addTo.at}
                connected={addToNow !== undefined}
                status={data}
                onSave={addShare}
                onClose={() => {
                  setAddTo(undefined);
                }}
              />
            )}
            {formatDisk !== undefined && (
              <FormatDialog
                disk={formatDisk}
                connected={connected.some((disk) => disk.id === formatDisk.id && !disk.ejected)}
                shares={shares.filter((share) => formatDisk.shares.includes(share.section ?? ''))}
                others={connected.filter((disk) => disk.id !== formatDisk.id && !disk.ejected)}
                accounts={(data.accounts ?? []).map((account) => account.name)}
                onFormat={startFormat}
                onClose={() => {
                  setFormatDisk(undefined);
                }}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}

function NextStep({ title, onDone, children }: { title: string; onDone: () => void; children: ReactNode }): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className="grid gap-3 rounded-[10px] border bg-muted p-4">
      <h3 ref={heading} tabIndex={-1} className="text-base font-semibold break-words">
        {title}
      </h3>
      {children}
      <Button variant="outline" className="w-fit" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
