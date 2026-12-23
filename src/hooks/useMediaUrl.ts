import { useEffect, useState } from 'react';

import type { UUID, VariantKind } from '@/domain/types';
import { getRepos } from '@/repos';

// Module-level cache so recycled grid cells show images immediately.
const cache = new Map<string, string | null>();
const listeners = new Set<(mediaId: string) => void>();

let subscribed = false;
function ensureInvalidation() {
  if (subscribed) return;
  subscribed = true;
  getRepos().events.subscribe((c) => {
    if (c.topic !== 'media' || !c.id) return;
    for (const key of [...cache.keys()]) if (key.startsWith(`${c.id}:`)) cache.delete(key);
    for (const l of listeners) l(c.id);
  });
}

/** URL of the best available variant (first in `prefer` order), or null. */
export function useMediaUrl(mediaId: UUID | null | undefined, prefer: VariantKind[]): string | null {
  const key = mediaId ? `${mediaId}:${prefer.join(',')}` : '';
  const [state, setState] = useState<{ key: string; url: string | null }>({ key: '', url: null });

  useEffect(() => {
    if (!mediaId) return;
    ensureInvalidation();
    let alive = true;
    const fetchUrl = () => {
      if (cache.get(key)) return; // known URL; a null entry is re-checked
      void getRepos()
        .mediaRepo.getVariantUrl(mediaId, key.slice(key.indexOf(':') + 1).split(',') as VariantKind[])
        .then((r) => {
          cache.set(key, r?.url ?? null);
          if (alive) setState({ key, url: r?.url ?? null });
        });
    };
    fetchUrl();
    const onChange = (id: string) => {
      if (id === mediaId) fetchUrl();
    };
    listeners.add(onChange);
    return () => {
      alive = false;
      listeners.delete(onChange);
    };
  }, [mediaId, key]);

  if (!key) return null;
  return cache.get(key) ?? (state.key === key ? state.url : null);
}
