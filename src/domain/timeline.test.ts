import { describe, expect, it } from 'vitest';

import { matchesFilter, tripYears } from './filters';
import { boundsOf, buildDayTracks, buildTimeline } from './timeline';
import type { Entry, Media } from './types';

const base = { createdAt: '', updatedAt: '', deletedAt: null };
const m = (id: string, takenAt: string | null, tz: number | null, location: Media['location'] = null): Media => ({
  ...base,
  id,
  tripId: 't',
  kind: 'photo',
  mime: 'image/jpeg',
  originalFilename: id,
  takenAt,
  takenAtSource: takenAt ? 'exif' : null,
  tzOffsetMin: tz,
  location,
  locationSource: location ? 'exif' : null,
  width: null,
  height: null,
  durationS: null,
  bytes: 1,
  caption: '',
  addedById: null,
  locationSetById: null,
  status: 'ready',
  statusReason: null,
});
const e = (id: string, happenedAt: string | null, tz: number | null, location: Entry['location'] = null): Entry => ({
  ...base,
  id,
  tripId: 't',
  body: id,
  authorId: null,
  happenedAt,
  tzOffsetMin: tz,
  location,
  mediaIds: [],
});

describe('buildTimeline', () => {
  it('groups by local day at the original place and puts undated last', () => {
    const days = buildTimeline(
      [m('late-tokyo', '2026-07-14T23:30:00Z', 540), m('a', '2026-07-14T08:00:00Z', 540), m('undated', null, null)],
      [e('note', '2026-07-14T07:00:00Z', 540)],
    );
    expect(days.map((d) => d.day)).toEqual(['2026-07-14', '2026-07-15', null]);
    expect(days[0]!.items.map((i) => (i.kind === 'media' ? i.media.id : i.entry.id))).toEqual(['note', 'a']);
    expect(days[1]!.media.map((x) => x.id)).toEqual(['late-tokyo']);
    expect(days.map((d) => d.index)).toEqual([0, 1, -1]);
  });

  it('builds per-day tracks from geotagged items only', () => {
    const days = buildTimeline(
      [m('a', '2026-07-14T08:00:00Z', 0, { lat: 1, lon: 1 }), m('b', '2026-07-14T09:00:00Z', 0)],
      [e('n', '2026-07-14T10:00:00Z', 0, { lat: 2, lon: 2 })],
    );
    const tracks = buildDayTracks(days);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]!.points.map((p) => p.id)).toEqual(['a', 'n']);
    expect(boundsOf(tracks[0]!.points.map((p) => p.location))).toEqual([1, 1, 2, 2]);
  });
});

describe('trip filters', () => {
  const trip = {
    tripId: 't',
    startDate: '2025-12-28',
    endDate: '2026-01-03',
    firstTakenAt: null,
    lastTakenAt: null,
    personIds: ['anna', 'bob'],
  };
  it('derives years from dates, falling back to media', () => {
    expect(tripYears(trip)).toEqual([2025, 2026]);
    expect(tripYears({ startDate: null, endDate: null, firstTakenAt: '2019-05-01T00:00:00Z', lastTakenAt: null })).toEqual([2019]);
    expect(tripYears({ startDate: null, endDate: null, firstTakenAt: null, lastTakenAt: null })).toEqual([]);
  });
  it('matches any selected year and all selected people', () => {
    expect(matchesFilter(trip, { years: [], personIds: [] })).toBe(true);
    expect(matchesFilter(trip, { years: [2026], personIds: [] })).toBe(true);
    expect(matchesFilter(trip, { years: [2024], personIds: [] })).toBe(false);
    expect(matchesFilter(trip, { years: [], personIds: ['anna', 'bob'] })).toBe(true);
    expect(matchesFilter(trip, { years: [], personIds: ['anna', 'clara'] })).toBe(false);
  });
});

describe('filterTimeline', () => {
  it('keeps day numbers when filtering', async () => {
    const { buildTimeline, filterTimeline } = await import('./timeline');
    const days = buildTimeline([m('a', '2026-07-14T08:00:00Z', 120), m('b', '2026-07-15T08:00:00Z', 120)], []);
    const only = filterTimeline(days, (i) => i.kind === 'media' && i.media.id === 'b');
    expect(only.map((d) => [d.day, d.index, d.media.length])).toEqual([['2026-07-15', 1, 1]]);
  });
});
