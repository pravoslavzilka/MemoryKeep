import { useEffect, useRef, useState } from 'react';

import { getRepos, type ChangeTopic, type Repos } from '@/repos';

interface Options {
  /** Re-run when a change on one of these topics happens (default: all). */
  topics?: ChangeTopic[];
  /** Only react to changes of this trip (changes without a tripId always count). */
  tripId?: string;
}

type Key = string | number | boolean | null | undefined;

interface State<T> {
  key: string;
  data: T | undefined;
  error: Error | null;
}

/**
 * Runs `load` against the repositories and re-runs it (debounced) whenever the
 * repositories report a relevant change — so screens stay live during imports.
 * `deps` identify the query: when they change, data resets to undefined until reloaded.
 */
export function useRepoQuery<T>(load: (repos: Repos) => Promise<T>, deps: Key[], options: Options = {}) {
  const key = deps.map(String).join('\u0000');
  const [state, setState] = useState<State<T>>({ key: '\u0001', data: undefined, error: null });
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const topicsKey = options.topics?.join(',') ?? '';
  const { tripId } = options;

  useEffect(() => {
    let alive = true;
    let seq = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      const id = ++seq;
      loadRef.current(getRepos()).then(
        (data) => {
          if (alive && id === seq) setState({ key, data, error: null });
        },
        (e: unknown) => {
          if (alive && id === seq)
            setState((s) => ({ key, data: s.key === key ? s.data : undefined, error: e instanceof Error ? e : new Error(String(e)) }));
        },
      );
    };
    run();
    const topics = topicsKey ? topicsKey.split(',') : null;
    const unsubscribe = getRepos().events.subscribe((change) => {
      if (topics && !topics.includes(change.topic)) return;
      if (tripId && change.tripId && change.tripId !== tripId) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 250);
    });
    return () => {
      alive = false;
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [key, topicsKey, tripId, nonce]);

  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    loading: !current,
    reload: () => setNonce((n) => n + 1),
  };
}
