// The routers of the network as a live picture: the main one in the middle, a solid line for a
// cable, waves for the air. Colours come from the theme, as in Live Traffic.
import { type ReactElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useOnScreen } from '@/hooks/use-on-screen';
import { cn } from '@/lib/utils';
import type { MeshMap } from './api';
import { layout, type Line, MAIN_SIZE, nodeName, SELF, SIZE, type Spot, type Strength } from './map';

const COLOR: Record<Strength, string> = {
  cable: 'var(--chart-2)',
  strong: 'var(--success)',
  ok: 'var(--warning)',
  weak: 'var(--destructive)',
  unknown: 'var(--muted-foreground)',
};

const LEGEND: readonly (readonly [Strength, string])[] = [
  ['cable', 'Cable'],
  ['strong', 'Wireless, strong'],
  ['ok', 'Wireless, fair'],
  ['weak', 'Wireless, weak'],
];

const mix = (color: string, percent: number): string => `color-mix(in srgb, ${color} ${String(percent)}%, transparent)`;

/** Below this many pixels the map runs from the top down. */
const NARROW = 620;

/** Seconds a dot takes along a link. A few steps, so that a small change does not start it again. */
function pace(mbps: number | undefined): number {
  if (mbps === undefined || mbps < 1) return 4;
  return mbps < 20 ? 2.8 : mbps < 150 ? 1.9 : 1.2;
}

function curve(a: { x: number; y: number }, b: { x: number; y: number }, narrow: boolean): string {
  const p = (n: number): string => n.toFixed(1);
  if (narrow) {
    const y = (a.y + b.y) / 2;
    return `M${p(a.x)} ${p(a.y)}C${p(a.x)} ${p(y)} ${p(b.x)} ${p(y)} ${p(b.x)} ${p(b.y)}`;
  }
  const bend = (b.x - a.x) * 0.45;
  return `M${p(a.x)} ${p(a.y)}C${p(a.x + bend)} ${p(a.y)} ${p(b.x - bend)} ${p(b.y)} ${p(b.x)} ${p(b.y)}`;
}

/** What stands on a link: how well it is heard, and what goes through it now. */
function linkText(line: Line, mbps: number | undefined): string[] {
  if (line.strength === 'cable') return ['Cable'];
  if (line.node.link === null) return ['Not known'];
  return [
    line.node.signal === null ? 'Wireless' : `${String(line.node.signal)} dBm`,
    ...(mbps !== undefined && mbps >= 1 ? [`${mbps.toFixed(0)} Mbit/s`] : []),
  ];
}

function Link({
  line,
  narrow,
  mbps,
  still,
}: {
  line: Line;
  narrow: boolean;
  mbps: number | undefined;
  still: boolean;
}): ReactElement {
  const d = curve(line.from, line.to, narrow);
  const color = COLOR[line.strength];
  const air = line.strength !== 'cable';
  const seconds = pace(mbps);
  return (
    <g data-link={line.id} data-strength={line.strength}>
      <path d={d} fill="none" stroke={mix('var(--foreground)', 7)} strokeWidth={air ? 7 : 11} strokeLinecap="round" />
      <path
        d={d}
        fill="none"
        stroke={mix(color, air ? 60 : 45)}
        strokeWidth={air ? 1.6 : 5}
        strokeLinecap="round"
        strokeDasharray={air ? '2 7' : undefined}
      />
      {!still &&
        [0, 1, 2].map((i) => (
          <g key={i}>
            {air && (
              // three arcs, as a radio wave is drawn, that ride along the link
              <g fill="none" stroke={color} strokeLinecap="round" opacity="0">
                <path d="M-7 -5A7 7 0 0 1 -7 5" strokeWidth="1.8" />
                <path d="M-1 -9A12 12 0 0 1 -1 9" strokeWidth="1.8" opacity=".75" />
                <path d="M5 -13A17 17 0 0 1 5 13" strokeWidth="1.8" opacity=".45" />
                <animateMotion
                  path={d}
                  dur={`${String(seconds * 1.6)}s`}
                  begin={`${String((-i * seconds * 1.6) / 3)}s`}
                  repeatCount="indefinite"
                  rotate="auto"
                />
                <animate
                  attributeName="opacity"
                  values="0;0;.9;.9;0;0"
                  keyTimes="0;.16;.3;.68;.82;1"
                  dur={`${String(seconds * 1.6)}s`}
                  begin={`${String((-i * seconds * 1.6) / 3)}s`}
                  repeatCount="indefinite"
                />
              </g>
            )}
            {(['0;1', '1;0'] as const).map((way) => (
              <g key={way}>
                <circle r={air ? 5 : 7} fill={mix(color, 28)} />
                <circle r={air ? 2.4 : 3.4} fill={color} />
                <animateMotion
                  path={d}
                  dur={`${String(seconds)}s`}
                  begin={`${String((-(i + (way === '0;1' ? 0 : 0.5)) * seconds) / 3)}s`}
                  repeatCount="indefinite"
                  keyPoints={way}
                  keyTimes="0;1"
                  calcMode="linear"
                />
              </g>
            ))}
          </g>
        ))}
    </g>
  );
}

