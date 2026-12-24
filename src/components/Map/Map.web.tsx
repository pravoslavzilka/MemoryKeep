import 'maplibre-gl/dist/maplibre-gl.css';

import * as maplibregl from 'maplibre-gl';
import type { Point } from 'geojson';
import type { GeoJSONSource, LayerSpecification } from 'maplibre-gl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MAP_STYLE_URL } from '@/config';
import { Protocol } from 'pmtiles';

import { labelsToGeoJSON, linesToGeoJSON, pinToGeoJSON, pointsToGeoJSON } from './geojson';
import {
  CLUSTER_IMAGE,
  CLUSTER_LAYER,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS,
  dayLayers,
  EMOJI_IMAGE_PREFIX,
  PRESSABLE_POINT_LAYERS,
  SOURCE,
  clusterLayers,
  labelLayers,
  lineLayers,
  pinLayers,
  pointLayers,
} from './layers';
import { ownMapStyle } from './ownStyle';
import { slovakTextField } from './style';
import type { MapProps } from './types';

const WORLD: [number, number, number, number] = [-170, -60, 170, 75];

// Served from public/ (copied there on npm install): maplibre-gl can't find its worker inside Metro's bundle.
maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.mjs`);
// Our own map is one PMTiles file; the map reads the parts it needs with HTTP range requests.
const ownStyle = ownMapStyle();
if (ownStyle) maplibregl.addProtocol('pmtiles', new Protocol({ metadata: true }).tile);

export default function Map(props: MapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loaded = useRef(false);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const vp = latest.current.viewport;
    const map = new maplibregl.Map({
      container: container.current,
      style: (ownStyle as maplibregl.StyleSpecification | null) ?? MAP_STYLE_URL,
      bounds: vp?.bounds ?? WORLD,
      fitBoundsOptions: { padding: vp?.padding ?? 40, maxZoom: vp?.maxZoom ?? 15 },
      attributionControl: { compact: true },
      locale: {
        'AttributionControl.ToggleAttribution': 'Zobraziť zdroje mapy',
        'Map.Title': 'Mapa',
        'NavigationControl.ZoomIn': 'Priblížiť',
        'NavigationControl.ZoomOut': 'Oddialiť',
        'NavigationControl.ResetBearing': 'Natočiť na sever',
      },
    });
    mapRef.current = map;
    // Place names in Slovak (the style asks for English ones).
    map.once('styledata', () => {
      for (const layer of map.getStyle().layers) {
        if (layer.type !== 'symbol') continue;
        const sk = slovakTextField(map.getLayoutProperty(layer.id, 'text-field'));
        if (sk) map.setLayoutProperty(layer.id, 'text-field', sk as never);
      }
    });
    // Zoom buttons only for mouse users (touch can pinch); kept below the screens' floating buttons.
    if (!window.matchMedia('(pointer: coarse)').matches) {
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      const corner = container.current.querySelector<HTMLElement>('.maplibregl-ctrl-top-right');
      if (corner) corner.style.top = '56px';
    }

    // Trip emoji are drawn into map images the first time a pin needs them (map fonts have no emoji).
    map.setMissingStyleImageResolver((id) => {
      if (id === CLUSTER_IMAGE && !map.hasImage(id)) {
        const square = renderClusterSquare();
        if (square) map.addImage(id, square, { pixelRatio: 2 });
        return;
      }
      if (!id.startsWith(EMOJI_IMAGE_PREFIX) || map.hasImage(id)) return;
      const image = renderEmoji(id.slice(EMOJI_IMAGE_PREFIX.length));
      if (image) map.addImage(id, image, { pixelRatio: 2 });
    });

    map.on('load', () => {
      const p = latest.current;
      map.addSource(SOURCE.lines, { type: 'geojson', data: linesToGeoJSON(p.lines ?? []) });
      for (const l of lineLayers) map.addLayer({ ...l, source: SOURCE.lines } as LayerSpecification);
      map.addSource(SOURCE.points, {
        type: 'geojson',
        data: pointsToGeoJSON(p.points ?? []),
        cluster: p.cluster ?? false,
        clusterRadius: CLUSTER_RADIUS,
        clusterMaxZoom: CLUSTER_MAX_ZOOM,
      });
      for (const l of [...clusterLayers, ...pointLayers]) {
        map.addLayer({ ...l, source: SOURCE.points } as LayerSpecification);
      }
      map.addSource(SOURCE.labels, { type: 'geojson', data: labelsToGeoJSON(p.labels ?? []) });
      for (const l of labelLayers) map.addLayer({ ...l, source: SOURCE.labels } as LayerSpecification);
      map.addSource(SOURCE.days, { type: 'geojson', data: pointsToGeoJSON(p.points ?? [], 'days') });
      for (const l of dayLayers) map.addLayer({ ...l, source: SOURCE.days } as LayerSpecification);
      map.addSource(SOURCE.pin, { type: 'geojson', data: pinToGeoJSON(p.pin) });
      for (const l of pinLayers) map.addLayer({ ...l, source: SOURCE.pin } as LayerSpecification);
      loaded.current = true;
      // Small maps: keep the attribution collapsed to its (i) button instead of covering the map.
      if ((container.current?.clientWidth ?? 0) < 400) {
        container.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      }
    });

    const pressable = [CLUSTER_LAYER, ...PRESSABLE_POINT_LAYERS];
    map.on('click', async (e) => {
      const layers = pressable.filter((id) => map.getLayer(id));
      const [feature] = layers.length ? map.queryRenderedFeatures(e.point, { layers }) : [];
      if (feature?.layer.id === CLUSTER_LAYER) {
        const source = map.getSource(SOURCE.points) as GeoJSONSource;
        const id = feature.properties.cluster_id as number;
        const zoom = await source.getClusterExpansionZoom(id);
        const onGroup = latest.current.onClusterPress;
        if (zoom > CLUSTER_MAX_ZOOM && onGroup) {
          // Same spot: zooming won't split them, so hand the items over instead.
          const leaves = await source.getClusterLeaves(id, 200, 0);
          onGroup(leaves.map((f) => String(f.properties?.id)));
          return;
        }
        const [lng, lat] = (feature.geometry as Point).coordinates as [number, number];
        map.easeTo({ center: [lng, lat], zoom: Math.min(zoom, CLUSTER_MAX_ZOOM + 1) + 0.5 });
        return;
      }
      if (feature) {
        latest.current.onPointPress?.(String(feature.properties.id));
        return;
      }
      latest.current.onMapPress?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    let hovered: string | null = null;
    const setHovered = (next: { id: string; x: number; y: number } | null) => {
      if ((next?.id ?? null) === hovered) return;
      hovered = next?.id ?? null;
      latest.current.onPointHover?.(next);
    };
    map.on('mousemove', (e) => {
      const layers = pressable.filter((id) => map.getLayer(id));
      const [top] = layers.length ? map.queryRenderedFeatures(e.point, { layers }) : [];
      map.getCanvas().style.cursor = top ? 'pointer' : latest.current.onMapPress ? 'crosshair' : '';
      const kind = top?.properties.kind;
      if (top && (kind === 'media' || kind === 'entry') && !top.properties.cluster) {
        const [lng, lat] = (top.geometry as Point).coordinates as [number, number];
        const at = map.project([lng, lat]);
        setHovered({ id: String(top.properties.id), x: at.x, y: at.y });
      } else setHovered(null);
    });
    map.on('mouseout', () => setHovered(null));
    map.on('movestart', () => setHovered(null));

    // A map created (or fitted) while its screen was hidden has size 0; fit again once visible.
    let wasHidden = container.current.clientWidth === 0;
    const ro = new ResizeObserver(() => {
      map.resize();
      const hidden = (container.current?.clientWidth ?? 0) === 0;
      const vp = latest.current.viewport;
      if (wasHidden && !hidden && vp) map.fitBounds(vp.bounds, { padding: vp.padding ?? 40, maxZoom: vp.maxZoom ?? 15, duration: 0 });
      wasHidden = hidden;
    });
    ro.observe(container.current);
    return () => {
      ro.disconnect();
      loaded.current = false;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Push data changes into the sources (after the style has loaded).
  const { points, lines, labels, pin } = props;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      (map.getSource(SOURCE.points) as GeoJSONSource | undefined)?.setData(pointsToGeoJSON(points ?? []));
      (map.getSource(SOURCE.days) as GeoJSONSource | undefined)?.setData(pointsToGeoJSON(points ?? [], 'days'));
      (map.getSource(SOURCE.lines) as GeoJSONSource | undefined)?.setData(linesToGeoJSON(lines ?? []));
      (map.getSource(SOURCE.labels) as GeoJSONSource | undefined)?.setData(labelsToGeoJSON(labels ?? []));
      (map.getSource(SOURCE.pin) as GeoJSONSource | undefined)?.setData(pinToGeoJSON(pin));
    };
    if (loaded.current) apply();
    else map.once('load', apply);
  }, [points, lines, labels, pin]);

  // Re-fit when the viewport key changes (the constructor already applied the initial one).
  const vpKey = props.viewport?.key;
  const [initialKey] = useState(props.viewport?.key);
  const fittedKey = useRef(initialKey);
  useEffect(() => {
    const map = mapRef.current;
    const vp = latest.current.viewport;
    if (!map || !vp || vp.key === fittedKey.current) return;
    fittedKey.current = vp.key;
    if (map.getContainer().clientWidth === 0) return; // hidden: the ResizeObserver fits when shown
    // The container may have just changed size (e.g. a mini map being enlarged): measure first.
    map.resize();
    const opts = { padding: vp.padding ?? 40, maxZoom: vp.maxZoom ?? 15 };
    const duration = vp.duration ?? 700;
    const camera = vp.animation === 'fly' ? map.cameraForBounds(vp.bounds, opts) : undefined;
    if (camera) map.flyTo({ ...camera, duration, curve: 1.6, essential: true });
    else map.fitBounds(vp.bounds, { ...opts, duration });
  }, [vpKey]);

  return (
    <View style={[styles.root, props.style]}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
    </View>
  );
}

/** Small dark rounded square with a white edge, for clusters (24 px at pixelRatio 2). */
function renderClusterSquare(): ImageData | null {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(29,33,37,0.92)';
  ctx.beginPath();
  ctx.roundRect(4, 4, size - 8, size - 8, 9);
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

function renderEmoji(emoji: string): ImageData | null {
  const size = 44; // 22 px at pixelRatio 2
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = `${size * 0.72}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, size / 2, size / 2 + size * 0.05);
  return ctx.getImageData(0, 0, size, size);
}

const styles = StyleSheet.create({ root: { flex: 1, overflow: 'hidden' } });
