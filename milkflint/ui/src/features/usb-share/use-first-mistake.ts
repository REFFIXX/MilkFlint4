import { type RefObject, useEffect, useState } from 'react';

/** Gives a function that moves the focus to the first mistake in the form, after the page shows it. */
export function useFirstMistake(form: RefObject<HTMLFormElement | null>): () => void {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (count === 0) return;
    const field = form.current?.querySelector<HTMLElement>('[aria-invalid=true]');
    (field ?? form.current?.querySelector<HTMLElement>('[data-mistake]'))?.focus();
  }, [count, form]);
  return () => {
    setCount((n) => n + 1);
  };
}
