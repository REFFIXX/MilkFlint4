// The bands' settings as one table: a setting a row, a band a column, so a
// name and its explanation are there once and the bands read across. In a
// narrow card each row lists its bands under each other instead.
import { CheckIcon, MinusIcon } from 'lucide-react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { AskButton, AskPanel } from '@/components/on-request';
import { Label } from '@/components/ui/label';
import { useAsk } from '@/lib/presentation';
import { cn } from '@/lib/utils';

interface Band {
  radio: string;
  band: string;
}

const NAMES: Record<string, string> = { '2g': '2.4 GHz', '5g': '5 GHz', '6g': '6 GHz' };

/** What names a cell's control: the row and its band */
export interface CellControl {
  id: string;
  'aria-labelledby': string;
}

export interface BandRow<T extends Band> {
  /** ends the controls' ids: "radio0-airtime" */
  key: string;
  label: string;
  /** from explain(): both parts go behind the "?" */
  hint?: ReactNode;
  why?: ReactNode;
  /** belongs to the row above */
  sub?: boolean;
  /** a warning over the row, for all bands */
  notice?: ReactNode;
  /** the band's control or value; undefined where the band has none */
  cell: (f: T, control: CellControl) => ReactNode;
}

const columns = '@min-[46rem]:grid-cols-[minmax(13rem,1.15fr)_repeat(var(--bands),minmax(0,1fr))] @min-[46rem]:gap-x-6';

function Row<T extends Band>({
  row,
  forms,
  topic,
}: {
  row: BandRow<T>;
  forms: readonly T[];
  topic: string;
}): ReactElement | null {
  const ask = useAsk();
  const only = forms.length === 1 ? forms[0] : undefined;
  const labelId = `${topic}-${row.key}-label`;
  const cells = forms.map((f) =>
    row.cell(f, {
      id: `${f.radio}-${row.key}`,
      'aria-labelledby': only === undefined ? `${labelId} ${f.radio}-${topic}-band` : labelId,
    }),
  );
  if (cells.every((c) => c === undefined)) return null;
  const explained = row.hint !== undefined || row.why !== undefined;
  return (
    <div className="flex flex-col gap-2 py-3">
      {row.notice}
      <div className={cn('grid gap-y-2.5', columns)}>
        <div className={cn('flex min-w-0 flex-col', row.sub === true && 'pl-4')}>
          <div className="flex min-h-9 items-center gap-1">
            <Label
              id={labelId}
              {...(only === undefined ? {} : { htmlFor: `${only.radio}-${row.key}` })}
              className={cn(row.sub === true && 'font-normal')}
            >
              {row.label}
            </Label>
            {explained && <AskButton about={row.label} open={ask.open} onToggle={ask.toggle} controls={ask.panelId} />}
          </div>
        </div>
        {forms.map((f, i) => (
          <div
            key={f.radio}
            className={cn(
              'flex min-h-9 min-w-0 items-center gap-3 @max-[46rem]:justify-between @max-[46rem]:pl-4',
              cells[i] === undefined && '@max-[46rem]:hidden',
            )}
          >
            <span className="w-16 shrink-0 text-xs text-muted-foreground @min-[46rem]:hidden" aria-hidden>
              {NAMES[f.band] ?? f.band}
            </span>
            <div className="flex min-w-0 flex-col gap-1.5 @max-[46rem]:max-w-64 @max-[46rem]:items-end @min-[46rem]:w-full @min-[46rem]:max-w-72">
              {cells[i] ?? <span className="text-sm text-muted-foreground">–</span>}
            </div>
          </div>
        ))}
      </div>
      {explained && (
        <AskPanel id={ask.panelId} open={ask.open} className="mt-0">
          {row.hint}
          {row.why !== undefined && <div className={cn(row.hint !== undefined && 'mt-1.5')}>{row.why}</div>}
        </AskPanel>
      )}
    </div>
  );
}

export function BandTable<T extends Band>({
  topic,
  forms,
  rows,
  missing,
}: {
  /** For the ids: unique on the page */
  topic: string;
  forms: readonly T[];
  rows: readonly BandRow<T>[];
  /** Why a band has none of these, and what to do about it */
  missing?: (f: T) => ReactNode;
}): ReactElement {
  return (
    <div className="@container" style={{ '--bands': forms.length } as CSSProperties}>
      <div className={cn('grid gap-y-1 border-b pb-2.5', columns)}>
        <span className="hidden @min-[46rem]:block" aria-hidden />
        {forms.map((f) => {
          const why = missing?.(f);
          return (
            <div key={f.radio} className={cn('min-w-0', why === undefined && forms.length > 1 && '@max-[46rem]:sr-only')}>
              <h3 id={`${f.radio}-${topic}-band`} className="text-xs font-medium text-muted-foreground">
                {NAMES[f.band] ?? f.band}
              </h3>
              {why !== undefined && <p className="mt-0.5 text-xs text-muted-foreground">{why}</p>}
            </div>
          );
        })}
      </div>
      <div className="divide-y">
        {rows.map((row) => (
          <Row key={row.key} row={row} forms={forms} topic={topic} />
        ))}
      </div>
    </div>
  );
}

/** A yes or a no that is only read */
export function Mark({ on }: { on: boolean }): ReactElement {
  return on ? (
    <CheckIcon role="img" aria-label="Yes" className="size-4 text-success" />
  ) : (
    <MinusIcon role="img" aria-label="No" className="size-4 text-muted-foreground" />
  );
}

/** What a choice does, a line a choice, for the row's "?" */
export function Meanings({ of }: { of: readonly (readonly [string, string])[] }): ReactElement {
  return (
    <dl className="flex flex-col gap-1">
      {of.map(([name, text]) => (
        <div key={name}>
          <dt className="inline font-semibold">{name}: </dt>
          <dd className="inline">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
