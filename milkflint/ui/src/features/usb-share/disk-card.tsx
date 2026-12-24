// One USB disk: its drawing, its space and its shares, or what to do next with it.
import { CheckIcon, PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DialogDescription } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { DiskArt } from './art';
import { DISCONNECTED } from './draft';
import { conditionOf, diskName, freeText, gb, shareLine, spaceOf } from './model';
import { Actions, CardDialog, Note, TechnicalDetails } from './parts';
import type { AbsentDisk, DiskPart, SavedShare, UsbDisk } from './schema';

export interface DiskCardProps {
  disk: UsbDisk | AbsentDisk;
  /** All shares of the router. The card shows those of its disk. */
  shares: readonly SavedShare[];
  /** The sharing switch of the router. */
  sharing: boolean;
  /** Something runs on the router, so the buttons are off. */
  locked?: boolean;
  /** The router formats this disk. */
  working?: boolean;
  /** The router makes a share on this disk. */
  job?: ShareJob | undefined;
  onAddShare: (disk: UsbDisk) => void;
  onFormat: (disk: UsbDisk) => void;
  /** Answers with what stopped it, if the dialog must say so. It never rejects. */
  onEject: (disk: UsbDisk) => Promise<'in_use' | 'changed' | undefined>;
  onForget: (disk: AbsentDisk) => void;
  onEdit: (share: SavedShare) => void;
  onDelete: (share: SavedShare) => void;
  /** Read the disks again. */
  onCheckAgain: () => void;
}

export interface ShareJob {
  /** The router also makes its folder. */
  makesFolder: boolean;
  /** In milliseconds since 1970. */
  startedAt: number;
}

type OpenDialog = 'eject' | 'in-use' | 'changed' | 'details' | 'forget';

const STATE = {
  blank: { badge: 'New', variant: 'info' },
  ready: { badge: 'Ready', variant: 'success' },
  unknown: { badge: 'Cannot open', variant: 'warning' },
  ejected: { badge: 'Safe to unplug', variant: 'success' },
  absent: { badge: 'Not connected', variant: 'warning' },
} as const;

/** The end of a serial number, as on the label of the disk. */
const lastFour = (serial: string): string => serial.slice(-4);

