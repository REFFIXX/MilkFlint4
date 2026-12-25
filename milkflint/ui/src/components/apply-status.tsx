import { CheckCircle2Icon, LoaderCircleIcon, TriangleAlertIcon, XIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import type { ApplyState } from '@/hooks/use-apply';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';

/** How long "Saved and applied" stays before it goes. Errors and moves stay until dismissed. */
const DONE_MS = 6000;

export function Toast({
  tone,
  icon,
  title,
  children,
  onClose,
}: {
  tone: 'info' | 'success' | 'warning' | 'destructive';
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  onClose?: () => void;
}): ReactElement {
  return (
    <div
      role={tone === 'destructive' ? 'alert' : 'status'}
      className={cn(
        'pointer-events-auto flex w-full animate-[mf-toast-in_var(--mf-duration-base)_var(--mf-ease-enter)] items-start gap-3 rounded-xl border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg sm:w-96',
        tone === 'destructive' && 'border-destructive/40',
        tone === 'warning' && 'border-warning/40',
      )}
    >
      <span
        className={cn(
          'mt-0.5 shrink-0 [&>svg]:size-4',
          tone === 'success'
            ? 'text-success'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'destructive'
                ? 'text-destructive'
                : 'text-info',
        )}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-semibold">{title}</p>
        {children !== undefined && <div className="text-foreground">{children}</div>}
      </div>
      {onClose !== undefined && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="-mt-1 -mr-2 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * What happened to the last save, as a toast at the bottom of the screen,
 * beside where Save was pressed, however long the page. A page renders it
 * anywhere; it places itself.
 */
function stateKey(state: ApplyState): string {
  switch (state.phase) {
    case 'failed':
      return `failed:${state.title ?? ''}:${state.message}`;
    case 'done':
      return `done:${String(state.nothingChanged)}:${state.note ?? ''}`;
    case 'moved':
      return `moved:${state.url}`;
    case 'idle':
    case 'applying':
      return state.phase;
  }
}

export function ApplyStatus({ state }: { state: ApplyState }): ReactElement | null {
  const [hiddenKey, setHiddenKey] = useState<string | undefined>(undefined);
  const [prevPhase, setPrevPhase] = useState<ApplyState['phase']>(state.phase);
  if (state.phase !== prevPhase) {
    setPrevPhase(state.phase);
    if (state.phase === 'applying') setHiddenKey(undefined);
  }
  const key = stateKey(state);
  useEffect(() => {
    if (state.phase !== 'done') return;
    const timer = window.setTimeout(() => {
      setHiddenKey(key);
    }, DONE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state.phase, key]);
  if (state.phase === 'idle' || hiddenKey === key) return null;
  const close = (): void => {
    setHiddenKey(key);
  };

  let toast: ReactElement;
  switch (state.phase) {
    case 'applying':
      toast = <Toast tone="info" icon={<LoaderCircleIcon className="animate-spin" />} title="Applying…" />;
      break;
    case 'done':
      toast = (
        <Toast
          tone="success"
          icon={<CheckCircle2Icon />}
          title={state.nothingChanged ? 'Nothing to change' : 'Saved and applied'}
          onClose={close}
        >
          {state.note}
        </Toast>
      );
      break;
    case 'moved':
      toast = (
        <Toast tone="info" icon={<CheckCircle2Icon />} title="The router is moving to its new address">
          Reconnect your device if needed (unplug and replug the cable, or rejoin the Wi-Fi), then open{' '}
          <a href={state.url} className="font-medium text-primary underline">
            {state.url}
          </a>
          {state.undoMinutes === undefined
            ? '.'
            : ` and sign in within ${String(state.undoMinutes)} minutes. If you don’t, the router goes back to its old address.`}
        </Toast>
      );
      break;
    case 'failed':
      toast = (
        <Toast
          tone={state.tone ?? 'destructive'}
          icon={<TriangleAlertIcon />}
          title={state.title ?? 'Couldn’t save'}
          onClose={close}
        >
          <div className="flex flex-col gap-1.5">
            <span>{state.message}</span>
            <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>{state.hint ?? 'Your previous working config was kept.'}</span>
              <a href={href('logs')} className="font-medium text-primary underline">
                Open Logs
              </a>
            </span>
          </div>
        </Toast>
      );
      break;
  }
  return (
    <div data-apply-status="" className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex justify-end sm:inset-x-6">
      {toast}
    </div>
  );
}
