// maplibre-gl 6 locates its web worker relative to import.meta.url, which points at
// Metro's bundle. We serve the worker as a static file instead (see Map.web.tsx).
const fs = require('fs');
const path = require('path');

const src = require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs');
const dest = path.join(__dirname, '..', 'public', 'maplibre-gl-worker.mjs');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);
console.log('Copied MapLibre worker to public/');
