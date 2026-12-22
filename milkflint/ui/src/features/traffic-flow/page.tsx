// Live Traffic observatory: 3D spinning world globe + Flint 4 live device
// pipeline + Radware-style telemetry (Top Countries, ASNs, TCP/UDP port
// treemaps, live stream ticker, blocked probes, and scrolling timeline).
import { GlobeIcon, LayersIcon, PauseIcon, PlayIcon, ShieldAlertIcon, WorkflowIcon } from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useRef, useState } from 'react';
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
import { formatBytes } from '@/lib/format';
import { href } from '@/lib/router';
import { getTrafficSnapshot, type TrafficSnapshot } from './api';
import { GlobeCanvas } from './globe-canvas';
import { PipelineCanvas } from './pipeline-canvas';
import { PortTreemap } from './port-treemap';

type ViewMode = 'split' | 'globe' | 'pipeline';
type RefreshKey = '1500' | '3000' | '5000';

interface TimelinePoint {
  ts: number;
  web: number;
  quic: number;
  other: number;
  probes: number;
}

const VIEW_OPTIONS: readonly { value: ViewMode; label: string; title: string }[] = [
  { value: 'split', label: 'Globe + Flow', title: 'Show the 3D globe and Flint 4 pipeline side by side' },
  { value: 'globe', label: '3D Globe', title: 'Focus on the spinning 3D world map' },
  { value: 'pipeline', label: 'Pipeline', title: 'Focus on the Internet → Flint 4 → Devices pipeline' },
];

const REFRESH_OPTIONS: readonly { value: RefreshKey; label: string; title: string }[] = [
  { value: '1500', label: '1.5s', title: 'Fast live refresh' },
  { value: '3000', label: '3s', title: 'Balanced refresh' },
  { value: '5000', label: '5s', title: 'Gentle refresh' },
];

