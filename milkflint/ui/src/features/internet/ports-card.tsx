// The Flint 4 ports on the Internet page: role, the speed the board is
// built for, and the link that is up now. SFP+ stays a LAN port.
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Card, CardContent } from '@/components/ui/card';
import { useLoad } from '@/hooks/use-load';
import { getBuiltinPorts, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { cn } from '@/lib/utils';
import { FLINT4_PORTS, portList, portsOf, speedText } from '../dashboard/ports';

export function InternetPorts({
  devices,
  interfaces,
}: {
  devices: Readonly<Record<string, NetworkDevice>> | undefined;
  interfaces: readonly NetworkInterface[] | undefined;
}): ReactElement {
  const builtin = useLoad(() => getBuiltinPorts().catch(() => [...FLINT4_PORTS]));
  const board = builtin.data !== undefined && builtin.data.length > 0 ? builtin.data : FLINT4_PORTS;
  const wan = interfaces?.find((i) => i.interface === 'wan');
  const ports = portsOf(portList(board, devices ?? {}, wan), devices ?? {}, interfaces ?? [], () => undefined);
  return (
    <Card>
      <CardHeading
        title="Ports"
        description="The 10G copper port is the internet port. SFP+ is a 10G LAN port in the bridge, not a second WAN. LAN 2–5 are 2.5G. LAN 6–9 are 1G. There is no LAN 1."
      />
      <CardContent>
        {devices === undefined ? (
          <p className="text-sm text-muted-foreground">Reading the ports…</p>
        ) : (
          <ul className="flex flex-col divide-y border-y">
            {ports.map((p) => {
              const wedged = p.wan && p.link && p.mbit === undefined;
              return (
                <li key={p.device} className="grid gap-1 py-3 sm:grid-cols-[8rem_6rem_1fr_1fr] sm:items-baseline sm:gap-3">
                  <span className="font-medium">{p.label}</span>
                  <span className="text-sm text-muted-foreground">{p.wan ? 'Internet' : 'LAN'}</span>
                  <span className="text-sm tabular">
                    {p.maxMbit === undefined ? 'Speed not rated' : `Up to ${speedText(p.maxMbit)}`}
                  </span>
                  <span className={cn('text-sm tabular', wedged && 'text-foreground')}>
                    {!p.link
                      ? 'No link'
                      : p.mbit === undefined
                        ? 'Link, no speed'
                        : `${speedText(p.mbit)}${p.half ? ', half duplex' : ''}`}
                    {wedged ? '. No speed from the WAN port. A hard wedge of the 10G WAN chip still needs a power cycle.' : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
