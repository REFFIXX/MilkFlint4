// The week at a glance: what was used, when the internet was away, what was
// blocked, and how the Wi-Fi did. The router adds it up by itself
// (features/watch on the router), and keeps 12 weeks.
import { type ReactElement, useState } from 'react';
import { CardHeading, InfoRow } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { LoadError, FormSkeleton } from '@/components/page-states';
import { PowerSwitch } from '@/components/power-switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useLoad } from '@/hooks/use-load';
import { formatBytes, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { useWifi } from '@/lib/device';
import { LOCALE } from '@/lib/locale';
import { href } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import { loadNames } from '../data-statistics/api';
import { UNNAMED_DEVICE } from '../clients/model';
import { clearWeeklyReport, getWeeklyReport, setWeeklyReport, type Week } from './api';
import { change, uptime, weekLabel } from './model';

async function load(): Promise<{ report: Awaited<ReturnType<typeof getWeeklyReport>>; names: Map<string, string> }> {
  const [report, names] = await Promise.all([getWeeklyReport(), loadNames()]);
  return { report, names };
}

const when = (t: number): string =>
  new Date(t * 1000).toLocaleString(LOCALE, { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Empty({ children }: { children: string }): ReactElement {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function WeekCards({ week, before, names }: { week: Week; before: Week | undefined; names: Map<string, string> }): ReactElement {
  const wifi = useWifi();
  const name = (mac: string): string => names.get(mac) ?? `${UNNAMED_DEVICE} (${mac})`;
  const more = change(week, before);
  const blocked = week.firewall + week.dns_blocked;
  return (
    <>
      <Answer columns={4} label="The week in short">
        <AnswerCell title="Data used" value={<Figure>{formatBytes(week.down + week.up)}</Figure>}>
          {formatBytes(week.down)} down, {formatBytes(week.up)} up
          {more !== undefined && `. ${formatPercent(Math.abs(more))} ${more >= 0 ? 'more' : 'less'} than the week before`}
        </AnswerCell>
        <AnswerCell title="Internet" value={<Figure>{formatPercent(uptime(week))}</Figure>}>
          {week.outages.length === 0
            ? 'No outages'
            : `${formatNumber(week.outages.length)} ${week.outages.length === 1 ? 'outage' : 'outages'}, ${formatDuration(week.offline)} in total`}
        </AnswerCell>
        <AnswerCell title="Blocked" value={<Figure>{formatNumber(blocked)}</Figure>}>
          {formatNumber(week.firewall)} by banIP
          {week.dns > 0 && `, ${formatNumber(week.dns_blocked)} by AdGuard Home`}
        </AnswerCell>
        <AnswerCell title="New devices" value={<Figure>{formatNumber(week.new_devices.length)}</Figure>}>
          {week.new_devices.length === 0 ? 'Nothing new connected' : 'Connected for the first time'}
        </AnswerCell>
      </Answer>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeading title="Most data" />
          <CardContent>
            {week.devices.length === 0 && <Empty>No device has used the internet yet.</Empty>}
            {week.devices.map((d) => (
              <InfoRow key={d.mac} label={name(d.mac)}>
                <a className="link tabular" href={href('clients', d.mac)}>
                  {formatBytes(d.down + d.up)}
                </a>
              </InfoRow>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeading title="Internet outages" />
          <CardContent>
            {week.outages.length === 0 && <Empty>None.</Empty>}
            {week.outages.slice(-10).map((o) => (
              <InfoRow key={o.start} label={when(o.start)}>
                {formatDuration((o.end ?? week.end) - o.start)}
              </InfoRow>
            ))}
            {week.quality !== null && (
              <InfoRow label="Typical delay">
                {week.quality.ms === null ? '—' : `${formatNumber(week.quality.ms, 1)} ms`}, {formatPercent(week.quality.lost)}{' '}
                lost
              </InfoRow>
            )}
          </CardContent>
        </Card>
        {wifi && (
          <Card>
            <CardHeading title="Wi-Fi health" />
            <CardContent>
              {week.weak.length === 0 && <Empty>Every device had a good signal.</Empty>}
              {week.weak.map((d) => (
                <InfoRow key={d.mac} label={name(d.mac)}>
                  Weak, {String(d.signal)} dBm
                </InfoRow>
              ))}
              <InfoRow label="Radar on a 5 GHz channel">
                {week.radar === 0 ? 'None' : `${formatNumber(week.radar)} times`}
              </InfoRow>
              <GoLink href={href('wifi-health')}>Wi-Fi Health</GoLink>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeading title="Security" />
          <CardContent>
            <InfoRow label="Addresses banIP blocked for an attack">{formatNumber(week.attackers)}</InfoRow>
            <InfoRow label="DNS lookups blocked">
              {week.dns === 0 ? '—' : `${formatNumber(week.dns_blocked)} of ${formatNumber(week.dns)}`}
            </InfoRow>
            {week.new_devices.slice(-10).map((d) => (
              <InfoRow key={d.mac} label={`New: ${names.get(d.mac) ?? d.name}`}>
                {when(d.at)}
              </InfoRow>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export function WeeklyReportPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(load);
  // 0: the week so far
  const [picked, setPicked] = useState(0);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string>();
  const run = (task: () => Promise<void>): void => {
    setBusy(true);
    setFailed(undefined);
    task()
      .then(() => {
        setPicked(0);
        setAsking(false);
        reload();
      })
      .catch((err: unknown) => {
        setFailed(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const report = data?.report;
  const weeks = report === undefined ? [] : [...(report.week === null ? [] : [report.week]), ...report.reports];
  const week = weeks[picked];
  return (
    <>
      <PageHeader
        title="Weekly Report"
        description="What your network did, week by week. The router keeps 12 weeks, and nothing leaves it."
        actions={
          report !== undefined && (
            <PowerSwitch
              name="Weekly Report"
              on={report.enabled}
              saved={report.enabled}
              disabled={busy}
              onChange={(on) => {
                run(() => setWeeklyReport(on));
              }}
            />
          )
        }
      />
      <div className="flex flex-col gap-4">
        {failed !== undefined && (
          <Alert variant="destructive">
            <AlertTitle>That didn’t work</AlertTitle>
            <AlertDescription>{failed}</AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : week === undefined ? (
          <Card>
            <CardContent>
              <Empty>Weekly Report is off. Turn it on, and the first week shows here at once.</Empty>
            </CardContent>
          </Card>
        ) : (
          <>
            <div role="group" aria-label="Week" className="flex flex-wrap gap-2">
              {weeks.map((w, i) => (
                <Button
                  key={w.start}
                  size="sm"
                  variant={i === picked ? 'default' : 'outline'}
                  aria-pressed={i === picked}
                  onClick={() => {
                    setPicked(i);
                  }}
                >
                  {i === 0 && report?.week !== null ? 'This week' : weekLabel(w)}
                </Button>
              ))}
            </div>
            <WeekCards week={week} before={weeks[picked + 1]} names={data.names} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <GoLink href={href('notifications')}>Get it on your phone every Monday</GoLink>
              {asking ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm">Delete all weeks?</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAsking(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      run(clearWeeklyReport);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setAsking(true);
                  }}
                >
                  Delete the reports
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