function TimelineStrip({ points }: { points: readonly TimelinePoint[] }): ReactElement {
  const maxVal = Math.max(4, ...points.map((p) => p.web + p.quic + p.other + p.probes));
  const w = 600;
  const h = 58;
  const step = points.length > 1 ? w / (points.length - 1) : w;

  const linePath = (pick: (p: TimelinePoint) => number): string => {
    if (points.length === 0) return '';
    return points
      .map((p, i) => {
        const x = i * step;
        const y = h - 4 - (pick(p) / maxVal) * (h - 10);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <Card className="overflow-hidden border bg-background py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-xs">
        <span className="font-semibold tracking-wider text-muted-foreground uppercase">Live activity timeline</span>
        <div className="flex flex-wrap gap-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-chart-2" /> HTTPS/TCP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-chart-3" /> QUIC/Gaming
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-chart-4" /> DNS/VPN/Other
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-destructive" /> Probes
          </span>
        </div>
      </div>
      <div className="px-4">
        {points.length < 2 ? (
          <div className="flex h-14 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
            Collecting live samples — the chart fills in after the second tick…
          </div>
        ) : (
          <svg viewBox={`0 0 ${String(w)} ${String(h)}`} className="h-14 w-full" preserveAspectRatio="none" aria-hidden="true">
            <line x1={0} y1={h * 0.5} x2={w} y2={h * 0.5} stroke="var(--chart-grid)" strokeDasharray="3 4" />
            <path d={linePath((p) => p.web)} fill="none" stroke="var(--chart-2)" strokeWidth={1.8} />
            <path d={linePath((p) => p.quic)} fill="none" stroke="var(--chart-3)" strokeWidth={1.6} />
            <path d={linePath((p) => p.other)} fill="none" stroke="var(--chart-4)" strokeWidth={1.4} />
            <path d={linePath((p) => p.probes * 2)} fill="none" stroke="var(--destructive)" strokeWidth={1.5} />
          </svg>
        )}
      </div>
    </Card>
  );
}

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
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<ViewMode>('split');
  const [refreshMs, setRefreshMs] = useState<RefreshKey>('3000');
  const [selectedCc, setSelectedCc] = useState<string>();
  const [selectedPort, setSelectedPort] = useState<number>();
  const [search, setSearch] = useState('');
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const lastTsRef = useRef<number>(0);

  const fetchSnapshot = useCallback(async (): Promise<TrafficSnapshot> => {
    const snap = await getTrafficSnapshot();
    if (!paused && snap.ts !== lastTsRef.current) {
      lastTsRef.current = snap.ts;
      const pt: TimelinePoint = {
        ts: snap.ts,
        web: snap.categories.web,
        quic: snap.categories.quic + snap.categories.gaming,
        other: snap.categories.dns + snap.categories.vpn + snap.categories.other,
        probes: snap.probes.length,
      };
      setTimeline((prev) => [...prev.slice(-39), pt]);
    }
    return snap;
  }, [paused]);

  const poll = usePoll(fetchSnapshot, paused ? 60_000 : Number(refreshMs), paused ? 'paused' : refreshMs);
  const data = poll.data;

  const filteredFlows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.flows ?? []).filter((f) => {
      if (selectedCc !== undefined && f.cc !== selectedCc) return false;
      if (selectedPort !== undefined && f.port !== selectedPort) return false;
      if (q === '') return true;
      return (
        f.device.toLowerCase().includes(q) ||
        f.dstIp.toLowerCase().includes(q) ||
        f.country.toLowerCase().includes(q) ||
        f.org.toLowerCase().includes(q) ||
        f.service.toLowerCase().includes(q) ||
        String(f.port).includes(q)
      );
    });
  }, [data, selectedCc, selectedPort, search]);

  const maxCountry = Math.max(1, ...(data?.countries ?? []).map((c) => c.flows));
  const maxAsn = Math.max(1, ...(data?.asns ?? []).map((a) => a.flows));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Live Traffic"
        description="Real-time 3D world map, Flint 4 device pipeline, active ports, organizations, and blocked inbound probes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={paused ? 'secondary' : 'success'} className="gap-1.5">
              <span className={`size-2 rounded-full ${paused ? 'bg-muted-foreground' : 'animate-pulse bg-success'}`} />
              {paused ? 'Paused' : 'Live'}
            </Badge>
            <Segmented<RefreshKey> label="Refresh rate" value={refreshMs} options={REFRESH_OPTIONS} onChange={setRefreshMs} />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPaused((p) => !p);
              }}
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? 'Resume' : 'Pause'}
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
              <p className="mt-0.5 font-mono text-xl font-bold text-chart-2 tabular">{data.wan.downMbps.toFixed(1)} Mbps</p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Upload</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-destructive tabular">{data.wan.upMbps.toFixed(1)} Mbps</p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Active flows</p>
              <p className="mt-0.5 font-mono text-xl font-bold tabular">{String(data.totalFlows)}</p>
            </Card>
            <Card className="px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Countries</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-chart-3 tabular">{String(data.countries.length)}</p>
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
              {selectedCc !== undefined && (
                <Badge variant="outline" className="gap-1">
                  <GlobeIcon className="size-3" /> {selectedCc}
                  <button
                    type="button"
                    className="ml-1 cursor-pointer hover:text-foreground"
                    onClick={() => {
                      setSelectedCc(undefined);
                    }}
                  >
                    ×
                  </button>
                </Badge>
              )}
              {selectedPort !== undefined && (
                <Badge variant="outline" className="gap-1">
                  <LayersIcon className="size-3" /> Port {String(selectedPort)}
                  <button
                    type="button"
                    className="ml-1 cursor-pointer hover:text-foreground"
                    onClick={() => {
                      setSelectedPort(undefined);
                    }}
                  >
                    ×
                  </button>
                </Badge>
              )}
              {data.offload && (
                <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs">
                  <WorkflowIcon className="size-3 text-primary" /> SW offload active · WAN rates live
                </span>
              )}
            </div>
          </div>

          {/* Hero Stage: 3D Globe + Live Flint 4 Pipeline */}
          <div className={view === 'split' ? 'grid gap-4 xl:grid-cols-2' : 'grid gap-4'}>
            {(view === 'split' || view === 'globe') && (
              <div className={view === 'globe' ? 'h-135' : 'h-108'}>
                <GlobeCanvas
                  homeCc={data.homeCc}
                  flows={data.flows}
                  probes={data.probes}
                  selectedCc={selectedCc}
                  selectedPort={selectedPort}
                  paused={paused}
                  onSelectCc={setSelectedCc}
                />
              </div>
            )}
            {(view === 'split' || view === 'pipeline') && (
              <div className={view === 'pipeline' ? 'h-135' : 'h-108'}>
                <PipelineCanvas snapshot={data} paused={paused} />
              </div>
            )}
          </div>

          {/* Scrolling Timeline Strip */}
          <TimelineStrip points={timeline} />

          {/* Analytics Grid: Top Countries | Top ASNs | Port Treemaps */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeading title="Top countries" description="Click a country to spotlight its arcs on the globe." />
              <CardContent className="flex flex-col gap-2 pt-3">
                {data.countries.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {data.geoSource === 'none'
                      ? 'GeoIP database unavailable on this router. Add a free MaxMind key in Firewall Log to enable world arcs.'
                      : 'No geolocated public flows yet.'}
                  </p>
                ) : (
                  data.countries.slice(0, 8).map((c) => {
                    const pct = Math.max(4, Math.round((c.flows / maxCountry) * 100));
                    const active = selectedCc === c.cc;
                    return (
                      <button
                        key={c.cc}
                        type="button"
                        className={`flex cursor-pointer flex-col gap-1 rounded-md px-2 py-1 text-left transition-colors ${active ? 'bg-primary/15 ring-1 ring-primary/40' : 'hover:bg-accent/50'}`}
                        onClick={() => {
                          setSelectedCc(active ? undefined : c.cc);
                        }}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium">
                            <span className="mr-1.5 font-mono text-primary">{c.cc}</span>
                            {c.country}
                          </span>
                          <span className="font-mono text-muted-foreground tabular">{String(c.flows)}</span>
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
              <CardHeading title="Top networks & ASNs" description="Cloud providers, CDNs, and services your devices talk to." />
              <CardContent className="flex flex-col gap-2 pt-3">
                {data.asns.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {data.geoSource === 'none'
                      ? 'ASN labels require the bundled DB-IP Lite ASN database or a MaxMind key.'
                      : 'No ASN data resolved yet.'}
                  </p>
                ) : (
                  data.asns.slice(0, 8).map((a) => {
                    const pct = Math.max(4, Math.round((a.flows / maxAsn) * 100));
                    return (
                      <div key={`${a.asn}-${a.org}`} className="flex flex-col gap-1 px-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium">{a.org}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular">
                            {a.asn !== '' ? `AS${a.asn} · ` : ''}
                            {String(a.flows)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-chart-4" style={{ width: `${String(pct)}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeading title="Active ports" description="Click any port tile to isolate matching flows." />
              <CardContent className="flex flex-col gap-4 pt-3">
                <PortTreemap
                  title="Top TCP ports"
                  ports={data.tcpPorts}
                  tone="tcp"
                  selectedPort={selectedPort}
                  onSelectPort={setSelectedPort}
                />
                <PortTreemap
                  title="Top UDP ports"
                  ports={data.udpPorts}
                  tone="udp"
                  selectedPort={selectedPort}
                  onSelectPort={setSelectedPort}
                />
              </CardContent>
            </Card>
          </div>

          {/* Live Flow Ticker + Blocked Probes */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="pb-0">
              <CardHeading
                title="Live streams"
                description="Active outbound connections from your devices to the internet."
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
                      <TableHead className="pr-5 text-right">Volume</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredFlows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                          No matching active flows.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredFlows.slice(0, 20).map((f, idx) => (
                        <TableRow key={`${f.srcIp}-${f.dstIp}-${String(f.port)}-${String(idx)}`}>
                          <TableCell className="pl-5">
                            <span className="font-medium">{f.device}</span>
                            <span className="ml-1.5 font-mono text-xs text-muted-foreground uppercase">{f.band}</span>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            <Badge variant="outline" className="mr-1.5">
                              {f.proto.toUpperCase()} {String(f.port)}
                            </Badge>
                            {f.service}
                          </TableCell>
                          <TableCell className="text-xs">
                            {f.cc !== '' && <span className="mr-1 font-mono text-primary">{f.cc}</span>}
                            <span className="font-mono text-muted-foreground">{f.dstIp}</span>
                          </TableCell>
                          <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                            {f.org !== '' ? f.org : '—'}
                          </TableCell>
                          <TableCell className="pr-5 text-right font-mono text-xs tabular">
                            {f.bytesDown + f.bytesUp > 0
                              ? formatBytes(f.bytesDown + f.bytesUp)
                              : f.state !== ''
                                ? f.state
                                : 'active'}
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
                description="Recent dropped inbound probes from Firewall Log."
                action={
                  <a href={href('firewall-log')} className="text-xs link">
                    Open log
                  </a>
                }
              />
              <CardContent className="flex flex-col gap-2 pt-3">
                {data.probes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No blocked probes recorded yet. Turn on verdict logging in Firewall Log to watch inbound scans hit the globe.
                  </p>
                ) : (
                  data.probes.slice(0, 10).map((p, i) => (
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
            (CC BY 4.0) · Coastlines from Natural Earth (public domain). User MaxMind GeoLite2 databases in{' '}
            <code className="font-mono">/usr/share/GeoIP/</code> automatically take priority when configured.
          </p>
        </>
      )}
    </div>
  );
}