export function DiskCard(props: DiskCardProps): ReactElement {
  const { disk, sharing, locked = false, job, onAddShare, onFormat, onEject, onForget, onCheckAgain } = props;
  const working = props.working === true || job !== undefined;
  const [dialog, setDialog] = useState<OpenDialog>();
  const [ejecting, setEjecting] = useState(false);
  const titleId = useId();

  const name = diskName(disk);
  const condition = conditionOf(disk);
  const connected = 'key' in disk ? undefined : disk;
  const part = connected?.parts.find((p) => p.name === connected.part);
  const folder = 'key' in disk ? disk.folder : (part?.folder ?? '');
  const shares = props.shares.filter((share) => disk.shares.includes(share.section ?? ''));
  const plugged = condition !== 'absent' && condition !== 'ejected';
  const shared = shares.length > 0;
  const state = working
    ? ({ badge: 'Working', variant: 'info' } as const)
    : condition === 'ready' && shared
      ? ({ badge: 'Connected', variant: 'success' } as const)
      : STATE[condition];
  const close = (): void => {
    setDialog(undefined);
    // Only now, so that the person can read the message before the disk goes away.
    if (dialog === 'changed') onCheckAgain();
  };
  const eject = async (): Promise<void> => {
    if (connected === undefined) return;
    setEjecting(true);
    const stopped = await onEject(connected).finally(() => {
      setEjecting(false);
    });
    setDialog(stopped === 'in_use' ? 'in-use' : stopped);
  };
  const format = (target: UsbDisk): void => {
    close();
    onFormat(target);
  };

  return (
    // The card changes with the width of the page column, not of the window.
    <div className="@container">
      <Card aria-labelledby={titleId} className="grid p-4 @min-[653px]:grid-cols-[190px_minmax(0,1fr)] @min-[653px]:p-5">
        <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3 rounded-[10px] bg-muted p-3 text-sm @min-[399px]:grid-cols-[64px_minmax(0,1fr)_auto] @min-[653px]:min-h-[230px] @min-[653px]:grid-cols-none @min-[653px]:content-center @min-[653px]:justify-items-center @min-[653px]:gap-3.5 @min-[653px]:self-start @min-[653px]:px-4 @min-[653px]:py-4.5 @min-[653px]:text-center">
          <DiskArt ssd={disk.ssd} className="w-16 @min-[653px]:w-[146px]" />
          <div>
            <b>{gb(disk.bytes)}</b>
            <div className="leading-[1.4] text-muted-foreground">
              {disk.serial !== '' && <p>Serial ends in {lastFour(disk.serial)}</p>}
              {connected !== undefined && connected.port !== 0 && <p>USB port {connected.port}</p>}
            </div>
          </div>
          <div className="col-start-2 flex flex-wrap gap-1.5 @min-[399px]:col-start-auto @min-[399px]:flex-col @min-[653px]:flex-row @min-[653px]:justify-center">
            {condition === 'absent' && (
              <Button
                size="sm"
                variant="outline"
                className="px-[9px]"
                aria-label={`Forget ${name}`}
                disabled={locked}
                onClick={() => {
                  setDialog('forget');
                }}
              >
                Forget…
              </Button>
            )}
            {plugged && (
              <Button
                size="sm"
                variant="outline"
                className="border-warning bg-transparent px-[9px] text-warning hover:border-warning hover:bg-warning-subtle"
                aria-label={`Eject ${name}`}
                disabled={locked}
                onClick={() => {
                  setDialog('eject');
                }}
              >
                Eject
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="px-[9px]"
              aria-label={`Details of ${name}`}
              disabled={locked}
              onClick={() => {
                setDialog('details');
              }}
            >
              Details
            </Button>
          </div>
        </div>
        <div className="grid min-w-0 content-start gap-4.5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h2 id={titleId} className="min-w-0 text-lg font-semibold break-words">
                  {name}
                </h2>
                {part?.fstype === 'ntfs' && <NtfsSymbol />}
              </div>
              {condition === 'ready' && !shared && !working && part !== undefined && <PartLine part={part} />}
            </div>
            <Badge variant={state.variant}>{state.badge}</Badge>
          </div>
          {(working || !shared) && plugged && <Steps name={name} prepared={condition === 'ready' && !working} />}
          {job !== undefined && <JobProgress name={name} job={job} />}
          {condition === 'ready' && shared && !working && part !== undefined && part.mount !== '' && (
            <SpaceBar name={name} part={part} shares={shares} />
          )}
          {condition === 'ejected' && (
            <Note tone="success">
              <p>
                <b>You can unplug {name} now.</b> To use it again, unplug it and plug it in.
              </p>
            </Note>
          )}
          {connected !== undefined && plugged && !working && !(condition === 'ready' && shared) && (
            <NextStep
              disk={connected}
              part={part}
              locked={locked}
              onAddShare={onAddShare}
              onFormat={onFormat}
              onCheckAgain={onCheckAgain}
            />
          )}
          {shared && !working && (
            <ul className="grid gap-3">
              {shares.map((share) => (
                <ShareRow
                  key={share.section}
                  share={share}
                  line={shareLine(share, name, folder)}
                  state={plugged ? (sharing ? 'On' : 'Off') : 'Not connected'}
                  locked={locked}
                  onEdit={props.onEdit}
                  onDelete={props.onDelete}
                />
              ))}
            </ul>
          )}
          {connected !== undefined && condition === 'ready' && shared && !working && (
            <Button
              variant="outline"
              className="w-fit"
              aria-label={`Add a share on ${name}`}
              disabled={locked}
              onClick={() => {
                onAddShare(connected);
              }}
            >
              <PlusIcon />
              Add a share
            </Button>
          )}
          {connected !== undefined && condition === 'ready' && !shared && !working && part?.fstype !== 'ext4' && (
            <AdvancedFormat disk={connected} part={part} shared={shared} locked={locked} onFormat={onFormat} />
          )}
        </div>
      </Card>

      <CardDialog open={dialog === 'eject' || dialog === 'changed'} onClose={close} title={`Eject ${name}?`} described>
        <DialogDescription className="text-foreground">Its files will not be available on the network.</DialogDescription>
        {dialog === 'changed' && (
          <Note tone="warning" role="alert">
            <p>{DISCONNECTED}</p>
          </Note>
        )}
        <Actions>
          <Button variant="outline" disabled={ejecting} onClick={close}>
            Cancel
          </Button>
          <Button
            className="border border-transparent bg-warning text-warning-foreground hover:bg-warning hover:brightness-108"
            disabled={ejecting || dialog === 'changed'}
            onClick={() => {
              void eject();
            }}
          >
            Eject
          </Button>
        </Actions>
      </CardDialog>
      <CardDialog open={dialog === 'in-use'} onClose={close} title="A device is using this disk now">
        <Actions>
          <Button variant="outline" disabled={ejecting} onClick={close}>
            Close
          </Button>
          <Button
            className="border border-transparent"
            disabled={ejecting}
            onClick={() => {
              void eject();
            }}
          >
            Try again
          </Button>
        </Actions>
      </CardDialog>
      <CardDialog open={dialog === 'forget'} onClose={close} title={`Forget ${name}?`} described>
        <DialogDescription className="text-foreground">
          The router removes the disk
          {shared ? ` and its shares (${shares.map((share) => share.name).join(', ')})` : ''} from its settings.{' '}
          <b>The files on the disk stay.</b>
        </DialogDescription>
        <Actions>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            className="border border-transparent"
            onClick={() => {
              close();
              if ('key' in disk) onForget(disk);
            }}
          >
            Forget this disk
          </Button>
        </Actions>
      </CardDialog>
      <CardDialog open={dialog === 'details'} onClose={close} title={name}>
        <Details disk={disk} part={part} />
        {connected !== undefined && part !== undefined && (
          <AdvancedFormat disk={connected} part={part} shared={shared} locked={locked} onFormat={format} />
        )}
        <Actions>
          <Button className="border border-transparent" onClick={close}>
            Close
          </Button>
        </Actions>
      </CardDialog>
    </div>
  );
}

function PartLine({ part }: { part: DiskPart }): ReactElement | null {
  const mounted = part.mount !== '';
  const words = [isEmpty(part) ? 'Empty' : (part.label ?? ''), mounted ? `${freeText(part.free)} free` : ''].filter(
    (word) => word !== '',
  );
  if (words.length === 0) return null;
  return <p className="text-sm/4 text-muted-foreground">{words.join(' · ')}</p>;
}

/** Less than 2 GB used: a disk that was formatted and has no files yet. */
function isEmpty(part: DiskPart): boolean {
  return part.mount !== '' && part.used < 2e9;
}

function NtfsSymbol(): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        aria-label="About the format of this disk"
        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-warning hover:bg-accent data-[state=delayed-open]:bg-accent"
        // A tooltip closes on a press. This one must stay open, because a phone has no hover.
        onPointerDown={(event) => {
          event.preventDefault();
        }}
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        <TriangleAlertIcon aria-hidden className="size-4" />
      </TooltipTrigger>
      <TooltipContent className="text-pretty" collisionPadding={8}>
        This disk uses a Windows file system (NTFS). Reliability on this router is not guaranteed. Keep a copy of important files.
      </TooltipContent>
    </Tooltip>
  );
}

