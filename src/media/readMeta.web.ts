import { parse as parseExif } from 'exifr';

import { EXIFR_OPTIONS, interpretExif, type CaptureInfo } from './exif';
import type { PickedFile } from './picked';

/** Reads capture time / place / size from the file (EXIF) without decoding pixels. */
export async function readMeta(file: PickedFile): Promise<CaptureInfo & { durationS: number | null }> {
  let raw: Record<string, unknown> | null = null;
  if (file.kind === 'photo' && file.blob) {
    try {
      raw = ((await parseExif(file.blob, EXIFR_OPTIONS)) as Record<string, unknown> | undefined) ?? null;
    } catch {
      raw = null; // no / broken EXIF: fall back to the file date
    }
  }
  const info = interpretExif(raw, file.lastModified ?? null);
  return { ...info, durationS: file.durationS ?? null };
}
