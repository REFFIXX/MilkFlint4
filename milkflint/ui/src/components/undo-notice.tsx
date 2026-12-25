// What a person sees of the automatic undo (lib/undo): nothing while the
// router answers, a countdown when it doesn't, and word of a change that the
// router took back.
import { LoaderCircleIcon, Undo2Icon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { Toast } from '@/components/apply-status';
import { dismissUndone, timeLeft, undoneText, useUndo } from '@/lib/undo';

export function UndoNotice(): ReactElement | null {
  const undo = useUndo();
  const [now, setNow] = useState(() => Date.now());
  const counting = undo.phase === 'lost';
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
  const left = undo.phase === 'lost' ? undo.until - now : 0;
  return (
    <div data-undo-notice="" className="pointer-events-none fixed inset-x-4 bottom-24 z-[61] flex justify-end sm:inset-x-6">
      {undo.phase === 'undone' ? (
        <Toast tone="warning" icon={<Undo2Icon />} title="Your last change was undone" onClose={dismissUndone}>
          Nobody could reach the router after it, so the router put the {undoneText(undo.configs)} settings back.
        </Toast>
      ) : left > 0 ? (
        <Toast tone="warning" icon={<LoaderCircleIcon className="animate-spin" />} title="The router doesn’t answer">
          {undo.wifi
            ? 'If this device was on the Wi-Fi that you changed, join it again now. If you can’t, the router undoes the change by itself in'
            : 'If it stays that way, the router undoes the change by itself in'}{' '}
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
