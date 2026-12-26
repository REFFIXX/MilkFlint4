import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { ifaceRadios, isMloIface } from '@/lib/wifi-iface';
import { isGuestIface } from '../wifi-guest/guest';

export interface ApIface {
  name: string;
  ssid: string;
  device: string;
  disabled: boolean;
}

export interface RoamingForm {
  /** Apply FT/k/v to every AP interface (non-guest). */
  applyAll: boolean;
  /** Named wifi-iface sections to update when applyAll is false. */
  selected: string[];
  ieee80211r: boolean;
  /** Four hex digits, or empty: OpenWrt makes it from the Wi-Fi name, the same on every access point with that name. */
  mobilityDomain: string;
  ftOverDs: boolean;
  ieee80211k: boolean;
  bssTransition: boolean;
  usteer: boolean;
}

const isAp = (s: Section): boolean => s['.type'] === 'wifi-iface' && (str(s, 'mode') ?? 'ap') === 'ap';

/**
 * The access points roaming is written to: every one but the guest networks'
 * and the Multi-Link (MLO) network's. The MLO network is left as Networks &
 * radios set it: roaming between its own links is part of MLO already, and
 * Fast Transition on a multi-link access point is untested on this router.
 */
export function listApIfaces(wireless: Section[]): ApIface[] {
  return wireless
    .filter(isAp)
    .filter((s) => !isGuestIface(s) && !isMloIface(s))
    .map((s) => ({
      name: s['.name'],
      ssid: str(s, 'ssid') ?? s['.name'],
      device: ifaceRadios(s)[0] ?? '',
      disabled: bool(s, 'disabled'),
    }));
}

/** The Multi-Link (MLO) access points roaming leaves alone, for the page to say so. */
export function mloApIfaces(wireless: Section[]): ApIface[] {
  return wireless
    .filter((s) => isAp(s) && isMloIface(s) && !isGuestIface(s))
    .map((s) => ({
      name: s['.name'],
      ssid: str(s, 'ssid') ?? s['.name'],
      device: ifaceRadios(s).join(' '),
      disabled: bool(s, 'disabled'),
    }));
}

function roamingMeta(milkflint: Section[]): Section | undefined {
  return milkflint.find((s) => s['.name'] === 'roaming' || s['.type'] === 'roaming');
}

function sampleIface(wireless: Section[], aps: ApIface[], applyAll: boolean, selected: string[]): Section | undefined {
  const prefer = !applyAll && selected.length > 0 ? selected : aps.map((a) => a.name);
  for (const name of prefer) {
    const s = wireless.find((sec) => sec['.name'] === name);
    if (s !== undefined) return s;
  }
  return undefined;
}

function readUsteerEnabled(usteer: readonly Section[]): boolean {
  const sections = usteer.filter((s) => s['.type'] === 'usteer' || s['.name'] === 'usteer');
  const sec = sections.at(-1) ?? usteer.at(-1);
  if (sec === undefined) return false;
  if (str(sec, 'enabled') !== undefined) return bool(sec, 'enabled', true);
  if (str(sec, 'disabled') !== undefined) return !bool(sec, 'disabled', true);
  // Upstream /etc/init.d/usteer defaults ENABLED=1 when neither enabled nor disabled is set.
  return true;
}

export function readForm(wireless: Section[], usteer: Section[], milkflint: Section[] = []): RoamingForm {
  const aps = listApIfaces(wireless);
  const meta = roamingMeta(milkflint);
  const applyAll = meta === undefined ? true : bool(meta, 'apply_all', true);
  // When apply_all is off, keep an intentionally empty iface list empty —
  // do not fall back to every AP (that would re-apply roaming on next save).
  const saved = list(meta, 'iface').filter((n) => aps.some((a) => a.name === n));
  const allNames = aps.map((a) => a.name);
  const selected = applyAll ? allNames : saved;
  const sample = sampleIface(wireless, aps, applyAll, selected);
  const ft = bool(sample, 'ieee80211r');
  const domain = (str(sample, 'mobility_domain') ?? '').slice(0, 4).toLowerCase();
  return {
    applyAll,
    selected,
    ieee80211r: ft,
    // while roaming is off, the old default of this page is not somebody's choice
    mobilityDomain: !ft && domain === OLD_DOMAIN ? '' : domain,
    ftOverDs: bool(sample, 'ft_over_ds'),
    ieee80211k: bool(sample, 'ieee80211k'),
    bssTransition: bool(sample, 'bss_transition'),
    usteer: readUsteerEnabled(usteer),
  };
}

