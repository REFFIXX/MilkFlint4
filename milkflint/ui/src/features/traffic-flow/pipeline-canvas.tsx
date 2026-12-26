import { type MouseEvent, type ReactElement, useCallback, useEffect, useRef } from 'react';
import { useOnScreen } from '@/hooks/use-on-screen';
import { formatBitrate, formatBytes } from '@/lib/format';
import type { TrafficSnapshot } from './api';
import { FRAME_MS, paintLayer } from './layer';
import { readTrafficPalette, type TrafficPalette, withAlpha } from './palette';

interface PipelineCanvasProps {
  snapshot: TrafficSnapshot;
  paused: boolean;
  /** the device that the page shows only */
  selected: string | undefined;
  onSelect: (device: string | undefined) => void;
}

function bandStyle(band: string, p: TrafficPalette): { label: string; color: string } {
  switch (band) {
    case '6g':
      return { label: '6 GHz', color: p.dns };
    case '5g':
      return { label: '5 GHz', color: p.web };
    case '2g':
      return { label: '2.4 GHz', color: p.quic };
    default:
      return { label: 'Ethernet', color: p.success };
  }
}

/** Icons "globe" and "router" of the icon set (Lucide), for a canvas. */
const GLOBE_PATHS = ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'M12 2a14.5 14.5 0 0 0 0 20a14.5 14.5 0 0 0 0-20', 'M2 12h20'];
const ROUTER_PATHS = [
  'M4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z',
  'M6.01 18H6',
  'M10.01 18H10',
  'M15 10v4',
  'M17.84 7.17a4 4 0 0 0-5.66 0',
  'M20.66 4.34a8 8 0 0 0-11.31 0',
];

function bezier(
  x0: number,
  y0: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x1: number,
  y1: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * x0 + 3 * uu * t * cx1 + 3 * u * tt * cx2 + ttt * x1,
    y: uuu * y0 + 3 * uu * t * cy1 + 3 * u * tt * cy2 + ttt * y1,
  };
}

