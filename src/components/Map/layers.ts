// MapLibre style-spec layers shared by the web (maplibre-gl) and native
// (@maplibre/maplibre-react-native) maps. Sources are attached by each implementation.
import type { CircleLayerSpecification, LineLayerSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { MAP_FONT_BOLD } from '@/config';

export const SOURCE = { points: 'mk-points', lines: 'mk-lines', labels: 'mk-labels', pin: 'mk-pin' } as const;

type NoSource<T> = Omit<T, 'source'>;

const fade = (on: number, off: number) => ['case', ['==', ['get', 'dim'], 1], off, on] as unknown as number;

export const lineLayers: NoSource<LineLayerSpecification>[] = [
  {
    id: 'mk-lines-casing',
    type: 'line',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': fade(0.9, 0.2) },
  },
  {
    id: 'mk-lines',
    type: 'line',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': fade(0.95, 0.2) },
  },
];

const isCluster = ['has', 'point_count'] as const;
const notCluster = ['!', ['has', 'point_count']] as const;

export const clusterLayers: NoSource<CircleLayerSpecification | SymbolLayerSpecification>[] = [
  {
    id: 'mk-clusters',
    type: 'circle',
    filter: isCluster as never,
    paint: {
      'circle-color': '#1d2125',
      'circle-opacity': 0.85,
      'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 24] as never,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  },
  {
    id: 'mk-cluster-count',
    type: 'symbol',
    filter: isCluster as never,
    layout: {
      'text-field': ['get', 'point_count_abbreviated'] as never,
      'text-font': MAP_FONT_BOLD,
      'text-size': 12,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': '#ffffff' },
  },
];

export const pointLayers: NoSource<CircleLayerSpecification | SymbolLayerSpecification>[] = [
  {
    id: 'mk-media',
    type: 'circle',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'media']] as never,
    paint: {
      'circle-color': ['get', 'color'] as never,
      'circle-radius': 6,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
      'circle-opacity': fade(1, 0.3),
      'circle-stroke-opacity': fade(1, 0.3),
    },
  },
  {
    id: 'mk-entries',
    type: 'circle',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'entry']] as never,
    paint: {
      'circle-color': '#ffffff',
      'circle-radius': 8,
      'circle-stroke-color': ['get', 'color'] as never,
      'circle-stroke-width': 4,
      'circle-opacity': fade(1, 0.3),
      'circle-stroke-opacity': fade(1, 0.3),
    },
  },
  {
    id: 'mk-trips',
    type: 'circle',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'trip']] as never,
    paint: {
      'circle-color': ['get', 'color'] as never,
      'circle-radius': 10,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 3,
    },
  },
  {
    id: 'mk-trip-titles',
    type: 'symbol',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'trip']] as never,
    layout: {
      'text-field': ['get', 'title'] as never,
      'text-font': MAP_FONT_BOLD,
      'text-size': 13,
      'text-offset': [0, 1.3],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': '#1d2125', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  },
];

export const labelLayers: NoSource<SymbolLayerSpecification>[] = [
  {
    id: 'mk-labels',
    type: 'symbol',
    layout: {
      'text-field': ['get', 'text'] as never,
      'text-font': MAP_FONT_BOLD,
      'text-size': 12,
      'text-offset': [0, -1.6],
      'text-anchor': 'bottom',
    },
    paint: {
      'text-color': ['get', 'color'] as never,
      'text-halo-color': '#ffffff',
      'text-halo-width': 2,
      'text-opacity': fade(1, 0.25),
    },
  },
];

export const pinLayers: NoSource<CircleLayerSpecification>[] = [
  {
    id: 'mk-pin',
    type: 'circle',
    paint: {
      'circle-color': '#d9480f',
      'circle-radius': 10,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 3,
    },
  },
];

/** Layers that respond to taps on individual points. */
export const PRESSABLE_POINT_LAYERS = ['mk-media', 'mk-entries', 'mk-trips', 'mk-trip-titles'];
export const CLUSTER_LAYER = 'mk-clusters';
