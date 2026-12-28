// What a person sees of the automatic undo (lib/undo): nothing while the
// router answers, a countdown when it doesn't, and word of a change that the
// router took back.
import { FlaskConicalIcon, LoaderCircleIcon, Undo2Icon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { Toast } from '@/components/apply-status';
import { Button } from '@/components/ui/button';
import { dismissUndone, endTrial, keepTrial, timeLeft, undoneText, useUndo } from '@/lib/undo';

export function UndoNotice(): ReactElement | null {
  const undo = useUndo();
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  const counting = undo.phase === 'lost' || undo.phase === 'trial';
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [counting]);
  if (undo.phase === 'idle') return null;
  const left = undo.phase === 'undone' ? 0 : undo.until - now;
  const act = (what: () => Promise<void>): void => {
    setFailed(false);
    what().catch(() => {
      setFailed(true);
    });
  };
  return (
    <div data-undo-notice="" className="pointer-events-none fixed inset-x-4 bottom-24 z-[61] flex justify-end sm:inset-x-6">
      {undo.phase === 'undone' ? (
        <Toast tone="warning" icon={<Undo2Icon />} title="Your last change was undone" onClose={dismissUndone}>
          {undo.trial
            ? 'You did not keep it, so everything is as it was before.'
            : `After the change, nobody could reach the router, so it put the ${undoneText(undo.configs)} settings back.`}
        </Toast>
      ) : undo.phase === 'trial' && !undo.ending && left > 0 ? (
        <Toast tone="info" icon={<FlaskConicalIcon />} title="You are trying your change">
          <p>
            Look around. The old settings come back by themselves in <span className="font-medium tabular">{timeLeft(left)}</span>
            .{failed && <span className="text-destructive"> The router didn’t answer. Try again.</span>}
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                act(keepTrial);
              }}
            >
              Keep it
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                act(endTrial);
              }}
            >
              Undo now
            </Button>
          </div>
        </Toast>
      ) : undo.phase === 'lost' && left > 0 ? (
        <Toast tone="warning" icon={<LoaderCircleIcon className="animate-spin" />} title="The router doesn’t answer">
          {undo.wifi
            ? 'If this device was on the Wi-Fi you changed, join it again now. If you can’t, the router undoes the change in'
            : 'If it stays that way, the router undoes the change in'}{' '}
          <span className="font-medium tabular">{timeLeft(left)}</span>.
        </Toast>
      ) : (
        <Toast tone="info" icon={<LoaderCircleIcon className="animate-spin" />} title="Undoing the change…">
          The router is putting the old settings back. Join your old Wi-Fi or network if this device doesn’t do it by itself.
        </Toast>
      )}
    </div>
  );
}
