import { useEffect, useState } from 'react';

import { geocodePlaces, type Place } from '@/lib/geocode';

interface State {
  query: string;
  places: Place[];
  error: string | null;
}

/** Places matching `query` (≥ 3 characters), looked up online. */
export function usePlaces(query: string) {
  const q = query.trim();
  const enabled = q.length >= 3;
  const [state, setState] = useState<State>({ query: '', places: [], error: null });

  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    geocodePlaces(q, abort.signal).then(
      (places) => setState({ query: q, places, error: null }),
      (e: unknown) => {
        if (!abort.signal.aborted) setState({ query: q, places: [], error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => abort.abort();
  }, [q, enabled]);

  const current = enabled && state.query === q;
  return {
    places: current ? state.places : [],
    error: current ? state.error : null,
    loading: enabled && !current,
  };
}