function Steps({ name, prepared }: { name: string; prepared: boolean }): ReactElement {
  const steps = [
    { label: 'Connected', done: true, next: prepared },
    { label: 'Prepared', done: prepared, next: false },
    { label: 'Shared', done: false, next: false },
  ];
  return (
    <ol aria-label={`Setup of ${name}`} className="grid grid-cols-3">
      {steps.map((step) => (
        <li
          key={step.label}
          className={cn(
            'relative pt-5.5 text-muted-foreground',
            'before:absolute before:top-0 before:left-0 before:z-1 before:size-4.5 before:rounded-full before:border-2 before:border-rule before:bg-card',
            'not-last:after:absolute not-last:after:top-1.5 not-last:after:right-0 not-last:after:left-3.5 not-last:after:h-0.5 not-last:after:bg-rule',
            step.done && 'text-foreground before:border-primary before:bg-primary',
            step.next && 'not-last:after:bg-primary',
          )}
        >
          {step.label}
          <span className="sr-only">{step.done ? ': yes' : ': not yet'}</span>
        </li>
      ))}
    </ol>
  );
}

/** What the router does now. It answers only at the end, so the steps after the first one stay open. */
function JobProgress({ name, job }: { name: string; job: ShareJob }): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    heading.current?.focus();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - job.startedAt) / 1000));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [job.startedAt]);
  const steps = [...(job.makesFolder ? ['Make the folder'] : []), 'Start sharing'];
  return (
    <>
      <h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
        Setting up {name}
      </h3>
      <ol className="grid gap-2.5">
        <li className="flex items-center gap-2.5">
          <CheckIcon aria-hidden className="size-4.5 shrink-0 text-success" />
          Checked the disk
        </li>
        {steps.map((step, i) => (
          <li key={step} className={cn('flex items-center gap-2.5', i === 0 ? 'font-semibold' : 'text-muted-foreground')}>
            <span
              className={cn(
                'size-4.5 shrink-0 rounded-full border-2',
                i === 0 ? 'animate-spin border-primary border-r-transparent' : 'border-rule',
              )}
            />
            {step}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Time: {Math.floor(seconds / 60)} min {String(seconds % 60).padStart(2, '0')} s
      </p>
      <Note tone="warning">
        <p>
          <b>Do not disconnect the disk or turn off the router.</b>
        </p>
        <p>You can close this page. The router continues.</p>
      </Note>
    </>
  );
}

function SpaceBar({ name, part, shares }: { name: string; part: DiskPart; shares: readonly SavedShare[] }): ReactElement {
  const space = spaceOf(
    part,
    shares.map((share) => share.kind),
  );
  const free = `${freeText(part.free)} free`;
  return (
    <div className="grid gap-1.5">
      <div
        role="meter"
        aria-label={`Space on ${name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(space.percent)}
        aria-valuetext={`${gb(part.used)} used, ${free}`}
        className="relative flex h-[34px] items-center justify-end overflow-hidden rounded-[10px] border bg-muted px-1"
      >
        <div
          className={cn('absolute inset-y-0 left-0 opacity-85', space.warning === '' ? 'bg-primary' : 'bg-warning')}
          style={{ width: `${space.percent}%` }}
        />
        <span className="relative inline-flex items-center gap-1.5 rounded-[7px] bg-card px-[11px] py-px text-sm/5.5 font-semibold">
          {space.warning !== '' && <TriangleAlertIcon aria-hidden className="size-4 text-warning" />}
          {free}
          {space.warning !== '' && ` · ${space.warning}`}
        </span>
      </div>
      {space.note !== '' && <p className="text-xs">{space.note}</p>}
    </div>
  );
}

function NextStep({
  disk,
  part,
  locked,
  onAddShare,
  onFormat,
  onCheckAgain,
}: {
  disk: UsbDisk;
  part: DiskPart | undefined;
  locked: boolean;
} & Pick<DiskCardProps, 'onAddShare' | 'onFormat' | 'onCheckAgain'>): ReactElement {
  const box = (title: string, text: ReactNode, buttons: ReactNode): ReactElement => (
    <div className="grid gap-3 rounded-[10px] border bg-muted p-4">
      <h3 className="text-base font-semibold">{title}</h3>
      <p>{text}</p>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">{buttons}</div>
    </div>
  );
  const button = (label: string, primary: boolean, onClick: () => void): ReactElement => (
    <Button
      variant={primary ? 'default' : 'outline'}
      className={cn(primary && 'border border-transparent')}
      disabled={locked}
      onClick={onClick}
    >
      {label}
    </Button>
  );
  const format = (): void => {
    onFormat(disk);
  };
  if (disk.blank === true)
    return box('This disk is empty', 'Format it before you use it.', button('Format this disk…', true, format));
  if (part === undefined)
    return box(
      'The router cannot open this disk',
      'It can be damaged, or it can have a format that the router does not know. It can still contain files. Try it on a computer before you erase it.',
      <>
        {button('Check again', true, onCheckAgain)}
        {button('Erase and format…', false, format)}
      </>,
    );
  const add = button('Add a share…', true, () => {
    onAddShare(disk);
  });
  if (isEmpty(part)) return box('Next: add a share', 'The disk is empty and ready.', add);
  const forComputers = part.fstype === 'exfat' || part.fstype === 'vfat';
  return box(
    'This disk is ready',
    <>
      {forComputers ? 'It also opens on Windows and Mac computers.' : 'You can add a share now.'}
      {part.fstype !== 'ext4' && <span className="block">Its files stay when you share it.</span>}
    </>,
    add,
  );
}

function ShareRow({
  share,
  line,
  state,
  locked,
  onEdit,
  onDelete,
}: {
  share: SavedShare;
  line: string;
  state: 'On' | 'Off' | 'Not connected';
  locked: boolean;
} & Pick<DiskCardProps, 'onEdit' | 'onDelete'>): ReactElement {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t pt-3">
      <div>
        <b className="break-words">{share.name}</b>
        <span className="block text-sm/4 break-words text-muted-foreground">{line}</span>
      </div>
      <Badge
        variant={state === 'On' ? 'success' : state === 'Off' ? 'secondary' : 'warning'}
        className={cn(state === 'Off' && 'before:size-1.5 before:rounded-full before:bg-current')}
      >
        {state}
      </Badge>
      <div className="col-span-full -ml-3 flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className="border border-transparent"
          aria-label={`Edit ${share.name}`}
          disabled={locked}
          onClick={() => {
            onEdit(share);
          }}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="border border-transparent"
          aria-label={`Delete the share ${share.name}`}
          disabled={locked}
          onClick={() => {
            onDelete(share);
          }}
        >
          Delete…
        </Button>
      </div>
    </li>
  );
}

function AdvancedFormat({
  disk,
  part,
  shared,
  locked,
  onFormat,
}: {
  disk: UsbDisk;
  part: DiskPart | undefined;
  shared: boolean;
  locked: boolean;
  onFormat: (disk: UsbDisk) => void;
}): ReactElement {
  return (
    <details className="border-t pt-2 text-sm">
      <summary className="w-fit cursor-pointer py-1.5 font-medium">Advanced</summary>
      <div className="grid gap-3 pt-2">
        <p>
          <b>Format this disk{part?.fstype === 'ext4' ? ' again' : ''}</b>
        </p>
        <p className="text-xs">Deletes everything on the disk and makes it empty.</p>
        <Button
          variant="outline"
          className="w-fit"
          disabled={locked}
          onClick={() => {
            onFormat(disk);
          }}
        >
          {shared ? 'Format this disk…' : 'Erase and format…'}
        </Button>
      </div>
    </details>
  );
}

function Details({ disk, part }: { disk: UsbDisk | AbsentDisk; part: DiskPart | undefined }): ReactElement {
  const connected = 'key' in disk ? undefined : disk;
  const mounted = part !== undefined && part.mount !== '';
  const state = connected === undefined ? 'absent' : conditionOf({ ...connected, ejected: false });
  const rows: [string, string][] = [['Size', gb(disk.bytes)]];
  if (mounted) rows.push(['Space', `${gb(part.used)} used, ${freeText(part.free)} free`]);
  if (disk.serial !== '') rows.push(['Serial number', `Ends in ${lastFour(disk.serial)}`]);
  if (connected !== undefined && connected.port !== 0) rows.push(['USB port', String(connected.port)]);
  rows.push(['State', STATE[state].badge]);
  if (connected !== undefined)
    rows.push([
      'Health',
      part?.healthy === true ? 'No errors found by the file system. This is not a full test of the disk.' : 'Not known',
    ]);
  // A disk that the router cannot open can still have a partition.
  const shown = part ?? connected?.parts[0];
  const technical =
    shown === undefined
      ? []
      : [
          `Partition: /dev/${shown.name}`,
          (shown.fstype ?? '') !== '' && `File system: ${shown.fstype ?? ''}`,
          shown.uuid !== '' && `UUID: ${shown.uuid}`,
          shown.folder !== '' && `Folder: ${shown.folder}`,
          shown.mount !== '' && `Used: ${gb(shown.used)}`,
          shown.mount !== '' && `Free: ${freeText(shown.free)}`,
        ].filter((line) => line !== false);
  return (
    <>
      <dl className="grid text-sm min-[701px]:grid-cols-[8.5em_minmax(0,1fr)] min-[701px]:gap-x-3.5 min-[701px]:gap-y-2">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="mb-2 min-[701px]:mb-0">{value}</dd>
          </div>
        ))}
      </dl>
      {technical.length > 0 && <TechnicalDetails lines={technical} />}
    </>
  );
}
