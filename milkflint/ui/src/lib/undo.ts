// Automatic undo for a change that can lock a person out. The router keeps a
// copy of the settings (features/undo on the router), and puts it back unless
// a page confirms in time that the router still answers. The page does that
// by itself: a person sees something only when the router doesn't answer.
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { Change } from '@/lib/api/uci';
import { call } from '@/lib/ubus';

/** The settings that decide whether a device can reach this page. */
export const RISKY_CONFIGS = ['network', 'wireless', 'firewall', 'uhttpd'] as const;

/** Most changes: the time without an answer until the router goes back. */
export const UNDO_SECONDS = 60;
/** Wi-Fi, HTTPS, and a new address: a person may have to join or sign in again first. */
export const UNDO_SECONDS_REJOIN = 180;
/** A radar check keeps a 5 GHz network off for up to 10 minutes. */
export const UNDO_SECONDS_RADAR = 900;
/** The old settings stay in force for some seconds after a save, and an answer then proves nothing. */
export const SETTLE_MS = 8000;
const RETRY_MS = 2000;

const riskySet: ReadonlySet<string> = new Set(RISKY_CONFIGS);

/** What to keep a copy of for a save, and for how long; undefined when it can't lock anyone out. */
export function undoPlan(
  changes: readonly Pick<Change, 'config'>[],
  { moves = false, radar = false }: { moves?: boolean; radar?: boolean } = {},
): { configs: string[]; seconds: number } | undefined {
  const configs = [...new Set(changes.map((c) => c.config))].sort();
  if (!configs.some((c) => riskySet.has(c))) return undefined;
  const wifi = configs.includes('wireless');
  const seconds =
    wifi && radar ? UNDO_SECONDS_RADAR : moves || wifi || configs.includes('uhttpd') ? UNDO_SECONDS_REJOIN : UNDO_SECONDS;
  return { configs, seconds };
}

export type UndoState =
  | { phase: 'idle' }
  /** The router doesn't answer. `until` is by this device's clock. */
  | { phase: 'lost'; until: number; wifi: boolean }
  /** The router put the old settings back. */
  | { phase: 'undone'; configs: string[] };

let state: UndoState = { phase: 'idle' };
const listeners = new Set<() => void>();
function setState(next: UndoState): void {
  state = next;
  for (const l of listeners) l();
}
export function useUndo(): UndoState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

const statusReply = z.object({
  left: z.number().nullable(),
  undone: z
    .object({ configs: z.array(z.string()) })
    .loose()
    .nullable(),
});
const confirmChange = (): Promise<{ in_time: boolean }> =>
  call('milkflint.undo', 'confirm', {}, z.object({ in_time: z.boolean() }));

// one watch at a time: a newer save, or a cancel, ends the one before
let watch = 0;

/**
 * Have the router keep a copy before a risky save. A router that can't (its
 * storage is full, say) must not stop the save: then there is no undo, as before.
 */
export async function armUndo(plan: { configs: string[]; seconds: number }): Promise<boolean> {
  watch++;
  const reply = await call('milkflint.undo', 'arm', plan, z.object({ armed: z.boolean().optional() }).loose()).catch(
    () => undefined,
  );
  return reply?.armed === true;
}

/** The save failed and the settings are the old ones: nothing to undo. */
export async function cancelUndo(): Promise<void> {
  watch++;
  await confirmChange().catch(() => undefined);
}

/** Confirm once the change is in force and the router still answers. */
export function watchUndo(seconds: number, wifi: boolean, settleMs = SETTLE_MS): void {
  const mine = ++watch;
  const until = Date.now() + seconds * 1000;
  // A page that closes, or a phone that locks, confirms at once if it still can: nobody is locked out then.
  const leaving = (): void => {
    if (document.visibilityState === 'hidden' && mine === watch) void confirmChange().then(finish, () => undefined);
  };
  const finish = (): void => {
    document.removeEventListener('visibilitychange', leaving);
    if (mine !== watch) return;
    watch++;
    setState({ phase: 'idle' });
  };
  const check = async (): Promise<void> => {
    if (mine !== watch) {
      document.removeEventListener('visibilitychange', leaving);
      return;
    }
    try {
      const { in_time } = await confirmChange();
      finish();
      if (!in_time) await lookForUndone();
    } catch {
      if (mine !== watch) return;
      setState({ phase: 'lost', until, wifi });
      window.setTimeout(() => void check(), RETRY_MS);
    }
  };
  document.addEventListener('visibilitychange', leaving);
  window.setTimeout(() => void check(), settleMs);
}

async function lookForUndone(): Promise<void> {
  const { undone } = await call('milkflint.undo', 'status', {}, statusReply);
  if (undone !== null) setState({ phase: 'undone', configs: undone.configs });
}

/**
 * When the page opens: a change may wait for a confirmation (the router moved
 * to a new address, or the person joined the new Wi-Fi with another device).
 * Being here is the proof that nobody is locked out.
 */
export async function resumeUndo(): Promise<void> {
  try {
    const s = await call('milkflint.undo', 'status', {}, statusReply);
    if (s.undone !== null) setState({ phase: 'undone', configs: s.undone.configs });
    else if (s.left !== null && s.left > 0) watchUndo(s.left, false);
  } catch {
    // an older router, or none: the pages say so themselves
  }
}

export function dismissUndone(): void {
  setState({ phase: 'idle' });
  void call('milkflint.undo', 'seen', {}, z.object({ ok: z.boolean() })).catch(() => undefined);
}

/**
 * For a page whose save is a call to the router and not a list of changes
 * (Performance Tuning): the same copy before it, and the same check after.
 */
export async function withUndo<T>(configs: string[], save: () => Promise<T>): Promise<T> {
  const plan = undoPlan(configs.map((config) => ({ config })));
  const armed = plan !== undefined && (await armUndo(plan));
  try {
    return await save();
  } finally {
    if (armed) watchUndo(plan.seconds, configs.includes('wireless'));
  }
}

const NAMES: Record<string, string> = { network: 'network', wireless: 'Wi-Fi', firewall: 'firewall', uhttpd: 'HTTPS' };

/** "network and Wi-Fi" for the settings that went back; "last" when none has a name people know. */
export function undoneText(configs: readonly string[]): string {
  const known = configs.flatMap((c) => NAMES[c] ?? []);
  return known.length === 0
    ? 'last'
    : known.length === 1
      ? (known[0] ?? '')
      : `${known.slice(0, -1).join(', ')} and ${known.at(-1) ?? ''}`;
}

export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}
