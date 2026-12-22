import type { ReactElement } from 'react';
import { cn } from '@/lib/utils';
import type { TrafficPort } from './api';

export interface PortSelection {
  proto: string;
  port: number;
}

interface PortTreemapProps {
  title: string;
  ports: readonly TrafficPort[];
  tone: 'tcp' | 'udp';
  selectedPort: PortSelection | undefined;
  onSelectPort: (sel: PortSelection | undefined) => void;
}

export function PortTreemap({ title, ports, tone, selectedPort, onSelectPort }: PortTreemapProps): ReactElement {
  const top = ports.slice(0, 8);
  const total = top.reduce((acc, p) => acc + Math.max(1, p.flows), 0);
  const accent =
    tone === 'tcp'
      ? 'border-chart-2/30 bg-chart-2/10 hover:bg-chart-2/20 text-chart-2'
      : 'border-chart-3/30 bg-chart-3/10 hover:bg-chart-3/20 text-chart-3';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs font-medium tracking-wider text-muted-foreground uppercase">
        <span>{title}</span>
        <span className="font-mono tabular">{String(top.length)} active</span>
      </div>
      {top.length === 0 ? (
        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
          No active {tone.toUpperCase()} ports
        </div>
      ) : (
        <div className="flex min-h-28 flex-wrap gap-1.5">
          {top.map((p) => {
            const share = Math.max(14, Math.round((Math.max(1, p.flows) / Math.max(1, total)) * 100));
            const active = selectedPort?.port === p.port && selectedPort.proto === p.proto;
            return (
              <button
                key={`${p.proto}:${String(p.port)}`}
                type="button"
                style={{ flexGrow: share, flexBasis: `${String(Math.min(58, Math.max(22, share)))}%` }}
                className={cn(
                  'flex min-h-13 cursor-pointer flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition-all',
                  accent,
                  active && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
                )}
                onClick={() => {
                  onSelectPort(active ? undefined : { proto: p.proto, port: p.port });
                }}
              >
                <span className="font-mono text-base leading-none font-bold tabular">{String(p.port)}</span>
                <span className="mt-1 flex items-center justify-between gap-1 text-xs text-foreground/80">
                  <span className="truncate">{p.service !== '' ? p.service : p.proto.toUpperCase()}</span>
                  <span className="font-mono tabular">{String(p.flows)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
