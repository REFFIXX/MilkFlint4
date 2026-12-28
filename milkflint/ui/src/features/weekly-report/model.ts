import { LOCALE } from '@/lib/locale';
import type { Week } from './api';

/** "December 21 – 27". */
export function weekLabel(w: Pick<Week, 'start'>): string {
  const day = (t: number, opts: Intl.DateTimeFormatOptions): string => new Date(t * 1000).toLocaleDateString(LOCALE, opts);
  // noon: a change to or from summer time in the week does not move the day
  const from = w.start + 12 * 3600;
  const to = from + 6 * 86400;
  const sameMonth = day(from, { month: 'numeric' }) === day(to, { month: 'numeric' });
  return `${day(from, { day: 'numeric', month: 'long' })} – ${day(to, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' })}`;
}

/** The share of the counted time that the internet was there, 0 to 1. */
export function uptime(w: Pick<Week, 'since' | 'end' | 'offline'>): number {
  const counted = w.end - w.since;
  return counted <= 0 ? 1 : Math.min(1, Math.max(0, 1 - w.offline / counted));
}

/** How this week's data use compares with the week before; undefined when a week is not complete. */
export function change(
  now: Pick<Week, 'down' | 'up'>,
  before: Pick<Week, 'down' | 'up' | 'since' | 'start'> | undefined,
): number | undefined {
  if (before === undefined || before.since - before.start > 86400) return undefined;
  const old = before.down + before.up;
  return old === 0 ? undefined : (now.down + now.up) / old - 1;
}
