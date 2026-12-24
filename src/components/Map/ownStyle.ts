import { layers, namedFlavor } from '@protomaps/basemaps';

import { MAP_TILES_FILE, MAP_URL } from '@/config';

/**
 * The style for our self-hosted map (Protomaps data in one PMTiles file, Slovak labels where
 * OpenStreetMap has them). Null when MAP_URL isn't set.
 */
export function ownMapStyle(): object | null {
  if (!MAP_URL) return null;
  return {
    version: 8,
    glyphs: `${MAP_URL}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${MAP_URL}/sprites/v4/light`,
    sources: {
      protomaps: {
        type: 'vector',
        url: `pmtiles://${MAP_URL}/${MAP_TILES_FILE}`,
        attribution:
          '<a href="https://protomaps.com" target="_blank">Protomaps</a> © <a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> · Hľadanie miest: <a href="https://www.geonames.org" target="_blank">GeoNames</a>',
      },
    },
    layers: layers('protomaps', namedFlavor('light'), { lang: 'sk' }),
  };
}
