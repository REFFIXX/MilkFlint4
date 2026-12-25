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

function bandStyle(band: string, p: TrafficPalette): { label: string; color: string; glow: string } {
  switch (band) {
    case '6g':
      return { label: '6 GHz', color: p.dns, glow: withAlpha(p.dns, 38) };
    case '5g':
      return { label: '5 GHz', color: p.web, glow: withAlpha(p.web, 38) };
    case '2g':
      return { label: '2.4 GHz', color: p.quic, glow: withAlpha(p.quic, 38) };
    default:
      return { label: 'Ethernet', color: p.success, glow: withAlpha(p.success, 38) };
  }
}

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
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    let paletteFrame = 0;
    let pal = readTrafficPalette();

    const drawRoundRect = (x: number, y: number, w: number, h: number, rad: number): void => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rad);
    };

    /** A dot with a soft edge. (A canvas shadow does this too, but it is the slowest thing to draw.) */
    const glowDot = (x: number, y: number, radius: number, color: string): void => {
      screen.fillStyle = withAlpha(color, 30);
      screen.beginPath();
      screen.arc(x, y, radius * 2, 0, Math.PI * 2);
      screen.fill();
      screen.fillStyle = color;
      screen.beginPath();
      screen.arc(x, y, radius, 0, Math.PI * 2);
      screen.fill();
    };

    /** Paint everything that stands still, and note what moves. */
    const paint = (s: TrafficSnapshot, w: number, h: number): void => {
      movers = [];

      // Theme-matched blueprint grid backdrop
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = withAlpha(pal.fg, 4);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx < w; gx += 36) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = 0; gy < h; gy += 36) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();

      const midY = h * 0.5;
      const compact = w < 700;
      const inetX = compact ? w * 0.1 : w * 0.11;
      const inetR = compact ? 28 : 40;
      const routerX = compact ? w * 0.38 : w * 0.36;
      const rw = compact ? 92 : 128;
      const rh = compact ? 104 : 116;
      const bandX = compact ? w * 0.61 : w * 0.6;
      const bandR = compact ? 24 : 30;
      const devX = compact ? w * 0.72 : w * 0.74;
      const devW = Math.max(82, Math.min(w - devX - 8, w * 0.25));

      const bandOrder = ['6g', '5g', '2g', 'lan'];
      const bandDevices = new Map<string, typeof s.devices>();
      for (const d of s.devices) {
        const key = d.band === '6g' || d.band === '5g' || d.band === '2g' ? d.band : 'lan';
        const list = bandDevices.get(key) ?? [];
        list.push(d);
        bandDevices.set(key, list);
      }
      const activeBands = bandOrder.filter((b) => (bandDevices.get(b)?.length ?? 0) > 0);
      const bandsToDraw = activeBands.length > 0 ? activeBands : ['5g', 'lan'];
      const shownDevices = s.devices.slice(0, 7);

      // 1. Internet -> Router dual stream tubes
      const dlRatio =
        s.sqm.enabled && s.sqm.downMbps > 0 ? Math.min(1, s.wan.downMbps / s.sqm.downMbps) : Math.min(1, s.wan.downMbps / 1000);
      const ulRatio =
        s.sqm.enabled && s.sqm.upMbps > 0 ? Math.min(1, s.wan.upMbps / s.sqm.upMbps) : Math.min(1, s.wan.upMbps / 500);

      const drawTube = (yOff: number, color: string, ratio: number, reverse: boolean): void => {
        const y0 = midY + yOff;
        const x0 = inetX + inetR + 2;
        const x1 = routerX - rw / 2 - 2;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = withAlpha(pal.fg, 8);
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y0);
        ctx.stroke();

        ctx.strokeStyle = withAlpha(color, 36);
        ctx.lineWidth = Math.max(3, 3 + ratio * 7);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y0);
        ctx.stroke();

        if (!reduceMotion) {
          const count = 4 + Math.round(ratio * 5);
          const speed = 0.25 + ratio * 0.65;
          movers.push((t) => {
            for (let i = 0; i < count; i++) {
              const p = (((t * speed + i / count) % 1) + 1) % 1;
              const frac = reverse ? 1 - p : p;
              const px = x0 + (x1 - x0) * frac;
              glowDot(px, y0, 3 + ratio * 1.5, color);
            }
          });
        }
        ctx.restore();
      };

      drawTube(-24, pal.web, dlRatio, false);
      drawTube(24, pal.probe, ulRatio, true);

      // Stream labels above/below tubes
      const tubeMidX = (inetX + inetR + routerX - rw / 2) / 2;
      ctx.textAlign = 'center';
      ctx.font = compact ? '600 10px ui-sans-serif, system-ui, sans-serif' : '600 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = pal.web;
      ctx.fillText(compact ? `↓ ${s.wan.downMbps.toFixed(0)}M` : `↓ ${s.wan.downMbps.toFixed(1)} Mbps`, tubeMidX, midY - 38);
      ctx.fillStyle = pal.probe;
      ctx.fillText(compact ? `↑ ${s.wan.upMbps.toFixed(0)}M` : `↑ ${s.wan.upMbps.toFixed(1)} Mbps`, tubeMidX, midY + 48);

      // 2. Band node positions
      const bandPositions = new Map<string, { x: number; y: number }>();
      bandsToDraw.forEach((b, idx) => {
        const spacing = Math.min(82, (h - 90) / Math.max(1, bandsToDraw.length));
        const startY = midY - ((bandsToDraw.length - 1) * spacing) / 2;
        const by = startY + idx * spacing;
        bandPositions.set(b, { x: bandX, y: by });

        const meta = bandStyle(b, pal);
        const rx0 = routerX + rw / 2;
        const ry0 = midY;
        const cx1 = rx0 + (bandX - bandR - rx0) * 0.5;
        ctx.strokeStyle = meta.glow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx0, ry0);
        ctx.bezierCurveTo(cx1, ry0, cx1, by, bandX - bandR, by);
        ctx.stroke();

        if (!reduceMotion) {
          movers.push((t) => {
            for (let i = 0; i < 3; i++) {
              const p = (t * 0.35 + i / 3 + idx * 0.2) % 1;
              const pt = bezier(rx0, ry0, cx1, ry0, cx1, by, bandX - bandR, by, p);
              glowDot(pt.x, pt.y, 2.5, meta.color);
            }
          });
        }
      });

      // 3. Band -> Device curves + device cards
      const devSpacing = shownDevices.length > 0 ? Math.min(54, (h - 46) / shownDevices.length) : 54;
      const devStartY = midY - ((shownDevices.length - 1) * devSpacing) / 2;
      cardsRef.current = [];
      shownDevices.forEach((d, idx) => {
        const dy = devStartY + idx * devSpacing;
        const bKey = d.band === '6g' || d.band === '5g' || d.band === '2g' ? d.band : 'lan';
        const bp = bandPositions.get(bKey) ?? { x: bandX, y: midY };
        const meta = bandStyle(bKey, pal);
        const sx = bp.x + bandR;
        const sy = bp.y;
        const mx = (sx + devX) / 2;

        ctx.strokeStyle = meta.glow;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(mx, sy, mx, dy, devX, dy);
        ctx.stroke();

        if (!reduceMotion) {
          movers.push((t) => {
            const p = (t * (0.28 + (idx % 3) * 0.08) + idx * 0.17) % 1;
            const pt = bezier(sx, sy, mx, sy, mx, dy, devX, dy, p);
            screen.fillStyle = meta.color;
            screen.beginPath();
            screen.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
            screen.fill();
          });
        }

        const cardH = Math.min(44, devSpacing - 8);
        ctx.fillStyle = withAlpha(pal.card, 94);
        cardsRef.current.push({ id: d.id, x: devX, y: dy - cardH / 2, w: devW, h: cardH });
        ctx.strokeStyle = d.id === selectedRef.current ? pal.primary : pal.border;
        ctx.lineWidth = 1;
        drawRoundRect(devX, dy - cardH / 2, devW, cardH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.save();
        drawRoundRect(devX + 2, dy - cardH / 2 + 2, Math.max(1, devW - 4), Math.max(1, cardH - 4), 8);
        ctx.clip();

        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(devX + 12, dy - 6, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = pal.fg;
        const maxChars = Math.max(8, Math.floor((devW - 28) / 7));
        const label = d.name.length > maxChars ? `${d.name.slice(0, maxChars - 1)}…` : d.name;
        ctx.fillText(label, devX + 22, dy - 2);

        ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = pal.muted;
        const rate = d.downBps + d.upBps;
        const total = d.rxBytes + d.txBytes;
        const info =
          rate >= 1000
            ? formatBitrate(rate)
            : `${String(d.flows)} conn. · ${total > 0 ? formatBytes(total) : d.topService.toUpperCase()}`;
        ctx.fillText(info, devX + 22, dy + 12);
        ctx.restore();
      });

      // 4. Internet Globe Node
      const ig = ctx.createRadialGradient(inetX - inetR * 0.25, midY - inetR * 0.3, 4, inetX, midY, inetR + 2);
      ig.addColorStop(0, pal.web);
      ig.addColorStop(0.6, withAlpha(pal.web, 35));
      ig.addColorStop(1, pal.bg);
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(inetX, midY, inetR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = withAlpha(pal.web, 55);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.strokeStyle = withAlpha(pal.fg, 22);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(inetX, midY, inetR * 0.45, inetR, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(inetX, midY, inetR, inetR * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = pal.fg;
      ctx.fillText('Internet', inetX, midY + inetR + 18);
      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = pal.success;
      ctx.fillText(s.wan.latencyMs !== null ? `${s.wan.latencyMs.toFixed(1)} ms` : 'WAN active', inetX, midY + inetR + 34);

      // 5. Center Flint 4 Router Core Hub
      ctx.save();
      ctx.fillStyle = pal.card;
      ctx.strokeStyle = withAlpha(pal.quic, 58);
      ctx.lineWidth = 1.8;
      drawRoundRect(routerX - rw / 2, midY - rh / 2, rw, rh, 18);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const activeLit = Math.min(20, Math.max(2, Math.round(s.totalFlows / 6)));
      const ledGap = compact ? 13 : 15;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 5; col++) {
          const i = row * 5 + col;
          const lx = routerX - ledGap * 2 + col * ledGap;
          const ly = midY - 17 + row * 11;
          const dot = (on: CanvasRenderingContext2D, color: string): void => {
            on.fillStyle = color;
            on.beginPath();
            on.arc(lx, ly, 2.3, 0, Math.PI * 2);
            on.fill();
          };
          dot(ctx, i < activeLit ? pal.quic : withAlpha(pal.fg, 10));
          if (i < activeLit && !reduceMotion)
            movers.push((t) => {
              if (Math.sin(t * 4 + i * 1.7) > -0.2) dot(screen, pal.web);
            });
        }
      }

      ctx.textAlign = 'center';
      ctx.font = compact ? '700 10px ui-sans-serif, system-ui, sans-serif' : '700 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = pal.quic;
      ctx.fillText(compact ? 'FLINT 4' : 'FLINT 4 · MT7988A', routerX, midY - 33);
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = pal.fg;
      ctx.fillText(`${String(s.totalFlows)} flows`, routerX, midY + 40);

      // CPU core badges
      const cores = s.cpu.cores.length > 0 ? s.cpu.cores.slice(0, 4) : [s.cpu.total];
      const cxOff = rw / 2 + (compact ? 4 : 18);
      const cyOff = rh / 2 + 22;
      const corePos: readonly (readonly [number, number])[] = [
        [routerX - cxOff, midY - cyOff],
        [routerX + cxOff, midY - cyOff],
        [routerX - cxOff, midY + cyOff],
        [routerX + cxOff, midY + cyOff],
      ];
      cores.forEach((pct, i) => {
        const pos = corePos[i];
        if (pos === undefined) return;
        ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = pct > 75 ? pal.probe : pct > 45 ? pal.warning : pal.success;
        ctx.fillText(`${String(pct)}%`, pos[0], pos[1]);
        ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = pal.muted;
        ctx.fillText(`Core ${String(i + 1)}`, pos[0], pos[1] + 13);
      });

      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = s.sqm.enabled ? pal.web : pal.muted;
      ctx.fillText(
        s.sqm.enabled
          ? `CAKE ${s.sqm.delayMs.toFixed(1)} ms · ${String(s.sqm.drops)} drops`
          : s.offload
            ? 'SQM off · offload on'
            : 'SQM off',
        routerX,
        midY + 114,
      );

      // 6. Radio / Ethernet Hub Circles
      bandsToDraw.forEach((b) => {
        const bp = bandPositions.get(b);
        if (bp === undefined) return;
        const meta = bandStyle(b, pal);
        const count = bandDevices.get(b)?.length ?? 0;

        ctx.fillStyle = pal.card;
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, bandR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = compact ? '700 9px ui-sans-serif, system-ui, sans-serif' : '700 10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = pal.fg;
        ctx.fillText(meta.label, bp.x, bp.y + 3);
        ctx.font = '9px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = pal.muted;
        ctx.fillText(`${String(count)} dev`, bp.x, bp.y + bandR + 12);
      });

      if (shownDevices.length === 0) {
        ctx.textAlign = 'center';
        ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = pal.muted;
        ctx.fillText('No connections yet', devX + devW / 2, midY);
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
