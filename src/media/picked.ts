import type { MediaKind } from '@/domain/types';

/** A file chosen for import, before anything is stored. */
export interface PickedFile {
  /** Unique within one import batch. */
  key: string;
  name: string;
  mime: string;
  kind: MediaKind;
  bytes: number;
  /** Native: file:// URI. Web: object URL (the Blob is in `blob`). */
  uri: string;
  /** Web only: the File the user picked. */
  blob?: Blob;
  width?: number | null;
  height?: number | null;
  durationS?: number | null;
  /** File modification time (ms), used as an estimated capture time. */
  lastModified?: number | null;
  /** Native photo-library id, used to look up video date/location. */
  assetId?: string | null;
  /** EXIF as returned by the native picker (fallback when the file can't be parsed). */
  pickerExif?: Record<string, unknown> | null;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
};

/** Browsers often report '' (or octet-stream) for HEIC/MOV; fall back to the extension. */
export function guessMime(name: string, reported?: string | null): string {
  if (reported && reported !== 'application/octet-stream') return reported.toLowerCase();
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function kindOf(mime: string): MediaKind | null {
  if (mime.startsWith('image/')) return 'photo';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

export function isHeic(file: Pick<PickedFile, 'mime' | 'name'>): boolean {
  return /image\/hei[cf]/.test(file.mime) || /\.hei[cf]$/i.test(file.name);
}
