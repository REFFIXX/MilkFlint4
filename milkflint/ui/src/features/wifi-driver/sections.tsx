// The Wi-Fi driver page's cards: each of the driver's settings for every band,
// side by side, with what it's doing now where the router can tell.
import { TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { MoreSettings } from '@/components/more-settings';
import { Note } from '@/components/note';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { AIRTIME_COST_NOTE, airtimeBandsAreDefault, airtimeMeasuring } from '../wifi/airtime';
import { AirtimeBandsTable } from '../wifi/airtime-bands';
import { AirtimeLive } from '../wifi/airtime-card';
import { explain } from '@/components/explain';
import {
  HOLD_BACK_LABELS,
  HOLD_BACK_OPTIONS,
  HOLD_BACK_WHAT,
  type HoldBack,
  holdBackChoiceHint,
  holdBackChoices,
} from '../wifi/hold-back';
import { bandLabel, type RadioForm, type RadioOptions, validateDriver } from '../wifi/model';
import { type MuruFlag, muruEnabled, muruNow, muruOption, muruWithMaster } from '../wifi/muru';
import { qosMapChoice, qosMapHint, qosMapValue } from '../wifi/qos-map';
import {
  SPR_MODE_LABELS,
  SPR_THRESHOLDS,
  type SprMode,
  sprHint,
  sprModes,
  sprNow,
  sprOption,
  sprThresholdLabel,
} from '../wifi/spatial-reuse';
import {
  TWT_FLOWS,
  TWT_MIN_WAKES,
  TWT_PRESET_LABELS,
  TWT_PRESETS,
  TWT_STA_FLOWS,
  TWT_TRIGGER_LABELS,
  type TwtPreset,
  type TwtTrigger,
  twtChoices,
  twtIntervalLabel,
  twtMaxChoices,
  twtMinChoices,
  twtOption,
  twtPresetHint,
  twtTriggerHint,
  twtWakeLabel,
  twtWithPreset,
} from '../wifi/twt';
import { TwtLive } from '../wifi/twt-card';
import { BandColumns, NeedsWifi6, NoNetwork, NowSection } from './band-columns';
import { type BandRow, BandTable, type CellControl, Meanings } from './band-table';
import { href } from '@/lib/router';

type Set = (f: RadioForm) => <K extends keyof RadioForm>(key: K, value: RadioForm[K]) => void;

interface SectionProps {
  forms: readonly RadioForm[];
  options: Readonly<Record<string, RadioOptions>>;
  set: Set;
}

const wifi6 = (f: RadioForm): boolean => ['HE', 'EHT'].includes(f.modePrefix);

/** A select of numbers or words, the setting's choices as labelled */
function Choice<T extends string | number>({
  control,
  value,
  choices,
  label,
  onChange,
}: {
  control: CellControl;
  value: T;
  choices: readonly T[];
  label: (v: T) => string;
  onChange: (v: string) => void;
}): ReactElement {
  return (
    <Select value={String(value)} onValueChange={onChange}>
      <SelectTrigger {...control}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map((c) => (
          <SelectItem key={c} value={String(c)}>
            {label(c)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The options a setting writes: one band's as they are, several bands' once, with the band's part left open */
function each(forms: readonly RadioForm[], options: (f: RadioForm) => string | string[]): string[] {
  const first = forms[0];
  if (first === undefined) return [];
  return [options(forms.length === 1 ? first : { ...first, radio: '<radio>', band: '<band>', iface: '<network>' })].flat();
}

/** `saved`: the radios as the router has them, which is what it measures by */
export function AirtimeSection({
  forms,
  saved,
  set,
}: Omit<SectionProps, 'options'> & { saved: readonly RadioForm[] }): ReactElement {
  const on = forms.filter((f) => f.airtime);
  const own = on.filter((f) => !airtimeBandsAreDefault(f.band, f.airtimeBands));
  return (
    <Card>
      <CardHeading
        title="Airtime fairness"
        description="Where it’s on, a device with a poor link gets a smaller share of the air while others want it."
      />
      <CardContent className="flex flex-col gap-4">
        <div>
          <BandTable
            topic="airtime"
            forms={forms}
            rows={[
              {
                key: 'airtime',
                label: 'Smaller share for poor links',
                ...explain(
                  'Applies within a second, without restarting Wi-Fi. Devices with a poor link get a smaller share of the air, and the slowest are held back while a device with a good link is waiting. Off, every busy device gets an equal share, however slow its link.',
                  each(forms, (f) => `milkflint.wifi.airtime_${f.band}`),
                  <p>{AIRTIME_COST_NOTE}</p>,
                ),
                cell: (f, control) => (
                  <Switch
                    {...control}
                    checked={f.airtime}
                    onCheckedChange={(v) => {
                      set(f)('airtime', v);
                    }}
                  />
                ),
              },
            ]}
          />
          {on.length > 0 && (
            <MoreSettings
              summary={own.length === 0 ? undefined : `Changed on ${own.map((f) => bandLabel(f.band)).join(', ')}`}
              forceOpen={on.some((f) => Object.keys(validateDriver(f)).length > 0)}
            >
              <div className="pt-3">
                <BandColumns topic="airtime-shares" forms={on}>
                  {(f) => (
                    <AirtimeBandsTable
                      idPrefix={`${f.radio}-airtime`}
                      band={f.band}
                      value={f.airtimeBands}
                      errors={validateDriver(f)}
                      onChange={(v) => {
                        set(f)('airtimeBands', v);
                      }}
                    />
                  )}
                </BandColumns>
              </div>
            </MoreSettings>
          )}
        </div>
        <NowSection id="airtime-now" title="Who is using the air now">
          {airtimeMeasuring(saved) ? (
            <AirtimeLive />
          ) : (
            <p className="text-sm text-muted-foreground">Turn it on for a band and save to see it live.</p>
          )}
        </NowSection>
      </CardContent>
    </Card>
  );
}

export function TwtSection({ forms, options, set }: SectionProps): ReactElement {
  const setTwt = (f: RadioForm, twt: Partial<RadioForm['twt']>): void => {
    set(f)('twt', { ...f.twt, ...twt });
  };
  const limited = (f: RadioForm): boolean => wifi6(f) && f.twt.on && options[f.radio]?.twtLimits === true;
  const custom = (f: RadioForm): boolean => limited(f) && f.twt.preset === 'custom';
  const driver = (name: string): string[] => each(forms, (f) => `milkflint.wifi.${twtOption(f.band, name)}`);
  return (
    <Card>
      <CardHeading
        title="Target Wake Time"
        description="A Wi-Fi 6 device can agree a schedule with the router and sleep between wake times, saving battery. Few devices ask yet, and most only when their battery matters."
      />
      <CardContent className="flex flex-col gap-4">
        <BandTable
          topic="twt"
          forms={forms}
          missing={(f) => (wifi6(f) ? undefined : <NeedsWifi6 />)}
          rows={[
            {
              key: 'twt',
              label: 'Offer wake schedules',
              ...explain(
                'Wi-Fi 6 devices that ask can agree a schedule and sleep between wake times. The device asks and chooses; the settings below say what the router agrees to. Turning it off or on restarts this band’s network.',
                each(forms, (f) => `wireless.${f.radio}.he_twt_responder`),
              ),
              cell: (f, control) =>
                wifi6(f) ? (
                  <Switch
                    {...control}
                    checked={f.twt.on}
                    onCheckedChange={(v) => {
                      setTwt(f, { on: v });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtPreset',
              label: 'Sleep schedules',
              ...explain(
                'How long devices may sleep at a time. The limits go to the driver at once, for new requests.',
                driver('*'),
                <Meanings
                  of={([...(Object.keys(TWT_PRESETS) as TwtPreset[]), 'custom'] as const).map((p) => [
                    TWT_PRESET_LABELS[p],
                    twtPresetHint(p),
                  ])}
                />,
              ),
              cell: (f, control) =>
                limited(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.preset}
                    choices={[...(Object.keys(TWT_PRESETS) as TwtPreset[]), 'custom' as const]}
                    label={(p) => TWT_PRESET_LABELS[p]}
                    onChange={(v) => {
                      setTwt(f, twtWithPreset(f.twt, v as TwtPreset | 'custom'));
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtMax',
              label: 'Longest sleep',
              sub: true,
              ...explain(
                'A device asking for longer is offered this. Anything sent to a device waits up to this long, and one that sleeps for minutes can be dropped for not answering.',
                driver('max_interval'),
              ),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.maxIntervalMs}
                    choices={twtMaxChoices(f.twt)}
                    label={twtIntervalLabel}
                    onChange={(v) => {
                      setTwt(f, { maxIntervalMs: Number(v) });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtMin',
              label: 'Shortest sleep',
              sub: true,
              ...explain(
                'A device asking for less is offered this. Keeps very frequent wake-ups off the air.',
                driver('min_interval'),
              ),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.minIntervalMs}
                    choices={twtMinChoices(f.twt)}
                    label={twtIntervalLabel}
                    onChange={(v) => {
                      setTwt(f, { minIntervalMs: Number(v) });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtWake',
              label: 'Least time awake',
              sub: true,
              ...explain(
                'How long a device has to stay awake at each wake time. The radio can’t do less than the shortest here.',
                driver('min_wake'),
              ),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.minWake}
                    choices={twtChoices(TWT_MIN_WAKES, f.twt.minWake)}
                    label={twtWakeLabel}
                    onChange={(v) => {
                      setTwt(f, { minWake: Number(v) });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtFlows',
              label: 'Schedules on the band',
              sub: true,
              ...explain('More than this are turned down.', driver('flows')),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.flows}
                    choices={twtChoices(TWT_FLOWS, f.twt.flows)}
                    label={String}
                    onChange={(v) => {
                      setTwt(f, { flows: Number(v) });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtStaFlows',
              label: 'Schedules per device',
              sub: true,
              ...explain('More than this are turned down.', driver('sta_flows')),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.staFlows}
                    choices={twtChoices(TWT_STA_FLOWS, f.twt.staFlows)}
                    label={String}
                    onChange={(v) => {
                      setTwt(f, { staFlows: Number(v) });
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'twtTrigger',
              label: 'Trigger-enabled schedules',
              sub: true,
              ...explain(
                'Whether a device may be told when to send.',
                driver('trigger'),
                <Meanings
                  of={(Object.keys(TWT_TRIGGER_LABELS) as TwtTrigger[]).map((t) => [TWT_TRIGGER_LABELS[t], twtTriggerHint(t)])}
                />,
              ),
              cell: (f, control) =>
                custom(f) ? (
                  <Choice
                    control={control}
                    value={f.twt.trigger}
                    choices={Object.keys(TWT_TRIGGER_LABELS) as TwtTrigger[]}
                    label={(t) => TWT_TRIGGER_LABELS[t]}
                    onChange={(v) => {
                      setTwt(f, { trigger: v as TwtTrigger });
                    }}
                  />
                ) : undefined,
            },
          ]}
        />
        <NowSection id="twt-now" title="Wake schedules now">
          <TwtLive />
        </NowSection>
      </CardContent>
    </Card>
  );
}

/** "In use now: …" as a cell of the row "In use now" */
function InUse({ text }: { text: string }): ReactElement {
  const said = text.replace(/^In use now: /, '').replace(/\.$/, '');
  return <span className="text-xs text-muted-foreground">{said.charAt(0).toUpperCase() + said.slice(1)}</span>;
}

const SPR_WHAT =
  'Sends while a neighbouring network is heard only weakly, instead of waiting for it. It can add speed in a crowded area, and cost retries if a device can’t hear past the neighbour.';

export function SharingSection({ forms, options, set }: SectionProps): ReactElement {
  const rows: BandRow<RadioForm>[] = [
    {
      key: 'spr',
      label: 'Spatial reuse',
      ...explain(
        SPR_WHAT,
        each(forms, (f) => [
          `wireless.${f.radio}.he_spr_sr_control`,
          `wireless.${f.radio}.he_spr_non_srg_obss_pd_max_offset`,
          `milkflint.wifi.${sprOption(f.band)}`,
        ]),
        <Meanings of={(Object.keys(SPR_MODE_LABELS) as SprMode[]).map((m) => [SPR_MODE_LABELS[m], sprHint(m)])} />,
      ),
      cell: (f, control) => {
        if (!wifi6(f)) return undefined;
        const modes = sprModes((options[f.radio]?.spr?.mode ?? null) !== null);
        return (
          <Select
            value={f.spr.mode}
            onValueChange={(v) => {
              set(f)('spr', { ...f.spr, mode: v as SprMode });
            }}
          >
            <SelectTrigger {...control}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {modes.map((m) => (
                <SelectItem key={m} value={m}>
                  {SPR_MODE_LABELS[m]}
                </SelectItem>
              ))}
              {!modes.includes(f.spr.mode as SprMode) && (
                <SelectItem value={f.spr.mode}>
                  {f.spr.mode === 'custom' ? 'Custom (set elsewhere)' : `${SPR_MODE_LABELS[f.spr.mode]} (this driver can’t)`}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        );
      },
    },
    {
      key: 'sprThreshold',
      label: 'Ignore neighbours weaker than',
      sub: true,
      ...explain(
        'A neighbour heard below this doesn’t hold back sending. Higher reuses more of the air, with more risk of retries.',
        each(forms, (f) => `wireless.${f.radio}.he_spr_non_srg_obss_pd_max_offset`),
      ),
      cell: (f, control) =>
        wifi6(f) && (f.spr.mode === 'devices' || f.spr.mode === 'fixed') ? (
          <Choice
            control={control}
            value={f.spr.threshold}
            choices={[
              ...SPR_THRESHOLDS,
              ...((SPR_THRESHOLDS as readonly number[]).includes(f.spr.threshold) ? [] : [f.spr.threshold]),
            ]}
            label={sprThresholdLabel}
            onChange={(v) => {
              set(f)('spr', { ...f.spr, threshold: Number(v) });
            }}
          />
        ) : undefined,
    },
    {
      key: 'sprNow',
      label: 'In use now',
      sub: true,
      cell: (f) => {
        const now = wifi6(f) ? sprNow(options[f.radio]?.spr) : '';
        return now === '' ? undefined : <InUse text={now} />;
      },
    },
    {
      key: 'holdBack',
      label: 'Hold-back after a scheduled turn',
      ...explain(
        `${HOLD_BACK_WHAT} It is the MU EDCA timer the router announces, one per kind of traffic. Changing it restarts this band’s network.`,
        each(forms, (f) => HOLD_BACK_OPTIONS.map((o) => `wireless.${f.radio}.${o}`)),
        <Meanings
          of={(['short', 'openwrt'] as const satisfies HoldBack[]).map((h) => [HOLD_BACK_LABELS[h], holdBackChoiceHint(h)])}
        />,
      ),
      cell: (f, control) =>
        wifi6(f) ? (
          <Choice
            control={control}
            value={f.holdBack}
            choices={holdBackChoices(f.holdBack)}
            label={(h) => HOLD_BACK_LABELS[h]}
            onChange={(v) => {
              set(f)('holdBack', v as HoldBack);
            }}
          />
        ) : undefined,
    },
  ];
  return (
    <Card>
      <CardHeading
        title="Sharing the channel"
        description="When a band’s radio and its Wi-Fi 6 devices may send on a busy channel: past a weak neighbour, and after a turn the router scheduled."
      />
      <CardContent>
        <BandTable topic="sharing" forms={forms} missing={(f) => (wifi6(f) ? undefined : <NeedsWifi6 />)} rows={rows} />
      </CardContent>
    </Card>
  );
}

export function MuruSection({ forms, options, set }: SectionProps): ReactElement {
  const mu = (f: RadioForm): boolean => ['VHT', 'HE', 'EHT'].includes(f.modePrefix);
  const muMimo = (f: RadioForm): boolean => f.beamforming && f.muMimo;
  const setMuru = (f: RadioForm, muru: RadioForm['muru']): void => {
    set(f)('muru', muru);
  };
  const opts = (name: MuruFlag): string[] => each(forms, (f) => `milkflint.wifi.${muruOption(f.band, name)}`);
  /** the flags are Wi-Fi 6's, and there while the band's own switch is on */
  const flag = (key: keyof RadioForm['muru'], f: RadioForm, control: CellControl): ReactElement | undefined =>
    wifi6(f) && muruEnabled(f.muru) ? (
      <Switch
        {...control}
        checked={f.muru[key]}
        onCheckedChange={(v) => {
          setMuru(f, { ...f.muru, [key]: v });
        }}
      />
    ) : undefined;
  return (
    <Card>
      <CardHeading
        title="Multi-user (MU-MIMO & OFDMA)"
        description="Lets each band talk to several devices at once. Changes apply live to the Wi-Fi driver, without restarting Wi-Fi."
      />
      <CardContent>
        <BandTable
          topic="muru"
          forms={forms}
          missing={(f) =>
            mu(f) ? undefined : (
              <>
                Needs Wi-Fi 5 or newer: this band runs an older Wi-Fi mode.{' '}
                <a href={href('wifi')} className="font-medium link">
                  Change it on Networks &amp; radios
                </a>
                .
              </>
            )
          }
          rows={[
            {
              key: 'muruOn',
              label: 'MU-MIMO & OFDMA',
              ...explain(
                'Single switch for multi-user scheduling on a band. Turning it off switches off all download and upload MU-MIMO and OFDMA; turning it back on restores the defaults (download on, upload off).',
                each(forms, (f) => `milkflint.wifi.muru_${f.band}_*`),
              ),
              cell: (f, control) =>
                wifi6(f) ? (
                  <Switch
                    {...control}
                    checked={muruEnabled(f.muru)}
                    onCheckedChange={(v) => {
                      setMuru(f, muruWithMaster(v));
                    }}
                  />
                ) : undefined,
            },
            {
              key: 'muruMimoDl',
              label: 'Downlink MU-MIMO',
              sub: true,
              ...explain(
                'Sends to several devices at once on separate spatial streams. On by default. On Wi-Fi 5 it is the only one of these there is.',
                opts('mimo_dl'),
              ),
              cell: (f, control) => {
                if (!mu(f)) return undefined;
                // Wi-Fi 5 has no OFDMA and no uplink MU-MIMO: downlink MU-MIMO is the one switch
                const control5 = (
                  <Switch
                    {...control}
                    checked={f.muru.mimoDl}
                    onCheckedChange={(v) => {
                      setMuru(f, muruWithMaster(v));
                    }}
                  />
                );
                const shown = wifi6(f) ? flag('mimoDl', f, control) : control5;
                return shown === undefined ? undefined : (
                  <>
                    {shown}
                    {!muMimo(f) && (
                      <span className="text-xs text-muted-foreground">
                        Needs beamforming and MU-MIMO on in Networks &amp; radios.
                      </span>
                    )}
                  </>
                );
              },
            },
            {
              key: 'muruOfdmaDl',
              label: 'Downlink OFDMA',
              sub: true,
              ...explain(
                'Splits a channel into smaller sub-channels to send to several Wi-Fi 6 devices in one transmission. On by default.',
                opts('ofdma_dl'),
              ),
              cell: (f, control) => flag('ofdmaDl', f, control),
            },
            {
              key: 'muruMimoUl',
              label: 'Uplink MU-MIMO',
              sub: true,
              notice: (
                <Note tone="warning" icon={<TriangleAlertIcon />} className="pt-1 pl-4 text-xs">
                  Uplink can cause periodic Wi-Fi pauses and latency spikes. Leave both off unless you are testing them.
                </Note>
              ),
              ...explain(
                'Lets the router trigger Wi-Fi 6 devices to transmit together on separate spatial streams. Off by default.',
                opts('mimo_ul'),
              ),
              cell: (f, control) => flag('mimoUl', f, control),
            },
            {
              key: 'muruOfdmaUl',
              label: 'Uplink OFDMA',
              sub: true,
              ...explain(
                'Lets the router schedule Wi-Fi 6 devices to upload together in sub-channels. Off by default.',
                opts('ofdma_ul'),
              ),
              cell: (f, control) => flag('ofdmaUl', f, control),
            },
            {
              key: 'muruNow',
              label: 'In use now',
              cell: (f) => {
                const now = mu(f) ? muruNow(options[f.radio]?.muru, { wifi6: wifi6(f), muMimo: muMimo(f) }) : '';
                return now === '' ? undefined : <InUse text={now} />;
              },
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}

export function GroupSection({ forms, set }: Omit<SectionProps, 'options'>): ReactElement {
  return (
    <Card>
      <CardHeading
        title="Group traffic and priorities"
        description="How multicast reaches devices, and what each DSCP mark gets on Wi-Fi."
      />
      <CardContent>
        <BandTable
          topic="group"
          forms={forms}
          missing={(f) => (f.iface === undefined ? <NoNetwork /> : undefined)}
          rows={[
            {
              key: 'multicast',
              label: 'Send multicast to each device',
              ...explain(
                'On: each device gets its own copy of group traffic (multicast), sent at that device’s speed. Off: one copy for all devices, sent at the slowest speed. On saves a lot of airtime for multicast video, such as IPTV. For the small announcements most homes have, on costs a little more airtime and wakes sleeping devices more often.',
                each(forms, (f) => (f.iface === undefined ? [] : [`wireless.${f.iface}.multicast_to_unicast`])),
              ),
              cell: (f, control) =>
                f.iface === undefined ? undefined : (
                  <Switch
                    {...control}
                    checked={f.multicastToUnicast}
                    onCheckedChange={(v) => {
                      set(f)('multicastToUnicast', v);
                    }}
                  />
                ),
            },
            {
              key: 'qosMap',
              label: 'Priority of marked traffic',
              ...explain(
                'Which Wi-Fi queue a DSCP mark puts traffic in.',
                each(forms, (f) => (f.iface === undefined ? [] : [`wireless.${f.iface}.qos_map_set`])),
                <Meanings
                  of={[
                    ['Home network', qosMapHint('edge')],
                    ['OpenWrt’s own', qosMapHint('openwrt')],
                  ]}
                />,
              ),
              cell: (f, control) => {
                if (f.iface === undefined) return undefined;
                const choice = qosMapChoice(f.qosMap);
                return (
                  <Select
                    value={choice}
                    onValueChange={(v) => {
                      set(f)('qosMap', v === 'custom' ? f.qosMap : (qosMapValue(v as 'edge' | 'openwrt') ?? ''));
                    }}
                  >
                    <SelectTrigger {...control}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="edge">Home network (RFC 8325)</SelectItem>
                      <SelectItem value="openwrt">OpenWrt’s own</SelectItem>
                      {choice === 'custom' && <SelectItem value="custom">Custom (set elsewhere)</SelectItem>}
                    </SelectContent>
                  </Select>
                );
              },
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
