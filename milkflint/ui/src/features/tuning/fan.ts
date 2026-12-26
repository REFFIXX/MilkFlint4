// The fan of the router: the CPU temperatures, in °C, at which it goes to low,
// medium, and high. The router checks them again (features/tuning/bin/fan.uc).
import { z } from 'zod';
import { call } from '@/lib/ubus';

export const fanSchema = z.object({
  temps: z.array(z.number()).length(3),
  /** 0 is off, 3 is high */
  level: z.number().nullish(),
  rpm: z.number().nullish(),
});
export type Fan = z.output<typeof fanSchema>;

export const FAN_SPEEDS = ['Low', 'Medium', 'High'] as const;

/** Quiet is the board's own, and the warmest that is allowed. */
export const FAN_MODES = [
  { id: 'quiet', label: 'Quiet (default)', temps: [60, 80, 110] },
  { id: 'cooler', label: 'Cooler', temps: [52, 65, 80] },
  { id: 'coolest', label: 'Coolest', temps: [45, 55, 70] },
] as const;

export function fanModeOf(temps: readonly number[]): string {
  return FAN_MODES.find((m) => m.temps.join(' ') === temps.join(' '))?.id ?? 'own';
}

/** Why the fan can't have these temperatures. */
export function fanError(temps: readonly string[]): string | undefined {
  const most = FAN_MODES[0].temps;
  const n = temps.map((t) => (/^\d{2,3}$/.test(t) ? Number(t) : NaN));
  if (n.length !== 3 || n.some((t) => Number.isNaN(t))) return 'Three whole numbers in °C.';
  const [low = 0, medium = 0, high = 0] = n;
  if (low < 45) return 'Low starts at 45 °C or more.';
  const late = n.findIndex((t, i) => t > (most[i] ?? 0));
  if (late >= 0) return `${FAN_SPEEDS[late] ?? ''} starts at ${String(most[late])} °C or less.`;
  if (medium < low + 5 || high < medium + 5) return 'Each speed starts at least 5 °C above the one before.';
  return undefined;
}

const ERRORS: Record<string, string> = {
  temperatures: 'The router refused these temperatures.',
  fan: 'The fan did not take these temperatures. It has its normal ones.',
  write: 'The router could not save this.',
};

export async function saveFan(temps: readonly number[]): Promise<Fan> {
  const [low, medium, high] = temps;
  const r = await call(
    'milkflint.tuning',
    'fan',
    { low, medium, high },
    z.object({ error: z.string().optional(), fan: fanSchema.nullish() }),
  );
  if (r.fan === undefined || r.fan === null) throw new Error(ERRORS[r.error ?? ''] ?? 'The router could not change the fan.');
  return r.fan;
}
