import type { StyleProp, ViewStyle } from 'react-native';

import type { GeoPoint } from '@/domain/types';

export type Bounds = [west: number, south: number, east: number, north: number];

export interface MapPoint {
  id: string;
  lat: number;
  lon: number;
  /** 'media' = filled dot, 'entry' = ring, 'trip' = large dot with title, 'day' = numbered day pin (title = the number). */
  kind: 'media' | 'entry' | 'trip' | 'day';
  color: string;
  /** Shown next to trip markers. */
  title?: string;
  /** Emoji drawn inside trip markers (web; native shows the plain marker). */
  icon?: string | null;
  /** Faded out (e.g. not in the focused day). */
  dim?: boolean;
}

export interface MapLine {
  id: string;
  color: string;
  coords: GeoPoint[];
  dim?: boolean;
  /** 'track' (default) = the way through a day; 'branch' = thin excursion from a day pin; 'route' = dashed line between days. */
  style?: 'track' | 'branch' | 'route';
}

/** Text placed on the map (e.g. "Day 2" at the first place of the day). */
export interface MapLabel {
  id: string;
  lat: number;
  lon: number;
  text: string;
  color: string;
  dim?: boolean;
}

export interface MapViewport {
  bounds: Bounds;
  padding?: { top: number; bottom: number; left: number; right: number };
  maxZoom?: number;
  /** Change the key to re-fit the camera to `bounds`. */
  key: string;
  /** 'fly' zooms out and back in along a curve (a close-up), else a plain ease. */
  animation?: 'fly' | 'ease';
  /** Animation length in ms (default 700). */
  duration?: number;
}

export interface MapProps {
  style?: StyleProp<ViewStyle>;
  points?: MapPoint[];
  lines?: MapLine[];
  labels?: MapLabel[];
  /** Cluster nearby points (tap a cluster to zoom in). */
  cluster?: boolean;
  viewport?: MapViewport;
  /** A single highlighted pin, e.g. in the location picker. */
  pin?: GeoPoint | null;
  onPointPress?: (id: string) => void;
  /** A cluster of items at (almost) the same spot was tapped: zooming in can't separate them. */
  onClusterPress?: (ids: string[]) => void;
  /** The mouse moved onto a photo or note (its id and on-screen position in the map) or off it (null). Web only. */
  onPointHover?: (hover: { id: string; x: number; y: number } | null) => void;
  /** Tap on empty map. */
  onMapPress?: (point: GeoPoint) => void;
}
