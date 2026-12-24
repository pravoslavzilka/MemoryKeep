import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer } from 'expo-video';

import { JPEG_QUALITY, PREVIEW_LONG_EDGE, THUMB_LONG_EDGE } from '@/config';

import type { PickedFile } from './picked';

export interface Rendition {
  source: { uri: string };
  mime: string;
  width: number;
  height: number;
}

export type PhotoVariants =
  | { ok: true; width: number; height: number; thumb: Rendition; preview: Rendition | null }
  | { ok: false; reason: 'heic_unsupported_web' | 'decode_failed' };

type Source = Parameters<typeof ImageManipulator.manipulate>[0];

async function render(source: Source, w: number, h: number, longEdge: number): Promise<Rendition> {
  const ctx = ImageManipulator.manipulate(source);
  if (Math.max(w, h) > longEdge) ctx.resize(w >= h ? { width: longEdge } : { height: longEdge });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return { source: { uri: saved.uri }, mime: 'image/jpeg', width: saved.width, height: saved.height };
}

/** Native: decode with the platform (HEIC included), JPEG thumb + preview. */
export async function makePhotoVariants(file: PickedFile): Promise<PhotoVariants> {
  try {
    // Load once to learn the oriented size (picker sizes can be pre-rotation on Android).
    const probe = await ImageManipulator.manipulate(file.uri).renderAsync();
    const { width, height } = probe;
    const thumb = await render(probe, width, height, THUMB_LONG_EDGE);
    const needsPreview = Math.max(width, height) > PREVIEW_LONG_EDGE || !/image\/(jpeg|png|webp)/.test(file.mime);
    const preview = needsPreview ? await render(probe, width, height, PREVIEW_LONG_EDGE) : null;
    return { ok: true, width, height, thumb, preview };
  } catch {
    return { ok: false, reason: 'decode_failed' };
  }
}

/** Native: first-second frame via expo-video. */
export async function makeVideoPoster(
  file: PickedFile,
): Promise<{ poster: Rendition | null; durationS: number | null; width: number | null; height: number | null }> {
  const player = createVideoPlayer({ uri: file.uri });
  try {
    const [frame] = await player.generateThumbnailsAsync([1]);
    if (!frame) return { poster: null, durationS: file.durationS ?? null, width: file.width ?? null, height: file.height ?? null };
    const poster = await render(frame, frame.width, frame.height, PREVIEW_LONG_EDGE / 2);
    return { poster, durationS: file.durationS ?? (player.duration || null), width: file.width ?? null, height: file.height ?? null };
  } catch {
    return { poster: null, durationS: file.durationS ?? null, width: file.width ?? null, height: file.height ?? null };
  } finally {
    player.release();
  }
}
