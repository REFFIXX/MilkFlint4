// The save flow every settings page uses: stage the changes and apply them
// at once. Before a change that can lock a person out, the router keeps a
// copy and goes back to it unless a page reaches the router again (lib/undo).
// That runs beside the page: a save is done as soon as it's applied. A
// firewall change is also applied with rpcd's rollback armed, and undone at
// once if nft won't load it, rather than kept for the next reload or boot to
// fail on.
import { useCallback, useState } from 'react';
import { applyUnchecked, applyWithRollback, type Change, confirm, firewallError, rollback, stage } from '@/lib/api/uci';
import { armUndo, cancelUndo, undoPlan, watchUndo } from '@/lib/undo';
import { errorMessage } from '@/lib/utils';

/** How long rpcd keeps a firewall change's rollback armed while nft checks it. */
const FIREWALL_ROLLBACK_SECONDS = 60;

export type ApplyState =
  | { phase: 'idle' }
  | { phase: 'applying' }
  | { phase: 'done'; nothingChanged: boolean; note?: string | undefined }
  /** `undoMinutes`: how long the person has to open the new address before the router goes back */
  | { phase: 'moved'; url: string; undoMinutes?: number | undefined }
  | {
      phase: 'failed';
      message: string;
      /** Optional custom heading (defaults to "Couldn’t save"). */
      title?: string | undefined;
      /** Optional recovery hint (defaults to reassuring previous config was kept unless warning/partial). */
      hint?: string | undefined;
      /** 'warning' for partial saves (committed but service/readback lagged); defaults to 'destructive'. */
      tone?: 'warning' | 'destructive' | undefined;
    };

/** What nft finds wrong with the firewall config; undefined when it loads, or when the check can't run. */
async function firewallFault(): Promise<string | undefined> {
  try {
    return await firewallError();
  } catch {
    return undefined;
  }
}

/** For a change with something worth saying once it's applied (a radar check that keeps a network off for a while). */
export interface ApplyOptions {
  note?: string;
  /**
   * After UCI is committed. A disabled init script does not start because a
   * config says enabled=1; pages that write such a config start or stop the
   * service here, and a failure is shown instead of a save that did nothing.
   */
  after?: () => Promise<void>;
}

export function useApply(onApplied?: () => void): {
  state: ApplyState;
  apply: (changes: readonly Change[], options?: ApplyOptions) => Promise<boolean>;
  applyAndMove: (changes: readonly Change[], newUrl: string) => Promise<void>;
  reset: () => void;
} {
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });

  const apply = useCallback(
    async (changes: readonly Change[], options?: ApplyOptions): Promise<boolean> => {
      setState({ phase: 'applying' });
      const plan = undoPlan(changes, { radar: options?.note !== undefined });
      let armed = false;
      try {
        // a firewall that already fails its check isn't this change's doing: then it's applied like the rest
        const checkFirewall = changes.some((c) => c.config === 'firewall') && (await firewallFault()) === undefined;
        await stage(changes);
        armed = plan !== undefined && (await armUndo(plan));
        const applied = checkFirewall ? await applyWithRollback(FIREWALL_ROLLBACK_SECONDS) : await applyUnchecked();
        if (!applied) {
          if (armed) await cancelUndo();
          setState({ phase: 'done', nothingChanged: true });
          return true;
        }
        if (checkFirewall) {
          const fault = await firewallFault();
          if (fault !== undefined) {
            await rollback();
            if (armed) await cancelUndo();
            setState({ phase: 'failed', message: `The firewall couldn’t load this (${fault}), so it was undone.` });
            return false;
          }
          await confirm();
        }
        if (armed && plan !== undefined) watchUndo(plan.seconds, plan.configs.includes('wireless'));
        if (options?.after !== undefined) {
          try {
            await options.after();
          } catch (err) {
            setState({
              phase: 'failed',
              title: 'Saved, but service didn’t update',
              hint: 'Your UCI settings were saved — check Logs or retry toggling the service.',
              tone: 'warning',
              message: errorMessage(err),
            });
            onApplied?.();
            return false;
          }
        }
        setState({ phase: 'done', nothingChanged: false, note: options?.note });
        onApplied?.();
        return true;
      } catch (err) {
        // the router may have applied it and be out of reach now
        if (armed && plan !== undefined) watchUndo(plan.seconds, plan.configs.includes('wireless'));
        setState({ phase: 'failed', message: errorMessage(err) });
        return false;
      }
    },
    [onApplied],
  );

  // Changes that move the router (new LAN address): the user continues at
  // the new address.
  const applyAndMove = useCallback(async (changes: readonly Change[], newUrl: string): Promise<void> => {
    setState({ phase: 'applying' });
    try {
      await stage(changes);
      const plan = undoPlan(changes, { moves: true });
      // the page at the new address confirms (resumeUndo), as this one can't reach it
      const undo = plan !== undefined && (await armUndo(plan));
      await applyUnchecked();
      setState({ phase: 'moved', url: newUrl, undoMinutes: undo ? Math.round(plan.seconds / 60) : undefined });
    } catch (err) {
      setState({ phase: 'failed', message: errorMessage(err) });
    }
  }, []);

  const reset = useCallback(() => {
    setState({ phase: 'idle' });
  }, []);

  return { state, apply, applyAndMove, reset };
}
