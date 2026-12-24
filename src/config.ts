/**
 * Our own map files (Europe map, fonts, icons, place search), e.g. https://map.memorykeep.eu.
 * Without it (local development) the public OpenFreeMap map and Photon search are used.
 */
export const MAP_URL = process.env.EXPO_PUBLIC_MAP_URL?.trim().replace(/\/+$/, '') || null;
/** The map file inside MAP_URL. */
export const MAP_TILES_FILE = 'europe-z14.pmtiles';
/** Fallback map style when MAP_URL is not set. */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** A font the map's glyph server has, used for our own map labels. */
export const MAP_FONT_BOLD = MAP_URL ? ['Noto Sans Medium'] : ['Noto Sans Bold'];

export const THUMB_LONG_EDGE = 300;
export const PREVIEW_LONG_EDGE = 2000;
export const JPEG_QUALITY = 0.82;

/** Import queue: files read in parallel while analysing, and processed in parallel while importing. */
export const IMPORT_ANALYZE_CONCURRENCY = 4;
export const IMPORT_PROCESS_CONCURRENCY = 2;

/** Home map: opens on Slovakia ([west, south, east, north]). */
export const HOME_BOUNDS: [number, number, number, number] = [16.83, 47.73, 22.57, 49.61];
/** Reference point for "farthest trip" (centre of Slovakia). */
export const HOME_POINT = { lat: 48.67, lon: 19.7 };
export const HOME_NAME = 'Slovensko';
/** The same name after "od" ("Najďalej od Slovenska"). */
export const HOME_NAME_FROM = 'Slovenska';

/**
 * Place search (OpenStreetMap data via Photon). Only the typed search text is sent;
 * trip data never leaves the device.
 */
export const GEOCODER_URL = 'https://photon.komoot.io/api/';
/**
 * Place name for a point. Used only when the user taps "Suggest from photos" on a trip:
 * then the trip's centre (rounded to ~1 km) is sent, nothing else.
 */
export const REVERSE_GEOCODER_URL = 'https://photon.komoot.io/reverse';
