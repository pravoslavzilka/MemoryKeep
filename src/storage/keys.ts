import type { UUID, VariantKind } from '../domain/types';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

export function extForMime(mime: string, fallbackFilename?: string): string {
  const known = EXT_BY_MIME[mime.toLowerCase()];
  if (known) return known;
  const fromName = fallbackFilename?.split('.').pop()?.toLowerCase();
  return fromName && /^[a-z0-9]{1,5}$/.test(fromName) ? fromName : 'bin';
}

/** `media/{mediaId}/{variant}.{ext}` — the only form of file reference stored in the DB. */
export function mediaStorageKey(mediaId: UUID, variant: VariantKind, ext: string): string {
  return `media/${mediaId}/${variant}.${ext}`;
}
