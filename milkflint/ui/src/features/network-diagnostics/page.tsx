import {
  ActivityIcon,
  ArrowRightLeftIcon,
  DownloadIcon,
  LoaderCircleIcon,
  PlayIcon,
  RefreshCwIcon,
  RouteIcon,
  SearchIcon,
  ServerIcon,
  TriangleAlertIcon,
  XIcon,
  WaypointsIcon,
} from 'lucide-react';
import { type ReactElement, type SubmitEvent, useEffect, useMemo, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useLoad } from '@/hooks/use-load';
import { href } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';
import { IperfCard } from './iperf-card';
import {
  type DiagnosticRunResult,
  type DiagnosticsOverview,
  bouncePhyPort,
  loadDiagnosticsBundle,
  loadDiagnosticsOverview,
  loadPhyHealth,
  type PhyPort,
  runDiagnostic,
  type WanHistoryEntry,
} from './api';
import {
  type AddressFamily,
  type DiagnosticTool,
  neighborStateTone,
  parsePingOutput,
  parseRouteGetOutput,
  parseTracerouteOutput,
  validateTarget,
} from './model';

const TOOLS: readonly { id: DiagnosticTool; title: string; icon: typeof ActivityIcon; help: string }[] = [
  { id: 'ping', title: 'Ping', icon: ActivityIcon, help: 'Send 4 echo probes to measure round-trip latency and packet loss.' },
  { id: 'trace', title: 'Traceroute', icon: RouteIcon, help: 'Trace up to 15 hops along the path packets take to the host.' },
  {
    id: 'dns',
    title: 'DNS lookup',
    icon: SearchIcon,
    help: 'Query the router’s resolver for A, AAAA, CNAME, MX, TXT, and NS records.',
  },
  {
    id: 'route',
    title: 'Route lookup',
    icon: ArrowRightLeftIcon,
    help: 'Show which gateway and interface the kernel picks to reach this host.',
  },
];

type DiagTab = 'tools' | 'phy' | 'iperf' | 'neighbors' | 'routes';

const TABS: readonly { id: DiagTab; label: string }[] = [
  { id: 'tools', label: 'Tools' },
  { id: 'phy', label: '10G WAN & PHY' },
  { id: 'iperf', label: 'iPerf3' },
  { id: 'neighbors', label: 'Neighbour Table' },
  { id: 'routes', label: 'Routing Table' },
];

function msLabel(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  return ms < 1 ? `${ms.toFixed(2)} ms` : `${ms.toFixed(1)} ms`;
}

