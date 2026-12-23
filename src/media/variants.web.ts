import { JPEG_QUALITY, PREVIEW_LONG_EDGE, THUMB_LONG_EDGE } from '@/config';

import { isHeic, type PickedFile } from './picked';

export interface Rendition {
  source: Blob;
  mime: string;
  width: number;
  height: number;
}

export type PhotoVariants =
  | { ok: true; width: number; height: number; thumb: Rendition; preview: Rendition | null }
  | { ok: false; reason: 'heic_unsupported_web' | 'decode_failed' };

const DISPLAYABLE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

async function draw(src: CanvasImageSource, w: number, h: number, longEdge: number): Promise<Rendition> {
  const scale = Math.min(1, longEdge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('Could not encode JPEG');
  return { source: blob, mime: 'image/jpeg', width: cw, height: ch };
}

/** Thumb (~300px) + preview (~2000px) via the browser's decoder; EXIF orientation applied. */
export async function makePhotoVariants(file: PickedFile): Promise<PhotoVariants> {
  if (!file.blob) return { ok: false, reason: 'decode_failed' };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file.blob, { imageOrientation: 'from-image' });
  } catch {
    // Chrome/Firefox can't decode HEIC; Safari can.
    return { ok: false, reason: isHeic(file) ? 'heic_unsupported_web' : 'decode_failed' };
  }
  try {
    const { width, height } = bitmap;
    const thumb = await draw(bitmap, width, height, THUMB_LONG_EDGE);
    const needsPreview = Math.max(width, height) > PREVIEW_LONG_EDGE || !DISPLAYABLE.includes(file.mime);
    const preview = needsPreview ? await draw(bitmap, width, height, PREVIEW_LONG_EDGE) : null;
    return { ok: true, width, height, thumb, preview };
  } finally {
    bitmap.close();
  }
}

/** Poster frame + duration/size from a <video> element (best effort). */
export async function makeVideoPoster(
  file: PickedFile,
): Promise<{ poster: Rendition | null; durationS: number | null; width: number | null; height: number | null }> {
  if (!file.blob) return { poster: null, durationS: null, width: null, height: null };
  const url = URL.createObjectURL(file.blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error('video decode failed'));
      }),
      15000,
    );
    const durationS = Number.isFinite(video.duration) ? video.duration : null;
    const width = video.videoWidth || null;
    const height = video.videoHeight || null;
    let poster: Rendition | null = null;
    if (width && height) {
      video.currentTime = Math.min(1, (durationS ?? 2) / 2);
      await withTimeout(new Promise<void>((r) => (video.onseeked = () => r())), 8000).catch(() => undefined);
      poster = await draw(video, width, height, PREVIEW_LONG_EDGE / 2);
    }
    return { poster, durationS, width, height };
  } catch {
    return { poster: null, durationS: null, width: null, height: null };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}
