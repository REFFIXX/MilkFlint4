// Target Wake Time on each band now: which devices can ask for it, the agreements
// the radio has, and how requests have gone. Its settings are above it, on the
// Wi-Fi driver page's Target Wake Time card.
import { twinOf } from '@/lib/twins';
import { radioLabel } from './model';
import { LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePoll } from '@/hooks/use-poll';
import { getLeases } from '@/lib/api/network';
import { endTwt, getTwt, getWirelessStatus, type TwtStatus } from '@/lib/api/wireless';
import { errorMessage } from '@/lib/utils';
import { twtScheduleLabel } from './twt';

interface Band {
  radio: string;
  band: string;
  device: string | undefined;
  twt: TwtStatus | undefined;
}

interface Loaded {
  bands: Band[];
  names: Map<string, string>;
}

async function load(): Promise<Loaded> {
  const [status, leases] = await Promise.all([getWirelessStatus(), getLeases().catch(() => [])]);
  const bands = await Promise.all(
    // a radio that's turned off has nothing to report
    Object.entries(status)
      .filter(([, r]) => r.disabled !== true)
      .map(async ([radio, r]): Promise<Band> => {
        // Pass the UCI radio name so multi-radio phys (like MT7996's phy0)
        // resolve their own hostapd-phy0.<n>.conf instead of sharing phy0.
        const device = r.iwinfo?.phy === undefined ? undefined : radio;
        return {
          radio,
          band: r.config?.band ?? '',
          device,
          twt: device === undefined ? undefined : await getTwt(device).catch(() => undefined),
        };
      }),
  );
  return {
    bands,
    names: new Map(leases.flatMap((l) => (l.hostname === undefined ? [] : [[l.macaddr.toLowerCase(), l.hostname]]))),
  };
}

function requests(t: TwtStatus): string | undefined {
  const c = t.counters;
  if (c === null) return undefined;
  const offered = c.alternate + c.dictate;
  const parts = [
    c.accepted > 0 ? `${String(c.accepted)} agreed` : undefined,
    offered > 0 ? `${String(offered)} offered other terms` : undefined,
    c.rejected > 0 ? `${String(c.rejected)} turned down` : undefined,
    c.lost > 0 ? `${String(c.lost)} ended by a radio restart` : undefined,
  ].filter((p) => p !== undefined);
  return parts.length === 0 ? 'No device has asked since the radio started.' : `Since the radio started: ${parts.join(', ')}.`;
}

function BandStatus({
  band,
  names,
  reload,
}: {
  band: Band;
  names: ReadonlyMap<string, string>;
  reload: () => void;
}): ReactElement {
  const [error, setError] = useState<string>();
  const [ending, setEnding] = useState<string>();
  const t = band.twt;

  if (t === undefined || band.device === undefined) {
    return <p className="text-sm text-muted-foreground">Unknown: this firmware doesn’t report it.</p>;
  }
  if (!t.running) return <p className="text-sm text-muted-foreground">Off while this band’s network is off.</p>;
  if (!t.offered)
    return (
      <p className="text-sm text-muted-foreground">
        Not offered: it’s off for this band above, or the band’s Wi-Fi mode is older than Wi-Fi 6.
      </p>
    );

  const device = band.device;
  const end = (mac: string, flow: number): void => {
    const key = `${mac}:${String(flow)}`;
    setEnding(key);
    setError(undefined);
    endTwt(device, mac, String(flow))
      .then(() => {
        reload();
      })
      .catch((e: unknown) => {
        setError(errorMessage(e));
      })
      .finally(() => {
        setEnding(undefined);
      });
  };
  const line = requests(t);

  return (
    <>
      <p className="text-sm">
        {t.stations === 0
          ? 'No devices connected.'
          : `${String(t.capable.length)} of ${String(t.stations)} connected ${t.stations === 1 ? 'device says it' : 'devices say they'} can ask for it.`}
      </p>
      {t.agreements.length > 0 && (
        <ul className="flex flex-col gap-2">
          {t.agreements.map((a) => (
            <li key={`${a.sta}-${String(a.id)}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{names.get(a.sta) ?? a.sta}</span>
                <span className="text-xs text-muted-foreground">
                  {twtScheduleLabel(a.interval_us, a.wake_us)}
                  {a.announced === 1 ? ', says when it’s awake' : ''}
                  {a.trigger === 1 ? ', sends when asked' : ''}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={ending !== undefined}
                onClick={() => {
                  end(a.sta, a.id);
                }}
              >
                {ending === `${a.sta}:${String(a.id)}` && <LoaderCircleIcon className="animate-spin" />}
                {ending === `${a.sta}:${String(a.id)}` ? 'Ending…' : 'End'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {line !== undefined && <p className="text-xs text-muted-foreground">{line}</p>}
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
    </>
  );
}

/** Target Wake Time on each band now, for the card on the Wi-Fi driver page, under its settings. */
export function TwtLive(): ReactElement {
  const { data, error, refresh } = usePoll(load, 15_000);
  if (data === undefined && error !== undefined) {
    return (
      <div className="flex items-center gap-3 text-sm text-destructive">
        <span>Couldn’t read radio status: {errorMessage(error)}</span>
        <Button variant="outline" size="sm" onClick={refresh}>
          Retry
        </Button>
      </div>
    );
  }
  if (data === undefined) return <p className="text-sm text-muted-foreground">Reading the radios…</p>;
  const order = (band: string): number => ['2g', '5g', '6g'].indexOf(band);
  const bands = [...data.bands].sort((a, b) => order(a.band) - order(b.band));
  const named = data.bands.map((b) => ({ name: b.radio, band: b.band }));
  return (
    // the bands side by side like the settings above, each under its own hairline: no boxes
    <div className="@container">
      <div className="grid gap-x-8 gap-y-5 @min-[44rem]:grid-cols-3">
        {bands.map((b) => (
          <div key={b.radio} className="flex min-w-0 flex-col gap-2">
            <h4 className="border-b pb-2 text-sm font-semibold">{radioLabel({ band: b.band, twin: twinOf(named, b.radio) })}</h4>
            <BandStatus band={b} names={data.names} reload={refresh} />
          </div>
        ))}
      </div>
    </div>
  );
}
