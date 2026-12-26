// A radio that can run on more than one band, one at a time, as many routers and most cards for a PC
// have: which bands it may be set to, and what else changes with the band.
import { type Section, str, bool } from '@/lib/api/uci';
import type { Device } from '@/lib/device';
import { ifaceOnRadio, isMloIface } from '@/lib/wifi-iface';
import { cipherFits, inBand, modesFor, type RadioForm, type RadioOptions } from './model';

export interface BandAbility {
  band: string;
  /** The newest Wi-Fi it does there (7, 6, 5, 4; 0 for older). */
  generation: number;
  /** The widest channel there, MHz. */
  width: number;
}

export interface BandChoice {
  bands: BandAbility[];
  /** Every channel of the radio, on all its bands. */
  channels: RadioOptions['channels'];
  /** Why the band can't be changed now. */
  held: string | undefined;
  /** Another network on the radio that 6 GHz does not allow. */
  not6g: string | undefined;
}

const PREFIX: Record<string, number> = { EHT: 7, HE: 6, VHT: 5, HT: 4 };
const SHOWN = ['2g', '5g', '6g'];

/** The bands of this radio, from the router's description. One entry when it has no choice, or when that isn't sure. */
export function bandsOf(radio: Section, device: Pick<Device, 'radios'> | undefined, phy: string | undefined): BandAbility[] {
  const path = str(radio, 'path');
  const all = device?.radios ?? [];
  const here =
    path !== undefined && all.some((r) => r.path === path)
      ? all.filter((r) => r.path === path)
      : all.filter((r) => r.phy === phy);
  // three radios on one chip each have a number and a band of their own (MT7996)
  const number = str(radio, 'radio');
  const own =
    here.length === 1 && number === undefined ? here[0] : here.find((r) => r.radio !== null && String(r.radio) === number);
  return (own?.bands ?? []).filter((b) => SHOWN.includes(b.band));
}

/** What else is on the radio, and what of it stands in the way of another band. */
export function holds(radio: string, sections: readonly Section[], own: string | undefined): Pick<BandChoice, 'held' | 'not6g'> {
  const others = sections.filter(
    (s) => s['.type'] === 'wifi-iface' && s['.name'] !== own && !bool(s, 'disabled') && ifaceOnRadio(s, radio),
  );
  const held = others.some(isMloIface)
    ? 'The Multi-Link network uses this radio on this band. Take it out of there first.'
    : others.some((s) => (str(s, 'mode') ?? 'ap') !== 'ap')
      ? 'A link to another router or mesh runs on this radio, and it needs this band.'
      : undefined;
  const old = others.find((s) => !/^(sae|owe|psk3)(\+|$)/.test(str(s, 'encryption') ?? 'none'));
  return { held, not6g: old === undefined ? undefined : (str(old, 'ssid') ?? old['.name']) };
}

/** What the radio offers on `band`: its channels there, and no mode or width it only has on another band. */
export function optionsOn(o: RadioOptions | undefined, band: string): RadioOptions | undefined {
  const can = o?.choice?.bands.find((b) => b.band === band);
  if (o?.choice === undefined || can === undefined) return o;
  return {
    ...o,
    channels: o.choice.channels.filter((c) => inBand(c.mhz, band)),
    htmodes: o.htmodes?.filter((h) => {
      const m = /^([A-Z]+?)(\d+)$/.exec(h);
      return m === null || ((PREFIX[m[1] ?? ''] ?? 0) <= can.generation && Number(m[2]) <= can.width);
    }),
  };
}

const USUAL_WIDTH: Record<string, number> = { '2g': 20, '5g': 80, '6g': 160 };

/**
 * The radio on another band. Name and password stay; channel, width, mode and power start again as
 * they should be there. 6 GHz takes only WPA3, and what 6 GHz alone has is not kept elsewhere.
 */
export function moveToBand(f: RadioForm, band: string, options: RadioOptions | undefined): RadioForm {
  const modes = modesFor(band, optionsOn(options, band)?.htmodes);
  const mode = modes.find((m) => m.prefix === f.modePrefix) ?? modes[0];
  const widths = mode?.widths ?? [];
  const usual = widths.filter((w) => Number(w) <= (USUAL_WIDTH[band] ?? 20));
  const encryption =
    band === '6g'
      ? f.encryption === 'none' || f.encryption === 'owe'
        ? 'owe'
        : 'sae'
      : // an open network of 6 GHz becomes one with a password, so nothing opens up by itself
        f.encryption === 'owe'
        ? 'sae-mixed'
        : f.encryption;
  return {
    ...f,
    band,
    modePrefix: mode?.prefix ?? 'NOHT',
    width: usual.at(-1) ?? widths[0] ?? '',
    requireMode: '',
    // phones look for a 6 GHz network on certain channels only, and 37 is one
    channel: band === '6g' ? '37' : 'auto',
    txpower: '',
    encryption,
    cipher: f.cipher !== '' && cipherFits(f.cipher, encryption) ? f.cipher : '',
  };
}

/** The radio on the band it was saved with: what depends on the band is as it was, a new name or password stays. */
export function moveBack(f: RadioForm, saved: RadioForm): RadioForm {
  const { band, modePrefix, width, requireMode, channel, txpower, encryption, cipher } = saved;
  return { ...f, band, modePrefix, width, requireMode, channel, txpower, encryption, cipher };
}
