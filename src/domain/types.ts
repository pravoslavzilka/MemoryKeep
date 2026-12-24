// Domain types shared by repositories and UI. Screens only ever see these shapes,
// never Drizzle rows.

export type UUID = string;
export type ISODate = string; // "2026-07-14"
export type ISOInstant = string; // UTC, "2026-07-14T09:31:00.000Z"

export interface BaseRecord {
  id: UUID;
  createdAt: ISOInstant;
  updatedAt: ISOInstant;
  deletedAt: ISOInstant | null;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** "Interesting information" about a trip: distance hiked, highest peak, weather... */
export interface TripFact {
  label: string;
  value: string;
}

export interface Trip extends BaseRecord {
  title: string;
  description: string; // markdown
  startDate: ISODate | null;
  endDate: ISODate | null;
  coverMediaId: UUID | null;
  /** One emoji, or null. */
  icon: string | null;
  /** Where the trip was, as text ("Dolomites, Italy"), or null. */
  place: string | null;
  facts: TripFact[];
}

/** Members (people on trips). In v0 these are just names, not accounts. */
export interface Person extends BaseRecord {
  name: string;
  /** Hex colour for chips/avatars. */
  color: string | null;
}

export interface TripPerson {
  tripId: UUID;
  personId: UUID;
}

export type MediaKind = 'photo' | 'video';
export type MediaStatus = 'importing' | 'processing' | 'ready' | 'failed';
/** Where `takenAt` came from; 'file' means estimated from the file date. */
export type TakenAtSource = 'exif' | 'file' | 'manual';
export type LocationSource = 'exif' | 'manual';
/** Machine-readable reason for status 'failed' (or a degraded 'ready'). */
export type MediaStatusReason = 'heic_unsupported_web' | 'decode_failed' | 'storage_failed' | 'unknown';

export interface Media extends BaseRecord {
  tripId: UUID;
  kind: MediaKind;
  mime: string;
  originalFilename: string;
  takenAt: ISOInstant | null;
  takenAtSource: TakenAtSource | null;
  tzOffsetMin: number | null;
  location: GeoPoint | null;
  locationSource: LocationSource | null;
  width: number | null;
  height: number | null;
  durationS: number | null; // videos only
  bytes: number;
  caption: string;
  /** Member who took / added it. */
  addedById: UUID | null;
  /** Member who set the location by hand. */
  locationSetById: UUID | null;
  status: MediaStatus;
  statusReason: MediaStatusReason | null;
}

export type VariantKind = 'original' | 'thumb' | 'preview' | 'poster';

/** thumb ~300px long edge, preview ~2000px, poster = video frame */
export interface MediaVariant {
  mediaId: UUID;
  variant: VariantKind;
  storageKey: string;
  mime: string;
  width: number | null;
  height: number | null;
  bytes: number;
}

/** Notes and moments on the trip timeline. */
export interface Entry extends BaseRecord {
  tripId: UUID;
  body: string; // markdown
  happenedAt: ISOInstant | null;
  tzOffsetMin: number | null;
  location: GeoPoint | null;
  mediaIds: UUID[];
  authorId: UUID | null;
}

/** A message on a trip day's board. */
export interface DayPost extends BaseRecord {
  tripId: UUID;
  day: ISODate;
  authorId: UUID | null;
  body: string;
}

/** A song listened to on the trip (on a day, optionally from a note). */
export interface Song extends BaseRecord {
  tripId: UUID;
  day: ISODate | null;
  entryId: UUID | null;
  title: string;
  artist: string;
  /** Link to listen (Spotify, YouTube…), or null. */
  url: string | null;
  addedById: UUID | null;
}

/** Per-day settings of a trip. */
export interface TripDay extends BaseRecord {
  tripId: UUID;
  day: ISODate;
  coverMediaId: UUID | null;
}
