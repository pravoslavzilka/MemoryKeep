import { create } from 'zustand';

import { IMPORT_ANALYZE_CONCURRENCY, IMPORT_PROCESS_CONCURRENCY } from '@/config';
import { localDay } from '@/domain/time';
import type { MediaStatusReason, UUID } from '@/domain/types';
import { getRepos } from '@/repos';

import type { CaptureInfo } from './exif';
import type { PickedFile } from './picked';
import { readMeta } from './readMeta';
import { makePhotoVariants, makeVideoPoster } from './variants';

export type ItemStatus =
  'queued' | 'reading' | 'ready-to-import' | 'duplicate' | 'importing' | 'done' | 'unsupported' | 'failed' | 'skipped';

export interface ImportItem {
  key: string;
  name: string;
  kind: PickedFile['kind'];
  status: ItemStatus;
  message?: string;
  mediaId?: UUID;
}

type Phase = 'idle' | 'analyzing' | 'confirm-duplicates' | 'importing' | 'finished';

interface ImportState {
  tripId: UUID | null;
  phase: Phase;
  items: ImportItem[];
  duplicates: number;
}

/** Import progress (UI state); the work itself runs outside React so it survives navigation. */
export const useImport = create<ImportState>(() => ({ tripId: null, phase: 'idle', items: [], duplicates: 0 }));

const set = (patch: Partial<ImportState>) => useImport.setState(patch);
const setItem = (key: string, patch: Partial<ImportItem>) =>
  useImport.setState((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));

let pendingDecision: ((skip: boolean) => void) | null = null;

/** Answer for the "already imported" question. */
export function resolveDuplicates(skip: boolean) {
  pendingDecision?.(skip);
  pendingDecision = null;
}

export function resetImport() {
  if (useImport.getState().phase === 'importing' || useImport.getState().phase === 'analyzing') return;
  set({ tripId: null, phase: 'idle', items: [], duplicates: 0 });
}