export function PipelineCanvas({ snapshot, paused, selected, onSelect }: PipelineCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snapRef = useRef(snapshot);
  const pausedRef = useRef(paused);
  const visibleRef = useRef(true);
  const selectedRef = useRef(selected);
  /** Where each device's card is, to find the one that is clicked. */
  const cardsRef = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([]);
  const cardAt = (e: MouseEvent<HTMLCanvasElement>): string | undefined => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return cardsRef.current.find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h)?.id;
  };

  const wakeRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    snapRef.current = snapshot;
    wakeRef.current?.();
  }, [snapshot]);

  useEffect(() => {
    pausedRef.current = paused;
    wakeRef.current?.();
  }, [paused]);

  useEffect(() => {
    selectedRef.current = selected;
    wakeRef.current?.();
  }, [selected]);

  useOnScreen(
    canvasRef,
    useCallback((visible: boolean) => {
      visibleRef.current = visible;
      if (visible) wakeRef.current?.();
    }, []),
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const screen = canvas.getContext('2d');
    const layer = document.createElement('canvas');
    const ctx = layer.getContext('2d');
    if (screen === null || ctx === null) return;
    /** What moves, drawn over the picture on every frame. */
    let movers: ((t: number) => void)[] = [];
    let painted: unknown[] = [];
    const GLOBE = GLOBE_PATHS.map((d) => new Path2D(d));
    const ROUTER = ROUTER_PATHS.map((d) => new Path2D(d));
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    let paletteFrame = 0;
    let pal = readTrafficPalette();

    /** A light that runs along a line: a wide soft stroke under a thin bright one, as on the map of the Mesh page. */
    const comet = (at: (p: number) => { x: number; y: number }, head: number, color: string, wide = 1): void => {
      const tail = head - 0.16;
      if (tail >= 1 || head <= 0) return;
      const from = Math.max(0, tail);
      const to = Math.min(1, head);
      screen.lineCap = 'round';
      screen.beginPath();
      for (let i = 0; i <= 8; i++) {
        const pt = at(from + ((to - from) * i) / 8);
        if (i === 0) screen.moveTo(pt.x, pt.y);
        else screen.lineTo(pt.x, pt.y);
      }
      screen.strokeStyle = withAlpha(color, 14);
      screen.lineWidth = 7 * wide;
      screen.stroke();
      screen.strokeStyle = withAlpha(color, 95);
      screen.lineWidth = 2.1 * wide;
      screen.stroke();
    };

    /** Lights along a line, the next one when the last is through. */
    const flow = (
      at: (p: number) => { x: number; y: number },
      color: string,
      seconds: number,
      start: number,
      count = 1,
    ): void => {
      if (reduceMotion) return;
      movers.push((t) => {
        for (let i = 0; i < count; i++) comet(at, ((((t / seconds + start + i / count) % 1) + 1) % 1) * 1.16, color);
      });
    };

    /** A round node with a thin ring. "share" of the ring is drawn bright. */
    const ring = (x: number, y: number, radius: number, color: string, share = 1): void => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = pal.bg;
      ctx.fill();
      ctx.fillStyle = withAlpha(color, 9);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = withAlpha(color, 22);
      ctx.stroke();
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, share));
      ctx.stroke();
    };

    /** Text with a rim in the colour behind it, so that a line can pass under it. */
    const write = (
      text: string,
      x: number,
      y: number,
      size: number,
      color: string,
      weight = 400,
      align: CanvasTextAlign = 'center',
    ): void => {
      ctx.font = `${String(weight)} ${String(size)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = align;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = pal.bg;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    /** An icon of the icon set, drawn from its 24 by 24 paths. */
    const icon = (paths: readonly Path2D[], x: number, y: number, size: number, color: string): void => {
      ctx.save();
      ctx.translate(x - size / 2, y - size / 2);
      ctx.scale(size / 24, size / 24);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const path of paths) ctx.stroke(path);
      ctx.restore();
    };

    /** Paint everything that stands still, and note what moves. */
    const paint = (s: TrafficSnapshot, w: number, h: number): void => {
      movers = [];

      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);

      const midY = h * 0.47;
      const compact = w < 700;
      const inetX = w * (compact ? 0.09 : 0.1);
      const inetR = compact ? 20 : 25;
      const routerX = w * (compact ? 0.34 : 0.35);
      const routerR = compact ? 30 : 38;
      const bandX = w * (compact ? 0.57 : 0.59);
      const bandR = compact ? 21 : 26;
      const devX = w * (compact ? 0.72 : 0.75);
      const devW = Math.max(78, w - devX - (compact ? 10 : 22));

      const glow = ctx.createRadialGradient(routerX, midY, 0, routerX, midY, Math.min(w, h) * 0.55);
      glow.addColorStop(0, withAlpha(pal.quic, 13));
      glow.addColorStop(1, withAlpha(pal.quic, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const bandOrder = ['6g', '5g', '2g', 'lan'];
      const bandOf = (d: (typeof s.devices)[number]): string =>
        d.band === '6g' || d.band === '5g' || d.band === '2g' ? d.band : 'lan';
      const bandDevices = new Map<string, number>();
      for (const d of s.devices) bandDevices.set(bandOf(d), (bandDevices.get(bandOf(d)) ?? 0) + 1);
      const activeBands = bandOrder.filter((b) => bandDevices.has(b));
      const bandsToDraw = activeBands.length > 0 ? activeBands : ['5g', 'lan'];
      // the busiest, in the order of the bands: so their lines do not cross
      const shownDevices = s.devices.slice(0, 7).sort((a, b) => bandOrder.indexOf(bandOf(a)) - bandOrder.indexOf(bandOf(b)));

      // 1. Internet and router: download above, upload below
      const share = (mbps: number, limit: number, normal: number): number =>
        Math.min(1, mbps / (s.sqm.enabled && limit > 0 ? limit : normal));
      const uplink = (side: -1 | 1, color: string, ratio: number, back: boolean): void => {
        const x0 = inetX + inetR + 6;
        const x1 = routerX - routerR - 6;
        const bend = (compact ? 9 : 13) * side;
        const at = (p: number): { x: number; y: number } => {
          const q = back ? 1 - p : p;
          return bezier(
            x0,
            midY + bend * 0.35,
            x0 + (x1 - x0) * 0.3,
            midY + bend * 1.4,
            x0 + (x1 - x0) * 0.7,
            midY + bend * 1.4,
            x1,
            midY + bend * 0.35,
            q,
          );
        };
        ctx.strokeStyle = withAlpha(color, 45);
        ctx.lineWidth = 1.5 + ratio * 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, midY + bend * 0.35);
        ctx.bezierCurveTo(
          x0 + (x1 - x0) * 0.3,
          midY + bend * 1.4,
          x0 + (x1 - x0) * 0.7,
          midY + bend * 1.4,
          x1,
          midY + bend * 0.35,
        );
        ctx.stroke();
        flow(at, color, 3 - ratio * 1.7, side * 0.25, ratio > 0.3 ? 2 : 1);
      };
      uplink(-1, pal.web, share(s.wan.downMbps, s.sqm.downMbps, 1000), false);
      uplink(1, pal.probe, share(s.wan.upMbps, s.sqm.upMbps, 500), true);
      const streamX = (inetX + inetR + routerX - routerR) / 2;
      const mbps = (n: number): string => (compact ? `${n.toFixed(0)}M` : `${n.toFixed(n < 100 ? 1 : 0)} Mbit/s`);
      write(`↓ ${mbps(s.wan.downMbps)}`, streamX, midY - (compact ? 22 : 28), compact ? 10.5 : 12.5, pal.web, 600);
      write(`↑ ${mbps(s.wan.upMbps)}`, streamX, midY + (compact ? 30 : 38), compact ? 10.5 : 12.5, pal.probe, 600);

      // 2. Router to its bands
      const bandPositions = new Map<string, number>();
      const bandGap = Math.min(94, (h - 70) / bandsToDraw.length);
      const bandTop = midY - ((bandsToDraw.length - 1) * bandGap) / 2;
      const line = (x0: number, y0: number, x1: number, y1: number, color: string): ((p: number) => { x: number; y: number }) => {
        const cx = (x0 + x1) / 2;
        ctx.strokeStyle = withAlpha(color, 38);
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(cx, y0, cx, y1, x1, y1);
        ctx.stroke();
        return (p) => bezier(x0, y0, cx, y0, cx, y1, x1, y1, p);
      };
      bandsToDraw.forEach((b, i) => {
        const y = bandTop + i * bandGap;
        bandPositions.set(b, y);
        const { color } = bandStyle(b, pal);
        flow(line(routerX + routerR + 6, midY, bandX - bandR - 6, y, color), color, 3.4, i * 0.23);
      });

      // 3. Bands to devices
      const gap = shownDevices.length > 0 ? Math.min(54, (h - 34) / shownDevices.length) : 54;
      const top = midY - ((shownDevices.length - 1) * gap) / 2;
      const most = Math.max(1, ...shownDevices.map((d) => d.downBps + d.upBps));
      cardsRef.current = [];
      shownDevices.forEach((d, i) => {
        const y = top + i * gap;
        const band = bandOf(d);
        const { color } = bandStyle(band, pal);
        const rate = d.downBps + d.upBps;
        const picked = d.id === selectedRef.current;
        const at = line(bandX + bandR + 6, bandPositions.get(band) ?? midY, devX - 9, y, color);
        // a device that does nothing has a quiet line
        if (rate >= 1000) flow(at, color, 4.4 - 2.2 * Math.sqrt(rate / most), i * 0.17);

        cardsRef.current.push({ id: d.id, x: devX - 12, y: y - gap / 2, w: devW + 16, h: gap });
        if (picked) {
          ctx.fillStyle = withAlpha(color, 12);
          ctx.beginPath();
          ctx.roundRect(devX - 12, y - gap / 2 + 3, devW + 18, gap - 6, 9);
          ctx.fill();
        }
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(devX - 3, y, 3, 0, Math.PI * 2);
        ctx.fill();

        const letters = Math.max(7, Math.floor((devW - 12) / 8));
        write(d.name.length > letters ? `${d.name.slice(0, letters - 1)}…` : d.name, devX + 9, y - 2, 12.5, pal.fg, 600, 'left');
        const total = d.rxBytes + d.txBytes;
        write(
          rate >= 1000
            ? formatBitrate(rate)
            : `${String(d.flows)} conn. · ${total > 0 ? formatBytes(total) : d.topService.toUpperCase()}`,
          devX + 9,
          y + 12,
          10.5,
          pal.muted,
          400,
          'left',
        );
        // its part of the traffic, next to the busiest device
        const track = devW - 10;
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = withAlpha(pal.fg, 6);
        ctx.beginPath();
        ctx.moveTo(devX + 10, y + 19);
        ctx.lineTo(devX + 10 + track, y + 19);
        ctx.stroke();
        if (rate >= 1000) {
          ctx.strokeStyle = withAlpha(color, 75);
          ctx.beginPath();
          ctx.moveTo(devX + 10, y + 19);
          ctx.lineTo(devX + 10 + Math.max(1, (track * rate) / most), y + 19);
          ctx.stroke();
        }
      });
      if (shownDevices.length === 0) write('No connections yet', devX + devW / 2, midY + 4, 12, pal.muted);

      // 4. The nodes, over the ends of the lines
      ring(inetX, midY, inetR, pal.web);
      icon(GLOBE, inetX, midY, inetR, pal.web);
      write('Internet', inetX, midY + inetR + 20, 13, pal.fg, 600);
      write(
        s.wan.latencyMs !== null ? `${s.wan.latencyMs.toFixed(1)} ms` : 'connected',
        inetX,
        midY + inetR + 35,
        10.5,
        pal.muted,
      );

      // the ring of the router is how busy its processor is
      const cores = s.cpu.cores.slice(0, 4);
      const busy = Math.min(100, Math.max(0, s.cpu.total));
      ring(routerX, midY, routerR, busy > 85 ? pal.probe : busy > 65 ? pal.warning : pal.quic, Math.max(0.02, busy / 100));
      icon(ROUTER, routerX, midY, routerR * 0.84, pal.quic);
      write('Flint 4', routerX, midY + routerR + 21, 14, pal.fg, 600);
      const facts = [`${String(s.totalFlows)} connections`, `CPU ${String(Math.round(busy))}%`];
      if (compact)
        facts.forEach((f, i) => {
          write(f, routerX, midY + routerR + 36 + i * 13, 10.5, pal.muted);
        });
      else write(facts.join(' · '), routerX, midY + routerR + 37, 10.5, pal.muted);
      if (!compact && cores.length > 1) {
        // a short bar for each core
        cores.forEach((pct, i) => {
          const x = routerX + (i - (cores.length - 1) / 2) * 26 - 9;
          const y = midY + routerR + 50;
          ctx.lineCap = 'round';
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = withAlpha(pal.fg, 9);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 18, y);
          ctx.stroke();
          ctx.strokeStyle = pct > 75 ? pal.probe : pct > 45 ? pal.warning : pal.success;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.max(0.5, (18 * Math.min(100, pct)) / 100), y);
          ctx.stroke();
        });
      }
      write(
        s.sqm.enabled
          ? compact
            ? `CAKE ${s.sqm.delayMs.toFixed(1)} ms`
            : `CAKE ${s.sqm.delayMs.toFixed(1)} ms · ${String(s.sqm.drops)} drops`
          : s.offload
            ? 'Offload on'
            : 'Smart Queue off',
        routerX,
        midY + routerR + (compact ? 62 : 68),
        10.5,
        s.sqm.enabled ? pal.web : pal.muted,
      );
      if (!reduceMotion)
        movers.push((t) => {
          const p = (t / 4.5) % 1;
          screen.strokeStyle = withAlpha(pal.quic, (1 - p) * 40);
          screen.lineWidth = 1;
          screen.beginPath();
          screen.arc(routerX, midY, routerR + 2 + p * 20, 0, Math.PI * 2);
          screen.stroke();
        });

      for (const b of bandsToDraw) {
        const y = bandPositions.get(b) ?? midY;
        const { color, label } = bandStyle(b, pal);
        const count = bandDevices.get(b) ?? 0;
        ring(bandX, y, bandR, color);
        ctx.textAlign = 'center';
        ctx.font = `600 ${String((compact ? 9 : 10.5) - (label.length > 7 ? 1.2 : 0))}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = pal.fg;
        ctx.fillText(label, bandX, y + 3.6);
        write(count === 1 ? '1 device' : `${String(count)} devices`, bandX, y + bandR + 15, 10, pal.muted);
      }
    };

    const render = (now: number): void => {
      if (now - last < FRAME_MS && now > last) {
        raf = window.requestAnimationFrame(render);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!pausedRef.current && !reduceMotion) t += dt;
      if (paletteFrame++ % 30 === 0) {
        const read = readTrafficPalette();
        if (JSON.stringify(read) !== JSON.stringify(pal)) pal = read;
      }
      const dpr = Math.min(2, window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(320, Math.round(rect.height));
      const look = [snapRef.current, selectedRef.current, pal, w, h, dpr];
      if (look.some((part, i) => part !== painted[i])) {
        painted = look;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        paintLayer(layer, w, h, dpr, () => {
          paint(snapRef.current, w, h);
        });
      }
      screen.setTransform(dpr, 0, 0, dpr, 0, 0);
      screen.drawImage(layer, 0, 0, w, h);
      for (const move of movers) move(t);

      if (!pausedRef.current && !reduceMotion && visibleRef.current) {
        raf = window.requestAnimationFrame(render);
      } else {
        raf = 0;
      }
    };

    const wake = (): void => {
      if (raf === 0 && visibleRef.current) {
        last = performance.now();
        raf = window.requestAnimationFrame(render);
      }
    };
    wakeRef.current = wake;
    const ro = new ResizeObserver(wake);
    ro.observe(canvas);

    raf = window.requestAnimationFrame(render);
    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(raf);
      raf = 0;
      wakeRef.current = undefined;
    };
  }, []);

  return (
    <div className="relative h-full min-h-85 w-full overflow-hidden rounded-xl border bg-background">
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        onMouseMove={(e) => {
          e.currentTarget.style.cursor = cardAt(e) === undefined ? '' : 'pointer';
        }}
        onClick={(e) => {
          const id = cardAt(e);
          if (id !== undefined) onSelect(id === selected ? undefined : id);
        }}
        aria-label="Live device traffic pipeline from internet through Flint 4 to devices"
      />
    </div>
  );
}
