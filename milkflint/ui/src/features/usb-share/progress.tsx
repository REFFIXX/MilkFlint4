// What the router does with a disk now, step by step, on the card of the disk.
import { CheckIcon, CircleXIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Note } from './parts';
import type { FormatStatus } from './schema';

export interface ShareJob {
  /** The router also makes its folder. */
  makesFolder: boolean;
  /** In milliseconds since 1970. */
  startedAt: number;
}

/** What each step is called before its end, and after it. */
const STEPS = {
  check: ['Check the disk', 'Checked the disk'],
  stop: ['Stop the shares', 'Stopped the shares'],
  unmount: ['Disconnect the disk', 'Disconnected the disk'],
  part: ['Make a partition', 'Made a partition'],
  format: ['Make the file system', 'Made the file system'],
  mount: ['Connect the disk', 'Connected the disk'],
  folder: ['Make the folder', 'Made the folder'],
  share: ['Start sharing', 'Started sharing'],
} as const;
type Step = keyof typeof STEPS;

function StepList({ steps, at, stopped = false }: { steps: readonly Step[]; at: number; stopped?: boolean }): ReactElement {
  return (
    <ol className="grid gap-2.5">
      {steps.map((step, i) => {
        const now = i === at;
        return (
          <li
            key={step}
            className={cn(
              'flex items-center gap-2.5',
              now && 'font-semibold',
              now && stopped && 'text-destructive',
              i > at && 'text-muted-foreground',
            )}
          >
            {i < at ? (
              <CheckIcon aria-hidden className="size-4.5 shrink-0 text-success" />
            ) : now && stopped ? (
              <CircleXIcon aria-hidden className="size-4.5 shrink-0" />
            ) : (
              <span
                className={cn(
                  'size-4.5 shrink-0 rounded-full border-2',
                  now ? 'animate-spin border-primary border-r-transparent' : 'border-rule',
                )}
              />
            )}
            <span>
              {STEPS[step][i < at ? 1 : 0]}
              {now && stopped && ': stopped here'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A title that gets the focus when it shows. */
function Title({ children }: { children: ReactNode }): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
      {children}
    </h3>
  );
}

function Progress({
  title,
  seconds,
  ...list
}: {
  title: string;
  seconds: number;
  steps: readonly Step[];
  at: number;
}): ReactElement {
  return (
    <>
      <Title>{title}</Title>
      <StepList {...list} />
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

/** The router answers only at the end, so the steps after the first one stay open. */
export function ShareProgress({ name, job }: { name: string; job: ShareJob }): ReactElement {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - job.startedAt) / 1000));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [job.startedAt]);
  const steps = ['check', ...(job.makesFolder ? (['folder'] as const) : []), 'share'] as const;
  return <Progress title={`Setting up ${name}`} seconds={seconds} steps={steps} at={1} />;
}

export function FormatProgress({ name, format }: { name: string; format: FormatStatus }): ReactElement {
  return <Progress title={`Formatting ${name}`} seconds={format.seconds} steps={format.steps} at={format.at} />;
}

const NOTHING_ERASED = <b>Nothing was erased.</b>;

/** Why a format stopped, and what that means for the files. */
function failureOf(error: FormatStatus['error'], connected: boolean): [title: string, text: ReactNode] {
  const removed = 'The disk was removed';
  if (error === 'pulled')
    return [connected ? 'The format did not finish' : removed, 'It is not ready to use. Its files are probably gone.'];
  if (error === 'mount')
    return connected
      ? ['The router cannot open the disk', 'The format is complete, but the router could not connect the disk afterwards.']
      : [removed, 'The work stopped before sharing started.'];
  if (!connected) return [removed, <>{NOTHING_ERASED} The disk was disconnected before the work started.</>];
  return error === 'busy'
    ? [
        'A device is using this disk now',
        <>{NOTHING_ERASED} Something still uses the disk, for example an open SSH session. Close it and try again.</>,
      ]
    : ['The format did not start', <>{NOTHING_ERASED} The disk changed before the work started.</>];
}

export function FormatFailure({
  format,
  connected,
  locked,
  onRetry,
  onClose,
}: {
  format: FormatStatus;
  /** The disk is on a USB port now. */
  connected: boolean;
  locked: boolean;
  onRetry: () => void;
  onClose: () => void;
}): ReactElement {
  const [title, text] = failureOf(format.error, connected);
  return (
    <>
      <Title>{title}</Title>
      <Note tone="destructive">
        <p>{text}</p>
        {!connected && <p>Connect it again to continue.</p>}
      </Note>
      <StepList steps={format.steps} at={format.at} stopped />
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
        <Button
          className="border border-transparent"
          disabled={locked || !connected}
          {...(connected ? {} : { 'aria-describedby': 'usb-retry' })}
          onClick={onRetry}
        >
          Try again
        </Button>
        <Button variant="outline" disabled={locked} onClick={onClose}>
          Close
        </Button>
        {!connected && (
          <span id="usb-retry" className="text-xs text-muted-foreground">
            The disk is not connected.
          </span>
        )}
      </div>
    </>
  );
}
