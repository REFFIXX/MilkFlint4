// Fetch now and then every `intervalMs`, pausing while the tab is hidden.
// Keeps showing the last good data when a refresh fails. When `key` changes
// (what the fetcher asks for), it fetches straight away, and data fetched
// for another key is never returned.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Poll<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  refreshing: boolean;
  refresh: () => void;
}

export function usePoll<T>(fetcher: () => Promise<T>, intervalMs: number, key = '', enabled = true): Poll<T> {
  const [result, setResult] = useState<{ key: string; data: T }>();
  const [errorState, setErrorState] = useState<{ key: string; error: unknown }>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fetcherRef = useRef(fetcher);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let inFlight = false;
    let timer: number | undefined;

    const run = async (manual = false): Promise<void> => {
      if (inFlight) return;
      inFlight = true;
      if (manual) setRefreshing(true);
      try {
        const data = await fetcherRef.current();
        if (!cancelled) {
          setResult({ key, data });
          setErrorState(undefined);
        }
      } catch (err) {
        if (!cancelled) setErrorState({ key, error: err });
      } finally {
        inFlight = false;
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
          if (!document.hidden && timer === undefined)
            timer = window.setTimeout(() => {
              timer = undefined;
              void run();
            }, intervalMs);
        }
      }
    };

    const onVisibility = (): void => {
      if (!document.hidden && timer === undefined && !inFlight) void run();
      if (document.hidden && timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    if (!document.hidden) void run(tick > 0);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs, tick, key, enabled]);

  const refresh = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  const current = result?.key === key ? result.data : undefined;
  const error = errorState?.key === key ? errorState.error : undefined;
  return {
    data: current,
    error,
    loading: enabled && (loading || (current === undefined && error === undefined)),
    refreshing: enabled && refreshing,
    refresh,
  };
}
