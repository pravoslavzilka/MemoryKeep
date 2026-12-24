import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { MediaStatusReason, TripFact } from '../domain/types';

// Every table carries the same three timestamps (UTC ISO strings).
// SYNC: rows will later be pushed/pulled by `updated_at`; `deleted_at` propagates deletes.
const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

const base = {
  id: text('id').primaryKey(), // UUID generated on the device
  ...stamps,
};

export const trips = sqliteTable(
  'trips',
  {
    ...base,
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    startDate: text('start_date'),
    endDate: text('end_date'),
    coverMediaId: text('cover_media_id'),
    /** One emoji shown on the trip's pin and title. */
    icon: text('icon'),
    /** Where the trip was, as text ("Dolomites, Italy"). */
    place: text('place'),
    // E2E: free-text trip fields will be encrypted with the trip key.
    facts: text('facts', { mode: 'json' }).$type<TripFact[]>().notNull().default([]),
  },
  (t) => [index('trips_updated_idx').on(t.updatedAt)],
);

// E2E: people are global (shared across trips). With per-trip keys, a person's name
// will need its own sharing story; v0 keeps them global on purpose.
export const people = sqliteTable('people', {
  ...base,
  name: text('name').notNull(),
  /** Hex colour used for the member's chips and avatar. */
  color: text('color'),
});

export const tripPeople = sqliteTable(
  'trip_people',
  {
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    personId: text('person_id')
      .notNull()
      .references(() => people.id),
    ...stamps,
  },
  (t) => [primaryKey({ columns: [t.tripId, t.personId] })],
);

export const media = sqliteTable(
  'media',
  {
    ...base,
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    kind: text('kind', { enum: ['photo', 'video'] }).notNull(),
    mime: text('mime').notNull(),
    originalFilename: text('original_filename').notNull(),
    takenAt: text('taken_at'),
    takenAtSource: text('taken_at_source', { enum: ['exif', 'file', 'manual'] }),
    tzOffsetMin: integer('tz_offset_min'),
    lat: real('lat'),
    lon: real('lon'),
    locationSource: text('location_source', { enum: ['exif', 'manual'] }),
    width: integer('width'),
    height: integer('height'),
    durationS: real('duration_s'),
    bytes: integer('bytes').notNull(),
    caption: text('caption').notNull().default(''),
    /** Member who took / added the photo ("Photo by"). */
    addedById: text('added_by_id'),
    /** Member who set the location by hand (null when it came from the file). */
    locationSetById: text('location_set_by_id'),
    status: text('status', { enum: ['importing', 'processing', 'ready', 'failed'] }).notNull(),
    statusReason: text('status_reason').$type<MediaStatusReason>(),
  },
  (t) => [index('media_trip_taken_idx').on(t.tripId, t.takenAt), index('media_dedupe_idx').on(t.tripId, t.originalFilename, t.bytes)],
);

export const mediaVariants = sqliteTable(
  'media_variants',
  {
    mediaId: text('media_id')
      .notNull()
      .references(() => media.id),
    variant: text('variant', { enum: ['original', 'thumb', 'preview', 'poster'] }).notNull(),
    storageKey: text('storage_key').notNull(), // media/{mediaId}/{variant}.{ext}
    mime: text('mime').notNull(),
    width: integer('width'),
    height: integer('height'),
    bytes: integer('bytes').notNull(),
    ...stamps,
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.variant] })],
);

export const entries = sqliteTable(
  'entries',
  {
    ...base,
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    body: text('body').notNull().default(''),
    happenedAt: text('happened_at'),
    tzOffsetMin: integer('tz_offset_min'),
    lat: real('lat'),
    lon: real('lon'),
    mediaIds: text('media_ids', { mode: 'json' }).$type<string[]>().notNull().default([]),
    authorId: text('author_id'),
  },
  (t) => [index('entries_trip_time_idx').on(t.tripId, t.happenedAt)],
);

/** Short messages members leave on a trip day's board. */
export const dayPosts = sqliteTable(
  'day_posts',
  {
    ...base,
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    /** Local calendar day of the trip the post is about. */
    day: text('day').notNull(),
    authorId: text('author_id'),
    // E2E: body is encrypted with the trip key.
    body: text('body').notNull(),
  },
  (t) => [index('day_posts_trip_day_idx').on(t.tripId, t.day)],
);

/** Songs listened to on a trip: on a day, optionally attached to a note. */
export const songs = sqliteTable(
  'songs',
  {
    ...base,
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    /** Local calendar day it belongs to (null = the trip as a whole). */
    day: text('day'),
    /** The note it was added in, if any. */
    entryId: text('entry_id').references(() => entries.id),
    // E2E: title/artist/url are encrypted with the trip key.
    title: text('title').notNull(),
    artist: text('artist').notNull().default(''),
    url: text('url'),
    addedById: text('added_by_id'),
  },
  (t) => [index('songs_trip_day_idx').on(t.tripId, t.day), index('songs_entry_idx').on(t.entryId)],
);

/** Per-day settings of a trip (for now: the day's cover photo). One row per trip day. */
export const tripDays = sqliteTable(
  'trip_days',
  {
    ...base,
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id),
    day: text('day').notNull(),
    coverMediaId: text('cover_media_id'),
  },
  // SYNC: not unique on purpose — two devices may create a row for the same day; the newest `updated_at` wins.
  (t) => [index('trip_days_trip_day_idx').on(t.tripId, t.day)],
);

/**
 * Settings of this device only (e.g. which member is using it).
 * SYNC: never synced — this table stays local on purpose.
 */
export const deviceSettings = sqliteTable('device_settings', {
  key: text('key').primaryKey(),
  value: text('value'),
  ...stamps,
});

// ---- Sync bookkeeping (device-only, never synced themselves) ----

/** What this device last pushed or applied for each synced record. A row whose `updated_at` differs is dirty. */
export const syncRecords = sqliteTable(
  'sync_records',
  {
    tripId: text('trip_id').notNull(),
    kind: text('kind').notNull(),
    id: text('id').notNull(),
    /** The local row's `updated_at` at the last push or pull. */
    syncedUpdatedAt: text('synced_updated_at').notNull(),
    serverVersion: integer('server_version').notNull(),
    /** Account that owns the record on the server. */
    ownerId: text('owner_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.kind, t.id] })],
);

/** Encrypted copies of local files in B2. E2E: `file_key` decrypts the remote copy (local DB only). */
export const syncFiles = sqliteTable('sync_files', {
  storageKey: text('storage_key').primaryKey(),
  tripId: text('trip_id').notNull(),
  remoteKey: text('remote_key').notNull(),
  fileKey: text('file_key').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull(),
  /** Set once the encrypted copy is in B2. */
  uploadedAt: text('uploaded_at'),
});

/** Per synced trip: how far this device has pulled. */
export const syncTrips = sqliteTable('sync_trips', {
  tripId: text('trip_id').primaryKey(),
  cursor: integer('cursor').notNull().default(0),
  /** 'ok', or 'lost' when the server refused the trip (e.g. removed from it). */
  state: text('state').notNull().default('ok'),
});
