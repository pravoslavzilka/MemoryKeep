import { parse as parseExif } from 'exifr';
import { File } from 'expo-file-system';
import { Asset } from 'expo-media-library';

import { EXIFR_OPTIONS, interpretExif, type CaptureInfo } from './exif';
import type { PickedFile } from './picked';

const MAX_EXIF_READ = 40 * 1024 * 1024;

/** Native: EXIF from the file bytes (fallback: picker EXIF), videos from the photo library. */
export async function readMeta(file: PickedFile): Promise<CaptureInfo & { durationS: number | null }> {
  const f = new File(file.uri);
  if (!file.bytes && f.exists) file.bytes = f.size;

  if (file.kind === 'photo') {
    let raw: Record<string, unknown> | null = null;
    try {
      if (f.exists && f.size <= MAX_EXIF_READ) {
        raw = ((await parseExif(await f.bytes(), EXIFR_OPTIONS)) as Record<string, unknown> | undefined) ?? null;
      }
    } catch {
      raw = null;
    }
    const fromFile = interpretExif(raw, null);
    const fromPicker = interpretExif(file.pickerExif ?? null, null);
    const best = fromFile.source ? fromFile : fromPicker;
    const library = !best.takenAt || !(fromFile.location ?? fromPicker.location) ? await libraryInfo(file) : null;
    return {
      ...best,
      takenAt: best.takenAt ?? library?.takenAt ?? null,
      source: best.source ?? (library?.takenAt ? 'file' : null),
      location: fromFile.location ?? fromPicker.location ?? library?.location ?? null,
      width: file.width ?? best.width,
      height: file.height ?? best.height,
      durationS: null,
    };
  }

  // Videos: the photo library knows when and where they were recorded.
  const library = await libraryInfo(file);
  return {
    takenAt: library?.takenAt ?? null,
    tzOffsetMin: null,
    source: library?.takenAt ? 'exif' : null,
    location: library?.location ?? null,
    width: file.width ?? null,
    height: file.height ?? null,
    durationS: file.durationS ?? null,
  };
}

async function libraryInfo(file: PickedFile) {
  if (!file.assetId) return null;
  try {
    const asset = new Asset(file.assetId);
    const [created, loc] = await Promise.all([asset.getCreationTime(), asset.getLocation()]);
    return {
      takenAt: created ? new Date(created).toISOString() : null,
      location: loc && !(loc.latitude === 0 && loc.longitude === 0) ? { lat: loc.latitude, lon: loc.longitude } : null,
    };
  } catch {
    return null; // no media-library permission or asset not found
  }
}
