// A band's radio, in the band's card under its network's fields: its Wi-Fi
// mode, width, channel and power, then the rarely changed (a hidden name, a
// random address, a forced cipher, beamforming), all shown; the card's foot
// points to the Wi-Fi driver page for the rest.
import { TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { RegRule } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { blockOf, describeBlock, isPsc6g } from './channels';
import { explain } from '@/components/explain';
import {
  channelLimit,
  cipherOption,
  cipherOptions,
  modesFor,
  noFaster,
  type RadioForm,
  type RadioOptions,
  standardsFor,
  bandLabel,
  inBand,
  usable,
  validateNetwork,
  widthAllowed,
} from './model';
import { MoreSettings } from '@/components/more-settings';
import { Note } from '@/components/note';

type Set = <K extends keyof RadioForm>(key: K, value: RadioForm[K]) => void;

export function RadioFields({
  form,
  options,
  rules,
  onChange: set,
  onBand,
}: {
  form: RadioForm;
  options: RadioOptions | undefined;
  /** The country's rules, for each channel's power limit. */
  rules: readonly RegRule[] | undefined;
  onChange: Set;
  onBand: (band: string) => void;
}): ReactElement {
  const choice = options?.choice;
  const id = (field: string): string => `${form.radio}-${field}`;
  const radio = `wireless.${form.radio}`;
  const iface = form.iface === undefined ? undefined : `wireless.${form.iface}`;
  const bssidError = validateNetwork(form).customBssid;
  const dfs = new Set(options?.dfs ?? []);
  const channels = (options?.channels ?? []).filter((c) => usable(c, rules) && (form.allowDfs || !dfs.has(c.mhz)));
  const hasCurrent = form.channel === 'auto' || channels.some((c) => String(c.channel) === form.channel);
  const available = modesFor(form.band, options?.htmodes);
  const standards = standardsFor(form.band, available);
  const standard = standards.find((s) => s.value === `${form.modePrefix}:${form.requireMode}`);
  // Widths the chosen channel may have in the country (on Auto: any channel
  // it may pick); the radio itself offers every width it can do.
  const widthsOn = (channel: string, widths: readonly string[]): string[] => {
    const all = options?.channels ?? [];
    if (rules === undefined || all.length === 0) return [...widths];
    const candidates = channel === 'auto' ? channels : all.filter((c) => String(c.channel) === channel);
    return widths.filter((w) => candidates.some((c) => widthAllowed(form.band, c.channel, Number(w), all, rules)));
  };
  // the 20 MHz channels the chosen channel and width take up (unknown on Auto)
  const width = form.modePrefix === 'NOHT' || form.width === '' ? 20 : Number(form.width);
  const block = form.channel === 'auto' ? undefined : blockOf(form.band, Number(form.channel), width);
  // 5 and 6 GHz blocks are fixed; 2.4 GHz pairs with the channel 4 above (1–6) or below (7–13)
  const fixedBlocks = form.band !== '2g';
  const widestOn = (channel: string, prefix: string): string =>
    widthsOn(channel, available.find((m) => m.prefix === prefix)?.widths ?? []).at(-1) ?? '';
  const modeWidths = widthsOn(form.channel, available.find((m) => m.prefix === form.modePrefix)?.widths ?? []);
  // The radio lists powers up to what the channel it's on now allows, which
  // needn't be the one chosen here; go by the chosen channel's rule (on Auto,
  // the most any channel it may pick allows: the radio holds to the one it picks).
  // Read limits from the full radio channel list (not the filtered dropdown) so
  // warnings still appear for DFS-excluded or disallowed channels. On Auto, use
  // the lowest limit across allowed channels so a higher setting warns clearly.
  const limitFor = (channel: string): number | undefined => {
    if (rules === undefined) return undefined;
    const allChannels = options?.channels ?? [];
    if (channel === 'auto') {
      const limits = channels.flatMap((c) => channelLimit(rules, c.mhz) ?? []);
      return limits.length === 0 ? undefined : Math.min(...limits);
    }
    const found = allChannels.filter((c) => String(c.channel) === channel);
    const limits = found.flatMap((c) => channelLimit(rules, c.mhz) ?? []);
    return limits.length === 0 ? undefined : Math.min(...limits);
  };
  const limit = limitFor(form.channel);
  const maxPower = Math.max(limit ?? 0, ...(options?.txpowers ?? []), 30);
  const powers = Array.from({ length: maxPower }, (_, i) => i + 1);
  const parsedPower = form.txpower === '' ? undefined : Number(form.txpower);
  const savedPower = parsedPower !== undefined && Number.isFinite(parsedPower) ? parsedPower : undefined;
  const overLimit = savedPower !== undefined && limit !== undefined && savedPower > limit;
  // none for Open or a mode set elsewhere: a cipher saved with one stays as it is
  const ciphers = cipherOptions.filter((c) => (c.modes as readonly string[]).includes(form.encryption));
  const cipher = form.cipher === '' ? undefined : cipherOption(form.cipher);
  const cipherHint =
    form.cipher === ''
      ? form.encryption === 'psk-mixed'
        ? 'OpenWrt’s choice: CCMP (AES), for WPA too. WPA-only devices with just TKIP can’t join on it.'
        : 'OpenWrt’s choice: CCMP (AES), which every WPA2 and WPA3 device has.'
      : cipher === undefined
        ? 'Set outside this page.'
        : cipher.value === 'ccmp'
          ? 'The same as Auto in this mode.'
          : `${cipher.label}, for broadcasts to every device too.`;
  const cipherWarning =
    cipher?.warning === undefined
      ? undefined
      : [
          cipher.warning,
          form.encryption === 'sae-mixed' ? 'WPA2/WPA3 mode is there for WPA2 devices, and most of them have only CCMP.' : '',
          cipher.value === 'tkip+ccmp' ? '' : noFaster,
        ]
          .filter((s) => s !== '')
          .join(' ');
  const beamformingShown = ['VHT', 'HE', 'EHT'].includes(form.modePrefix);
  const htmode = form.modePrefix === 'NOHT' ? 'NOHT' : `${form.modePrefix}${form.width}`;

  // what the fold holds that isn't as usual, so nothing unusual hides in it
  const changed = [
    iface !== undefined && form.hidden && 'Name hidden',
    iface !== undefined && (form.customBssid ?? '') !== '' && 'Custom BSSID',
    iface !== undefined && form.cipher !== '' && 'Custom cipher',
    beamformingShown && !form.beamforming && 'Beamforming off',
    beamformingShown && form.beamforming && !form.muMimo && 'MU-MIMO off',
  ]
    .filter((t) => t !== false)
    .join(' · ');
  return (
    // two cells of the band card's grid: the radio's fields under the network's, and the card's foot
    <>
      <div className="divide-y border-t @min-[28rem]:col-start-1">
        {choice !== undefined && (
          <div>
            <Field
              id={id('band')}
              label="Band"
              {...explain(
                'This radio runs on one band at a time. 2.4 GHz reaches furthest and every device has it; 5 GHz is faster; 6 GHz is the least crowded, for newer devices. Another band starts with the usual channel, width and power for it.',
                [`${radio}.band`],
              )}
            >
              <Select value={form.band} onValueChange={onBand} disabled={choice.held !== undefined}>
                <SelectTrigger id={id('band')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {choice.bands.map(({ band }) => {
                    const why =
                      band === form.band
                        ? undefined
                        : !choice.channels.some((c) => inBand(c.mhz, band) && usable(c, rules))
                          ? 'not allowed in this country'
                          : band === '6g' && choice.not6g !== undefined
                            ? `“${choice.not6g}” needs WPA3 first`
                            : undefined;
                    return (
                      <SelectItem key={band} value={band} disabled={why !== undefined}>
                        {bandLabel(band)}
                        {why === undefined ? '' : ` (${why})`}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </Field>
            {choice.held !== undefined && <p className="pb-3 text-xs text-muted-foreground">{choice.held}</p>}
          </div>
        )}
        <Field
          id={id('mode')}
          label="Wi-Fi mode"
          {...explain(
            `${standard?.hint ?? 'Set outside this page.'} The newest standard the radio runs, and the oldest a device needs to join. In OpenWrt’s terms: ${htmode}${form.requireMode === '' ? '' : `, require_mode ${form.requireMode}`}.`,
            [`${radio}.htmode`, `${radio}.require_mode`],
          )}
        >
          <Select
            value={`${form.modePrefix}:${form.requireMode}`}
            onValueChange={(v) => {
              const [prefix = '', requireMode = ''] = v.split(':');
              set('modePrefix', prefix);
              set('requireMode', requireMode);
              // keep the width if the new mode has it on this channel, otherwise the widest it has
              const widths = widthsOn(form.channel, available.find((m) => m.prefix === prefix)?.widths ?? []);
              if (!widths.includes(form.width)) set('width', widths.at(-1) ?? '');
            }}
          >
            <SelectTrigger id={id('mode')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {standards.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
              {standard === undefined && (
                <SelectItem value={`${form.modePrefix}:${form.requireMode}`}>
                  {form.modePrefix}
                  {form.requireMode === '' ? '' : `, require_mode ${form.requireMode}`} (set elsewhere)
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        {form.modePrefix !== 'NOHT' && (
          <Field
            id={id('width')}
            label="Channel width"
            {...explain(
              'Wider is faster; narrower reaches further and meets less interference. On 2.4 GHz leave 20 MHz. On 5 GHz leave 80 MHz unless nearby networks crowd the channel.',
              [`${radio}.htmode`],
            )}
            // an error, not an explanation: it shows in every theme
            error={
              modeWidths.includes(form.width)
                ? undefined
                : `${form.channel === 'auto' ? 'No channel' : `Channel ${form.channel}`} can’t be ${form.width} MHz wide in this country, so the network won’t start. Choose a narrower width or another channel.`
            }
          >
            <Select
              value={form.width}
              onValueChange={(v) => {
                set('width', v);
              }}
            >
              <SelectTrigger id={id('width')} aria-invalid={!modeWidths.includes(form.width)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {modeWidths.map((w) => (
                  <SelectItem key={w} value={w}>
                    {w} MHz
                  </SelectItem>
                ))}
                {!modeWidths.includes(form.width) && <SelectItem value={form.width}>{form.width} MHz (not allowed)</SelectItem>}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field
          id={id('channel')}
          label="Channel"
          {...explain(
            form.band === '6g'
              ? block === undefined
                ? 'Choose a Preferred Scanning Channel (PSC: 5, 21, 37, 53, …) rather than Auto. 37 is a good one. Phones mainly scan PSCs; non-PSC channels are harder to find.'
                : `At ${String(width)} MHz this takes up channels ${describeBlock(form.band, block)}. Prefer a Preferred Scanning Channel (PSC: 5, 21, 37, 53, …) as primary so phones find the AP quickly; non-PSC primaries rely on out-of-band discovery. Channel ${form.channel} is the primary.`
              : block === undefined
                ? 'Auto picks the quietest one at start-up.'
                : block.length === 1
                  ? `One 20 MHz channel${dfs.size > 0 ? '; DFS marks the ones that need a radar check first' : ''}.`
                  : `At ${String(width)} MHz this takes up channels ${describeBlock(form.band, block)}${fixedBlocks ? ', whichever of them you pick' : ''}. Channel ${form.channel} is the primary: the network announces itself there, and devices that can’t use the whole width use the part it’s in.`,
            [`${radio}.channel`],
          )}
        >
          <Select
            value={form.channel}
            onValueChange={(v) => {
              set('channel', v);
              // a width the new channel can't have would stop the network starting
              if (form.modePrefix !== 'NOHT' && !widthsOn(v, [form.width]).includes(form.width))
                set('width', widestOn(v, form.modePrefix));
            }}
          >
            <SelectTrigger id={id('channel')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto</SelectItem>
              {channels.map((c) => (
                <SelectItem key={c.mhz} value={String(c.channel)}>
                  {c.channel} ({(c.mhz / 1000).toFixed(3)} GHz)
                  {form.band === '6g' && isPsc6g(c.channel) ? ' · PSC' : ''}
                  {dfs.has(c.mhz) ? ' · DFS, radar check' : ''}
                </SelectItem>
              ))}
              {!hasCurrent && <SelectItem value={form.channel}>{form.channel}</SelectItem>}
            </SelectContent>
          </Select>
        </Field>
        {form.band === '5g' && (options?.dfs.length ?? 0) > 0 && (
          <Field
            id={id('dfs')}
            label="Use radar channels (DFS)"
            {...explain(
              'More channels, often quieter. On one, the router first listens for radar for a minute or more, and moves away if radar appears. Off, Auto keeps to the others and they leave the channel list.',
              [`${radio}.acs_exclude_dfs`],
            )}
          >
            <Switch
              id={id('dfs')}
              checked={form.allowDfs}
              onCheckedChange={(v) => {
                set('allowDfs', v);
                // a DFS channel picked by hand can't stay when they're not allowed
                const current = (options?.channels ?? []).find((c) => String(c.channel) === form.channel);
                if (!v && current !== undefined && dfs.has(current.mhz)) set('channel', 'auto');
              }}
            />
          </Field>
        )}
        <Field
          id={id('txpower')}
          label="Transmit power"
          {...explain(
            limit === undefined
              ? 'Maximum allowed lets the radio use the highest power permitted by your country code and hardware. You can also choose a specific value up to 30 dBm (1000 mW). The driver (cfg80211/regdb) and radio calibration still clamp actual output to legal and hardware limits. You are responsible for complying with local regulations; MilkFlint4 takes no responsibility for radio power settings.'
              : form.channel === 'auto'
                ? `Country limit is up to ${String(limit)} dBm (${String(Math.round(10 ** (limit / 10)))} mW), depending on the channel Auto picks. You can request higher values up to 30 dBm (1000 mW), though cfg80211/regdb and hardware calibration may clamp actual output. You are responsible for local regulatory compliance; MilkFlint4 takes no responsibility for radio power settings.`
                : `Country limit is ${String(limit)} dBm (${String(Math.round(10 ** (limit / 10)))} mW) on channel ${form.channel}. You can request higher values up to 30 dBm (1000 mW), though cfg80211/regdb and hardware calibration may clamp actual output. You are responsible for local regulatory compliance; MilkFlint4 takes no responsibility for radio power settings.`,
            [`${radio}.txpower`],
            { recommended: 'Maximum allowed' },
          )}
        >
          <div className="flex flex-col gap-1.5">
            <Select
              value={form.txpower === '' ? 'max' : form.txpower}
              onValueChange={(v) => {
                set('txpower', v === 'max' ? '' : v);
              }}
            >
              <SelectTrigger id={id('txpower')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="max">Maximum allowed</SelectItem>
                {powers.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d} dBm ({Math.round(10 ** (d / 10))} mW)
                    {limit !== undefined && d > limit ? ' · above country limit' : ''}
                  </SelectItem>
                ))}
                {form.txpower !== '' && (savedPower === undefined || !powers.includes(savedPower)) && (
                  <SelectItem value={form.txpower}>
                    {form.txpower} dBm
                    {savedPower !== undefined ? ` (${String(Math.round(10 ** (savedPower / 10)))} mW)` : ''}
                    {overLimit ? ' · above country limit' : ''}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            {overLimit && (
              <p className="text-xs text-warning">
                Above the {limit} dBm country limit. Actual output may still be clamped by the driver and hardware calibration.
                You are responsible for complying with local regulations; MilkFlint4 assumes no liability for radio power
                settings.
              </p>
            )}
          </div>
        </Field>
        {(iface !== undefined || beamformingShown) && (
          <MoreSettings
            summary={changed === '' ? undefined : changed}
            forceOpen={bssidError !== undefined || cipherWarning !== undefined}
          >
            {iface !== undefined && (
              <>
                <Field
                  id={id('hidden')}
                  label="Hide the network name"
                  {...explain(
                    'Devices must type the name to join. Leave this off. Hiding the name does not keep the network safe.',
                    [`${iface}.hidden`],
                  )}
                >
                  <Switch
                    id={id('hidden')}
                    checked={form.hidden}
                    onCheckedChange={(v) => {
                      set('hidden', v);
                    }}
                  />
                </Field>
                <Field
                  id={id('custom-bssid')}
                  label="Custom BSSID (MAC)"
                  {...explain(
                    'Optional fixed hardware address (BSSID). It has to be this radio’s factory address, or that address with only the first byte changed, and it has to be different from the other networks on the band. Any other address is ignored so devices can still join. A saved “new address at each start” is cleared, because this radio cannot answer one.',
                    [`${iface}.macaddr`],
                  )}
                  error={bssidError}
                >
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id={id('custom-bssid')}
                      className="max-w-52 font-mono"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Hardware default"
                      value={form.customBssid ?? ''}
                      aria-invalid={bssidError !== undefined}
                      onChange={(e) => {
                        set('customBssid', e.target.value);
                      }}
                    />
                    {(form.customBssid ?? '') !== '' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          set('customBssid', '');
                        }}
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                </Field>
              </>
            )}
            {iface !== undefined && ciphers.length > 0 && (
              <Field id={id('cipher')} label="Encryption cipher" {...explain(cipherHint, [`${iface}.encryption`])}>
                <Select
                  value={form.cipher === '' ? 'auto' : form.cipher}
                  onValueChange={(v) => {
                    set('cipher', v === 'auto' ? '' : v);
                  }}
                >
                  <SelectTrigger id={id('cipher')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (CCMP)</SelectItem>
                    {ciphers.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                    {form.cipher !== '' && !ciphers.some((c) => c.value === form.cipher) && (
                      <SelectItem value={form.cipher}>{cipher?.label ?? form.cipher} (set elsewhere)</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                {cipherWarning !== undefined && (
                  <Note tone="warning" icon={<TriangleAlertIcon />}>
                    {cipherWarning}
                  </Note>
                )}
              </Field>
            )}
            {beamformingShown && (
              <>
                <Field
                  id={id('beamforming')}
                  label="Beamforming"
                  {...explain(
                    'Aims the signal at each device instead of spreading it evenly, for more speed and range. Devices need Wi-Fi 5 or newer to use it. What each band runs with now is on the Wi-Fi Driver page.',
                    [`${radio}.su_beamformer`, `${radio}.he_su_beamformer`],
                  )}
                >
                  <Switch
                    id={id('beamforming')}
                    checked={form.beamforming}
                    onCheckedChange={(v) => {
                      set('beamforming', v);
                      // MU-MIMO is beamforming to several devices: it can't stay on without it
                      if (!v) set('muMimo', false);
                    }}
                  />
                </Field>
                <Field
                  id={id('mumimo')}
                  label="MU-MIMO"
                  status={form.beamforming ? undefined : 'Needs beamforming.'}
                  {...explain(
                    'Beamforming to several devices at once for better multi-client throughput. Recommended: On. Turn Off if a particular client keeps dropping when the air is busy — some older cards mishandle MU-MIMO.',
                    [`${radio}.mu_beamformer`, `${radio}.he_mu_beamformer`, `${radio}.mu_beamformee`],
                  )}
                >
                  <Switch
                    id={id('mumimo')}
                    checked={form.muMimo}
                    disabled={!form.beamforming}
                    onCheckedChange={(v) => {
                      set('muMimo', v);
                    }}
                  />
                </Field>
              </>
            )}
          </MoreSettings>
        )}
      </div>
      {/* the card's foot: where the rest of the radio's settings are */}
      <p className="col-span-full self-end border-t pt-4 text-sm text-muted-foreground">
        Airtime, wake schedules and more:{' '}
        <a href={href('wifi-driver')} className="font-medium link">
          Wi-Fi Driver
        </a>
      </p>
    </>
  );
}
