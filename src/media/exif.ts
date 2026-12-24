import type { GeoPoint, ISOInstant } from '@/domain/types';

export interface CaptureInfo {
  takenAt: ISOInstant | null;
  tzOffsetMin: number | null;
  /** 'exif' = from the photo; 'file' = estimated from the file date. */
  source: 'exif' | 'file' | null;
  location: GeoPoint | null;
  width: number | null;
  height: number | null;
}

type Raw = Record<string, unknown>;

/** Flattens iOS-style picker EXIF ({Exif}: {...}, {GPS}: {Latitude...}) into standard tag names. */
export function normalizeExif(raw: Raw | null | undefined): Raw {
  if (!raw) return {};
  const out: Raw = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === '{GPS}' && v && typeof v === 'object') {
      for (const [gk, gv] of Object.entries(v as Raw)) out[gk.startsWith('GPS') ? gk : `GPS${gk}`] = gv;
    } else if (/^\{.*\}$/.test(k) && v && typeof v === 'object') {
      Object.assign(out, v);
    } else out[k] = v;
  }
  if (out.GPSDateStamp === undefined && typeof out.GPSDate === 'string') out.GPSDateStamp = out.GPSDate;
  return out;
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    if (/^-?\d+\/\d+$/.test(v.trim())) {
      const [a, b] = v.split('/').map(Number) as [number, number];
      return b ? a / b : null;
    }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/** Accepts [deg, min, sec], "d/1,m/1,s/100", or a decimal number. */
function dms(v: unknown): number | null {
  if (Array.isArray(v)) {
    const [d, m = 0, s = 0] = v.map(num);
    return d === null || d === undefined ? null : d + (m ?? 0) / 60 + (s ?? 0) / 3600;
  }
  if (typeof v === 'string' && v.includes(',')) return dms(v.split(','));
  return num(v);
}

function gps(raw: Raw): GeoPoint | null {
  let lat = dms(raw.GPSLatitude);
  let lon = dms(raw.GPSLongitude);
  if (lat === null || lon === null) return null;
  if (
    String(raw.GPSLatitudeRef ?? '')
      .toUpperCase()
      .startsWith('S')
  )
    lat = -Math.abs(lat);
  if (
    String(raw.GPSLongitudeRef ?? '')
      .toUpperCase()
      .startsWith('W')
  )
    lon = -Math.abs(lon);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return { lat, lon };
}

/** "2026:07:14 18:31:00" → wall-clock ms as if it were UTC. */
function parseExifDate(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number) as number[];
  if (!y || y < 1900 || !mo || !d) return null; // "0000:00:00 00:00:00" placeholders
  return Date.UTC(y, mo - 1, d, h!, mi!, s || 0);
}

/** "+09:00" / "-03:30" → minutes. */
function parseOffset(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -minutes : minutes;
}

function gpsUtc(raw: Raw): number | null {
  const date = typeof raw.GPSDateStamp === 'string' ? raw.GPSDateStamp : null;
  const t = raw.GPSTimeStamp;
  if (!date) return null;
  let h: number | null = null;
  let mi: number | null = null;
  let s: number | null = null;
  if (Array.isArray(t)) [h, mi, s] = t.map(num) as [number | null, number | null, number | null];
  else if (typeof t === 'string') [h, mi, s] = t.split(':').map(num) as [number | null, number | null, number | null];
  if (h === null || mi === null) return null;
  return parseExifDate(
    `${date} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(Math.floor(s ?? 0)).padStart(2, '0')}`,
  );
}

/**
 * Works out when (UTC instant + original UTC offset) and where a photo was taken.
 * Offset priority: OffsetTimeOriginal → OffsetTime → derived from GPS UTC time.
 * If no offset is known, the wall-clock time is read in the device's timezone and
 * tzOffsetMin stays null. Without any EXIF time we fall back to the file date ('file').
 */
export function interpretExif(rawInput: Raw | null | undefined, fileDateMs: number | null): CaptureInfo {
  const raw = normalizeExif(rawInput);
  const wall =
    parseExifDate(raw.DateTimeOriginal) ??
    parseExifDate(raw.CreateDate) ??
    parseExifDate(raw.DateTimeDigitized) ??
    parseExifDate(raw.DateTime) ??
    parseExifDate(raw.ModifyDate);
  let offset = parseOffset(raw.OffsetTimeOriginal) ?? parseOffset(raw.OffsetTime);

  if (wall !== null && offset === null) {
    const utc = gpsUtc(raw);
    if (utc !== null) {
      const derived = Math.round((wall - utc) / 60000 / 15) * 15;
      if (Math.abs(derived) <= 14 * 60) offset = derived;
    }
  }

  let takenAt: ISOInstant | null = null;
  let source: CaptureInfo['source'] = null;
  if (wall !== null) {
    source = 'exif';
    if (offset !== null) takenAt = new Date(wall - offset * 60000).toISOString();
    else {
      const d = new Date(wall);
      takenAt = new Date(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate(),
        d.getUTCHours(),
        d.getUTCMinutes(),
        d.getUTCSeconds(),
      ).toISOString();
    }
  } else if (fileDateMs !== null && Number.isFinite(fileDateMs) && fileDateMs > 0) {
    takenAt = new Date(fileDateMs).toISOString();
    source = 'file';
    offset = null;
  }

  const w = num(raw.ExifImageWidth ?? raw.PixelXDimension ?? raw.ImageWidth);
  const h = num(raw.ExifImageHeight ?? raw.PixelYDimension ?? raw.ImageHeight);
  return { takenAt, tzOffsetMin: source === 'exif' ? offset : null, source, location: gps(raw), width: w, height: h };
}

/** exifr options: only the blocks we need, raw values (we interpret dates ourselves). */
/** Photos larger than this are not read whole for EXIF (they fall back to the file date). */
export const EXIF_READ_LIMIT = 60 * 1024 * 1024;

// `tiff` is on by default; setting it explicitly breaks exifr's legacy build (used on native).
export const EXIFR_OPTIONS = {
  exif: true,
  gps: true,
  ifd1: false,
  interop: false,
  xmp: false,
  icc: false,
  iptc: false,
  jfif: false,
  ihdr: false,
  makerNote: false,
  userComment: false,
  reviveValues: false,
  translateValues: false,
  mergeOutput: true,
} as const;