function HealthStrip({
  overview,
  error,
  refreshing,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  error: unknown;
  refreshing: boolean;
  onRefresh: () => void;
}): ReactElement {
  const wan = overview?.wan;
  const gw = overview?.checks.gateway;
  const inet = overview?.checks.internet;
  const dns = overview?.checks.dns;
  const isAp = overview?.mode === 'ap';
  const failed = error !== undefined && overview === undefined;

  return (
    <Answer columns={4} label="WAN and DNS health">
      <AnswerCell
        title={isAp ? 'Uplink (AP mode)' : 'WAN link'}
        value={
          failed ? (
            <Badge variant="destructive">Error</Badge>
          ) : overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : wan?.up === true ? (
            <Badge variant="success">Up</Badge>
          ) : (
            <Badge variant="destructive">Down</Badge>
          )
        }
        action={<GoLink href={href(isAp ? 'mode' : 'internet')}>{isAp ? 'Operating Mode' : 'Internet settings'}</GoLink>}
      >
        {failed ? (
          'Could not read interface status.'
        ) : overview === undefined ? (
          'Checking interface state…'
        ) : (
          <span className="flex flex-col gap-0.5">
            <span>
              {wan?.iface ?? 'wan'}
              {wan?.device !== null && wan?.device !== undefined ? ` (${wan.device})` : ''}
            </span>
            {wan?.ipv4 !== null && wan?.ipv4 !== undefined && (
              <span className="font-mono text-xs text-foreground">{wan.ipv4}</span>
            )}
            {wan?.ipv6 !== null && wan?.ipv6 !== undefined && (
              <span className="font-mono text-xs text-foreground">{wan.ipv6}</span>
            )}
          </span>
        )}
      </AnswerCell>

      <AnswerCell
        title="Gateway"
        value={
          failed ? (
            <Badge variant="secondary">Unavailable</Badge>
          ) : overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : gw === null || gw === undefined ? (
            <Badge variant="secondary">None</Badge>
          ) : gw.ok ? (
            <Badge variant="success">{msLabel(gw.rtt_ms)}</Badge>
          ) : (
            <Badge variant="warning">No ping reply</Badge>
          )
        }
      >
        {failed ? (
          'Health check failed.'
        ) : gw === null || gw === undefined ? (
          'No default IPv4 gateway found.'
        ) : (
          <span>
            Gateway <span className="font-mono text-xs text-foreground">{gw.target}</span>
            {!gw.ok && ' (some ISP gateways block ICMP)'}
          </span>
        )}
      </AnswerCell>

      <AnswerCell
        title="Internet (1.1.1.1)"
        value={
          failed ? (
            <Badge variant="secondary">Unavailable</Badge>
          ) : overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : inet?.ok === true ? (
            <Badge variant="success">{msLabel(inet.rtt_ms)}</Badge>
          ) : (
            <Badge variant="destructive">Unreachable</Badge>
          )
        }
        action={
          <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2" disabled={refreshing} onClick={onRefresh}>
            <RefreshCwIcon className={cn('size-3.5', refreshing && 'animate-spin')} />
            Refresh health
          </Button>
        }
      >
        {failed
          ? 'Health check failed.'
          : overview === undefined
            ? 'Sending probe…'
            : inet?.ok === true
              ? 'ICMP echo reply received.'
              : 'No reply from 1.1.1.1.'}
      </AnswerCell>

      <AnswerCell
        title="DNS resolution"
        value={
          failed ? (
            <Badge variant="secondary">Unavailable</Badge>
          ) : overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : dns?.ok === true ? (
            <Badge variant="success">{msLabel(dns.rtt_ms)}</Badge>
          ) : (
            <Badge variant="destructive">Failed</Badge>
          )
        }
        action={<GoLink href={href('dns')}>DNS settings</GoLink>}
      >
        {failed ? (
          'Health check failed.'
        ) : overview === undefined ? (
          'Resolving test domain…'
        ) : dns?.ok === true ? (
          <span className="flex flex-col gap-0.5">
            <span>Resolved {dns.host}</span>
            {overview.dns_servers.length > 0 && (
              <span className="font-mono text-xs break-all text-foreground">{overview.dns_servers.slice(0, 3).join(', ')}</span>
            )}
          </span>
        ) : (
          'Router resolver failed to look up openwrt.org.'
        )}
      </AnswerCell>
    </Answer>
  );
}

function PingResultView({ output }: { output: string }): ReactElement | null {
  const summary = parsePingOutput(output);
  if (summary === undefined) return null;
  const lossVariant = summary.lossPercent === 0 ? 'success' : summary.lossPercent < 100 ? 'warning' : 'destructive';
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Packets</p>
        <p className="mt-1 text-base font-semibold tabular">
          {summary.received}/{summary.sent} received
        </p>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Packet loss</p>
        <div className="mt-1">
          <Badge variant={lossVariant}>{summary.lossPercent}% loss</Badge>
        </div>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Average latency</p>
        <p className="mt-1 text-base font-semibold tabular">{msLabel(summary.avgMs)}</p>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Min / Max</p>
        <p className="mt-1 text-sm font-medium tabular">
          {summary.minMs !== undefined && summary.maxMs !== undefined
            ? `${msLabel(summary.minMs)} / ${msLabel(summary.maxMs)}`
            : '—'}
        </p>
      </div>
    </div>
  );
}

