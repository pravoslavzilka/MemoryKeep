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

- **Home**: map centred on Slovakia (button to show all trips), one pin per trip with its icon,
  filter by year and by member. Search bar: finds **places** (online geocoder, see below) and shows
  the trips with photos/notes there, plus a **full-text** search over titles, descriptions, facts,
  notes, captions, board posts and member names (accents ignored). The bottom panel has
  **Recent trips** and **Statistics** (totals, most active member, member leaderboard, highlights).
- **Members**: add/rename/recolour/remove; pick who "you" are on this device. Every trip card and
  trip shows who was there and who added the photos, places, notes and board posts.
- **Trip**: map zooms to the trip, pins coloured per day, a line per day, an icon per trip;
  "Photos by" filter for one member. Pull-up panel: description, facts, who was there, added by,
  then the timeline by day. On wide screens a **day board** sits on the right (posts per day).
- **Day screen** (`Open day`): mostly the photo gallery, with the day's notes and board; the map is a
  small widget (tap to enlarge). Previous/next day and the "Photos by" filter.
- **Import**: many photos/videos at once, with "Photos by" (who took them); reads EXIF time, time zone
  and GPS; keeps the original, makes thumbnail + preview (video poster); asks before re-importing
  duplicates; one bad file never stops the rest. **HEIC** is converted to JPEG previews in the
  browser (`heic-to`, libheif in WebAssembly); the original HEIC is kept unchanged.
- **Viewer**: swipe/arrow keys, pinch/double-tap zoom, video playback, caption, set location, set
  cover, change who took the photo.
- **Notes**: Markdown, author, local date/time with UTC offset, place (pick on map or current
  location), attach photos of that day.

### Privacy note: place search
Place search uses the public **Photon** geocoder (photon.komoot.io, OpenStreetMap data). Only the
typed search text is sent — no trips, photos or member data. Full-text search runs on the device.
The URL is `GEOCODER_URL` in `src/config.ts`.

### Known limits
- Native (iOS/Android) shows trip pins without the emoji icon (web only for now), and the native
  builds have not been run on a device yet (their JS bundles do build).
- On native, exifr's ES5 build is used (`src/media/exifr.ts`) because Hermes cannot compile the
  dynamic `import()` in its default build.

## Architecture (short)

- `src/app/` — Expo Router screens. They only use `@/repos` (enforced by ESLint).
- `src/repos/` — `tripsRepo`, `mediaRepo`, `entriesRepo`, `peopleRepo`, `boardRepo`, plus
  read-only `statsRepo`/`searchRepo` and the device-only `settingsRepo` (never synced). All data and file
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
