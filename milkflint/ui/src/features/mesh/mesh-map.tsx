// The routers of the network as a live picture: the main one in the middle, a solid line for a
// cable and a dotted one for the air. A light runs along each link, and the ring around an access
// point shows how well it is heard. Colours come from the theme, as in Live Traffic.
import { GlobeIcon, type LucideIcon, RouterIcon, WifiIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useOnScreen } from '@/hooks/use-on-screen';
import type { MeshMap } from './api';
import { layout, type Line, MAIN_SIZE, nodeName, SELF, SIZE, type Spot, type Strength } from './map';

const COLOR: Record<Strength, string> = {
  cable: 'var(--chart-2)',
  strong: 'var(--success)',
  ok: 'var(--warning)',
  weak: 'var(--destructive)',
  unknown: 'var(--muted-foreground)',
};
const MAIN_COLOR = 'var(--chart-3)';

const LEGEND: readonly (readonly [Strength, string])[] = [
  ['cable', 'Cable'],
  ['strong', 'Wireless, strong'],
  ['ok', 'fair'],
  ['weak', 'weak'],
];

const mix = (color: string, percent: number): string => `color-mix(in srgb, ${color} ${String(percent)}%, transparent)`;
const n1 = (n: number): string => n.toFixed(1);

/** Below this many pixels the map runs from the top down. */
const NARROW = 620;
const NET_R = 20;

/** Seconds the light takes along a link. A few steps, so that a small change does not start it again. */
function pace(mbps: number | undefined): number {
  if (mbps === undefined || mbps < 1) return 5;
  return mbps < 20 ? 3.6 : mbps < 150 ? 2.5 : 1.6;
}

/** From the edge of one router to the edge of the next; from under its name on a narrow screen. */
function curve({ from, to }: Line, narrow: boolean): string {
  const big = from.depth === 0 ? MAIN_SIZE : SIZE;
  if (narrow) {
    const y0 = from.y + big.down - 6;
    const y1 = to.y - SIZE.r - 5;
    const middle = (y0 + y1) / 2;
    return `M${n1(from.x)} ${n1(y0)}C${n1(from.x)} ${n1(middle)} ${n1(to.x)} ${n1(middle)} ${n1(to.x)} ${n1(y1)}`;
  }
  const way = Math.sign(to.x - from.x);
  const x0 = from.x + way * (big.r + 5);
  const x1 = to.x - way * (SIZE.r + 5);
  const bend = (x1 - x0) * 0.5;
  return `M${n1(x0)} ${n1(from.y)}C${n1(x0 + bend)} ${n1(from.y)} ${n1(x1 - bend)} ${n1(to.y)} ${n1(x1)} ${n1(to.y)}`;
}

/** A thin line with a light that runs along it, there and back. */
function Wire({
  d,
  color,
  dotted,
  seconds,
  still,
}: {
  d: string;
  color: string;
  dotted: boolean;
  seconds: number;
  still: boolean;
}): ReactElement {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={mix(color, dotted ? 65 : 50)} strokeWidth={1.5} strokeDasharray={dotted ? '0.1 6' : undefined} />
      {!still &&
        [0, 1].map((i) => (
          <g key={i}>
            {[
              [7, 14],
              [2.2, 95],
            ].map(([width, strength]) => (
              <path
                key={width}
                d={d}
                pathLength={100}
                stroke={mix(color, strength ?? 0)}
                strokeWidth={width}
                strokeDasharray="13 200"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  values={i === 0 ? '13;-100' : '-100;13'}
                  dur={`${String(seconds)}s`}
                  begin={`${String((-i * seconds) / 2)}s`}
                  repeatCount="indefinite"
                />
              </path>
            ))}
          </g>
        ))}
    </g>
  );
}

/** Text with a rim in the colour behind it, so that a line can pass under it. */
function Halo({
  x,
  y,
  size,
  anchor = 'middle',
  className,
  fill,
  children,
}: {
  x: number;
  y: number;
  size: number;
  anchor?: 'start' | 'middle' | undefined;
  className?: string | undefined;
  fill: string;
  children: ReactNode;
}): ReactElement {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={size}
      fill={fill}
      stroke="var(--background)"
      strokeWidth={4}
      strokeLinejoin="round"
      paintOrder="stroke"
      className={className}
    >
      {children}
    </text>
  );
}

