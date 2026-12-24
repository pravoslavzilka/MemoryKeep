import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map as MLMap,
  type CameraRef,
  type GeoJSONSourceRef,
  type LayerProps,
} from '@maplibre/maplibre-react-native';
import type { Point } from 'geojson';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { labelsToGeoJSON, linesToGeoJSON, pinToGeoJSON, pointsToGeoJSON } from './geojson';
import { useMapStyle } from './style';
import {
  CLUSTER_IMAGE,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS,
  clusterLayers,
  dayLayers,
  labelLayers,
  lineLayers,
  pinLayers,
  pointLayers,
  SOURCE,
  TRIP_ICON_LAYER,
} from './layers';
import type { MapProps } from './types';

const WORLD: [number, number, number, number] = [-170, -60, 170, 75];

const asLayer = (spec: object) => spec as LayerProps;

export default function Map(props: MapProps) {
  const camera = useRef<CameraRef>(null);
  const pointsSource = useRef<GeoJSONSourceRef>(null);
  const { points, lines, labels, pin, viewport, cluster, onPointPress, onClusterPress, onMapPress } = props;

  const pointsData = useMemo(() => pointsToGeoJSON(points ?? []), [points]);
  const daysData = useMemo(() => pointsToGeoJSON(points ?? [], 'days'), [points]);
  const linesData = useMemo(() => linesToGeoJSON(lines ?? []), [lines]);
  const labelsData = useMemo(() => labelsToGeoJSON(labels ?? []), [labels]);
  const pinData = useMemo(() => pinToGeoJSON(pin), [pin]);

  const mapStyle = useMapStyle();
  const [initial] = useState(viewport);
  const fittedKey = useRef(viewport?.key);
  useEffect(() => {
    if (!viewport || viewport.key === fittedKey.current) return;
    fittedKey.current = viewport.key;
    camera.current?.fitBounds(viewport.bounds, {
      padding: viewport.padding ?? { top: 40, bottom: 40, left: 40, right: 40 },
      duration: viewport.duration ?? 700,
      easing: viewport.animation === 'fly' ? 'fly' : 'ease',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport?.key]);

  const pad = initial?.padding ?? { top: 40, bottom: 40, left: 40, right: 40 };

  return (
    <View style={[styles.root, props.style]}>
      <MLMap
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle as never}
        logo={false}
        attribution
        attributionPosition={{ bottom: 8, left: 8 }}
        onPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          onMapPress?.({ lat, lon });
        }}
      >
        <Images images={{ [CLUSTER_IMAGE]: require('../../../assets/map/cluster.png') }} />
        <Camera ref={camera} initialViewState={{ bounds: initial?.bounds ?? WORLD, padding: pad }} maxZoom={18} />
        <GeoJSONSource id={SOURCE.lines} data={linesData}>
          {lineLayers.map((l) => (
            <Layer key={l.id} {...asLayer(l)} />
          ))}
        </GeoJSONSource>
        <GeoJSONSource
          id={SOURCE.points}
          ref={pointsSource}
          data={pointsData}
          cluster={cluster ?? false}
          clusterRadius={CLUSTER_RADIUS}
          clusterMaxZoom={CLUSTER_MAX_ZOOM}
          onPress={async (e) => {
            const feature = e.nativeEvent.features[0];
            if (!feature) return;
            const props = feature.properties ?? {};
            if (props.cluster) {
              const id = props.cluster_id as number;
              const zoom = (await pointsSource.current?.getClusterExpansionZoom(id)) ?? 10;
              if (zoom > CLUSTER_MAX_ZOOM && onClusterPress) {
                const leaves = (await pointsSource.current?.getClusterLeaves(id, 200, 0)) ?? [];
                onClusterPress(leaves.map((f) => String(f.properties?.id)));
                return;
              }
              const [lon, lat] = (feature.geometry as Point).coordinates as [number, number];
              camera.current?.easeTo({ center: [lon, lat], zoom: Math.min(zoom, CLUSTER_MAX_ZOOM + 1) + 0.5, duration: 400 });
              return;
            }
            if (props.id) onPointPress?.(String(props.id));
          }}
        >
          {/* Emoji trip icons need images generated at runtime (web only); native shows the plain trip marker. */}
          {[...clusterLayers, ...pointLayers.filter((l) => l.id !== TRIP_ICON_LAYER)].map((l) => (
            <Layer key={l.id} {...asLayer(l)} />
          ))}
        </GeoJSONSource>
        <GeoJSONSource id={SOURCE.labels} data={labelsData}>
          {labelLayers.map((l) => (
            <Layer key={l.id} {...asLayer(l)} />
          ))}
        </GeoJSONSource>
        <GeoJSONSource
          id={SOURCE.days}
          data={daysData}
          onPress={(e) => {
            const id = e.nativeEvent.features[0]?.properties?.id;
            if (id) onPointPress?.(String(id));
          }}
        >
          {dayLayers.map((l) => (
            <Layer key={l.id} {...asLayer(l)} />
          ))}
        </GeoJSONSource>
        <GeoJSONSource id={SOURCE.pin} data={pinData}>
          {pinLayers.map((l) => (
            <Layer key={l.id} {...asLayer(l)} />
          ))}
        </GeoJSONSource>
      </MLMap>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, overflow: 'hidden' } });