/** Runs `worker` over `items` with at most `n` in flight; yields between items to keep the UI responsive. */
async function pool<T>(items: T[], n: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const item = items[next++]!;
      await worker(item);
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

/**
 * Imports picked files into a trip:
 *  1. read metadata (EXIF time/offset/GPS) and detect duplicates,
 *  2. ask whether to skip duplicates,
 *  3. for each file: save the original, build thumb/preview (photo) or poster (video), mark ready.
 * A failing file never stops the others.
 */
export async function startImport(tripId: UUID, files: PickedFile[], addedById: UUID | null = null): Promise<void> {
  const { phase } = useImport.getState();
  if (phase === 'analyzing' || phase === 'importing') throw new Error('An import is already running');
  set({
    tripId,
    phase: 'analyzing',
    duplicates: 0,
    items: files.map((f) => ({ key: f.key, name: f.name, kind: f.kind, status: 'queued' })),
  });

  const { mediaRepo } = getRepos();
  const meta = new Map<string, CaptureInfo & { durationS: number | null }>();
  const dupKeys = new Set<string>();

  await pool(files, IMPORT_ANALYZE_CONCURRENCY, async (f) => {
    setItem(f.key, { status: 'reading' });
    try {
      const m = await readMeta(f);
      meta.set(f.key, m);
      const dup = await mediaRepo.findDuplicate(tripId, { originalFilename: f.name, bytes: f.bytes, takenAt: m.takenAt });
      if (dup) dupKeys.add(f.key);
      setItem(f.key, { status: dup ? 'duplicate' : 'ready-to-import' });
    } catch (e) {
      setItem(f.key, { status: 'failed', message: errorText(e) });
    }
  });

  let skipDuplicates = false;
  if (dupKeys.size > 0) {
    set({ phase: 'confirm-duplicates', duplicates: dupKeys.size });
    skipDuplicates = await new Promise<boolean>((resolve) => (pendingDecision = resolve));
  }

  const todo = files.filter((f) => meta.has(f.key) && !(skipDuplicates && dupKeys.has(f.key)));
  for (const f of files) if (skipDuplicates && dupKeys.has(f.key)) setItem(f.key, { status: 'skipped', message: 'Already in this trip' });
  set({ phase: 'importing' });

  await pool(todo, IMPORT_PROCESS_CONCURRENCY, (f) => importOne(tripId, f, meta.get(f.key)!, addedById));

  await fillTripDates(tripId).catch(() => undefined);
  set({ phase: 'finished' });
}

async function importOne(tripId: UUID, f: PickedFile, m: CaptureInfo & { durationS: number | null }, addedById: UUID | null) {
  const { mediaRepo } = getRepos();
  setItem(f.key, { status: 'importing' });
  let mediaId: UUID | null = null;
  try {
    const media = await mediaRepo.create({
      tripId,
      kind: f.kind,
      mime: f.mime,
      originalFilename: f.name,
      bytes: f.bytes,
      takenAt: m.takenAt,
      takenAtSource: m.source,
      tzOffsetMin: m.tzOffsetMin,
      location: m.location,
      width: m.width,
      height: m.height,
      durationS: m.durationS,
      addedById,
    });
    mediaId = media.id;
    setItem(f.key, { mediaId });

    // 1. The original, untouched.
    await mediaRepo.putVariant(media.id, 'original', f.blob ?? { uri: f.uri }, {
      mime: f.mime,
      width: m.width,
      height: m.height,
    });
    await mediaRepo.setStatus(media.id, 'processing');

    // 2. Derived variants (can always be regenerated from the original).
    let reason: MediaStatusReason | null = null;
    if (f.kind === 'photo') {
      const v = await makePhotoVariants(f);
      if (v.ok) {
        await mediaRepo.putVariant(media.id, 'thumb', v.thumb.source, v.thumb);
        if (v.preview) await mediaRepo.putVariant(media.id, 'preview', v.preview.source, v.preview);
        await mediaRepo.setMetadata(media.id, { width: v.width, height: v.height });
      } else if (v.reason === 'heic_unsupported_web') {
        reason = 'heic_unsupported_web'; // original stored fine; converting it failed
      } else {
        await mediaRepo.setStatus(media.id, 'failed', 'decode_failed');
        setItem(f.key, { status: 'failed', message: 'Could not read this image' });
        return;
      }
    } else {
      const v = await makeVideoPoster(f);
      if (v.poster) await mediaRepo.putVariant(media.id, 'poster', v.poster.source, v.poster);
      await mediaRepo.setMetadata(media.id, {
        durationS: v.durationS ?? m.durationS,
        width: v.width ?? m.width,
        height: v.height ?? m.height,
      });
    }

    await mediaRepo.setStatus(media.id, 'ready', reason);
    setItem(f.key, reason ? { status: 'unsupported', message: 'HEIC: saved, but could not be converted' } : { status: 'done' });
  } catch (e) {
    if (mediaId) await mediaRepo.setStatus(mediaId, 'failed', 'storage_failed').catch(() => undefined);
    setItem(f.key, { status: 'failed', message: errorText(e) });
  }
}

/**
 * Takes the trip's dates from its media: fills missing dates and widens the range when
 * photos were taken outside it (never narrows it).
 */
async function fillTripDates(tripId: UUID) {
  const { tripsRepo, mediaRepo } = getRepos();
  const trip = await tripsRepo.get(tripId);
  if (!trip) return;
  const days = (await mediaRepo.listByTrip(tripId))
    // Only real capture times: a file date (e.g. a photo copied today) would stretch the trip.
    .filter((m) => m.takenAt && m.takenAtSource !== 'file' && m.status !== 'failed')
    .map((m) => localDay(m.takenAt!, m.tzOffsetMin))
    .sort();
  if (days.length === 0) return;
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const startDate = trip.startDate && trip.startDate <= first ? trip.startDate : first;
  const endDate = trip.endDate && trip.endDate >= last ? trip.endDate : last;
  if (startDate !== trip.startDate || endDate !== trip.endDate) await tripsRepo.update(tripId, { startDate, endDate });
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

let repairing: Promise<number> | null = null;

/**
 * Builds the missing thumbnails/previews of HEIC photos imported before this browser
 * could convert HEIC (status reason 'heic_unsupported_web'). Returns how many were fixed.
 */
export function repairHeicPhotos(): Promise<number> {
  repairing ??= (async () => {
    const { mediaRepo } = getRepos();
    let fixed = 0;
    for (const m of await mediaRepo.listByStatusReason('heic_unsupported_web')) {
      try {
        const blob = await mediaRepo.readVariant(m.id, 'original');
        if (!blob) continue;
        const v = await makePhotoVariants({
          key: m.id,
          name: m.originalFilename,
          mime: m.mime,
          kind: 'photo',
          bytes: m.bytes,
          uri: '',
          blob,
        });
        if (!v.ok) continue;
        await mediaRepo.putVariant(m.id, 'thumb', v.thumb.source, v.thumb);
        if (v.preview) await mediaRepo.putVariant(m.id, 'preview', v.preview.source, v.preview);
        await mediaRepo.setMetadata(m.id, { width: v.width, height: v.height });
        await mediaRepo.setStatus(m.id, 'ready', null);
        fixed++;
      } catch {
        // leave it for the next start
      }
    }
    return fixed;
  })().finally(() => (repairing = null));
  return repairing;
}