function LinkLabel({ line, narrow, mbps }: { line: Line; narrow: boolean; mbps: number | undefined }): ReactElement {
  const { from, to, node, strength } = line;
  const big = from.depth === 0 ? MAIN_SIZE : SIZE;
  const way = Math.sign(to.x - from.x);
  const x = narrow ? to.x + 9 : (from.x + way * big.r + to.x - way * SIZE.r) / 2;
  const y = narrow ? to.y - SIZE.r - 17 : (from.y + to.y) / 2;
  const anchor = narrow ? 'start' : 'middle';
  const signal =
    strength === 'cable'
      ? undefined
      : node.link === null
        ? 'not known'
        : node.signal === null
          ? undefined
          : `${String(node.signal)} dBm`;
  return (
    <>
      {signal !== undefined && (
        <Halo x={x} y={narrow ? y : y - 9} size={11} anchor={anchor} fill={COLOR[strength]} className="font-medium tabular-nums">
          {signal}
        </Halo>
      )}
      {mbps !== undefined && mbps >= 1 && (
        <Halo
          x={x}
          y={narrow ? y + 13 : y + 18}
          size={10}
          anchor={anchor}
          fill="var(--muted-foreground)"
          className="tabular-nums"
        >
          {`${mbps.toFixed(0)} Mbit/s`}
        </Halo>
      )}
    </>
  );
}

const cut = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

/** How much of the ring is filled: -85 dBm is almost nothing, -45 and up is all of it. */
function heard(line: Line | undefined): number {
  if (line?.strength === 'cable' || line === undefined) return 1;
  const signal = line.node.signal;
  return signal === null ? 0 : Math.min(1, Math.max(0.08, (signal + 88) / 43));
}

