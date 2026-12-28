// Live Traffic observatory: 3D spinning world globe + Flint 4 live device
// pipeline + Radware-style telemetry (Top Countries, ASNs, TCP/UDP port
// treemaps, live stream ticker, blocked probes, and scrolling timeline).
import { ArrowDownLeftIcon, HistoryIcon, PauseIcon, PlayIcon, ShieldAlertIcon, WorkflowIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { usePoll } from '@/hooks/use-poll';
import { formatBitrate, formatBytes, formatNumber } from '@/lib/format';
import { LOCALE } from '@/lib/locale';
import { href } from '@/lib/router';
import { getTrafficSnapshot, matchesFilter, type TrafficFilter, type TrafficSnapshot } from './api';
import { CountryList } from './country-list';
import { GlobeCanvas } from './globe-canvas';
import { MapCanvas } from './map-canvas';
import { PipelineCanvas } from './pipeline-canvas';
import { PopOut } from '@/components/pop-out';
import { PortTreemap } from './port-treemap';

type ViewMode = 'split' | 'map-split' | 'globe' | 'map' | 'pipeline';
type RefreshKey = '1500' | '3000' | '5000';

/** How many samples the page keeps to replay: 10 minutes at 3 seconds each. */
const HISTORY = 200;
/** A replay shows one sample this often. */
const REPLAY_MS = 500;

const clock = (ts: number): string => new Date(ts * 1000).toLocaleTimeString(LOCALE, { hourCycle: 'h23' });

const VIEW_OPTIONS: readonly { value: ViewMode; label: string; title: string }[] = [
  { value: 'split', label: 'Globe + Flow', title: 'Show the 3D globe and Flint 4 pipeline side by side' },
  { value: 'map-split', label: 'Map + Flow', title: 'Show the flat world map and Flint 4 pipeline side by side' },
  { value: 'globe', label: '3D Globe', title: 'Focus on the spinning 3D world map' },
  { value: 'map', label: '2D Map', title: 'Focus on the flat world map' },
  { value: 'pipeline', label: 'Pipeline', title: 'Focus on the Internet → Flint 4 → Devices pipeline' },
];

const REFRESH_OPTIONS: readonly { value: RefreshKey; label: string; title: string }[] = [
  { value: '1500', label: '1.5s', title: 'Fast live refresh' },
  { value: '3000', label: '3s', title: 'Balanced refresh' },
  { value: '5000', label: '5s', title: 'Gentle refresh' },
];

const LINES = [
  { label: 'Web', color: 'var(--chart-2)', of: (s: TrafficSnapshot) => s.categories.web },
  { label: 'QUIC and gaming', color: 'var(--chart-3)', of: (s: TrafficSnapshot) => s.categories.quic + s.categories.gaming },
  {
    label: 'DNS, VPN and other',
    color: 'var(--chart-4)',
    of: (s: TrafficSnapshot) => s.categories.dns + s.categories.vpn + s.categories.other,
  },
  { label: 'Blocked probes', color: 'var(--destructive)', of: (s: TrafficSnapshot) => s.probes.length },
] as const;

/** The connections over the last minutes. Choosing a moment pauses the page and shows it as it was then. */
function TimelineStrip({
  history,
  at,
  onPick,
}: {
  history: readonly TrafficSnapshot[];
  /** the sample that shows, while paused */
  at: number | undefined;
  onPick: (index: number) => void;
}): ReactElement {
  const w = 600;
  const h = 58;
  const last = history.length - 1;
  const max = Math.max(4, ...history.flatMap((s) => LINES.map((line) => line.of(s))));
  const x = (i: number): number => (last > 0 ? (i / last) * w : 0);
  const shown = history[at ?? last];
  return (
    <Card className="overflow-hidden border bg-background py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-xs">
        <span className="font-semibold text-muted-foreground">Connections over time</span>
        <div className="flex flex-wrap gap-3 text-muted-foreground">
          {LINES.map((line) => (
            <span key={line.label} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: line.color }} /> {line.label}
            </span>
          ))}
        </div>
      </div>
      <div className="px-4">
        {last < 1 || shown === undefined ? (
          <div className="flex h-14 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
            The chart starts after the second reading…
          </div>
        ) : (
          <>
            <svg viewBox={`0 0 ${String(w)} ${String(h)}`} className="h-14 w-full" preserveAspectRatio="none" aria-hidden="true">
              <line x1={0} y1={h * 0.5} x2={w} y2={h * 0.5} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              {LINES.map((line) => (
                <polyline
                  key={line.label}
                  points={history
                    .map((s, i) => `${x(i).toFixed(1)},${(h - 4 - (line.of(s) / max) * (h - 10)).toFixed(1)}`)
                    .join(' ')}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {at !== undefined && <line x1={x(at)} y1={0} x2={x(at)} y2={h} stroke="var(--foreground)" strokeWidth={2} />}
            </svg>
            <input
              type="range"
              className="mt-1 w-full cursor-pointer accent-primary"
              aria-label="Moment to show"
              aria-valuetext={clock(shown.ts)}
              min={0}
              max={last}
              value={at ?? last}
              onChange={(e) => {
                onPick(Number(e.target.value));
              }}
            />
          </>
        )}
      </div>
    </Card>
  );
}

function FilterChip({ label, text, onClear }: { label: string; text: string; onClear: () => void }): ReactElement {
  return (
    <Badge variant="outline" className="max-w-60 gap-1">
      <span className="truncate">{text}</span>
      <button
        type="button"
        aria-label={`Clear the ${label} filter`}
        className="ml-1 cursor-pointer hover:text-foreground"
        onClick={onClear}
      >
        ×
      </button>
    </Badge>
  );
}

/** "12 Mbit/s", or nothing while it is quiet. */
const speed = (e: { downBps: number; upBps: number }): string =>
  e.downBps + e.upBps >= 1000 ? formatBitrate(e.downBps + e.upBps) : '';
/** Its speed, or while it is quiet, how many connections it has. */
const activity = (e: { downBps: number; upBps: number; flows: number }): string =>
  e.downBps + e.upBps >= 1000 ? speed(e) : formatNumber(e.flows);

function geoBadgeLabel(src: TrafficSnapshot['geoSource']): string {
  switch (src) {
    case 'maxmind':
      return 'GeoIP: MaxMind';
    case 'dbip-lite':
      return 'GeoIP: DB-IP Lite';
    case 'none':
      return 'GeoIP: Off';
  }
}

export function TrafficFlowPage(): ReactElement {
  /** The sample to show instead of the newest one. The page is paused while this is set. */
  const [moment, setMoment] = useState<number>();
  const [replaying, setReplaying] = useState(false);
  const paused = moment !== undefined;
  const [view, setView] = useState<ViewMode>('split');
  const [refreshMs, setRefreshMs] = useState<RefreshKey>('3000');
  const [filter, setFilter] = useState<TrafficFilter>({});
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<readonly TrafficSnapshot[]>([]);
  const filterRef = useRef(filter);

  const fetchSnapshot = useCallback(async (): Promise<TrafficSnapshot> => {
    const snap = await getTrafficSnapshot(filterRef.current);
    setHistory((prev) => [...(prev.at(-1)?.ts === snap.ts ? prev.slice(0, -1) : prev), snap].slice(-HISTORY));
    return snap;
  }, []);

  const poll = usePoll(fetchSnapshot, Number(refreshMs), '', !paused);
  const data = moment === undefined ? poll.data : (history[moment] ?? poll.data);

  const { refresh } = poll;
  const choose = useCallback(
    (part: TrafficFilter) => {
      filterRef.current = { ...filterRef.current, ...part };
      setFilter(filterRef.current);
      // the router's answer for it; until then, what is here already
      refresh();
    },
    [refresh],
  );
  const clear = useCallback(() => {
    choose({ cc: undefined, asn: undefined, device: undefined, port: undefined });
  }, [choose]);

  const atEnd = moment !== undefined && moment >= history.length - 1;
  useEffect(() => {
    if (!replaying) return;
    const timer = window.setInterval(() => {
      setMoment((m) => (m === undefined ? undefined : Math.min(history.length - 1, m + 1)));
    }, REPLAY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [replaying, history.length]);
  if (replaying && atEnd) setReplaying(false);

  const pick = useCallback((index: number) => {
    setReplaying(false);
    setMoment(index);
  }, []);

  const flows = useMemo(() => (data?.flows ?? []).filter((f) => matchesFilter(f, filter)), [data, filter]);
  const probes = useMemo(
    () =>
      filter.asn !== undefined || filter.device !== undefined
        ? []
        : (data?.probes ?? []).filter(
            (p) =>
              (filter.cc === undefined || p.cc === filter.cc) &&
              (filter.port === undefined || (p.port === filter.port.port && p.proto === filter.port.proto)),
          ),
    [data, filter],
  );
  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return flows;
    return flows.filter((f) =>
      [f.device, f.srcIp, f.dstIp, f.country, f.org, f.service, String(f.port)].some((word) => word.toLowerCase().includes(q)),
    );
  }, [flows, search]);
  const filtered = Object.values(filter).some((part) => part !== undefined);
  const deviceName = data?.devices.find((d) => d.id === filter.device)?.name ?? flows[0]?.device ?? filter.device ?? '';
  const asnName = data?.asns.find((a) => a.asn === filter.asn)?.org ?? flows[0]?.org ?? `AS${filter.asn ?? ''}`;

  const maxCountry = Math.max(1, ...(data?.countries ?? []).map((c) => c.flows));
  const maxAsn = Math.max(1, ...(data?.asns ?? []).map((a) => a.flows));
  const both = view === 'split' || view === 'map-split';
  const flat = view === 'map' || view === 'map-split';
  const World = flat ? MapCanvas : GlobeCanvas;
  const stale = poll.error !== undefined && data !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Live Traffic"
        description="World flows, device streams, ports, and blocked probes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={paused ? 'secondary' : stale ? 'warning' : 'success'}>
              {data !== undefined && paused ? `Paused at ${clock(data.ts)}` : stale ? 'Reconnecting' : 'Live'}
            </Badge>
            <Segmented<RefreshKey> label="Refresh rate" value={refreshMs} options={REFRESH_OPTIONS} onChange={setRefreshMs} />
            {paused && (
              <Button
                size="sm"
                variant="outline"
                disabled={history.length < 2}
                onClick={() => {
                  if (!replaying && atEnd) setMoment(0);
                  setReplaying(!replaying);
                }}
              >
                {replaying ? <PauseIcon /> : <HistoryIcon />}
                {replaying ? 'Stop' : 'Replay'}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={history.length === 0}
              onClick={() => {
                setReplaying(false);
                setMoment(paused ? undefined : history.length - 1);
              }}
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? 'Back to live' : 'Pause'}
            </Button>
          </div>
        }
      />

      {poll.error !== undefined && data === undefined ? (
        <LoadError error={poll.error} retry={poll.refresh} />
      ) : data === undefined ? (
        <FormSkeleton />
      ) : (
        <>
          {/* Live Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Download</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-chart-2 tabular">{formatBitrate(data.wan.downMbps * 1e6)}</p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Upload</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-destructive tabular">
                {formatBitrate(data.wan.upMbps * 1e6)}
              </p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Connections</p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular">
                {formatNumber(data.totalFlows)}
                {data.truncated ? '+' : ''}
              </p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Countries</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-chart-3 tabular">{String(data.totalCountries)}</p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">CPU / Ping</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-success tabular">
                {String(data.cpu.total)}% · {data.wan.latencyMs !== null ? `${data.wan.latencyMs.toFixed(0)}ms` : '—'}
              </p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Smart Queue</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular">
                {data.sqm.enabled ? `${data.sqm.delayMs.toFixed(1)} ms · ${String(data.sqm.drops)} drops` : 'Off'}
              </p>
              <p className="text-xs text-muted-foreground">{geoBadgeLabel(data.geoSource)}</p>
            </Card>
          </div>

          {/* View switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<ViewMode> label="View mode" value={view} options={VIEW_OPTIONS} onChange={setView} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {filter.cc !== undefined && (
                <FilterChip
                  label="country"
                  text={data.countries.find((c) => c.cc === filter.cc)?.country ?? filter.cc}
                  onClear={() => {
                    choose({ cc: undefined });
                  }}
                />
              )}
              {filter.asn !== undefined && (
                <FilterChip
                  label="network"
                  text={asnName}
                  onClear={() => {
                    choose({ asn: undefined });
                  }}
                />
              )}
              {filter.device !== undefined && (
                <FilterChip
                  label="device"
                  text={deviceName}
                  onClear={() => {
                    choose({ device: undefined });
                  }}
                />
              )}
              {filter.port !== undefined && (
                <FilterChip
                  label="port"
                  text={`${filter.port.proto.toUpperCase()} ${String(filter.port.port)}`}
                  onClear={() => {
                    choose({ port: undefined });
                  }}
                />
              )}
              {filtered && !paused && <span>{formatNumber(data.matchedFlows)} connections match</span>}
              {data.offload && (
                <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs">
                  <WorkflowIcon className="size-3 text-primary" /> Software offload is on
                </span>
              )}
            </div>
          </div>

          {/* Hero Stage: the globe or the flat map, and the Flint 4 pipeline */}
          <div className={both ? 'grid gap-4 xl:grid-cols-2' : 'grid gap-4'}>
            {view !== 'pipeline' && (
              <PopOut key={flat ? 'map' : 'globe'} label={flat ? 'map' : 'globe'} className={both ? 'h-108' : 'h-135'}>
                <World
                  homeCc={data.homeCc}
                  flows={flows}
                  probes={probes}
                  selectedCc={filter.cc}
                  filtered={filtered}
                  paused={paused && !replaying}
                  onSelectCc={(cc) => {
                    choose({ cc });
                  }}
                  onClearFilters={clear}
                />
              </PopOut>
            )}
            {(both || view === 'pipeline') && (
              <PopOut label="pipeline" className={both ? 'h-108' : 'h-135'}>
                <PipelineCanvas
                  snapshot={data}
                  paused={paused && !replaying}
                  selected={filter.device}
                  onSelect={(device) => {
                    choose({ device });
                  }}
                />
              </PopOut>
            )}
          </div>

          <TimelineStrip history={history} at={moment} onPick={pick} />

          {/* Analytics Grid: Top Countries | Top ASNs | Port Treemaps */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeading title="Top countries" />
              <CardContent className="flex flex-col gap-2 pt-3">
                {data.countries.length === 0 ? (
                  data.geoSource === 'none' ? (
                    <CountryList state={data.geoFetch} />
                  ) : (
                    <p className="text-xs text-muted-foreground">No geolocated public flows yet.</p>
                  )
                ) : (
                  data.countries.slice(0, 8).map((c) => {
                    const pct = Math.max(4, Math.round((c.flows / maxCountry) * 100));
                    const active = filter.cc === c.cc;
                    return (
                      <button
                        key={c.cc}
                        type="button"
                        aria-pressed={active}
                        className={`flex cursor-pointer flex-col gap-1 rounded-md px-2 py-1 text-left transition-colors ${active ? 'bg-primary/15 ring-1 ring-primary/40' : 'hover:bg-accent/50'}`}
                        onClick={() => {
                          choose({ cc: active ? undefined : c.cc });
                        }}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium">
                            <span className="mr-1.5 font-mono text-primary">{c.cc}</span>
                            {c.country}
                          </span>
                          <span className="font-mono text-muted-foreground tabular">{activity(c)}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-chart-2" style={{ width: `${String(pct)}%` }} />
                        </div>
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeading title="Top networks & ASNs" />
              <CardContent className="flex flex-col gap-2 pt-3">
                {data.asns.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {data.geoSource === 'none'
                      ? 'The network names come with the country list, if the router has room for them.'
                      : 'No ASN data resolved yet.'}
                  </p>
                ) : (
                  data.asns.slice(0, 8).map((a) => {
                    const pct = Math.max(4, Math.round((a.flows / maxAsn) * 100));
                    const active = filter.asn === a.asn;
                    return (
                      <button
                        key={`${a.asn}-${a.org}`}
                        type="button"
                        aria-pressed={active}
                        className={`flex cursor-pointer flex-col gap-1 rounded-md px-2 py-1 text-left transition-colors ${active ? 'bg-primary/15 ring-1 ring-primary/40' : 'hover:bg-accent/50'}`}
                        onClick={() => {
                          choose({ asn: active ? undefined : a.asn });
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium">{a.org}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular">
                            {a.asn !== '' ? `AS${a.asn} · ` : ''}
                            {activity(a)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-chart-4" style={{ width: `${String(pct)}%` }} />
                        </div>
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeading title="Active ports" />
              <CardContent className="flex flex-col gap-4 pt-3">
                <PortTreemap
                  title="Top TCP ports"
                  ports={data.tcpPorts}
                  tone="tcp"
                  selectedPort={filter.port}
                  onSelectPort={(port) => {
                    choose({ port });
                  }}
                />
                <PortTreemap
                  title="Top UDP ports"
                  ports={data.udpPorts}
                  tone="udp"
                  selectedPort={filter.port}
                  onSelectPort={(port) => {
                    choose({ port });
                  }}
                />
              </CardContent>
            </Card>
          </div>

          {/* Live Flow Ticker + Blocked Probes */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="pb-0">
              <CardHeading
                title="Live streams"
                action={
                  <Input
                    aria-label="Filter live streams"
                    placeholder="Filter device, service, IP, org…"
                    className="h-8 w-56 text-xs"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                    }}
                  />
                }
              />
              <CardContent className="overflow-x-auto border-t p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Device</TableHead>
                      <TableHead>Service / Port</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Network / ASN</TableHead>
                      <TableHead className="text-right">Speed</TableHead>
                      <TableHead className="pr-5 text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {listed.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                          No matching connections.
                        </TableCell>
                      </TableRow>
                    ) : (
                      listed.slice(0, 20).map((f, idx) => (
                        <TableRow key={`${f.srcIp}-${f.dstIp}-${String(f.port)}-${String(idx)}`}>
                          <TableCell className="pl-5">
                            <button
                              type="button"
                              className="cursor-pointer font-medium hover:underline"
                              onClick={() => {
                                choose({ device: f.deviceId === filter.device ? undefined : f.deviceId });
                              }}
                            >
                              {f.device}
                            </button>
                            <span className="ml-1.5 font-mono text-xs text-muted-foreground uppercase">{f.band}</span>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            <Badge variant="outline" className="mr-1.5">
                              {f.proto.toUpperCase()} {String(f.port)}
                            </Badge>
                            {f.service}
                            {f.inbound && (
                              <span title="Started from the internet">
                                <ArrowDownLeftIcon
                                  className="ml-1 inline size-3.5 text-warning"
                                  aria-label="Started from the internet"
                                />
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            {f.cc !== '' && <span className="mr-1 font-mono text-primary">{f.cc}</span>}
                            <span className="font-mono text-muted-foreground">{f.dstIp}</span>
                          </TableCell>
                          <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                            {f.org !== '' ? f.org : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular">{speed(f)}</TableCell>
                          <TableCell className="pr-5 text-right font-mono text-xs whitespace-nowrap tabular">
                            {f.bytesDown + f.bytesUp > 0 ? formatBytes(f.bytesDown + f.bytesUp) : '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeading
                title="Blocked probes"
                action={
                  <a href={href('firewall-log')} className="text-xs link">
                    Open log
                  </a>
                }
              />
              <CardContent className="flex flex-col gap-2 pt-3">
                {probes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    None yet. They appear here and on the map while Firewall Log is on.
                  </p>
                ) : (
                  probes.slice(0, 10).map((p, i) => (
                    <div
                      key={`${p.ip}-${String(p.port)}-${String(i)}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-medium text-destructive">
                          <ShieldAlertIcon className="size-3.5 shrink-0" />
                          <span className="truncate">{p.country !== '' ? p.country : p.ip}</span>
                        </p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {p.ip} · {p.proto.toUpperCase()} {String(p.port)}
                          {p.service !== '' ? ` (${p.service})` : ''}
                        </p>
                      </div>
                      {p.cc !== '' && <Badge variant="destructive">{p.cc}</Badge>}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <p className="text-xs text-muted-foreground">
            Offline IP &amp; ASN geolocation by{' '}
            <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="link">
              DB-IP
            </a>{' '}
            (CC BY 4.0) · Coastlines from Natural Earth (public domain). MaxMind GeoLite2 overrides DB-IP when installed.
          </p>
        </>
      )}
    </div>
  );
}
