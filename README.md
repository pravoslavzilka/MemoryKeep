# MemoryKeep

Private trip memories (photos, videos, map, notes) for family and friends.
**v0 is local-only**: no backend, accounts, sync or encryption yet.

## Run

```sh
npm install
npm run web          # browser (Chrome/Edge/Firefox/Safari, needs OPFS)
npm run ios          # iOS dev build   (expo run:ios, needs Xcode)
npm run android      # Android dev build (expo run:android, needs Android SDK)
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`.

## What's in v0

- **Home**: map of all trips (one pin per trip, at the centre of its photos), filter by year and by
  people, pull-up list of trips.
- **Trip**: map of the trip with pins coloured per day, a line per day linking places in time order,
  "Day N" labels; tap a pin for a preview. Pull-up panel: description, facts, people, then the
  timeline by day (photos/videos grid + notes). Tap a day to show it on the map.
- **Import**: many photos/videos at once; reads EXIF time, time zone and GPS; keeps the original,
  makes thumbnail + preview (video poster); asks before re-importing duplicates; one bad file never
  stops the rest. HEIC is stored but shown as "not viewable" in browsers that can't decode it.
- **Viewer**: swipe/arrow keys, pinch/double-tap zoom, video playback, caption, set location, set cover.
- **Notes**: Markdown, local date/time with UTC offset, place (pick on map or current location),
  attach photos of that day.

## Architecture (short)

- `src/app/` — Expo Router screens. They only use `@/repos` (enforced by ESLint).
- `src/repos/` — `tripsRepo`, `mediaRepo`, `entriesRepo`, `peopleRepo`. All data and file
  access goes through here; sync (`// SYNC:`) and encryption (`// E2E:`) plug in here later.
- `src/db/` — Drizzle schema + migrations on expo-sqlite, via Drizzle's async proxy driver.
- `src/storage/` — `fileStore` (native: document directory, web: IndexedDB), keyed by
  `media/{mediaId}/{variant}.{ext}`.

### Maps
`<Map>` in `src/components/Map/` has one API with two implementations: `Map.web.tsx` (maplibre-gl)
and `Map.tsx` (MapLibre Native); layer styles are shared in `layers.ts`. The style URL is
`MAP_STYLE_URL` in `src/config.ts`. On web, MapLibre's worker is served from `public/`
(copied there by `npm install`'s postinstall step).

### Web notes
- The database lives in the browser's OPFS and survives reloads. Only **one tab** can have
  the app open at a time; a second tab shows a message.
- Only expo-sqlite's async API is used, so no COOP/COEP headers are needed for hosting.

### Schema changes
Edit `src/db/schema.ts`, then `npm run db:generate` and commit the new migration.
# MemoryKeep
