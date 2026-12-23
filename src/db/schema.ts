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
  },
  (t) => [index('entries_trip_time_idx').on(t.tripId, t.happenedAt)],
);