/** What this page wrote for every network up to 3.2.8. */
const OLD_DOMAIN = '4f57';

/**
 * usteer moves no device with a weak signal unless it is told to, and then it
 * sets a deadline. hostapd deletes the keys of a device with a deadline, so the
 * next access point refuses its Fast Transition (status 53). Without one, the
 * device keeps its keys and its connection. `uci-defaults` writes the same values.
 */
export const STEERING: Readonly<Record<string, string>> = {
  // ask, without a deadline
  aggressiveness: '1',
  // below -75 dBm, look for an access point that hears the device better ...
  roam_scan_snr: '-75',
  // ... by more than 10 dB
  signal_diff_threshold: '10',
  // nothing found: leave the device alone for a minute, not to drain its battery
  roam_scan_timeout: '60000',
};

export type Smooth = 'on' | 'off' | 'custom';

/** The page's one switch: all four parts of roaming on, none, or some of them. */
export function smoothState(form: RoamingForm): Smooth {
  const parts = [form.ieee80211r, form.ieee80211k, form.bssTransition, form.usteer];
  if (parts.every(Boolean)) return 'on';
  return parts.some(Boolean) ? 'custom' : 'off';
}

/** Every part of roaming on or off. On with no network chosen means every network. */
export function withSmooth(form: RoamingForm, on: boolean): RoamingForm {
  return {
    ...form,
    ieee80211r: on,
    ieee80211k: on,
    bssTransition: on,
    usteer: on,
    applyAll: form.applyAll || (on && form.selected.length === 0),
  };
}

/** What isn't at its usual value, for the fold over the advanced settings; undefined: nothing. */
export function unusual(form: RoamingForm): string | undefined {
  const out: string[] = [];
  if (smoothState(form) === 'custom') {
    if (!form.ieee80211r) out.push('802.11r off');
    if (!form.ieee80211k) out.push('802.11k off');
    if (!form.bssTransition) out.push('802.11v off');
    if (!form.usteer) out.push('steering off');
  }
  if (form.ieee80211r && form.mobilityDomain !== '') out.push(`roaming ID ${form.mobilityDomain}`);
  if (form.ieee80211r && form.ftOverDs) out.push('handoff over the cable');
  if (!form.applyAll) out.push('some networks only');
  return out.length === 0 ? undefined : out.join(', ');
}

export function validateMobilityDomain(v: string): string | undefined {
  if (v !== '' && !/^[0-9a-fA-F]{4}$/.test(v)) return 'Use exactly 4 hex digits (0–9, a–f), or leave it empty.';
  return undefined;
}

/** Block a save that would write roaming nowhere while “All AP networks” is off. */
export function validateSelection(form: RoamingForm): string | undefined {
  if (!form.applyAll && form.selected.length === 0) {
    return 'Select at least one network, or turn on All AP networks.';
  }
  return undefined;
}

function hadRoaming(s: Section | undefined): boolean {
  return bool(s, 'ieee80211r') || bool(s, 'ieee80211k') || bool(s, 'bss_transition');
}

