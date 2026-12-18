// Firewall log: the watch from luci-app-log-viewer, shown here instead of in
// LuCI. Off until this page turns it on. Verdict mode logs only what the
// firewall is about to drop. The country column stays empty until a local
// database is downloaded on the router.
import { GlobeIcon, InfoIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { MoreSettings } from '@/components/more-settings';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import {
  type EventQuery,
  type FirewallLogRow,
  type FirewallLogSettings,
  type FirewallLogStatus,
  loadLogEvents,
  loadLogSettings,
  loadLogStatus,
  syncLog,
  toChanges,
  updateGeo,
} from './api';

const verdicts = [
  { value: 'blocked', label: 'Blocked' },
  { value: 'probe', label: 'Probe' },
  { value: 'allowed', label: 'Allowed' },
  { value: 'other', label: 'Other' },
  { value: 'all', label: 'All' },
] as const;

const protocols = [
  { value: 'all', label: 'Any protocol' },
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
  { value: 'icmp', label: 'ICMP' },
] as const;

const verdictLabel: Record<FirewallLogRow['verdict'], string> = {
  blocked: 'Blocked',
  probe: 'Probe',
  allowed: 'Allowed',
  other: 'Other',
};

function same(a: FirewallLogSettings, b: FirewallLogSettings): boolean {
  return a.enabled === b.enabled && a.mode === b.mode && a.ipv6 === b.ipv6 && a.other === b.other;
}

function place(row: FirewallLogRow): string {
  if (row.country !== '') return row.country_code === '' ? row.country : `${row.country} (${row.country_code})`;
  return row.country_code;
}

function RowCells({ row }: { row: FirewallLogRow }): ReactElement {
  return (
    <>
      <TableCell className="pl-5 whitespace-nowrap tabular">{row.time === '' ? 'Recent' : row.time}</TableCell>
      <TableCell>{verdictLabel[row.verdict]}</TableCell>
      <TableCell className="font-mono text-xs">{row.source === '' ? '–' : row.source}</TableCell>
      <TableCell className="text-muted-foreground">{place(row) === '' ? '–' : place(row)}</TableCell>
      <TableCell className="tabular">{row.port === 0 ? '–' : String(row.port)}</TableCell>
      <TableCell>{row.protocol === '' ? '–' : row.protocol}</TableCell>
    </>
  );
}

function Events({
  enabled,
  status,
  onUpdateGeo,
}: {
  enabled: boolean;
  status: FirewallLogStatus | undefined;
  onUpdateGeo: () => Promise<void>;
}): ReactElement {
  const [verdict, setVerdict] = useState<EventQuery['verdict']>('blocked');
  const [protocol, setProtocol] = useState<EventQuery['protocol']>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [geoBusy, setGeoBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [search]);

  const events = usePoll(
    () => loadLogEvents({ verdict, protocol, search: query }),
    enabled ? 5000 : 60_000,
    `${enabled ? 'on' : 'off'}|${verdict}|${protocol}|${query}`,
  );
  const rows = events.data?.rows ?? [];
  const total = events.data?.total;

  return (
    <Card className="pb-0">
      <CardHeading
        title="Recent connections"
        description="Newest first. A blocked row is a packet your rules already let fall through to the zone’s drop."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              events.refresh();
            }}
          >
            <RefreshCwIcon /> Refresh
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-3 border-t py-4">
        <div className="grid gap-3 sm:grid-cols-[10rem_10rem_1fr]">
          <Select
            value={verdict}
            onValueChange={(value) => {
              if (value === 'blocked' || value === 'probe' || value === 'allowed' || value === 'other' || value === 'all')
                setVerdict(value);
            }}
          >
            <SelectTrigger aria-label="Verdict">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {verdicts.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={protocol}
            onValueChange={(value) => {
              if (value === 'all' || value === 'tcp' || value === 'udp' || value === 'icmp') setProtocol(value);
            }}
          >
            <SelectTrigger aria-label="Protocol">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {protocols.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={search}
            placeholder="Address or port"
            aria-label="Search the log"
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </div>
        {status !== undefined && !status.geoip && (
          <Note tone="info" icon={<GlobeIcon />}>
            Country stays blank until this router downloads a local country database. The download is the only thing that leaves
            the router for this page.
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={geoBusy || status.update_state === 'running'}
              onClick={() => {
                setGeoBusy(true);
                void onUpdateGeo().finally(() => {
                  setGeoBusy(false);
                });
              }}
            >
              Download country data
            </Button>
            {status.update_message !== '' && <p className="mt-2 text-xs text-muted-foreground">{status.update_message}</p>}
          </Note>
        )}
        {status?.geo_stale === true && (
          <Note tone="info" icon={<InfoIcon />}>
            The country database is more than 45 days old. Download it again when you can.
          </Note>
        )}
      </CardContent>
      {rows.length === 0 ? (
        <CardContent className="border-t py-5">
          <p className="text-sm text-muted-foreground">
            {events.data === undefined
              ? 'Asking the router…'
              : enabled
                ? 'Nothing matched. Probes show up here after the firewall drops them.'
                : 'Logging is off, so this list stays empty.'}
          </p>
        </CardContent>
      ) : (
        <>
          <p className="px-5 pb-2 text-xs text-muted-foreground">
            Showing {String(rows.length)}
            {total !== undefined && total > rows.length ? ` of ${String(total)}` : ''}.
          </p>
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Time</TableHead>
                  <TableHead>Verdict</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Country</TableHead>
                  <TableHead>Port</TableHead>
                  <TableHead>Protocol</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, i) => (
                  <TableRow key={`${row.time}-${row.source}-${String(row.port)}-${String(i)}`}>
                    <RowCells row={row} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y border-t lg:hidden">
            {rows.map((row, i) => (
              <li key={`${row.time}-${row.source}-${String(row.port)}-${String(i)}`} className="flex flex-col gap-1 px-5 py-3">
                <span className="text-sm font-medium">{verdictLabel[row.verdict]}</span>
                <span className="font-mono text-xs break-all">{row.source === '' ? 'Unknown source' : row.source}</span>
                <span className="text-xs text-muted-foreground">
                  {row.protocol === '' ? '–' : row.protocol} port {row.port === 0 ? '–' : String(row.port)}
                  {place(row) === '' ? '' : ` · ${place(row)}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function FirewallLogPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadLogSettings);
  const status = usePoll(loadLogStatus, 8000);
  const [edit, setEdit] = useState<FirewallLogSettings>();
  const refreshStatus = status.refresh;
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
    refreshStatus();
  }, [reload, refreshStatus]);
  const { state, apply } = useApply(onApplied);
  const form = edit ?? data ?? undefined;
  const set = <K extends keyof FirewallLogSettings>(key: K, value: FirewallLogSettings[K]): void => {
    if (form === undefined) return;
    setEdit({ ...form, [key]: value });
  };
  const dirty = form !== undefined && data !== undefined && data !== null && !same(form, data);
  const unusual = form === undefined ? undefined : form.other ? 'Also logging other dropped ports' : 'Only the watched ports';

  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeader title="Firewall Log" description="What the firewall dropped from the internet, after your rules ran." />
        <ApplyStatus state={state} />
        {loading ? (
          <FormSkeleton />
        ) : error !== undefined || data === undefined ? (
          <LoadError error={error ?? new Error('The firewall log did not load.')} retry={reload} />
        ) : data === null ? (
          <Note tone="info" icon={<InfoIcon />}>
            Firewall logging is not installed on this router.
          </Note>
        ) : (
          form !== undefined && (
            <>
              <Card>
                <CardHeading
                  title="Logging"
                  description="Adds log rules only. It does not allow or drop anything the firewall would not already."
                />
                <CardContent className="flex flex-col gap-4">
                  <div className="flex items-center gap-2">
                    {data.enabled ? <Badge variant="success">On</Badge> : <Badge variant="secondary">Off</Badge>}
                    {status.data?.rules === true && data.enabled && <Badge variant="secondary">Rules in the firewall</Badge>}
                  </div>
                  <Field
                    id="fwlog-enabled"
                    label="Log dropped connections"
                    {...explain(
                      'Leave this off until you want to see what the firewall drops from the internet. Turning it on adds log rules and starts a small collector. Turning it off removes those rules.',
                      ['infra-port-watch.main.enabled'],
                    )}
                  >
                    <Switch
                      id="fwlog-enabled"
                      checked={form.enabled}
                      onCheckedChange={(on) => {
                        set('enabled', on);
                      }}
                    />
                  </Field>
                  <Field
                    id="fwlog-mode"
                    label="What gets logged"
                    {...explain(
                      'Leave Verdict. It logs a packet only after your rules have already decided to drop it. Probe logs matching packets earlier, including ones a rule will allow, and those rows are marked Probe.',
                      ['infra-port-watch.main.mode'],
                    )}
                  >
                    <Select
                      value={form.mode}
                      onValueChange={(value) => {
                        if (value === 'verdict' || value === 'probe') set('mode', value);
                      }}
                    >
                      <SelectTrigger id="fwlog-mode" className="w-full sm:w-64">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="verdict">Verdict — confirmed drops</SelectItem>
                        <SelectItem value="probe">Probe — before the verdict</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  {data.enabled && status.data !== undefined && !status.data.zone_found && !status.data.rules && (
                    <Note tone="warning" icon={<TriangleAlertIcon />}>
                      The WAN zone was not found, so the log rules are not installed. Check the firewall’s WAN zone, then save
                      this page again.
                    </Note>
                  )}
                  <MoreSettings summary={unusual}>
                    <Field
                      id="fwlog-ipv6"
                      label="Include IPv6"
                      {...explain('Leave this on. IPv6 is logged as well as IPv4.', ['infra-port-watch.main.ipv6'])}
                    >
                      <Switch
                        id="fwlog-ipv6"
                        checked={form.ipv6}
                        onCheckedChange={(on) => {
                          set('ipv6', on);
                        }}
                      />
                    </Field>
                    <Field
                      id="fwlog-other"
                      label="Other dropped ports"
                      {...explain(
                        'Leave this off. It also logs drops on ports outside the watch list, which fills the page quickly.',
                        ['infra-port-watch.main.log_other_ports'],
                      )}
                    >
                      <Switch
                        id="fwlog-other"
                        checked={form.other}
                        onCheckedChange={(on) => {
                          set('other', on);
                        }}
                      />
                    </Field>
                    {status.data !== undefined && status.data.port_count > 0 && (
                      <p className="text-sm text-muted-foreground">
                        Watching {String(status.data.port_count)} common ports. The list ships with the firmware.
                      </p>
                    )}
                  </MoreSettings>
                </CardContent>
              </Card>
              <Events
                enabled={data.enabled}
                status={status.data}
                onUpdateGeo={async () => {
                  await updateGeo();
                  refreshStatus();
                }}
              />
            </>
          )
        )}
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={false}
        onSave={() => {
          if (form !== undefined)
            void apply(toChanges(form), {
              after: syncLog,
            });
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
