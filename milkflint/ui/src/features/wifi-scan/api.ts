import { z } from 'zod';
import { getIwinfo, getWirelessStatus, mloIfnames, ownApIfname } from '@/lib/api/wireless';
import { call } from '@/lib/ubus';
import { blockOf, widthOf } from '../wifi/channels';
import type { Radio } from './model';
import { bandOrder, channelMhz } from './spectrum';

const suites = z.object({ ciphers: z.array(z.string()), akm: z.array(z.string()) });

const network = z.object({
  bssid: z.string(),
  /** null: a hidden network (it doesn't say its name) */
  ssid: z.string().nullable(),
  /** The primary channel's centre. */
  mhz: z.number(),
  band: z.enum(['2g', '5g', '6g']),
  channel: z.number(),
  /** The whole channel: its width and centre (MHz). */
  width: z.number(),
  center: z.number(),
  /** dBm */
  signal: z.number().nullable(),
  seen_ms: z.number().optional(),
  /** The newest standard it offers: be (Wi-Fi 7), ax, ac, n or legacy. */
  standard: z.string(),
  security: z.object({
    /** The Privacy bit: with no WPA or RSN element, WEP. */
    privacy: z.boolean(),
    wpa: suites.nullish(),
    rsn: suites.extend({ mfp: z.string().nullable() }).nullish(),
  }),
  /** From its BSS Load element, when it sends one. */
  stations: z.number().nullish(),
  utilization: z.number().nullish(),
  country: z.string().nullish(),
  wps: z.object({ name: z.string().optional(), manufacturer: z.string().optional(), model: z.string().optional() }).nullish(),
  /** The radio (phy) that heard it. */
  radio: z.string(),
});
export type ScannedNetwork = z.output<typeof network>;

const radio = z.object({
  phy: z.string(),
  ifname: z.string().nullable(),
  band: z.string().nullable(),
  /** This router's channel on it while it scanned. */
  mhz: z.number().nullable(),
  width: z.number().nullish(),
  center: z.number().nullish(),
  error: z.string().nullable(),
  duration_ms: z.number().optional(),
});
export type ScannedRadio = z.output<typeof radio>;

const scanState = z.object({
  state: z.enum(['none', 'running', 'done', 'failed']),
  /** Epoch seconds, by the router's clock (`now`). */
  started: z.number().optional(),
  /** Monotonic/epoch milliseconds and sequence counter to disambiguate same-second scans. */
  started_ms: z.number().optional(),
  seq: z.number().optional(),
  pid: z.number().optional(),
  finished: z.number().optional(),
  now: z.number(),
  /** Access-point ifnames this scan was asked to listen on. */
  ifaces: z.array(z.string()).optional(),
  /** Pre-1.6.1 scans stored phy names; still accepted when reading old state. */
  phys: z.array(z.string()).optional(),
  radios: z.array(radio).optional(),
  networks: z.array(network).optional(),
});
export type ScanState = z.output<typeof scanState>;

/** Targets the running scan was asked for (ifnames, or legacy phys). */
export function scanTargets(state: Pick<ScanState, 'ifaces' | 'phys'> | undefined): string[] {
  return state?.ifaces ?? state?.phys ?? [];
}

/** Scan these access points for nearby networks, in the background on the router. */
export async function startScan(ifaces: readonly string[]): Promise<void> {
  const res = await call(
    'milkflint.wifiscan',
    'start',
    { ifaces },
    z.object({ started: z.boolean().optional(), error: z.string().optional() }),
  );
  if (res.error !== undefined) {
    if (res.error === 'busy') throw new Error('A scan is already running.');
    if (res.error === 'radar-busy')
      throw new Error('A 5 GHz radar scan is running. Wait for it to finish (or stop it), then try again.');
    throw new Error(`The router refused the scan (${res.error}).`);
  }
}

/** The last scan: running, or what it found. */
export function getScan(): Promise<ScanState> {
  return call('milkflint.wifiscan', 'results', {}, scanState);
}

/** This router's radios as they run now: their channel, width and whether they can scan. */
export async function loadRadios(): Promise<Radio[]> {
  const status = await getWirelessStatus();
  const mlo = mloIfnames(status);
  const radios = await Promise.all(
    Object.entries(status).map(async ([radio, r]): Promise<Radio | undefined> => {
      const band = r.config?.band;
      if (band !== '2g' && band !== '5g' && band !== '6g') return undefined;
      const aps = (r.interfaces ?? []).filter((i) => (i.config?.mode ?? 'ap') === 'ap' && i.ifname !== undefined);
      // radios that are off with no access point aren't Wi-Fi networks here (as on Networks & radios)
      if (r.disabled === true && aps.length === 0) return undefined;
      // its own access point: a Multi-Link one (ap-mld0) is shared by several radios, so it can't say which one to scan on
      const ifname = ownApIfname(r, mlo);
      const info = r.disabled === true || ifname === undefined ? undefined : await getIwinfo(ifname).catch(() => undefined);
      const width = widthOf(info?.htmode ?? r.config?.htmode);
      let span: [number, number] | undefined;
      if (info?.center_chan1 !== undefined) {
        const center = channelMhz(band, info.center_chan1);
        span = [center - width / 2, center + width / 2];
      } else if (info?.channel !== undefined) {
        const block = blockOf(band, info.channel, width);
        const first = block[0];
        const last = block.at(-1);
        if (first !== undefined && last !== undefined) {
          span = [channelMhz(band, first) - 10, channelMhz(band, last) + 10];
        }
      } else if (info?.frequency !== undefined) {
        span = [info.frequency - width / 2, info.frequency + width / 2];
      }
      const acsExclude = r.config?.['acs_exclude_dfs'];
      const acsExcludeDfs = acsExclude === true || acsExclude === '1' || acsExclude === 1;
      const staOnly = aps.length === 0 && (r.interfaces ?? []).some((i) => i.config?.mode === 'sta');
      return {
        radio,
        band,
        phy: r.iwinfo?.phy,
        ifname,
        online: info?.frequency !== undefined,
        auto: String(r.config?.channel ?? 'auto') === 'auto',
        channel: info?.channel,
        span,
        width,
        country: r.config?.country,
        acsExcludeDfs,
        staOnly,
        ssids: aps.flatMap((i) => (i.config?.ssid === undefined ? [] : [i.config.ssid])),
      };
    }),
  );
  return radios.filter((r): r is Radio => r !== undefined).sort((a, b) => bandOrder.indexOf(a.band) - bandOrder.indexOf(b.band));
}
