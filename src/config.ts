/** Map style. Later this will point to self-hosted PMTiles. */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** Fonts available in MAP_STYLE_URL's glyph server, used for map labels. */
export const MAP_FONT_BOLD = ['Noto Sans Bold'];

export const THUMB_LONG_EDGE = 300;
export const PREVIEW_LONG_EDGE = 2000;
export const JPEG_QUALITY = 0.82;

/** Import queue: files read in parallel while analysing, and processed in parallel while importing. */
export const IMPORT_ANALYZE_CONCURRENCY = 4;
export const IMPORT_PROCESS_CONCURRENCY = 2;