function LinkLabel({ line, narrow, mbps }: { line: Line; narrow: boolean; mbps: number | undefined }): ReactElement {
  const rows = linkText(line, mbps);
  const width = Math.max(...rows.map((r) => r.length)) * 6.4 + 18;
  const height = 8 + rows.length * 13;
  const { from, to } = line;
  const big = from.depth === 0 ? MAIN_SIZE : SIZE;
  // in the middle of what can be seen of the link
  const way = Math.sign(to.x - from.x);
  const x = narrow ? to.x : (from.x + (way * big.w) / 2 + to.x - (way * SIZE.w) / 2) / 2;
  const y = narrow ? to.y - SIZE.h / 2 - 25 : (from.y + to.y) / 2;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        rx={Math.min(11, height / 2)}
        fill="var(--card)"
        stroke={mix(COLOR[line.strength], 60)}
      />
      {rows.map((row, i) => (
        <text
          key={i}
          textAnchor="middle"
          y={(i - (rows.length - 1) / 2) * 13 + 3.7}
          fontSize={10.5}
          className="font-mono"
          fill={i === 0 ? 'var(--foreground)' : 'var(--muted-foreground)'}
        >
          {row}
        </text>
      ))}
    </g>
  );
}

const cut = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

interface Router {
  spot: Spot;
  title: string;
  name: string;
  ip: string | null;
  devices: number | null;
  color: string;
  self: boolean;
}

