// What beamforming each band runs with now, from hostapd's config for each
// radio. OpenWrt turns on every kind the radio supports (wifi-scripts'
// defaults); each band's More settings on Networks & radios have switches for
// beamforming and MU-MIMO, which some Wi-Fi cards handle badly.
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Card, CardContent } from '@/components/ui/card';
import { usePoll } from '@/hooks/use-poll';
import { type Beamforming, getBeamforming, getWirelessStatus } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { BandTable, Mark } from '../wifi-driver/band-table';

interface Band {
  radio: string;
  band: string;
  beamforming: Beamforming | undefined;
}

async function loadBands(): Promise<Band[]> {
  const status = await getWirelessStatus();
  return Promise.all(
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
          beamforming: device === undefined ? undefined : await getBeamforming(device).catch(() => undefined),
        };
      }),
  );
}

/** The reading of a band whose beamforming runs, by what its Wi-Fi mode has */
const he = (b: Band): NonNullable<Beamforming['he']> | undefined =>
  b.beamforming?.running === true ? (b.beamforming.he ?? undefined) : undefined;
const vht = (b: Band): NonNullable<Beamforming['vht']> | undefined =>
  b.beamforming?.running === true ? (b.beamforming.vht ?? undefined) : undefined;
const mark = (on: boolean | undefined): ReactElement | undefined => (on === undefined ? undefined : <Mark on={on} />);

function missing(b: Band): string | undefined {
  const bf = b.beamforming;
  if (bf === undefined) return 'Unknown: this firmware doesn’t report it.';
  if (!bf.running) return 'Off while this band’s network is off.';
  return bf.he === null && bf.vht === null ? 'None: beamforming needs Wi-Fi 5 or newer.' : undefined;
}

export function BeamformingCard({ className }: { className?: string }): ReactElement | null {
  const bands = usePoll(loadBands, 30_000).data;
  if (bands === undefined || bands.length === 0) return null;
  const order = ['2g', '5g', '6g'];

  return (
    <Card className={className}>
      <CardHeading
        title="Beamforming"
        description="Aims the signal at each device instead of spreading it evenly, for more speed and range; devices need Wi-Fi 5 or newer to use it."
        status={
          <>
            What each band runs with now. Switch it on{' '}
            <a href={href('wifi')} className="font-medium link">
              Networks &amp; radios
            </a>
            , under More settings.
          </>
        }
      />
      <CardContent>
        <BandTable
          topic="beamforming"
          forms={[...bands].sort((a, b) => order.indexOf(a.band) - order.indexOf(b.band))}
          missing={missing}
          rows={[
            { key: 'he-su', label: 'Wi-Fi 6: one device at a time', cell: (b) => mark(he(b)?.su_beamformer) },
            { key: 'he-mu', label: 'Wi-Fi 6: several at once (MU-MIMO)', cell: (b) => mark(he(b)?.mu_beamformer) },
            { key: 'he-rx', label: 'Wi-Fi 6: from devices to the router', cell: (b) => mark(he(b)?.su_beamformee) },
            {
              key: 'vht-su',
              label: 'Wi-Fi 5: one device at a time',
              cell: (b) => {
                const v = vht(b);
                const antennas = v?.su_beamformer === true ? v.sounding_dimensions : undefined;
                return v === undefined ? undefined : (
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Mark on={v.su_beamformer} />
                    {typeof antennas === 'number' && `up to ${String(antennas)} antennas`}
                  </span>
                );
              },
            },
            { key: 'vht-mu', label: 'Wi-Fi 5: several at once (MU-MIMO)', cell: (b) => mark(vht(b)?.mu_beamformer) },
            {
              key: 'vht-rx',
              label: 'Wi-Fi 5: from devices to the router',
              cell: (b) => {
                const v = vht(b);
                return mark(v === undefined ? undefined : v.su_beamformee || v.mu_beamformee);
              },
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