function RouterNode({
  spot,
  main,
  name,
  about,
  label,
  color,
  ring,
  still,
  selected,
  onSelect,
}: {
  spot: Spot;
  main: boolean;
  name: string;
  about: string[];
  label: string;
  color: string;
  ring: number;
  still: boolean;
  selected: boolean;
  onSelect: () => void;
}): ReactElement {
  const { r } = main ? MAIN_SIZE : SIZE;
  const Icon: LucideIcon = main ? RouterIcon : WifiIcon;
  const icon = main ? 28 : 21;
  return (
    <g
      transform={`translate(${n1(spot.x)} ${n1(spot.y)})`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={label}
      className="group cursor-pointer outline-none"
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onSelect();
      }}
    >
      {main && !still && (
        <circle r={r} fill="none" stroke={color} strokeWidth={1}>
          <animate attributeName="r" values={`${String(r)};${String(r + 22)}`} dur="4.5s" repeatCount="indefinite" />
          <animate attributeName="opacity" values=".45;0" dur="4.5s" repeatCount="indefinite" />
        </circle>
      )}
      <circle r={r} fill="var(--background)" />
      <circle
        r={r}
        fill={mix(color, selected ? 20 : 9)}
        stroke={mix(color, 22)}
        strokeWidth={2}
        className="transition-[fill] duration-200 group-hover:[fill-opacity:.6]"
      />
      <circle
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={ring >= 1 ? undefined : `${n1(ring * 100)} 200`}
        transform="rotate(-90)"
      />
      <circle
        r={r + 6}
        fill="none"
        stroke={selected ? mix(color, 60) : 'transparent'}
        strokeWidth={1.2}
        className="group-focus-visible:stroke-ring group-focus-visible:[stroke-width:2.5]"
      />
      <Icon x={-icon / 2} y={-icon / 2} width={icon} height={icon} color={color} strokeWidth={1.6} aria-hidden />
      <Halo x={0} y={r + 21} size={main ? 14 : 13} fill="var(--foreground)" className="font-semibold">
        {cut(name, 16)}
      </Halo>
      {about.map((text, i) => (
        <Halo key={i} x={0} y={r + 36 + i * 13} size={10.5} fill="var(--muted-foreground)" className="tabular-nums">
          {text}
        </Halo>
      ))}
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
  const glow = useId();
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
  const net = at.internet;
  const online = map.online ? 'var(--chart-2)' : 'var(--destructive)';
  const uplink = `M${n1(net.x)} ${n1(net.y + NET_R + 5)}L${n1(at.main.x)} ${n1(at.main.y - MAIN_SIZE.r - 5)}`;

  const router = (spot: Spot): ReactElement => {
    const main = spot.id === at.main.id;
    const line = at.lines.find((l) => l.id === spot.id);
    const self = spot.id === SELF;
    const name = spot.node === undefined ? (map.self.name ?? 'This router') : nodeName(spot.node);
    const ip = spot.node === undefined ? map.self.ip : spot.node.ip;
    const devices = spot.node === undefined ? map.self.devices : spot.node.devices;
    const count = devices === null ? undefined : devices === 1 ? '1 device' : `${String(devices)} devices`;
    return (
      <RouterNode
        key={spot.id}
        spot={spot}
        main={main}
        name={name}
        about={[self && !main ? 'this router' : ip === name ? undefined : ip, count].filter(
          (t): t is string => typeof t === 'string',
        )}
        label={`${main ? 'Main router' : 'Access point'}: ${name}${count === undefined ? '' : `, ${count}`}`}
        color={main ? MAIN_COLOR : COLOR[line?.strength ?? 'unknown']}
        ring={main ? 1 : heard(line)}
        still={still}
        selected={selected === spot.id}
        onSelect={() => {
          onSelect(selected === spot.id ? undefined : spot.id);
        }}
      />
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div ref={box} className="overflow-hidden rounded-xl border bg-background">
        <svg
          ref={svg}
          viewBox={`0 0 ${String(at.width)} ${String(at.height)}`}
          className="mx-auto block h-auto w-full max-w-5xl select-none"
          role="group"
          aria-label="Map of the routers in your network"
        >
          <defs>
            <radialGradient id={glow}>
              <stop offset="0" stopColor={MAIN_COLOR} stopOpacity=".13" />
              <stop offset="1" stopColor={MAIN_COLOR} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx={at.main.x} cy={at.main.y} r={210} fill={`url(#${glow})`} />

          <Wire d={uplink} color={online} dotted={!map.online} seconds={2.8} still={still || !map.online} />
          <g transform={`translate(${n1(net.x)} ${n1(net.y)})`}>
            <circle r={NET_R} fill={mix(online, 9)} stroke={mix(online, 70)} strokeWidth={1.5} />
            <GlobeIcon x={-10} y={-10} width={20} height={20} color={online} strokeWidth={1.5} aria-hidden />
            <text x={NET_R + 11} y={-1} fontSize={12.5} fill="var(--foreground)" className="font-medium">
              Internet
            </text>
            <text x={NET_R + 11} y={13} fontSize={10.5} fill={map.online ? 'var(--muted-foreground)' : 'var(--destructive)'}>
              {map.online ? 'Connected' : 'No connection'}
            </text>
          </g>

          {at.lines.map((line) => (
            <g key={`${line.id}/${String(narrow)}`} data-link={line.id} data-strength={line.strength}>
              <Wire
                d={curve(line, narrow)}
                color={COLOR[line.strength]}
                dotted={line.strength !== 'cable'}
                seconds={pace(traffic.get(line.node.id))}
                still={still}
              />
            </g>
          ))}
          {[at.main, ...at.spots].map(router)}
          {at.lines.map((line) => (
            <LinkLabel key={line.id} line={line} narrow={narrow} mbps={traffic.get(line.node.id)} />
          ))}
        </svg>
      </div>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEGEND.map(([strength, text]) => (
          <li key={strength} className="flex items-center gap-1.5">
            <span
              className={strength === 'cable' ? 'w-5 border-t-2' : 'w-5 border-t-2 border-dotted'}
              style={{ borderColor: COLOR[strength] }}
              aria-hidden
            />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
