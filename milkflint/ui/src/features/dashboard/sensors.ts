// The temperature sensors as Home shows them (the Temperatures widget and
// its tile): what each measures, in words, and the history the router
// records (every 10 s, kept in RAM), so it's there when the page opens.
import { type Poll, usePoll } from '@/hooks/use-poll';
import type { Stats } from '@/lib/api/stats';
import { sharedCall } from '@/lib/shared-call';
import { getSensorHistory, SAMPLE_SENSOR, type SensorHistory, type SensorSample } from './api';
import type { Dashboard } from './use-dashboard';

/** The recorder's interval, if it doesn't say. */
export const STEP_S = 10;

type Sensor = Stats['temperatures'][number];

/**
 * The band that a radio's sensor belongs to. The Flint 4's three radios are one phy, and the
 * driver ends each sensor's name with the radio's number: mt7996_phy0.1 is 5 GHz.
 */
export function sensorBand(
  t: Pick<Sensor, 'name' | 'wiphy'>,
  radios: readonly { phy: string | undefined; band: string | undefined }[],
): string | undefined {
  const radio = /^mt7996_phy\d+\.(\d)$/.exec(t.name)?.[1];
  if (radio !== undefined) return ['2.4 GHz', '5 GHz', '6 GHz'][Number(radio)];
  return radios.find((r) => r.phy === t.wiphy)?.band;
}

/** "WAN port", "LAN 1 port", "Wi-Fi 5 GHz", "CPU": what the sensor measures, rather than its driver's name. */
export function sensorLabel(t: Sensor, d: Pick<Dashboard, 'wan' | 'radios'>): string {
  if (typeof t.port === 'string') {
    if (t.port === d.wan?.device || t.port === d.wan?.l3_device) return 'WAN port';
    const lan = /^lan(\d+)$/.exec(t.port);
    return lan === null ? `Port ${t.port}` : `LAN ${lan[1] ?? ''} port`;
  }
  if (typeof t.wiphy === 'string') {
    const band = sensorBand(t, d.radios);
    return band === undefined ? `Wi-Fi (${t.wiphy})` : `Wi-Fi ${band}`;
  }
  return /cpu/i.test(t.name) ? 'CPU' : t.name;
}

/** One value per `step` seconds over the window, oldest first; gaps where nothing was recorded. */
export function slotted(
  samples: readonly SensorSample[],
  name: string,
  now: number,
  slots: number,
  step: number,
): (number | undefined)[] {
  const out: (number | undefined)[] = Array.from({ length: slots }, () => undefined);
  const start = now - (slots - 1) * step;
  for (const s of samples) {
    const i = Math.round((s.t - start) / step);
    const v = s.c[name];
    if (i >= 0 && i < slots && v !== undefined) out[i] = v;
  }
  return out;
}

/** `pnpm dev` on the VM: sample sensors (use-dashboard.ts), with a sample history to match. */
export function sampleSensors(sensors: readonly Sensor[]): boolean {
  return import.meta.env.DEV && sensors.length > 0 && sensors.every((t) => t.name.startsWith(SAMPLE_SENSOR));
}

// one call for the Temperatures widget and its tile (and any repeat)
const readHistory = sharedCall(getSensorHistory);

/** The recorded history, polled at the recorder's pace. */
export function useSensorHistory(sensors: readonly Sensor[]): Poll<SensorHistory> {
  const sample = sampleSensors(sensors);
  return usePoll(
    async (): Promise<SensorHistory> => (sample ? (await import('@/dev/sample-sensors')).sampleHistory(sensors) : readHistory()),
    STEP_S * 1000,
    sample ? 'sample' : '',
  );
}
