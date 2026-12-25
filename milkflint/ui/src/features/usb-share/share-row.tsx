// One share on the card of its disk, and what a person can do with it.
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type shareState, shareTitleId } from './model';
import type { SavedShare } from './schema';

export type ShareAction = 'connect' | 'pause' | 'resume' | 'edit' | 'details' | 'delete';

export function ShareRow({
  share,
  state,
  applying,
  locked,
  onAction,
}: {
  share: SavedShare;
  state: ReturnType<typeof shareState>;
  /** The router changes a share now. All shares stop for a moment. */
  applying: boolean;
  locked: boolean;
  onAction: (action: ShareAction, share: SavedShare) => void;
}): ReactElement {
  const { name, section = '' } = share;
  const paused = share.paused !== 0;
  const active = !paused && !share.missing;
  const isMedia = share.type === 'media';
  const action = (
    does: ShareAction,
    text: string,
    label: string,
    className = '',
    variant: 'ghost' | 'outline' = 'ghost',
  ): ReactElement => (
    <Button
      size="sm"
      variant={variant}
      className={cn(variant === 'ghost' && 'border border-transparent', className)}
      aria-label={label}
      disabled={locked}
      onClick={() => {
        onAction(does, share);
      }}
    >
      {text}
    </Button>
  );
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t pt-3">
      <div>
        <b id={shareTitleId(section)} tabIndex={-1} className={cn('break-words', paused && 'text-muted-foreground')}>
          {name}
        </b>
        <span className="block text-sm/4 break-words text-muted-foreground">
          {applying ? 'This takes a few seconds.' : state.text}
        </span>
      </div>
      {applying ? (
        <Badge variant="info">Applying…</Badge>
      ) : (
        <Badge
          variant={state.tone}
          className={cn(state.tone === 'secondary' && 'before:size-1.5 before:rounded-full before:bg-current')}
        >
          {state.badge}
        </Badge>
      )}
      {!applying && (
        <div className={cn('col-span-full flex flex-wrap items-center gap-1', !paused && '-ml-3')}>
          {paused && action('resume', 'Resume', `Resume ${name}`, '', 'outline')}
          {isMedia ? (
            <>
              {!paused && action('pause', 'Pause', `Pause ${name}`)}
              {action('details', 'Details', `Details of ${name}`)}
              {action('delete', 'Delete…', `Delete the share ${name}`)}
            </>
          ) : (
            <>
              {active && action('connect', 'How to connect', `How to connect to ${name}`, 'hidden @min-[653px]:inline-flex')}
              {active && action('pause', 'Pause', `Pause ${name}`)}
              {action('edit', 'Edit', `Edit ${name}`)}
              <Menu label={`More for ${name}`}>
                {active &&
                  action('connect', 'How to connect', `How to connect to ${name}`, 'justify-start px-2.5 @min-[653px]:hidden')}
                {action('details', 'Details', `Details of ${name}`, 'justify-start px-2.5')}
                {action('delete', 'Delete share…', `Delete the share ${name}`, 'justify-start px-2.5')}
              </Menu>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Menu({ label, children }: { label: string; children: ReactNode }): ReactElement {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const press = (event: Event): void => {
      if (event.target instanceof Node && button.current?.contains(event.target) !== true) setOpen(false);
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    // A press on a button in the menu also closes it, after the button did its work.
    document.addEventListener('click', press);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', press);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="relative">
      <Button
        ref={button}
        size="sm"
        variant="ghost"
        className={cn('border border-transparent', open && 'bg-accent')}
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        More
      </Button>
      {open && (
        <div className="absolute top-[calc(100%+4px)] left-0 z-5 grid min-w-[170px] rounded-[10px] border border-rule bg-card p-1.5 shadow-lg @min-[653px]:right-0 @min-[653px]:left-auto">
          {children}
        </div>
      )}
    </div>
  );
}
