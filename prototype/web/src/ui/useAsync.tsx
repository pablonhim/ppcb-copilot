/**
 * Load-once-and-reload data hook.
 *
 * Every screen needs the same three states and the same two hazards handled:
 * a component that unmounts mid-request must not set state, and a reload must
 * not be overtaken by the request it replaced. Doing that per screen is how a
 * stale render or a React warning creeps in, so it is done once here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Async<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): Async<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  // Monotonic request id: only the newest response is allowed to win.
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  useEffect(() => {
    const id = ++seq.current;
    let live = true;
    setLoading(true);
    run()
      .then((d) => { if (live && id === seq.current) { setData(d); setError(null); } })
      .catch((e) => {
        if (live && id === seq.current) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => { if (live && id === seq.current) setLoading(false); });
    return () => { live = false; };
  }, [run, tick]);

  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

/** The alert box the vanilla client used for a failed load. */
export function ErrorBox({ error }: { error: string }) {
  return <div className="alert">{error}</div>;
}

export function Loading({ what }: { what: string }) {
  return <div className="loading">LOADING {what.toUpperCase()}…</div>;
}
