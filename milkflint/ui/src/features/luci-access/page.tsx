// Opt-in native LuCI with auto-discovered third-party app launcher and
// optional maintenance auto-off timer. Off by default: /cgi-bin/luci redirects
// back to MilkFlint4.
import { AppWindowIcon, ClockIcon, ExternalLinkIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { type LuciApp, luciApps } from './apps';
import { LanguageField } from './language';

const statusSchema = z.object({
  enabled: z.boolean(),
  prefix: z.boolean().optional(),
  until: z.number().nullable().optional(),
  expired: z.boolean().optional(),
  error: z.string().optional(),
  /** The page at the router's own address. Only MilkUI has the choice; MilkFlint is always the start page. */
  start: z.enum(['milkflint', 'luci']).nullish(),
});

type LuciStatus = z.output<typeof statusSchema>;
type TimerChoice = '60' | '1440' | '0';

interface Loaded {
  status: LuciStatus;
  apps: LuciApp[];
}

async function loadLuci(): Promise<Loaded> {
  const [status, apps] = await Promise.all([call('milkflint.luci', 'status', {}, statusSchema), luciApps()]);
  return { status, apps };
}

function inferChoice(status: LuciStatus | undefined): TimerChoice {
  if (status?.enabled !== true) return '60';
  const until = status.until;
  if (until === null || until === undefined || until <= 0) return '0';
  return until - Date.now() / 1000 > 120 * 60 ? '1440' : '60';
}

function formatUntil(until: number | null | undefined, nowMs: number): string | undefined {
  if (until === null || until === undefined || until <= 0) return undefined;
  const mins = Math.max(1, Math.round((until - nowMs / 1000) / 60));
  if (mins >= 120) return `Auto-off in ~${String(Math.round(mins / 60))} h`;
  return `Auto-off in ~${String(mins)} min`;
}

export function LuciAccessPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadLuci);
  const [localStatus, setLocalStatus] = useState<LuciStatus>();
  const [busy, setBusy] = useState(false);
  const [durationOverride, setDurationOverride] = useState<TimerChoice>();
  const [failed, setFailed] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiringRef = useRef(false);

  const status = localStatus ?? data?.status;
  const apps = data?.apps ?? [];
  const on = status?.enabled === true;
  const until = on ? status.until : null;
  const duration: TimerChoice = durationOverride ?? inferChoice(status);

  useEffect(() => {
    if (!on || until === null || until === undefined) return;
    const t = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      window.clearInterval(t);
    };
  }, [on, until]);

  // If read status detects an expired timer (e.g. across a reboot), persist disable.
  useEffect(() => {
    if (status?.expired !== true || !on || expiringRef.current) return;
    expiringRef.current = true;
    void call('milkflint.luci', 'disable', {}, statusSchema)
      .then((next) => {
        setLocalStatus({ ...next, expired: true });
      })
      .catch((err: unknown) => {
        setFailed(errorMessage(err));
      })
      .finally(() => {
        expiringRef.current = false;
      });
  }, [status?.expired, on]);

  const toggle = useCallback(
    async (enable: boolean, minutes = Number(duration)): Promise<boolean> => {
      setBusy(true);
      setFailed(undefined);
      setNotice(undefined);
      try {
        // Apply returned status directly instead of calling reload() while uhttpd restarts 1 s later.
        const next = await call('milkflint.luci', enable ? 'enable' : 'disable', enable ? { minutes } : {}, statusSchema);
        if (next.error !== undefined && next.error !== '') {
          setFailed(next.error);
          return false;
        } else {
          setLocalStatus(next);
          setNowMs(Date.now());
          setNotice(
            enable
              ? minutes === 0
                ? 'LuCI Access is on, with no auto-off.'
                : `LuCI Access is on (auto-off in ${minutes === 1440 ? '24 hours' : '1 hour'}).`
              : 'LuCI Access is off.',
          );
        }
        return true;
      } catch (err) {
        setFailed(errorMessage(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [duration],
  );

  const start = status?.start ?? undefined;
  const beside = start === 'luci';
  const chooseStart = async (next: 'milkflint' | 'luci'): Promise<void> => {
    setBusy(true);
    setFailed(undefined);
    setNotice(undefined);
    try {
      const after = await call('milkflint.luci', 'set_start', { start: next }, statusSchema);
      if (after.error !== undefined && after.error !== '') setFailed(after.error);
      else {
        setLocalStatus(after);
        setNotice(
          next === 'luci'
            ? 'The router’s address opens LuCI. MilkFlint4 stays at /milkflint/.'
            : 'The router’s address opens MilkFlint4, and LuCI opens from this page.',
        );
      }
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // One press for an app while LuCI Access is off: on for an hour, then the app.
  const openApp = async (app: LuciApp): Promise<void> => {
    // opened by the click itself: a browser blocks a window that comes later
    const tab = window.open('', '_blank');
    if (!(await toggle(true, 60))) {
      tab?.close();
      return;
    }
    const address = `/cgi-bin/luci/${app.path}`;
    for (let i = 0; i < 20; i++) {
      await new Promise((done) => window.setTimeout(done, 1000));
      // while the web server restarts there is no answer, and before that LuCI's address leads back here
      const answer = await fetch('/cgi-bin/luci/', { redirect: 'manual', cache: 'no-store' }).catch(() => undefined);
      if (answer !== undefined && answer.type !== 'opaqueredirect') break;
    }
    if (tab !== null) {
      tab.opener = null;
      tab.location.href = address;
    } else window.location.assign(address);
  };

  const timerLabel = on ? formatUntil(status.until, nowMs) : undefined;

  return (
    <>
      <PageHeader title="LuCI Access" description="Open LuCI and third-party LuCI apps." />
      <div className="flex flex-col gap-4">
        {failed !== undefined ? (
          <ApplyStatus state={{ phase: 'failed', message: failed }} />
        ) : busy ? (
          <ApplyStatus state={{ phase: 'applying' }} />
        ) : notice !== undefined ? (
          <ApplyStatus state={{ phase: 'done', nothingChanged: false, note: notice }} />
        ) : null}
        {status?.expired === true && (
          <Alert>
            <ClockIcon />
            <AlertTitle>LuCI Access turned off automatically</AlertTitle>
            <AlertDescription>
              <p>
                The timer ended, so <code className="font-mono">/cgi-bin/luci/</code> opens MilkFlint4 again.
              </p>
            </AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 pt-6">
                <div className="divide-y">
                  {start !== undefined && (
                    <Field
                      id="luci-start"
                      label="Start page"
                      {...explain(
                        'What opens at the router’s address. If you choose LuCI, both stay open all the time and MilkFlint4 is at /milkflint/. The web server restarts. LuCI stays installed either way.',
                        ['milkflint.luci.start', 'uhttpd.main.index_page'],
                      )}
                    >
                      <Select value={start} disabled={busy} onValueChange={(v) => void chooseStart(v as 'milkflint' | 'luci')}>
                        <SelectTrigger id="luci-start" className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="milkflint">MilkFlint4</SelectItem>
                          <SelectItem value="luci">LuCI</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                  {!beside && (
                    <>
                      <Field
                        id="luci-access"
                        label="LuCI Access"
                        {...explain(
                          'While this is off, /cgi-bin/luci/ opens MilkFlint4. The web server restarts when you change this.',
                          ['milkflint.luci.access', 'uhttpd.main.ucode_prefix'],
                          { recommended: 'Off unless running a third-party LuCI app' },
                        )}
                      >
                        <Switch
                          id="luci-access"
                          checked={on}
                          disabled={busy || data === undefined}
                          onCheckedChange={(v) => {
                            void toggle(v);
                          }}
                        />
                      </Field>
                      <Field
                        id="luci-timer"
                        label="Auto-off timer"
                        {...explain('Turns LuCI Access off again after the time you choose.', ['milkflint.luci.until'], {
                          recommended: '1 hour',
                        })}
                      >
                        <Select
                          value={duration}
                          disabled={busy || data === undefined}
                          onValueChange={(v) => {
                            const next = v as TimerChoice;
                            setDurationOverride(next);
                            if (on) void toggle(true, Number(next));
                          }}
                        >
                          <SelectTrigger id="luci-timer" className="w-40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="60">1 hour</SelectItem>
                            <SelectItem value="1440">24 hours</SelectItem>
                            <SelectItem value="0">Always on</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </>
                  )}
                  <LanguageField />
                </div>
                {on && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button variant="outline" asChild>
                      <a href="/cgi-bin/luci/" target="_blank" rel="noreferrer">
                        <ExternalLinkIcon />
                        Open LuCI /cgi-bin/luci/
                      </a>
                    </Button>
                    {timerLabel !== undefined && (
                      <Badge variant="outline" className="gap-1.5 text-muted-foreground">
                        <ClockIcon className="size-3.5" />
                        {timerLabel}
                      </Badge>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeading
                title="Installed LuCI apps"
                description={
                  apps.length === 0
                    ? 'No third-party LuCI apps installed.'
                    : on || beside
                      ? 'Open a third-party app directly.'
                      : 'Press an app to open it. LuCI Access turns on for an hour, then off again by itself.'
                }
                action={
                  apps.length > 0 ? (
                    <Badge variant="secondary" className="tabular">
                      {apps.length}
                    </Badge>
                  ) : undefined
                }
              />
              {apps.length > 0 && (
                <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {apps.map((app) =>
                    on || beside ? (
                      <a
                        key={app.path}
                        href={`/cgi-bin/luci/${app.path}`}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex items-center justify-between gap-3 rounded-lg border bg-background/60 p-3 text-sm transition-colors hover:border-primary/50 hover:bg-accent/60"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <AppWindowIcon className="size-4 shrink-0 text-primary" />
                          <span className="truncate font-medium">{app.title}</span>
                        </span>
                        <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                      </a>
                    ) : (
                      <button
                        key={app.path}
                        type="button"
                        disabled={busy}
                        onClick={() => void openApp(app)}
                        className="group flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/20 p-3 text-left text-sm transition-colors hover:border-primary/50 hover:bg-accent/60 disabled:cursor-wait disabled:opacity-60"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <AppWindowIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                          <span className="truncate font-medium">{app.title}</span>
                        </span>
                        <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    ),
                  )}
                </CardContent>
              )}
            </Card>

            <Alert>
              <AlertTitle>Use LuCI for extra packages, not the core router</AlertTitle>
              <AlertDescription>
                Examples are Adblock Lean Plus, QoS-Ex and Darkmoon. Keep core router and Wi-Fi settings in MilkFlint4, so the two
                interfaces do not overwrite each other.
              </AlertDescription>
            </Alert>
          </>
        )}
      </div>
    </>
  );
}