function TraceResultView({ output }: { output: string }): ReactElement | null {
  const hops = parseTracerouteOutput(output);
  if (hops.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-16 pl-4">Hop</TableHead>
            <TableHead>Host / IP</TableHead>
            <TableHead className="pr-4 text-right">Latency</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hops.map((h) => (
            <TableRow key={h.hop}>
              <TableCell className="pl-4 font-mono text-xs text-muted-foreground tabular">{h.hop}</TableCell>
              <TableCell className="text-sm">
                {h.timedOut ? (
                  <span className="text-muted-foreground">No reply (*)</span>
                ) : (
                  <span className="flex flex-wrap items-baseline gap-2">
                    {h.host !== undefined && <span className="font-medium">{h.host}</span>}
                    {h.ip !== undefined && <span className="font-mono text-xs text-muted-foreground">{h.ip}</span>}
                    {h.host === undefined && h.ip === undefined && <span className="font-mono text-xs">{h.raw}</span>}
                  </span>
                )}
              </TableCell>
              <TableCell className="pr-4 text-right font-mono text-xs tabular">{h.timedOut ? '—' : msLabel(h.rttMs)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DnsResultView({ result }: { result: DiagnosticRunResult }): ReactElement | null {
  const recs = result.records;
  if (recs === null || recs === undefined) return null;
  const entries = Object.entries(recs).filter(([, values]) => values !== undefined && values.length > 0);
  if (entries.length === 0) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {entries.map(([rtype, values]) => (
        <div key={rtype} className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-medium text-muted-foreground">{rtype} records</p>
          <ul className="mt-1 flex flex-col gap-0.5 font-mono text-xs break-all">
            {(values ?? []).map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function RouteResultView({ output }: { output: string }): ReactElement | null {
  const routes = parseRouteGetOutput(output);
  if (routes.length === 0) return null;
  return (
    <div className="grid gap-2">
      {routes.map((r, i) => (
        <div key={`${r.destination}-${String(i)}`} className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Destination</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.destination}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Next hop</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.via ?? 'Direct on link'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Interface</p>
            <p className="mt-0.5 font-mono text-xs text-foreground">{r.dev ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Source IP</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.src ?? '—'}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function NeighborsTab({
  overview,
  loading,
  error,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<'all' | 'ipv4' | 'ipv6'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (overview?.neighbors ?? []).filter((n) => {
      if (family !== 'all' && n.family !== family) return false;
      if (q === '') return true;
      return (
        n.ip.toLowerCase().includes(q) ||
        (n.mac ?? '').toLowerCase().includes(q) ||
        (n.hostname ?? '').toLowerCase().includes(q) ||
        n.dev.toLowerCase().includes(q) ||
        n.state.toLowerCase().includes(q)
      );
    });
  }, [overview?.neighbors, query, family]);

  if (error !== undefined && overview === undefined) return <LoadError error={error} retry={onRefresh} />;
  if (loading && overview === undefined) return <FormSkeleton />;

  return (
    <Card className="pb-0">
      <CardHeading
        title="Neighbour table"
        description="ARP (IPv4) and NDP (IPv6) entries the router’s kernel currently knows."
        action={
          <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
            <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-4 border-t pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder="Filter by name, IP, MAC, interface, or state…"
            className="max-w-sm"
            aria-label="Filter neighbours"
          />
          <Select
            value={family}
            onValueChange={(v) => {
              setFamily(v as 'all' | 'ipv4' | 'ipv6');
            }}
          >
            <SelectTrigger className="w-32" aria-label="Address family">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ({(overview?.neighbors ?? []).length})</SelectItem>
              <SelectItem value="ipv4">IPv4</SelectItem>
              <SelectItem value="ipv6">IPv6</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {filtered.length === 0 ? (
          <p className="pb-5 text-sm text-muted-foreground">No matching neighbours in the kernel table.</p>
        ) : (
          <>
            <div className="-mx-6 hidden overflow-x-auto border-t lg:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-6">Device / IP</TableHead>
                    <TableHead>MAC address</TableHead>
                    <TableHead>Interface</TableHead>
                    <TableHead className="pr-6">State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((n) => (
                    <TableRow key={`${n.dev}-${n.ip}`}>
                      <TableCell className="pl-6">
                        <div className="flex flex-col">
                          {n.hostname !== undefined && <span className="text-sm font-medium">{n.hostname}</span>}
                          <span className="font-mono text-xs text-muted-foreground">{n.ip}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{n.mac ?? '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{n.dev !== '' ? n.dev : '—'}</TableCell>
                      <TableCell className="pr-6">
                        <Badge variant={neighborStateTone(n.state)}>{n.state}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="-mx-6 divide-y border-t lg:hidden">
              {filtered.map((n) => (
                <li key={`${n.dev}-${n.ip}`} className="flex items-start justify-between gap-3 px-6 py-3">
                  <div className="min-w-0">
                    {n.hostname !== undefined && <p className="truncate text-sm font-medium">{n.hostname}</p>}
                    <p className="font-mono text-xs break-all text-foreground">{n.ip}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {n.mac ?? '—'} · {n.dev !== '' ? n.dev : '—'}
                    </p>
                  </div>
                  <Badge variant={neighborStateTone(n.state)}>{n.state}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function RoutesTab({
  overview,
  loading,
  error,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}): ReactElement {
  if (error !== undefined && overview === undefined) return <LoadError error={error} retry={onRefresh} />;
  if (loading && overview === undefined) return <FormSkeleton />;

  const v4 = overview?.routes.ipv4 ?? [];
  const v6 = overview?.routes.ipv6 ?? [];

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeading
          title="IPv4 routes"
          description="Kernel main routing table (ip -4 route show)."
          action={
            <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
              <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
            </Button>
          }
        />
        <CardContent>
          {v4.length === 0 ? (
            <p className="text-sm text-muted-foreground">No IPv4 routes reported.</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-lg border bg-background/70 p-3 font-mono text-xs leading-5">
              {v4.join('\n')}
            </pre>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeading title="IPv6 routes" description="Kernel IPv6 routing table (ip -6 route show)." />
        <CardContent>
          {v6.length === 0 ? (
            <p className="text-sm text-muted-foreground">No IPv6 routes reported.</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-lg border bg-background/70 p-3 font-mono text-xs leading-5">
              {v6.join('\n')}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function speedLabel(mbps: number | null): string {
  if (mbps === null || mbps <= 0) return '—';
  return mbps >= 1000 ? `${String(mbps / 1000)} Gbit/s` : `${String(mbps)} Mbit/s`;
}

function PhyTab({
  ports,
  history,
  loading,
  error,
  onRefresh,
}: {
  ports: PhyPort[] | undefined;
  history: WanHistoryEntry[] | undefined;
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}): ReactElement {
  const [bouncing, setBouncing] = useState<string>();
  const [confirmPort, setConfirmPort] = useState<string>();
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function doBounce(name: string): Promise<void> {
    setBouncing(name);
    setNotice(undefined);
    try {
      const r = await bouncePhyPort(name);
      if (r.ok) {
        setNotice({
          ok: true,
          text: `Restarted link on ${name}. Wait a few seconds and refresh. If a 10G RTL8261C link stays wedged, a full power cycle may be needed.`,
        });
        if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(onRefresh, 3000);
      } else {
        setNotice({ ok: false, text: r.error ?? `Could not bounce ${name}.` });
      }
    } catch (e) {
      setNotice({ ok: false, text: errorMessage(e) });
    } finally {
      setBouncing(undefined);
    }
  }

  if (error !== undefined && ports === undefined) return <LoadError error={error} retry={onRefresh} />;
  if (loading && ports === undefined) return <FormSkeleton />;
  const rows = ports ?? [];
  return (
    <>
      <Card className="pb-0">
        <CardHeading
          title="Ethernet & 10G WAN PHY health"
          description="Live link speed, duplex, carrier flaps, hardware error counters, and gentle link bounce (RTL8261C 10G WAN)."
          action={
            <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
              <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
            </Button>
          }
        />
        {notice !== undefined && (
          <div className="px-6 pb-4">
            <Alert variant={notice.ok ? 'info' : 'destructive'}>
              <AlertDescription>{notice.text}</AlertDescription>
            </Alert>
          </div>
        )}
        <div className="border-t">
          {rows.length === 0 ? (
            <p className="px-6 py-5 text-sm text-muted-foreground">No Ethernet ports reported.</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-6">Port</TableHead>
                      <TableHead>Link</TableHead>
                      <TableHead>Speed</TableHead>
                      <TableHead>Flaps</TableHead>
                      <TableHead>RX/TX errors</TableHead>
                      <TableHead>CRC / Drops</TableHead>
                      <TableHead className="pr-6 text-right">Recovery</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((p) => {
                      const badErrors = p.rx_errors + p.tx_errors + p.rx_crc_errors > 0;
                      const canBounce = /^(wan|sfp[0-9]*|lan[0-9]+)$/.test(p.name);
                      return (
                        <TableRow key={p.name}>
                          <TableCell className="pl-6 font-mono text-xs font-medium">{p.name}</TableCell>
                          <TableCell>
                            <Badge variant={p.link ? 'success' : 'secondary'}>{p.link ? 'Up' : 'Down'}</Badge>
                          </TableCell>
                          <TableCell className="text-xs tabular">
                            {p.link ? `${speedLabel(p.speed_mbps)}${p.duplex !== null ? ` · ${p.duplex}` : ''}` : '—'}
                          </TableCell>
                          <TableCell className="text-xs tabular">{p.carrier_changes}</TableCell>
                          <TableCell className={cn('text-xs tabular', badErrors && 'font-medium text-warning')}>
                            {p.rx_errors} / {p.tx_errors}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular">
                            {p.rx_crc_errors} CRC · {p.rx_dropped + p.tx_dropped} drop
                          </TableCell>
                          <TableCell className="pr-6 text-right">
                            {canBounce ? (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={bouncing !== undefined}
                                onClick={() => {
                                  setConfirmPort(p.name);
                                }}
                              >
                                {bouncing === p.name ? <LoaderCircleIcon className="animate-spin" /> : <RefreshCwIcon />}
                                Bounce link
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">Conduit</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <ul className="divide-y lg:hidden">
                {rows.map((p) => {
                  const canBounce = /^(wan|sfp[0-9]*|lan[0-9]+)$/.test(p.name);
                  return (
                    <li key={p.name} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium">{p.name}</span>
                          <Badge variant={p.link ? 'success' : 'secondary'}>{p.link ? 'Up' : 'Down'}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground tabular">
                          {p.link ? `${speedLabel(p.speed_mbps)}${p.duplex !== null ? ` · ${p.duplex}` : ''}` : 'No link'} ·{' '}
                          {p.carrier_changes} flaps · {p.rx_errors}/{p.tx_errors} err · {p.rx_crc_errors} CRC
                        </p>
                      </div>
                      {canBounce && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={bouncing !== undefined}
                          onClick={() => {
                            setConfirmPort(p.name);
                          }}
                        >
                          {bouncing === p.name ? <LoaderCircleIcon className="animate-spin" /> : <RefreshCwIcon />}
                          Bounce
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </Card>

      {(history?.length ?? 0) > 0 && (
        <Card className="mt-4 pb-0">
          <CardHeading
            title="WAN link & error history"
            description="Persisted across reboots and upgrades (sampled at most every 5 min, up to 72 checkpoints)."
          />
          <div className="flex flex-col gap-3 border-t px-6 py-4">
            <div className="flex flex-wrap items-end gap-1" aria-label="WAN link state timeline">
              {(history ?? []).map((h, i) => {
                const hasErr = h.rx_errors + h.tx_errors + h.rx_crc_errors > 0;
                const speedText = h.link ? (h.speed_mbps !== null && h.speed_mbps > 0 ? speedLabel(h.speed_mbps) : 'Up') : 'Down';
                const title = `${new Date(h.t * 1000).toLocaleString()} · ${h.port}: ${speedText} · ${String(h.carrier_changes)} flap${h.carrier_changes === 1 ? '' : 's'} · ${String(h.rx_errors + h.tx_errors)} err · ${String(h.rx_crc_errors)} CRC`;
                return (
                  <span
                    key={`${String(h.t)}-${h.port}-${String(i)}`}
                    title={title}
                    className={cn(
                      'h-7 w-2.5 rounded-sm transition-opacity hover:opacity-80',
                      !h.link ? 'bg-destructive/80' : hasErr ? 'bg-warning/80' : 'bg-success/80',
                    )}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-success/80" /> Link up (clean)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-warning/80" /> Link up (errors seen)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-destructive/80" /> Link down
              </span>
              <span className="ml-auto tabular">{history?.length ?? 0} samples</span>
            </div>
          </div>
        </Card>
      )}

      <Dialog
        open={confirmPort !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirmPort(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bounce link on {confirmPort}?</DialogTitle>
            <DialogDescription>
              This briefly drops and re-enables <code className="font-mono">{confirmPort}</code> (about 1–2 seconds). If you are
              connected through this port, your session will reconnect automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmPort(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                const name = confirmPort;
                setConfirmPort(undefined);
                if (name !== undefined) void doBounce(name);
              }}
            >
              Bounce link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function NetworkDiagnosticsPage(): ReactElement {
  const overview = useLoad(loadDiagnosticsOverview);
  const [tab, setTab] = useState<DiagTab>('tools');
  const [phyLoaded, setPhyLoaded] = useState(false);
  const [phyData, setPhyData] = useState<Awaited<ReturnType<typeof loadPhyHealth>>>();
  const [phyLoading, setPhyLoading] = useState(false);
  const [phyError, setPhyError] = useState<unknown>();

  const reloadPhy = (): void => {
    setPhyLoading(true);
    setPhyError(undefined);
    void loadPhyHealth()
      .then((res) => {
        setPhyData(res);
      })
      .catch((err: unknown) => {
        setPhyError(err);
      })
      .finally(() => {
        setPhyLoading(false);
        setPhyLoaded(true);
      });
  };

  const handleTabChange = (next: DiagTab): void => {
    setTab(next);
    if (next === 'phy' && !phyLoaded && !phyLoading) {
      reloadPhy();
    }
  };
  const [target, setTarget] = useState('1.1.1.1');
  const [tool, setTool] = useState<DiagnosticTool>('ping');
  const [family, setFamily] = useState<AddressFamily>('auto');
  const [result, setResult] = useState<DiagnosticRunResult | undefined>();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bundleError, setBundleError] = useState('');
  const [error, setError] = useState('');

  async function downloadBundle(): Promise<void> {
    setExporting(true);
    setBundleError('');
    try {
      const bundle = await loadDiagnosticsBundle(true);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `milkflint4-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (e) {
      setBundleError(errorMessage(e));
    } finally {
      setExporting(false);
    }
  }

  const targetError = validateTarget(target, family);

  const quickTargets = useMemo(() => {
    const list: { label: string; value: string }[] = [
      { label: '1.1.1.1', value: '1.1.1.1' },
      { label: '9.9.9.9', value: '9.9.9.9' },
      { label: 'openwrt.org', value: 'openwrt.org' },
    ];
    const gw = overview.data?.wan.gateway4;
    if (gw !== null && gw !== undefined && gw !== '' && !list.some((item) => item.value === gw)) {
      list.unshift({ label: `Gateway (${gw})`, value: gw });
    }
    return list;
  }, [overview.data?.wan.gateway4]);

  async function run(overrideTarget?: string): Promise<void> {
    const useTarget = (overrideTarget ?? target).trim();
    const validation = validateTarget(useTarget, family);
    if (validation !== undefined) {
      setError(validation);
      return;
    }
    setBusy(true);
    setResult(undefined);
    setError('');
    try {
      const reply = await runDiagnostic(tool, useTarget, family);
      if (reply.error !== undefined && reply.error !== '') {
        setError(reply.error);
      } else {
        setResult(reply);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: SubmitEvent<HTMLFormElement>): void {
    e.preventDefault();
    void run();
  }

  const activeTool = TOOLS.find((t) => t.id === tool);
  const output = result?.output ?? '';

  return (
    <>
      <PageHeader
        title="Network Diagnostics"
        description="Test reachability, latency, DNS resolution, 10G WAN PHY counters, routes, and nearby neighbours."
        actions={
          <Button
            variant="outline"
            disabled={exporting}
            onClick={() => {
              void downloadBundle();
            }}
          >
            {exporting ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
            Download redacted report
          </Button>
        }
      />
      <div className="flex flex-col gap-4">
        {bundleError !== '' && (
          <Alert variant="destructive" role="alert">
            <TriangleAlertIcon />
            <AlertTitle className="flex items-center justify-between gap-2">
              <span>Report export failed</span>
              <button
                type="button"
                aria-label="Dismiss"
                className="rounded cursor-pointer p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setBundleError('');
                }}
              >
                <XIcon className="size-4" />
              </button>
            </AlertTitle>
            <AlertDescription>{bundleError}</AlertDescription>
          </Alert>
        )}
        <HealthStrip
          overview={overview.data}
          error={overview.error}
          refreshing={overview.loading}
          onRefresh={() => {
            overview.reload();
          }}
        />

        <Tabs label="Diagnostics" prefix="diag" items={TABS} value={tab} onChange={handleTabChange} className="mt-1" />

        <TabPanel prefix="diag" id="tools" value={tab}>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
            <Card>
              <CardHeading title="Run a test" description="Bounded execution with automatic timeouts and capped output." />
              <CardContent>
                <form className="flex flex-col gap-4" onSubmit={onSubmit}>
                  <div className="grid grid-cols-2 gap-2">
                    {TOOLS.map((option) => {
                      const Icon = option.icon;
                      return (
                        <Button
                          key={option.id}
                          type="button"
                          variant={tool === option.id ? 'default' : 'outline'}
                          className="h-auto flex-col gap-1.5 py-3"
                          onClick={() => {
                            setTool(option.id);
                            setError('');
                          }}
                        >
                          <Icon className="size-4" />
                          <span>{option.title}</span>
                        </Button>
                      );
                    })}
                  </div>

                  <Field
                    id="diagnostics-target"
                    label="Host or IP address"
                    {...explain(
                      `${activeTool?.help ?? ''} Input is validated before running and limited to 253 characters with safe host/IP syntax.`,
                      [],
                    )}
                    error={target.trim() !== '' ? targetError : undefined}
                  >
                    <Input
                      id="diagnostics-target"
                      value={target}
                      onChange={(e) => {
                        setTarget(e.target.value);
                      }}
                      placeholder="example.com or 1.1.1.1"
                      maxLength={253}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  </Field>

                  <div className="flex flex-wrap gap-1.5">
                    {quickTargets.map((q) => (
                      <button
                        key={q.value}
                        type="button"
                        onClick={() => {
                          setTarget(q.value);
                          setError('');
                        }}
                        className={cn(
                          'rounded-md border px-2 py-1 font-mono text-xs transition-colors',
                          target.trim() === q.value
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                        )}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>

                  <Field
                    id="diagnostics-family"
                    label="IP version"
                    {...explain(
                      'Auto picks IPv6 for IPv6 addresses and IPv4 otherwise. Force IPv4 or IPv6 to test dual-stack hosts separately.',
                      [],
                    )}
                  >
                    <Select
                      value={family}
                      onValueChange={(v) => {
                        setFamily(v as AddressFamily);
                      }}
                    >
                      <SelectTrigger id="diagnostics-family">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto</SelectItem>
                        <SelectItem value="ipv4">IPv4 only</SelectItem>
                        <SelectItem value="ipv6">IPv6 only</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Button type="submit" disabled={busy || targetError !== undefined}>
                    {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}
                    {busy ? 'Running…' : `Run ${activeTool?.title.toLowerCase() ?? 'test'}`}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="min-h-80 overflow-hidden">
              <CardHeading
                title="Results"
                description={
                  result !== undefined
                    ? `${result.tool ?? tool} → ${result.target ?? target}${result.duration_ms !== undefined ? ` · ${(result.duration_ms / 1000).toFixed(2)} s` : ''}`
                    : 'Summary metrics and router output appear here.'
                }
                action={
                  result?.timed_out === true ? (
                    <Badge variant="warning">Timed out</Badge>
                  ) : result?.truncated === true ? (
                    <Badge variant="warning">Output capped</Badge>
                  ) : result !== undefined ? (
                    <Badge variant="outline">Complete</Badge>
                  ) : undefined
                }
              />
              <CardContent className="flex flex-col gap-4">
                {error !== '' && (
                  <Alert variant="destructive" role="alert">
                    <TriangleAlertIcon />
                    <AlertTitle>Diagnostic error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                {result?.timed_out === true && (
                  <Alert variant="warning">
                    <TriangleAlertIcon />
                    <AlertTitle>Test stopped at timeout</AlertTitle>
                    <AlertDescription>
                      The router stopped this command at its execution limit so it could not hang. Partial output is shown below.
                    </AlertDescription>
                  </Alert>
                )}

                {result !== undefined && (
                  <>
                    {(result.tool ?? tool) === 'ping' && <PingResultView output={output} />}
                    {(result.tool ?? tool) === 'trace' && <TraceResultView output={output} />}
                    {(result.tool ?? tool) === 'dns' && <DnsResultView result={result} />}
                    {(result.tool ?? tool) === 'route' && <RouteResultView output={output} />}
                  </>
                )}

                {output !== '' ? (
                  <pre className="max-h-96 min-h-40 overflow-auto rounded-lg border bg-background/70 p-4 font-mono text-xs leading-5 text-foreground">
                    {output}
                  </pre>
                ) : error === '' ? (
                  <div className="grid min-h-56 place-items-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">
                    <div className="px-4">
                      {busy ? (
                        <>
                          <LoaderCircleIcon className="mx-auto mb-2 size-6 animate-spin text-primary" />
                          Running {activeTool?.title.toLowerCase()} on <span className="font-mono">{target.trim()}</span>…
                        </>
                      ) : (
                        <>
                          <WaypointsIcon className="mx-auto mb-2 size-6 text-primary/70" />
                          Choose a tool, enter a host or IP, and run it.
                        </>
                      )}
                    </div>
                  </div>
                ) : null}

                {overview.data !== undefined && overview.data.dns_servers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                    <ServerIcon className="size-3.5 text-primary" />
                    <span>Active resolvers:</span>
                    <Figure className="text-xs font-normal">
                      <span className="font-mono">{overview.data.dns_servers.join(', ')}</span>
                    </Figure>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabPanel>

        <TabPanel prefix="diag" id="phy" value={tab}>
          <PhyTab
            ports={phyData?.ports}
            history={phyData?.history}
            loading={phyLoading || !phyLoaded}
            error={phyError}
            onRefresh={reloadPhy}
          />
        </TabPanel>

        <TabPanel prefix="diag" id="iperf" value={tab}>
          <IperfCard />
        </TabPanel>

        <TabPanel prefix="diag" id="neighbors" value={tab}>
          <NeighborsTab
            overview={overview.data}
            loading={overview.loading}
            error={overview.error}
            onRefresh={() => {
              overview.reload();
            }}
          />
        </TabPanel>

        <TabPanel prefix="diag" id="routes" value={tab}>
          <RoutesTab
            overview={overview.data}
            loading={overview.loading}
            error={overview.error}
            onRefresh={() => {
              overview.reload();
            }}
          />
        </TabPanel>
      </div>
    </>
  );
}
