import { EXIF_READ_LIMIT, interpretExif, type CaptureInfo } from './exif';
import { parseExifBytes } from './parseExifBytes';
import type { PickedFile } from './picked';

/** Reads capture time / place / size from the file (EXIF) without decoding pixels. */
export async function readMeta(file: PickedFile): Promise<CaptureInfo & { durationS: number | null }> {
  let raw: Record<string, unknown> | null = null;
  if (file.kind === 'photo' && file.blob && file.blob.size <= EXIF_READ_LIMIT) {
    raw = await parseExifBytes(new Uint8Array(await file.blob.arrayBuffer()));
  }
  // No / broken EXIF: interpretExif falls back to the file date.
  const info = interpretExif(raw, file.lastModified ?? null);
  return { ...info, durationS: file.durationS ?? null };
}
