// The Flint 4 ports on the Internet page: role, the speed the board is
// built for, the link that is up now, and which port is the internet port.
import { InfoIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLoad } from '@/hooks/use-load';
import { getBuiltinPorts, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { cn } from '@/lib/utils';
import { BOARD_RATED, boardPort, chipText, FLINT4_PORTS, portList, portsOf, speedText } from '../dashboard/ports';

export function InternetPorts({
  devices,
  interfaces,
  busy,
  sqmOn,
  onUsePort,
}: {
  devices: Readonly<Record<string, NetworkDevice>> | undefined;
  interfaces: readonly NetworkInterface[] | undefined;
  busy: boolean;
  sqmOn: boolean;
  onUsePort: (device: string) => Promise<boolean>;
}): ReactElement {
  const builtin = useLoad(() => getBuiltinPorts().catch(() => [...FLINT4_PORTS]));
  const board = builtin.data !== undefined && builtin.data.length > 0 ? builtin.data : FLINT4_PORTS;
  const wan = interfaces?.find((i) => i.interface === 'wan');
  const ports = portsOf(portList(board, devices ?? {}, wan), devices ?? {}, interfaces ?? [], () => undefined).sort(
    (a, b) => (boardPort(a.device)?.casePort ?? 100) - (boardPort(b.device)?.casePort ?? 100),
  );
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const label = ports.find((port) => port.device === chosen)?.label ?? 'This port';

  return (
    <Card>
      <CardHeading
        title="Ports"
        description="Ports follow the numbers on the case, 01 to 10. Any of them can be the internet port. Port 02, WAN/LAN 1, starts as the internet port."
      />
      <CardContent className="flex flex-col gap-4">
        <Note tone="info" icon={<InfoIcon />} title="Two switches, and the 10G port on its own">
          Port 02 is the 10G copper port. The case calls it WAN/LAN 1. Linux calls that same port wan, so it never shows up as
          lan1. It is not on a switch. It has its own PHY.
          <span className="mt-2 block">
            The Motorcomm YT9224 switch carries port 01 (SFP+, 10G) and ports 03–06 (WAN/LAN 2 through LAN 5, 2.5G). LuCI’s switch
            page draws this chip. The CPU row at 10 Gbit/s full duplex is that chip’s uplink, not a port on the case. An image
            that labels those rows LAN 1, LAN 2, LAN 3, LAN 4, and SECONDWAN is naming these same ports: the four 2.5G ports and
            the SFP+.
          </span>
          <span className="mt-2 block">
            The switch inside the MT7988 carries ports 07–10 (LAN 6–9, 1G). Those show up as their own devices.
          </span>
        </Note>
        {devices === undefined ? (
          <p className="text-sm text-muted-foreground">Reading the ports…</p>
        ) : (
          <ul className="flex flex-col divide-y border-y">
            <li className="hidden py-2 text-xs text-muted-foreground sm:grid sm:grid-cols-[3rem_minmax(0,1.4fr)_6rem_9rem_minmax(0,1fr)_auto] sm:gap-3">
              <span>Port</span>
              <span>Name</span>
              <span>Role</span>
              <span>Rated</span>
              <span>Link</span>
              <span />
            </li>
            {ports.map((p) => {
              const face = boardPort(p.device);
              const wedged = p.device === 'wan' && p.link && p.mbit === undefined;
              const known = BOARD_RATED[p.device] !== undefined;
              return (
                <li
                  key={p.device}
                  className="grid gap-2 py-3 sm:grid-cols-[3rem_minmax(0,1.4fr)_6rem_9rem_minmax(0,1fr)_auto] sm:items-center sm:gap-3"
                >
                  <span className="font-medium tabular">{face === undefined ? '–' : String(face.casePort).padStart(2, '0')}</span>
                  <span>
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.device}
                      {face === undefined ? '' : ` · ${chipText(face.chip)}`}
                    </span>
                  </span>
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
                    {wedged ? '. A hard wedge of this 10G copper port still needs a power cycle.' : ''}
                  </span>
                  {p.wan || !known ? (
                    <span />
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || saving}
                      onClick={() => {
                        setError(undefined);
                        setChosen(p.device);
                      }}
                    >
                      Use as internet
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <Dialog
        open={chosen !== undefined}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setChosen(undefined);
            setError(undefined);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label} becomes the internet port</DialogTitle>
            <DialogDescription>
              Linux calls this port {chosen ?? label}. The port that is the internet port now joins the LAN bridge. A provider
              VLAN stays on the new port. If this browser is using {label}, move the cable first or this page drops.
              {sqmOn ? ' Smart Queue moves with the internet port.' : ''} A hard wedge of the 10G copper port still needs a power
              cycle, whichever role that port has.
            </DialogDescription>
          </DialogHeader>
          {error !== undefined && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                setChosen(undefined);
                setError(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={saving || chosen === undefined}
              onClick={() => {
                if (chosen === undefined) return;
                setSaving(true);
                setError(undefined);
                void onUsePort(chosen)
                  .then((ok) => {
                    if (ok) setChosen(undefined);
                    else setError('The port was not changed. Check the status message above.');
                  })
                  .catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : 'The port was not changed.');
                  })
                  .finally(() => {
                    setSaving(false);
                  });
              }}
            >
              {saving ? 'Moving…' : 'Use this port'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
