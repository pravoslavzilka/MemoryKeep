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

- **Home**: map centred on Slovakia (button to show all trips), one pin per trip with its icon.
  Tapping a pin **flies in** to the trip and shows its days and hikes, with the trip card below
  ("Zavrieť" flies back out). On wide screens a resizable side panel holds search, year/member
  filters, **Recent trips**, a **Trips gallery** button and a folded **Statistics** row (tap to
  open); on phones the same content is a pull-up sheet.
  Search finds **places** (online geocoder, see below) and runs a **full-text** search over titles,
  locations, descriptions, facts, notes, captions, songs and member names (accents ignored).
- **Trips gallery**: every trip as a card (cover, a strip of preview photos, location, dates),
  grouped by year. On these cards and in the home list, members are a row of overlapping faces;
  hover them (tap on touch screens) to see each one's name and what they added.
- **Members**: add/rename/recolour/remove; pick who "you" are on this device.
- **Trip**: map zooms to the trip and shows **one numbered pin per day** at the day's centre,
  gently curved arrows from day to day in order, and a thin, more curved **capillary** from each
  day's centre to every photo and note of that day, all bent the same way (see *Day centres*
  below). Day pins are large numbered circles; photos close together become a small dark
  **square** with a count: tap it to zoom in and split it; photos taken on the very same spot
  open as a strip of thumbnails instead. On web, hovering a photo or note on the map shows a
  card with its thumbnail or the start of the note. Tap a day pin to zoom to that day, tap it again to open the day. Next to the map (drag
  the divider to resize) or in a pull-up sheet on phones: the trip overview (cover, title,
  location, dates, description, facts, a row of member faces and a song count that open on tap
  to show who was there, who added what and the soundtrack), a "Photos by" filter, then one
  **card per day** with a few preview photos, who took them, and how many notes and songs.
- **Day screen**: a Notion-style **cover photo** (change it from the day's photos, or "Day cover"
  in the viewer), then mostly the photo gallery, with the day's notes, songs and a small map
  (tap it to enlarge; Esc or the button shrinks it).
- **Notes**: open as a card (text, attached photos, songs, place on a small map) with "Edit note".
  The editor has calendar date/time pickers, a time-zone picker, author, place, photos and **songs**.
- **Songs**: what you listened to (title, artist, optional link), per day or per note.
- **Import**: many photos/videos at once, with "Photos by"; reads EXIF time, time zone and GPS;
  keeps the original, makes thumbnail + preview; HEIC is converted in the browser (`heic-to`).
- **Viewer**: swipe/arrow keys, zoom, video, caption, location, who took it, trip cover, day cover,
  **Download** (original; plus "Download JPEG" for HEIC). On phones it saves to the photo library.
- All date fields use calendar pickers (browser date/time inputs on web, the system picker on
  iOS/Android).

### Language

The whole app is in **Slovak**: screen texts live directly in the components (there is one
language, so no translation layer). Slovak plurals (1 fotka / 2 fotky / 5 fotiek) and dates
("Streda 16. júla 2025") come from `src/domain/format.ts`; map labels use the Slovak names in the
map data where they exist (`src/components/Map/style.ts`). The browser's own date/time inputs
follow the browser's language, so they show Slovak formats in a Slovak browser.

### Privacy note: place search
With `EXPO_PUBLIC_MAP_URL` set (production), place search reads small GeoNames files next to our
own map (see "Self-hosted map" below): only the first letters of one typed word decide which file
is fetched, and "Suggest from photos" fetches the files for the 1°×1° squares around the trip.
Nothing goes to a third party.
Without it (local development) the public **Photon** geocoder (photon.komoot.io) is used: it gets
the typed text, and "Suggest from photos" sends the trip's centre rounded to about 1 km
(`GEOCODER_URL`, `REVERSE_GEOCODER_URL` in `src/config.ts`).

### Known limits
- The per-day "board" from the previous version is hidden; its posts stay in the database
  (`day_posts`) and nothing was deleted.
- `@react-native-community/datetimepicker` is a native module: iOS/Android need a new development
  build before the date pickers work there.
- Native (iOS/Android) shows trip pins without the emoji icon (web only for now), and the native
  builds have not been run on a device yet (their JS bundles do build).
- On native, exifr's ES5 build is used (`src/media/exifr.ts`) because Hermes cannot compile the
  dynamic `import()` in its default build.

## Architecture (short)

- `src/app/` — Expo Router screens. They only use `@/repos` (enforced by ESLint).
- `src/repos/` — `tripsRepo`, `mediaRepo`, `entriesRepo`, `peopleRepo`, `songsRepo`, `daysRepo`, `boardRepo`, plus
  read-only `statsRepo`/`searchRepo` and the device-only `settingsRepo` (never synced). All data and file
  access goes through here; sync (`// SYNC:`) and encryption (`// E2E:`) plug in here later.
