// A setting's explanation, split the way Field shows it: the first sentence
// on the row, the rest behind "Why?" with the UCI options the control writes.
import { SparklesIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { splitHint } from '@/lib/hint';

/** The UCI options a control writes, as a tinkerer would type them. */
function uciLine(options: readonly string[]): ReactElement {
  return (
    <p className="text-muted-foreground">
      {options.length === 1 ? 'UCI option: ' : 'UCI options: '}
      {options.map((o, i) => (
        <span key={o}>
          {i > 0 && ', '}
          <code className="font-mono break-all text-foreground">{o}</code>
        </span>
      ))}
    </p>
  );
}

/** Recommended default cue shown calmly inside "Why?" for new users. */
function recommendedLine(value: string): ReactElement {
  return (
    <p className="inline-flex w-fit items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
      <SparklesIcon className="size-3 shrink-0" />
      <span>Recommended: {value}</span>
    </p>
  );
}

export interface ExplainOptions {
  /** Additional content shown after the explanation (live reading, caveat). */
  more?: ReactNode;
  /** Short recommended setting/default shown as a calm pill inside "Why?". */
  recommended?: string;
}

/**
 * Field's `hint` and `why` from one explanation: its first sentence shows,
 * the rest, optional recommendation, and the UCI options go behind "Why?".
 * Accepts either a ReactNode `more` (legacy) or `{ more, recommended }`.
 */
function isExplainOptions(extra: ReactNode | ExplainOptions | undefined): extra is ExplainOptions {
  return extra !== undefined && extra !== null && typeof extra === 'object' && !('$$typeof' in extra) && !Array.isArray(extra);
}

export function explain(
  text: string,
  uci: readonly string[],
  extra?: ReactNode | ExplainOptions,
): { hint: string; why: ReactNode } {
  const { lead, rest } = splitHint(text);
  const opts: ExplainOptions = isExplainOptions(extra) ? extra : { more: extra };
  const rec = opts.recommended?.trim() ?? '';
  return {
    hint: lead,
    why: (
      <div className="flex flex-col gap-1.5">
        {rest !== undefined && <p>{rest}</p>}
        {rec !== '' && recommendedLine(rec)}
        {opts.more}
        {uci.length > 0 && uciLine(uci)}
      </div>
    ),
  };
}
