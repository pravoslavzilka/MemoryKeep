import { useEffect, useState } from 'react';

import { MAP_STYLE_URL } from '../../config';

import { ownMapStyle } from './ownStyle';

/** Place names in Slovak where the map data has them, else the local name. */
const SLOVAK_NAME = ['coalesce', ['get', 'name:sk'], ['get', 'name:latin'], ['get', 'name']];

const isEnglishName = (e: unknown) =>
  Array.isArray(e) && e[0] === 'coalesce' && JSON.stringify(e[1]) === JSON.stringify(['get', 'name_en']);

/** The label expression with English names swapped for Slovak ones; null when it has none. */
export function slovakTextField(expr: unknown): unknown {
  let changed = false;
  const walk = (e: unknown): unknown => {
    if (isEnglishName(e)) {
      changed = true;
      return SLOVAK_NAME;
    }
    return Array.isArray(e) ? e.map(walk) : e;
  };
  const out = walk(expr);
  return changed ? out : null;
}

interface StyleJson {
  layers?: { layout?: Record<string, unknown> }[];
}

/** Rewrites every label layer of a style to Slovak names (in place). */
export function localizeStyle<T extends StyleJson>(style: T): T {
  for (const layer of style.layers ?? []) {
    const field = layer.layout?.['text-field'];
    const sk = field === undefined ? null : slovakTextField(field);
    if (sk) layer.layout!['text-field'] = sk;
  }
  return style;
}

let cached: object | null = null;
let pending: Promise<object | null> | null = null;

/**
 * The map style with Slovak labels (native maps take the style object). Until it has been
 * fetched, or when offline, the plain style URL is used.
 */
export function useMapStyle(): string | object {
  const [style, setStyle] = useState<string | object>(() => (cached ??= ownMapStyle()) ?? MAP_STYLE_URL);
  useEffect(() => {
    if (cached) return;
    pending ??= fetch(MAP_STYLE_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: StyleJson | null) => (cached = json ? localizeStyle(json) : null))
      .catch(() => null);
    let live = true;
    void pending.then((s) => {
      if (live && s) setStyle(s);
    });
    return () => {
      live = false;
    };
  }, []);
  return style;
}
