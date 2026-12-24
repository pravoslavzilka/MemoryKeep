import type { FeatureCollection } from 'geojson';

import type { MapLabel, MapLine, MapPoint } from './types';

type FC = FeatureCollection;

/** Day pins go to their own (never clustered) source; everything else to the points source. */
export function pointsToGeoJSON(points: MapPoint[], which: 'points' | 'days' = 'points'): FC {
  return {
    type: 'FeatureCollection',
    features: points
      .filter((p) => (p.kind === 'day') === (which === 'days'))
      .map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { id: p.id, kind: p.kind, color: p.color, title: p.title ?? '', icon: p.icon ?? '', dim: p.dim ? 1 : 0 },
      })),
  };
}

export function linesToGeoJSON(lines: MapLine[]): FC {
  return {
    type: 'FeatureCollection',
    features: lines
      .filter((l) => l.coords.length >= 2)
      .map((l) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: l.coords.map((c) => [c.lon, c.lat]) },
        properties: { id: l.id, color: l.color, dim: l.dim ? 1 : 0, style: l.style ?? 'track' },
      })),
  };
}

export function labelsToGeoJSON(labels: MapLabel[]): FC {
  return {
    type: 'FeatureCollection',
    features: labels.map((l) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [l.lon, l.lat] },
      properties: { id: l.id, text: l.text, color: l.color, dim: l.dim ? 1 : 0 },
    })),
  };
}

export function pinToGeoJSON(pin: { lat: number; lon: number } | null | undefined): FC {
  return {
    type: 'FeatureCollection',
    features: pin ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [pin.lon, pin.lat] }, properties: {} }] : [],
  };
}
