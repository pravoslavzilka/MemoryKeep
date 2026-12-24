import { parse } from './exifr';

import { EXIFR_OPTIONS } from './exif';
import { findHeifExif } from './heifExif';

type Raw = Record<string, unknown>;

/** EXIF of a photo file's bytes (JPEG, HEIC, PNG…), or null. Never throws. */
export async function parseExifBytes(bytes: Uint8Array): Promise<Raw | null> {
  let raw: Raw | null = null;
  try {
    raw = ((await parse(bytes, EXIFR_OPTIONS)) as Raw | undefined) ?? null;
  } catch {
    raw = null;
  }
  // exifr misreads some HEIC files (see heifExif.ts): retry on the TIFF block found by hand.
  if (!raw || (raw.DateTimeOriginal === undefined && raw.GPSLatitude === undefined)) {
    const tiff = findHeifExif(bytes);
    if (tiff) {
      try {
        raw = ((await parse(tiff, EXIFR_OPTIONS)) as Raw | undefined) ?? raw;
      } catch {
        // keep what we had
      }
    }
  }
  return raw;
}
