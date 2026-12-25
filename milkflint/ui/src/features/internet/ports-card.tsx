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
import { cn, errorMessage } from '@/lib/utils';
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
        description="Ports 01–10 match case labels. Any port can be assigned as WAN (default: Port 02)."
      />
      <CardContent className="flex flex-col gap-4">
        <Note tone="info" icon={<InfoIcon />} title="Port layout">
          Port 02 (10G copper, wan) has a dedicated PHY. Ports 01 (SFP+) and 03–06 (2.5G) share the YT9224 switch; ports 07–10
          (1G) share the MT7988 switch.
        </Note>
        {devices === undefined ? (
          <p className="text-sm text-muted-foreground">Reading the ports…</p>
        ) : (
          <ul className="flex flex-col divide-y border-y">
            <li className="hidden py-2 text-xs text-muted-foreground sm:grid sm:grid-cols-[3rem_minmax(0,1.4fr)_6rem_9rem_minmax(0,1fr)_9rem] sm:gap-3">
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
                  className="grid gap-2 py-3 sm:grid-cols-[3rem_minmax(0,1.4fr)_6rem_9rem_minmax(0,1fr)_9rem] sm:items-center sm:gap-3"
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
                    {wedged ? '. If it doesn’t work, turn the router off and on.' : ''}
                  </span>
                  {p.wan || !known ? (
                    <span />
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="sm:justify-self-end"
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
              Move the internet cable to {label} right after this. The port it’s in now becomes a LAN port: left there, your
              provider’s line is connected to your home network. A provider VLAN{sqmOn ? ' and Smart Queue' : ''} and the MAC
              address your provider knows move along. If this computer is on {label}, plug it into another LAN port first.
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
                    setError(errorMessage(err));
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