- `src/db/` — Drizzle schema + migrations on expo-sqlite, via Drizzle's async proxy driver.
- `src/storage/` — `fileStore` (native: document directory, web: IndexedDB), keyed by
  `media/{mediaId}/{variant}.{ext}`.

### Maps
`<Map>` in `src/components/Map/` has one API with two implementations: `Map.web.tsx` (maplibre-gl)
and `Map.tsx` (MapLibre Native); layer styles are shared in `layers.ts`. With
`EXPO_PUBLIC_MAP_URL` the map is our own (`ownStyle.ts`); without it, OpenFreeMap
(`MAP_STYLE_URL` in `src/config.ts`). On web, MapLibre's worker is served from `public/`
(copied there by `npm install`'s postinstall step).

**Day centres** (`src/domain/hubs.ts`): each day's centre is a weighted mean of its geotagged
photos and notes. A place weighs as much as the time spent around it (half the gap to the
previous and next photo, each gap up to 3 h), and the first and last place of the day get 3 extra
hours as the likely place you slept. The mean is refined so far-away places pull less, which keeps
it at the town or hut rather than halfway up a hike. `src/components/trips/tripMap.ts` turns this
into map pins and curved lines (`curve()` in `src/domain/geo.ts`) for the trip page, the day page
and the home close-up. Day pins live in their own map source, so they are never clustered with
the photos.

### Self-hosted map
Everything lives in the public B2 bucket `memorykeep-map`, served as `https://map.memorykeep.eu`
through Cloudflare, and the app gets that URL from `EXPO_PUBLIC_MAP_URL`:

| Path | What | Source |
| --- | --- | --- |
| `europe-z14.pmtiles` | Europe (bbox -25,34,45,72), zoom 0–14, ~25 GB | Protomaps daily build, `pmtiles extract` |
| `fonts/Noto Sans {Regular,Medium,Italic}/` | label glyphs | protomaps/basemaps-assets (OFL) |
| `sprites/v4/light*` | map icons | protomaps/basemaps-assets |
| `places/v1/` | place search | GeoNames (CC BY 4.0), `npm run map:places` |

The style is built in the app by `@protomaps/basemaps` (flavour "light", Slovak labels); the map
reads the parts of the one big file it needs with HTTP range requests (`pmtiles` protocol).

Rebuilding (any time, e.g. once a year):
1. `pmtiles extract https://build.protomaps.com/<YYYYMMDD>.pmtiles europe-z14.pmtiles --bbox=-25,34,45,72 --maxzoom=14`
   (the `pmtiles` CLI from github.com/protomaps/go-pmtiles; builds are listed at
   build-metadata.protomaps.dev/builds.json).
2. Fonts and sprites: copy the folders above from github.com/protomaps/basemaps-assets.
3. Place search: download `allCountries.zip`, `alternateNamesV2.zip` and `admin1CodesASCII.txt`
   from download.geonames.org/export/dump/, then `npm run map:places -- <that folder> <map folder>`.
   If the format changes, bump `PLACES_VERSION` in `src/domain/placeIndex.ts` so old and new
   files can live side by side.
4. Upload: `b2 sync --threads 8 <map folder> b2://memorykeep-map/`.

One-time setup (done once per bucket and domain):
- B2: `b2 bucket update --cors-rules "$(cat infra/b2-cors-map.json)" memorykeep-map allPublic`
  (anyone may read the map; Range must be allowed).
- Cloudflare DNS: `CNAME map → f003.backblazeb2.com`, proxied (orange cloud).
- Cloudflare Rules → Transform Rules → URL rewrite: when hostname equals `map.memorykeep.eu`,
  rewrite the path dynamically to `concat("/file/memorykeep-map", http.request.uri.path)`.
- Cloudflare SSL/TLS mode: Full (strict).
- Cloudflare cache rule for `map.memorykeep.eu`: eligible for cache, edge TTL 1 month. (The free
  plan doesn't cache files over 512 MB, so tile reads of the big file go on to B2, which is free
  for traffic to Cloudflare; only B2's per-request fee applies beyond 2 500 reads a day.)
- Vercel: `EXPO_PUBLIC_MAP_URL=https://map.memorykeep.eu`, then redeploy.

### Web notes
- The database lives in the browser's OPFS and survives reloads. Only **one tab** can have
  the app open at a time; a second tab shows a message.
- Only expo-sqlite's async API is used, so no COOP/COEP headers are needed for hosting.

### Schema changes
Edit `src/db/schema.ts`, then `npm run db:generate` and commit the new migration.

### Sign-in and encryption (`src/crypto/`, `src/auth/`)
With `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set (Vercel, or `.env.local`
locally), the app opens on a login screen and nothing else renders until the account is unlocked.
Without them a development build runs local-only; a production build refuses to start.

- **One password does both.** Argon2id (64 MiB, 3 passes) turns username + password into a master key,
  split into the Supabase password (`mk1.…`) and a key-encryption key that never leaves the device.
  The server never sees the real password.
- **Account keys.** Each member has an X25519 key pair. The secret key is stored on the server only
  wrapped: once under the password, once under the recovery code (`supabase/migrations/`).
- **Formats** (all start with a version byte): records and wrapped keys are XChaCha20-Poly1305 with the
  record's place as associated data; trip keys go to each member as sealed boxes; files are libsodium
  secretstream in 1 MiB chunks. libsodium returns `false` on a forged chunk instead of throwing:
  `decryptFile` checks it, and tests cover tampering, truncation and swapped chunks.
- **Remember me** (web): the secret key is kept encrypted with a non-extractable WebCrypto key in
  IndexedDB. Signing out deletes it. Signing out does **not** wipe the local database yet, because
  it is still the only copy of the data (`// SYNC:` in `src/auth/session.ts`).

**Who may remove what.** When you're signed in, your account is "me": everything you add is labelled
with your name (a face on each photo tile) and that label can't be changed. Only the person who added a
photo, video, note or song can remove it, and only a note's author can edit it. Only the admin can delete a
whole trip or a member, and only the admin can tidy up or relabel things added before sign-in existed. The
repositories enforce this (`src/repos/ownership.ts`), so a hidden button isn't the only protection; the
server will apply the same rule with row-level security once data syncs.

**Admin: members.** Run the SQL in `supabase/migrations/` once in the Supabase SQL editor. Then, on your
own computer (the leading space keeps the secret key out of the shell history):

```sh
 SUPABASE_SECRET_KEY=sb_secret_… npm run member:create -- --username anna --name "Anna Nováková"
 SUPABASE_SECRET_KEY=sb_secret_… npm run member:reset -- --username anna --recovery "XXXX-XXXX-…"
```

`member:create` generates a password and a recovery code and saves the printable sheet to
`secrets/members/` (git-ignored). Add `--admin` for yourself, or `--password …` to pick one.
`member:reset` sets a new password from the recovery code; the member keeps all their keys.

### Sync (`src/sync/`)
Local-first: the app works on its local database, and while signed in a sync round runs after login,
every minute, a few seconds after a change and when the tab gets focus. The cloud icon on home shows it.

- **Records.** Each local row (trip, photo record, variant, note, song, post, day, participant) is one row in
  Supabase `records`, encrypted with its trip's key, with `rec/<trip>/<kind>/<id>` as associated data.
  The server sees trip id, kind, owner, version and size only. Per trip: pull everything newer than the
  cursor (re-reading a few versions back), apply it (the newest `updatedAt` wins), then push rows whose
  `updatedAt` changed since they were last synced (`sync_records`).
- **Trip keys.** A random key per trip, sealed to each member's public key in `trip_members`. Adding an
  account to a trip's participants gives them the key on the next sync.
- **Files.** Each file gets its own key, is encrypted in the browser and uploaded to B2 through a 15-minute
  link from the `storage-sign` function (which holds the B2 key). Files other members added are downloaded
  and decrypted on first use; thumbnails are fetched ahead.
- **Rules on the server** (`supabase/migrations/*_sync.sql`): only members read a trip; photos, files,
  notes, songs and posts can only be changed by their owner; trip, days and participants by any member;
  only the admin deletes a trip. A pulled label that names another account than the record's owner is
  corrected to the owner. `src/sync/__tests__` runs two devices against an in-memory copy of these rules.

**Setup (once).**
1. Supabase → SQL Editor: run `supabase/migrations/20261225000000_sync.sql`.
2. Supabase → Edge Functions → Secrets: `B2_KEY_ID`, `B2_APPLICATION_KEY` (key limited to `memorykeep-files`).
3. Deploy the function: `npx supabase login`, then
   `npx supabase functions deploy storage-sign --project-ref <ref>` (or paste
   `supabase/functions/storage-sign/index.ts` into Edge Functions → Deploy a new function → Via editor,
   named `storage-sign`).
4. B2 → `memorykeep-files` → CORS: the rules in `infra/b2-cors-files.json`
   (`b2 bucket update --cors-rules "$(cat infra/b2-cors-files.json)" memorykeep-files allPrivate`).
5. B2 → `memorykeep-files` → Lifecycle Settings: "Keep only the last version of the file".
