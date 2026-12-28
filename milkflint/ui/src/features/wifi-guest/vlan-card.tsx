// The VLAN of a guest or IoT network: for an access point or a switch that
// takes several networks over one cable. VLANs & Ports writes it.
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { href } from '@/lib/router';
import { useLoad } from '@/hooks/use-load';
import { loadVlans } from '../vlans/api';
import type { GuestId } from './guest';

export function VlanCard({ id }: { id: GuestId }): ReactElement | null {
  const { data } = useLoad(loadVlans);
  const net = data?.networks.find((n) => n.id === id);
  if (data === undefined || net === undefined) return null;
  const names = (devices: readonly string[]): string =>
    devices.map((d) => data.ports.find((p) => p.device === d)?.label ?? d).join(', ');
  const lines = [
    net.taggedPorts.length > 0 ? `Tagged on ${names(net.taggedPorts)}.` : undefined,
    net.untaggedPorts.length > 0 ? `Whole port: ${names(net.untaggedPorts)}.` : undefined,
  ].filter((l) => l !== undefined);
  return (
    <Card>
      <CardHeading
        title={net.vid === null ? 'No VLAN ID' : `VLAN ID ${String(net.vid)}`}
        description="Send this network to another access point or switch, over the same cable as your main network."
        status={lines.length > 0 ? lines.join(' ') : 'On no cable: only the Wi-Fi of this router has it.'}
      />
      <CardContent className="pt-3">
        <Button variant="outline" size="sm" asChild>
          <a href={href('vlans', id)}>{net.vid === null ? 'Set VLAN ID and ports' : 'Change VLAN ID and ports'}</a>
        </Button>
      </CardContent>
    </Card>
  );
}
