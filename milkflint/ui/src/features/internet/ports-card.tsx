// The router's ports on the Internet page: role, the speed each is
// built for, the link that is up now, and which port is the internet port.
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLoad } from '@/hooks/use-load';
import { getBuiltinPorts, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { useDevice } from '@/lib/device';
import { cn, errorMessage } from '@/lib/utils';
import { byCase, portList, portsOf, speedText } from '../dashboard/ports';
import { SECOND } from './second-port';

/** What a port can become: the internet port, the second line, or a LAN port again. */
export type PortUse = 'internet' | 'backup' | 'lan';

const QUESTION: Record<PortUse, { title: (port: string) => string; body: (port: string, sqm: boolean) => string; yes: string }> =
  {
    internet: {
      title: (port) => `${port} becomes the internet port`,
      body: (port, sqm) =>
        `Move the internet cable to ${port} right after this. The port it’s in now becomes a LAN port, so a cable left there connects your provider’s line to your home network. A provider VLAN${sqm ? ' and Smart Queue' : ''} and the MAC address your provider knows move along. If this computer is on ${port}, plug it into another LAN port first.`,
      yes: 'Use this port',
    },
    backup: {
      title: (port) => `${port} becomes a second internet line`,
      body: (port) =>
        `Plug your second modem or router into ${port}. When the main internet stops answering, the router moves to this line, and back when the main one works again. You can always open the second modem’s own page from your home network. If this computer is on ${port}, plug it into another LAN port first.`,
      yes: 'Use as backup',
    },
    lan: {
      title: (port) => `${port} becomes a LAN port again`,
      body: (port) =>
        `Unplug the second modem from ${port} first. Left there, it is connected to your home network. The router then has only its main internet line.`,
      yes: 'Back to LAN',
    },
  };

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
  onUsePort: (device: string, use: PortUse) => Promise<boolean>;
}): ReactElement {
  const builtin = useLoad(() => getBuiltinPorts().catch(() => []));
  const board = builtin.data ?? [];
  const wan = interfaces?.find((i) => i.interface === 'wan');
  const ports = portsOf(portList(board, devices ?? {}, wan), devices ?? {}, interfaces ?? [], () => undefined).sort(byCase);
  const numbered = ports.some((p) => p.casePort !== undefined);
  const wedges = useDevice()?.quirks.includes('wan-needs-power-cycle') === true;
  const [chosen, setChosen] = useState<{ device: string; use: PortUse }>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const second = interfaces?.find((i) => i.interface === SECOND);
  const text = chosen === undefined ? undefined : QUESTION[chosen.use];
  const label = ports.find((port) => port.device === chosen?.device)?.label ?? 'This port';

  return (
    <Card>
      <CardHeading
        title="Ports"
        description={`${numbered ? 'The numbers are those on the case. ' : ''}Any of these ports can be the internet port, or a second line that takes over when the internet fails.`}
      />
      <CardContent className="flex flex-col gap-4">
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
              const wedged = wedges && p.device === 'wan' && p.link && p.mbit === undefined;
              const known = board.some((b) => b.device === p.device);
              const backup = second?.device === p.device;
              const ask = (use: PortUse): void => {
                setError(undefined);
                setChosen({ device: p.device, use });
              };
              return (
                <li
                  key={p.device}
                  className="grid gap-2 py-3 sm:grid-cols-[3rem_minmax(0,1.4fr)_6rem_9rem_minmax(0,1fr)_9rem] sm:items-center sm:gap-3"
                >
                  <span className="font-medium tabular">
                    {p.casePort === undefined ? '–' : String(p.casePort).padStart(2, '0')}
                  </span>
                  <span>
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.device}
                      {p.chip === undefined ? '' : ` · ${p.chip}`}
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {p.wan ? 'Internet' : backup ? 'Backup' : 'LAN'}
                    {backup && (
                      <span className="block text-xs">{second.up ? 'Ready' : p.link ? 'No address yet' : 'No cable'}</span>
                    )}
                  </span>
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
                    <span className="flex flex-col gap-2 sm:items-stretch">
                      {backup ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy || saving}
                          onClick={() => {
                            ask('lan');
                          }}
                        >
                          Back to LAN
                        </Button>
                      ) : (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy || saving}
                            onClick={() => {
                              ask('internet');
                            }}
                          >
                            Use as internet
                          </Button>
                          {second === undefined && wan !== undefined && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy || saving}
                              onClick={() => {
                                ask('backup');
                              }}
                            >
                              Use as backup
                            </Button>
                          )}
                        </>
                      )}
                    </span>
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
            <DialogTitle>{text?.title(label)}</DialogTitle>
            <DialogDescription>{text?.body(label, sqmOn)}</DialogDescription>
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
                void onUsePort(chosen.device, chosen.use)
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
              {saving ? 'Saving…' : text?.yes}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
