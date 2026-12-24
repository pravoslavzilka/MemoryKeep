// MapLibre style-spec layers shared by the web (maplibre-gl) and native
// (@maplibre/maplibre-react-native) maps. Sources are attached by each implementation.
import type { CircleLayerSpecification, LineLayerSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { MAP_FONT_BOLD } from '@/config';

export const SOURCE = { points: 'mk-points', days: 'mk-day-pins', lines: 'mk-lines', labels: 'mk-labels', pin: 'mk-pin' } as const;

type NoSource<T> = Omit<T, 'source'>;

const fade = (on: number, off: number) => ['case', ['==', ['get', 'dim'], 1], off, on] as unknown as number;

const isRoute = ['==', ['get', 'style'], 'route'];
const isBranch = ['==', ['get', 'style'], 'branch'];

export const lineLayers: NoSource<LineLayerSpecification | SymbolLayerSpecification>[] = [
  // Between days: a gently curved line from one day pin to the next, with an arrow halfway.
  {
    id: 'mk-route-casing',
    type: 'line',
    filter: isRoute as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': fade(0.8, 0.2) },
  },
  {
    id: 'mk-route',
    type: 'line',
    filter: isRoute as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': fade(0.9, 0.2) },
  },
  // Capillaries from a day's centre to its photos and notes: thin, more curved.
  {
    id: 'mk-branches',
    type: 'line',
    filter: isBranch as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 1.4, 'line-opacity': fade(0.7, 0.12) },
  },
  // Tracks (a plain path through places).
  {
    id: 'mk-lines-casing',
    type: 'line',
    filter: ['==', ['get', 'style'], 'track'] as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': fade(0.9, 0.2) },
  },
  {
    id: 'mk-lines',
    type: 'line',
    filter: ['==', ['get', 'style'], 'track'] as never,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': fade(0.95, 0.2) },
  },
  {
    id: 'mk-route-arrows',
    type: 'symbol',
    filter: isRoute as never,
    layout: {
      'symbol-placement': 'line-center',
      'text-field': '>',
      'text-font': MAP_FONT_BOLD,
      'text-size': 22,
      'text-keep-upright': false,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': ['get', 'color'] as never,
      'text-halo-color': '#ffffff',
      'text-halo-width': 2,
      'text-opacity': fade(1, 0.2),
    },
  },
];

const isCluster = ['has', 'point_count'] as const;
const hasIcon = ['!=', ['get', 'icon'], ''];

/** Map image ids for trip emoji are this prefix + the emoji (generated on demand on web). */
export const EMOJI_IMAGE_PREFIX = 'emoji:';
export const TRIP_ICON_LAYER = 'mk-trip-icons';
const notCluster = ['!', ['has', 'point_count']] as const;

/** Map image for a cluster: a small dark rounded square (drawn on web, a PNG on native). */
export const CLUSTER_IMAGE = 'mk-cluster-square';

/** Groups of nearby photos/notes (or trips): small dark squares with the count, unlike the round day pins. */
export const clusterLayers: NoSource<SymbolLayerSpecification>[] = [
  {
    id: 'mk-clusters',
    type: 'symbol',
    filter: isCluster as never,
    layout: {
      'icon-image': CLUSTER_IMAGE,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'text-field': ['get', 'point_count_abbreviated'] as never,
      'text-font': MAP_FONT_BOLD,
      'text-size': 11,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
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
      'circle-radius': 5,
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
      'circle-radius': 7,
      'circle-stroke-color': ['get', 'color'] as never,
      'circle-stroke-width': 3,
      'circle-opacity': fade(1, 0.3),
      'circle-stroke-opacity': fade(1, 0.3),
    },
  },
  {
    id: 'mk-trips',
    type: 'circle',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'trip']] as never,
    paint: {
      // With an icon: white disc ringed in the trip colour, emoji on top (mk-trip-icons).
      'circle-color': ['case', hasIcon, '#ffffff', ['get', 'color']] as never,
      'circle-radius': ['case', hasIcon, 17, 10] as never,
      'circle-stroke-color': ['case', hasIcon, ['get', 'color'], '#ffffff'] as never,
      'circle-stroke-width': 3,
    },
  },
  {
    id: TRIP_ICON_LAYER,
    type: 'symbol',
    filter: ['all', notCluster, ['==', ['get', 'kind'], 'trip'], hasIcon] as never,
    layout: {
      'icon-image': ['concat', EMOJI_IMAGE_PREFIX, ['get', 'icon']] as never,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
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
      'text-offset': ['case', hasIcon, ['literal', [0, 1.7]], ['literal', [0, 1.3]]] as never,
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': '#1d2125', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  },
];

/** Day pins have their own source, so they are never grouped into clusters. */
export const dayLayers: NoSource<CircleLayerSpecification | SymbolLayerSpecification>[] = [
  // A day's centre: a large disc in the day's colour with its number.
  {
    id: 'mk-days',
    type: 'circle',
    filter: ['==', ['get', 'kind'], 'day'] as never,
    paint: {
      'circle-color': ['get', 'color'] as never,
      'circle-radius': 20,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 3.5,
      'circle-opacity': fade(1, 0.35),
      'circle-stroke-opacity': fade(1, 0.35),
    },
  },
  {
    id: 'mk-day-numbers',
    type: 'symbol',
    filter: ['==', ['get', 'kind'], 'day'] as never,
    layout: {
      'text-field': ['get', 'title'] as never,
      'text-font': MAP_FONT_BOLD,
      'text-size': 19,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#ffffff', 'text-opacity': fade(1, 0.5) },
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
export const PRESSABLE_POINT_LAYERS = [
  'mk-days',
  'mk-day-numbers',
  'mk-media',
  'mk-entries',
  'mk-trips',
  'mk-trip-titles',
  TRIP_ICON_LAYER,
];
export const CLUSTER_LAYER = 'mk-clusters';
/** Above this zoom nothing is clustered; a cluster that only splits beyond it sits on one spot. */
export const CLUSTER_MAX_ZOOM = 16;
export const CLUSTER_RADIUS = 36;
