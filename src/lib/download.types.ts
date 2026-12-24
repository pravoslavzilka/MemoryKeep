import type { Media } from '@/domain/types';

/** 'original' = the untouched file; 'jpeg' = the converted preview (for HEIC). */
export type DownloadKind = 'original' | 'jpeg';

export function downloadName(media: Media, kind: DownloadKind): string {
  if (kind === 'original') return media.originalFilename;
  return media.originalFilename.replace(/\.[^.]+$/, '') + '.jpg';
}

export const isHeic = (media: Media) => /hei[cf]/i.test(media.mime) || /\.hei[cf]$/i.test(media.originalFilename);
