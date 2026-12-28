// Every change of the settings as a step, newest first: which page made it,
// what it changed, and the way back to before it. The router keeps the steps
// (features/history on the router), and undoes a way back that locks a person out.
import { ChevronRightIcon, HistoryIcon, LoaderCircleIcon, Undo2Icon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ApplyState } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { cn, errorMessage } from '@/lib/utils';
import { LOCALE } from '@/lib/locale';
import { featureById } from '..';
import { featureIds } from '../ids';
import { clearHistory, goBack, loadChanges, loadSteps, type Step } from './api';
import { byDay, configName, configsText, optionText, stepTitle } from './model';

const titleOf = (page: string): string | undefined => {
  const id = featureIds.find((f) => f === page);
  return id === undefined ? undefined : featureById(id).title;
};

const clock = (at: number): string =>
  new Date(at * 1000).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Changes({ id }: { id: number }): ReactElement {
  const { data, error, reload } = useLoad(() => loadChanges(id));
  if (data === undefined)
    return error === undefined ? (
      <p className="text-sm text-muted-foreground">Reading…</p>
    ) : (
      <LoadError error={error} retry={reload} />
    );
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Only the layout of a file changed, no setting.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {data.map((c, i) => (
        <li key={`${c.config} ${c.section} ${String(i)}`} className="text-sm">
          <p className="font-medium break-words">
            {configName(c.config)} <span className="font-normal text-muted-foreground">{c.section}</span>
            {c.kind !== 'changed' && <span className="font-normal text-muted-foreground"> ({c.kind})</span>}
          </p>
          <dl className="mt-1 grid gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            {c.options.map((o) => (
              <div key={o.name} className="contents">
                <dt className="break-words text-muted-foreground">{o.name}</dt>
                <dd className="mb-1 break-words sm:mb-0">{optionText(o)}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

function StepRow({ step, disabled, onBack }: { step: Step; disabled: boolean; onBack: () => void }): ReactElement {
  const [open, setOpen] = useState(false);
  const title = stepTitle(step, titleOf);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRightIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
          <span className="w-12 shrink-0 text-sm text-muted-foreground tabular">{clock(step.at)}</span>
          <span className="min-w-0">
            <span className="block text-sm font-medium">{title}</span>
            {configsText(step.configs) !== title && (
              <span className="block text-sm break-words text-muted-foreground">{configsText(step.configs)}</span>
            )}
          </span>
        </button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={onBack}
          aria-label={`Go back to before ${title}, ${clock(step.at)}`}
        >
          <Undo2Icon /> <span className="max-sm:sr-only">Go back</span>
        </Button>
      </div>
      {open && (
        <div className="mt-3 rounded-lg border px-4 py-3 sm:ml-7">
          <Changes id={step.id} />
        </div>
      )}
    </li>
  );
}

export function HistoryPage(): ReactElement {
  const { data: steps, error, reload } = useLoad(loadSteps);
  const [ask, setAsk] = useState<Step | 'clear'>();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });

  const run = async (work: () => Promise<string>): Promise<void> => {
    setAsk(undefined);
    setBusy(true);
    setToast({ phase: 'applying' });
    try {
      const note = await work();
      setToast({ phase: 'done', nothingChanged: false, note });
      reload();
    } catch (err) {
      setToast({ phase: 'failed', title: 'Nothing changed', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const newer = typeof ask === 'object' && steps !== undefined ? steps.findIndex((s) => s.id === ask.id) : 0;
  return (
    <>
      <PageHeader title="History" description="Every change of your settings, and the way back." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {steps === undefined ? (
          error === undefined ? (
            <FormSkeleton />
          ) : (
            <LoadError error={error} retry={reload} />
          )
        ) : steps.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
              <HistoryIcon className="size-8 text-muted-foreground" />
              <p className="font-medium">Nothing changed yet</p>
              <p className="max-w-prose text-sm text-muted-foreground">
                Each change from now on appears here, whether you make it on these pages, in LuCI or in a terminal. The router
                keeps the last 60.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            {byDay(steps, new Date()).map(({ day, steps: list }) => (
              <Card key={`${day} ${String(list[0]?.id)}`}>
                <CardHeading title={day} />
                <CardContent>
                  <ul className="divide-y">
                    {list.map((step) => (
                      <StepRow
                        key={step.id}
                        step={step}
                        disabled={busy}
                        onBack={() => {
                          setAsk(step);
                        }}
                      />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-prose text-sm text-muted-foreground">
                The router keeps the last 60 changes. Data that programs keep for themselves, such as AdGuard Home’s lists, is not
                included.
              </p>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setAsk('clear');
                }}
              >
                {busy && <LoaderCircleIcon className="animate-spin" />} Clear history
              </Button>
            </div>
          </>
        )}
      </div>
      <Dialog
        open={ask !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsk(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ask === 'clear' ? 'Clear the history?' : 'Go back to before this change?'}</DialogTitle>
            <DialogDescription>
              {ask === 'clear'
                ? 'You can’t go back to these steps afterward. Your settings stay as they are.'
                : newer > 0
                  ? `This undoes the change and the ${newer === 1 ? 'newer change' : `${String(newer)} newer changes`} above it. Your internet or Wi-Fi can drop for a moment.`
                  : 'Your internet or Wi-Fi can drop for a moment.'}
              {ask !== 'clear' && ' If this page can’t reach the router after that, the router returns to the current settings.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant={ask === 'clear' ? 'destructive' : 'default'}
              onClick={() => {
                if (ask === 'clear')
                  void run(async () => {
                    await clearHistory();
                    return 'The history is empty.';
                  });
                else if (ask !== undefined) {
                  const { id } = ask;
                  void run(async () =>
                    (await goBack(id)) ? 'Your settings are back as they were.' : 'Your settings are already as they were then.',
                  );
                }
              }}
            >
              {ask === 'clear' ? 'Clear history' : 'Go back'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
