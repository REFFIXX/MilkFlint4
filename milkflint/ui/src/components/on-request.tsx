// The "?" of theme.presentation.explanations (hooks in lib/presentation.ts).
// With explanations 'on-request', a description or a
// hint moves behind a "?" beside the title or label it belongs to: pressed,
// it opens below; never on hover. Live state, errors and warnings are not
// explanations: they go in a component's `status`, which always shows.
import { CircleHelpIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The "?": at least 24 px square (WCAG 2.5.8) whatever the theme's spacing, named after what it explains. */
export function AskButton({
  about,
  open,
  onToggle,
  controls,
  className,
}: {
  about: string;
  open: boolean;
  onToggle: () => void;
  controls: string;
  className?: string;
}): ReactElement {
  return (
    <button
      type="button"
      aria-label={`About ${about}`}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(
        'inline-flex size-[1.5rem] shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground/80 transition-colors duration-fast hover:bg-accent hover:text-foreground',
        open && 'bg-primary-subtle text-primary-subtle-foreground',
        className,
      )}
    >
      <CircleHelpIcon className="size-[0.9375rem]" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

/** What the "?" opens: the explanation, on a quiet surface. */
export function AskPanel({
  id,
  open,
  children,
  className,
}: {
  id: string;
  open: boolean;
  children: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <div
      id={id}
      hidden={!open}
      className={cn(
        'mt-1 max-w-prose rounded-lg border-l-2 border-primary/50 bg-muted px-3 py-2.5 text-xs leading-relaxed font-normal text-foreground/90',
        className,
      )}
    >
      {children}
    </div>
  );
}
