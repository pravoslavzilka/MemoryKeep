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

## Architecture (short)

- `src/app/` — Expo Router screens. They only use `@/repos` (enforced by ESLint).
- `src/repos/` — `tripsRepo`, `mediaRepo`, `entriesRepo`, `peopleRepo`. All data and file
  access goes through here; sync (`// SYNC:`) and encryption (`// E2E:`) plug in here later.
- `src/db/` — Drizzle schema + migrations on expo-sqlite, via Drizzle's async proxy driver.
- `src/storage/` — `fileStore` (native: document directory, web: IndexedDB), keyed by
  `media/{mediaId}/{variant}.{ext}`.

### Web notes
- The database lives in the browser's OPFS and survives reloads. Only **one tab** can have
  the app open at a time; a second tab shows a message.
- Only expo-sqlite's async API is used, so no COOP/COEP headers are needed for hosting.

### Schema changes
Edit `src/db/schema.ts`, then `npm run db:generate` and commit the new migration.
# MemoryKeep
