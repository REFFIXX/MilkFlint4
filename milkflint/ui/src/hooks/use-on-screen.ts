// Calls back when an element scrolls into or out of view: an animation that nobody sees can stop.
import { type RefObject, useEffect } from 'react';

export function useOnScreen(ref: RefObject<Element | null>, onChange: (visible: boolean) => void): void {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry !== undefined) onChange(entry.isIntersecting);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref, onChange]);
}