export function toChanges(form: RoamingForm, wireless: Section[], usteer: Section[], milkflint: Section[] = []): Change[] {
  const changes: Change[] = [];
  const aps = listApIfaces(wireless);
  const targets = form.applyAll ? aps.map((a) => a.name) : form.selected.filter((n) => aps.some((a) => a.name === n));
  const targetSet = new Set(targets);

  const values: Record<string, string> = {
    ieee80211r: form.ieee80211r ? '1' : '0',
    ieee80211k: form.ieee80211k ? '1' : '0',
    bss_transition: form.bssTransition ? '1' : '0',
  };
  if (form.ieee80211r) {
    if (form.mobilityDomain !== '') values['mobility_domain'] = form.mobilityDomain.toLowerCase();
    values['ft_over_ds'] = form.ftOverDs ? '1' : '0';
    // Do not set nasid here: it must be unique per AP (PMK-R0 key holder).
    // When unset, hostapd uses the interface BSSID, which is unique.
  }

  for (const name of targets) {
    const perIface = { ...values };
    changes.push({ op: 'set', config: 'wireless', section: name, values: perIface });
    if (form.ieee80211r) {
      // Drop a shared mobility-domain nasid left by older MilkFlint builds.
      const existing = wireless.find((s) => s['.name'] === name);
      const nasid = str(existing, 'nasid')?.toLowerCase();
      const domain = str(existing, 'mobility_domain')?.toLowerCase();
      const drop: string[] = [];
      if (nasid !== undefined && (nasid === form.mobilityDomain.toLowerCase() || nasid === domain)) drop.push('nasid');
      if (form.mobilityDomain === '' && domain !== undefined) drop.push('mobility_domain');
      if (drop.length > 0) changes.push({ op: 'unset', config: 'wireless', section: name, options: drop });
    }
  }

  // Deselected APs that still have FT/k/v would keep roaming despite the UI.
  if (!form.applyAll) {
    for (const ap of aps) {
      if (targetSet.has(ap.name)) continue;
      const existing = wireless.find((s) => s['.name'] === ap.name);
      if (!hadRoaming(existing)) continue;
      changes.push({
        op: 'set',
        config: 'wireless',
        section: ap.name,
        values: { ieee80211r: '0', ieee80211k: '0', bss_transition: '0' },
      });
    }
  }

  // Only what nobody chose: somebody's own value stays.
  const steering = (sec: Section | undefined): Record<string, string> =>
    form.usteer ? Object.fromEntries(Object.entries(STEERING).filter(([option]) => str(sec, option) === undefined)) : {};
  const usteerSections = usteer.filter((s) => s['.type'] === 'usteer' || s['.name'] === 'usteer');
  const usteerEnabled = form.usteer ? '1' : '0';
  if (usteerSections.length > 0) {
    for (const sec of usteerSections) {
      changes.push({ op: 'set', config: 'usteer', section: sec['.name'], values: { enabled: usteerEnabled, ...steering(sec) } });
      if (str(sec, 'disabled') !== undefined) {
        changes.push({ op: 'unset', config: 'usteer', section: sec['.name'], options: ['disabled'] });
      }
    }
  } else if (form.usteer) {
    changes.push({
      op: 'add',
      config: 'usteer',
      type: 'usteer',
      values: { enabled: '1', ...steering(undefined) },
    });
  }

  // Persist which SSIDs get roaming so "All AP networks" survives reload.
  const meta = roamingMeta(milkflint);
  const metaValues: Record<string, string | string[]> = {
    apply_all: form.applyAll ? '1' : '0',
  };
  if (!form.applyAll) metaValues['iface'] = targets;
  if (meta === undefined) {
    changes.push({ op: 'add', config: 'milkflint', type: 'roaming', name: 'roaming', values: metaValues });
  } else {
    changes.push({ op: 'set', config: 'milkflint', section: meta['.name'], values: metaValues });
    if (form.applyAll && list(meta, 'iface').length > 0) {
      changes.push({ op: 'unset', config: 'milkflint', section: meta['.name'], options: ['iface'] });
    }
  }

  return changes;
}

/** Every Wi-Fi name this router sends, guest and Multi-Link networks too. */
export function ownNames(wireless: Section[]): string[] {
  return wireless.filter((s) => isAp(s) && !bool(s, 'disabled')).flatMap((s) => str(s, 'ssid') ?? []);
}

export interface Neighbor {
  node?: string | null | undefined;
  bssid?: string | null | undefined;
  ssid?: string | null | undefined;
  freq?: number | null | undefined;
}

export interface OtherAccessPoint {
  key: string;
  ssid: string;
  /** Its address on the network. */
  host: string;
  freq: number | undefined;
  /** This router has a network of that name: a device can move between them. */
  sameName: boolean;
}

const rank = (o: OtherAccessPoint): string => `${o.sameName ? '0' : '1'} ${o.host} ${String(o.freq ?? 0)}`;

/** The access points usteer hears from, those a device can move to first. */
export function otherAccessPoints(neighbors: readonly Neighbor[], own: readonly string[]): OtherAccessPoint[] {
  return neighbors
    .map((n, i) => ({
      key: `${n.node ?? ''} ${n.bssid ?? String(i)}`,
      ssid: n.ssid ?? 'Unknown name',
      host: n.node?.split('#')[0] ?? n.bssid ?? '',
      freq: n.freq ?? undefined,
      sameName: own.includes(n.ssid ?? ''),
    }))
    .sort((a, b) => rank(a).localeCompare(rank(b), undefined, { numeric: true }));
}