function RouterCard({
  router,
  main,
  still,
  selected,
  onSelect,
}: {
  router: Router;
  main: boolean;
  still: boolean;
  selected: boolean;
  onSelect: () => void;
}): ReactElement {
  const { spot, color, devices } = router;
  const { w, h } = main ? MAIN_SIZE : SIZE;
  const dots = Math.min(main ? 12 : 9, devices ?? 0);
  return (
    <g
      transform={`translate(${spot.x.toFixed(1)} ${spot.y.toFixed(1)})`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${router.title}: ${router.name}${devices === null ? '' : `, ${String(devices)} on its Wi-Fi`}`}
      className="group cursor-pointer outline-none"
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onSelect();
      }}
    >
      {/* a halo that breathes */}
      <rect x={-w / 2 - 7} y={-h / 2 - 7} width={w + 14} height={h + 14} rx={24} fill={mix(color, 12)}>
        {!still && <animate attributeName="opacity" values=".35;1;.35" dur={main ? '3.2s' : '4s'} repeatCount="indefinite" />}
      </rect>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={18}
        fill="var(--card)"
        stroke={selected ? 'var(--primary)' : mix(color, 60)}
        strokeWidth={selected ? 2.6 : 1.8}
        className="group-focus-visible:stroke-ring group-focus-visible:[stroke-width:3]"
      />
      <text y={-h / 2 + 19} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={color} className="uppercase">
        {router.title}
      </text>
      {main ? (
        [0, 1, 2].map((row) =>
          [0, 1, 2, 3, 4, 5, 6].map((col) => {
            const i = row * 7 + col;
            return (
              <circle key={i} cx={-39 + col * 13} cy={-29 + row * 11} r={2.3} fill={i % 4 === 1 ? 'var(--chart-2)' : color}>
                {!still && (
                  <animate
                    attributeName="opacity"
                    values="1;.18;1"
                    dur={`${String(1.4 + (i % 5) * 0.37)}s`}
                    begin={`${String(-(i * 0.29))}s`}
                    repeatCount="indefinite"
                  />
                )}
              </circle>
            );
          }),
        )
      ) : (
        <g fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" transform="translate(0 -14)">
          <circle r={2.4} cy={2} fill={color} stroke="none" />
          {[7, 12.5, 18].map((r, i) => (
            <path
              key={r}
              d={`M${String(-r * 0.72)} ${String(2 - r * 0.72)}A${String(r)} ${String(r)} 0 0 1 ${String(r * 0.72)} ${String(2 - r * 0.72)}`}
            >
              {!still && (
                <animate
                  attributeName="opacity"
                  values=".2;1;.2"
                  dur="1.8s"
                  begin={`${String(i * 0.25 - 1.8)}s`}
                  repeatCount="indefinite"
                />
              )}
            </path>
          ))}
        </g>
      )}
      <text y={h / 2 - 42} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--foreground)">
        {cut(router.name, main ? 19 : 16)}
      </text>
      <text y={h / 2 - 28} textAnchor="middle" fontSize={10} className="font-mono" fill="var(--muted-foreground)">
        {router.self && !main ? 'this router' : (router.ip ?? ' ')}
      </text>
      {/* one dot for each device on its Wi-Fi */}
      {devices !== null && (
        <g transform={`translate(${String(-(dots * 8 + String(devices).length * 7) / 2)} ${String(h / 2 - 13)})`}>
          {Array.from({ length: dots }, (_, i) => (
            <circle key={i} cx={i * 8 + 3} r={2.5} fill="var(--chart-3)">
              {!still && (
                <animate
                  attributeName="cy"
                  values="0;-2.6;0"
                  dur="1.6s"
                  begin={`${String(i * 0.16 - 1.6)}s`}
                  repeatCount="indefinite"
                />
              )}
            </circle>
          ))}
          <text x={dots * 8 + 3} y={3.6} fontSize={10.5} fontWeight={600} fill="var(--muted-foreground)">
            {devices}
          </text>
        </g>
      )}
    </g>
  );
}

export function MeshMapView({
  map,
  traffic,
  selected,
  onSelect,
}: {
  map: MeshMap;
  traffic: ReadonlyMap<string, number>;
  selected: string | undefined;
  onSelect: (id: string | undefined) => void;
}): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const grid = useId();
  const [narrow, setNarrow] = useState(false);
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    const ro = new ResizeObserver(() => {
      setNarrow(element.clientWidth < NARROW);
    });
    ro.observe(element);
    return () => {
      ro.disconnect();
    };
  }, []);
  useOnScreen(
    box,
    useCallback((visible: boolean) => {
      if (visible) svg.current?.unpauseAnimations();
      else svg.current?.pauseAnimations();
    }, []),
  );

  const at = useMemo(() => layout(map, narrow), [map, narrow]);
  const router = (spot: Spot): Router => {
    const line = at.lines.find((l) => l.id === spot.id);
    const main = spot.id === at.main.id;
    const node = spot.node;
    return {
      spot,
      title: main ? 'Main router' : 'Access point',
      name: node === undefined ? (map.self.name ?? 'This router') : nodeName(node),
      ip: node === undefined ? map.self.ip : node.ip,
      devices: node === undefined ? map.self.devices : node.devices,
      color: main ? 'var(--chart-3)' : COLOR[line?.strength ?? 'unknown'],
      self: spot.id === SELF,
    };
  };
  const net = at.internet;
  const uplink = `M${String(net.x)} ${String(net.y)}L${String(at.main.x)} ${String(at.main.y)}`;

  return (
    <div className="flex flex-col gap-3">
      <div ref={box} className="overflow-hidden rounded-xl border bg-background">
        <svg
          ref={svg}
          viewBox={`0 0 ${String(at.width)} ${String(at.height)}`}
          className="block h-auto w-full select-none"
          role="group"
          aria-label="Map of the routers in your network"
        >
          <defs>
            <pattern id={grid} width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M36 0H0V36" fill="none" stroke={mix('var(--foreground)', 4)} />
            </pattern>
          </defs>
          <rect width={at.width} height={at.height} fill={`url(#${grid})`} />

          {/* the way to the internet, in the two colours of Live Traffic */}
          <path d={uplink} stroke={mix('var(--foreground)', 7)} strokeWidth={14} />
          <path
            d={uplink}
            stroke={mix(map.online ? 'var(--chart-2)' : 'var(--destructive)', 40)}
            strokeWidth={4}
            strokeDasharray={map.online ? undefined : '4 9'}
          />
          {map.online &&
            !still &&
            [0, 1, 2, 3].map((i) => (
              <g key={i}>
                <circle r={7} fill={mix(i % 2 === 0 ? 'var(--chart-2)' : 'var(--chart-3)', 28)} />
                <circle r={3.4} fill={i % 2 === 0 ? 'var(--chart-2)' : 'var(--chart-3)'} />
                <animateMotion
                  path={uplink}
                  dur="2.6s"
                  begin={`${String(-i * 0.65)}s`}
                  repeatCount="indefinite"
                  keyPoints={i % 2 === 0 ? '0;1' : '1;0'}
                  keyTimes="0;1"
                  calcMode="linear"
                />
              </g>
            ))}
          <g transform={`translate(${String(net.x)} ${String(net.y)})`}>
            <circle r={36} fill="var(--background)" />
            <circle r={36} fill={mix('var(--chart-2)', 22)} stroke={mix('var(--chart-2)', 70)} strokeWidth={1.6} />
            <ellipse rx={36} ry={13} fill="none" stroke={mix('var(--foreground)', 24)} />
            <ellipse rx={16} ry={36} fill="none" stroke={mix('var(--foreground)', 24)}>
              {!still && <animate attributeName="rx" values="36;0;36" dur="9s" repeatCount="indefinite" />}
            </ellipse>
            <text textAnchor="start" x={48} y={0} fontSize={12} fontWeight={600} fill="var(--foreground)">
              Internet
            </text>
            <text textAnchor="start" x={48} y={15} fontSize={10.5} fill={map.online ? 'var(--success)' : 'var(--destructive)'}>
              {map.online ? 'connected' : 'no connection'}
            </text>
          </g>

          {at.lines.map((line) => (
            <Link
              key={`${line.id}/${String(narrow)}`}
              line={line}
              narrow={narrow}
              mbps={traffic.get(line.node.id)}
              still={still}
            />
          ))}
          {at.lines.map((line) => (
            <LinkLabel key={line.id} line={line} narrow={narrow} mbps={traffic.get(line.node.id)} />
          ))}
          {[at.main, ...at.spots].map((spot) => (
            <RouterCard
              key={spot.id}
              router={router(spot)}
              main={spot.id === at.main.id}
              still={still}
              selected={selected === spot.id}
              onSelect={() => {
                onSelect(selected === spot.id ? undefined : spot.id);
              }}
            />
          ))}
        </svg>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEGEND.map(([strength, text]) => (
          <li key={strength} className="flex items-center gap-1.5">
            <span
              className={cn('w-5 border-t-2', strength !== 'cable' && 'border-dashed')}
              style={{ borderColor: COLOR[strength] }}
              aria-hidden
            />
            {text}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full" style={{ background: 'var(--chart-3)' }} aria-hidden />
          Device on its Wi-Fi
        </li>
      </ul>
    </div>
  );
}
