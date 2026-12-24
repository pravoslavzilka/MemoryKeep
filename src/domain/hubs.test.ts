import { describe, expect, it } from 'vitest';

import { curve, distanceKm } from './geo';
import { buildDayHubs, dayCenter, placeWeights, type TrackPoint } from './hubs';

const HUT = { lat: 46.6125, lon: 12.295 };
let n = 0;
const pt = (time: string | null, lat: number, lon: number): TrackPoint => ({
  id: `p${++n}`,
  kind: 'media',
  at: time ? `2025-07-15T${time}:00.000Z` : null,
  location: { lat, lon },
});

describe('day hubs', () => {
  it('weights places by the time around them, plus a night at the start and end of the day', () => {
    // Gaps: 2 min, 238 min (counts as 180), unknown.
    const w = placeWeights([pt('08:00', 0, 0), pt('08:02', 0, 0), pt('12:00', 0, 0), pt(null, 0, 0)]);
    expect(w).toEqual([181, 91, 90, 180]);
    expect(placeWeights([pt(null, 0, 0), pt(null, 0, 0), pt(null, 0, 0)])).toEqual([180, 10, 180]);
  });

  it('keeps the centre at the town when a long hike has more photos', () => {
    const town = { lat: 46.5405, lon: 12.1357 };
    const points = [
      pt('08:10', town.lat, town.lon),
      pt('09:30', town.lat + 0.001, town.lon),
      ...['10:40', '11:30', '12:20', '13:00', '13:40', '15:10'].map((t, i) => pt(t, 46.556 - i * 0.007, 12.205 + i * 0.003)),
      pt('18:30', town.lat, town.lon + 0.001),
      pt('21:10', town.lat, town.lon),
    ];
    const [hub] = buildDayHubs([{ day: '2025-07-14', index: 0, points }]);
    expect(distanceKm(hub!.center, town)).toBeLessThan(0.3);
    expect(hub!.branches.map((b) => b.length)).toEqual([6]);
  });

  it('puts the centre where the day was spent, not halfway to the hike', () => {
    // Morning and evening at the hut, a quick burst of photos on a peak 4 km away.
    const points = [
      pt('07:00', HUT.lat, HUT.lon),
      pt('09:00', HUT.lat + 0.0005, HUT.lon),
      pt('10:00', 46.64, 12.33),
      pt('10:15', 46.641, 12.331),
      pt('10:30', 46.642, 12.332),
      pt('13:00', HUT.lat, HUT.lon + 0.0005),
      pt('18:00', HUT.lat, HUT.lon),
    ];
    const [hub] = buildDayHubs([{ day: '2025-07-15', index: 1, points }]);
    expect(distanceKm(hub!.center, HUT)).toBeLessThan(0.2);
    expect(hub!.near.map((p) => p.id)).toEqual([points[0]!.id, points[1]!.id, points[5]!.id, points[6]!.id]);
    expect(hub!.branches.map((b) => b.length)).toEqual([3]);
  });

  it('splits separate excursions and keeps a compact day without branches', () => {
    const out1 = pt('10:00', HUT.lat + 0.03, HUT.lon);
    const out2 = pt('16:00', HUT.lat - 0.03, HUT.lon);
    const day = [pt('08:00', HUT.lat, HUT.lon), out1, pt('12:00', HUT.lat, HUT.lon), out2, pt('19:00', HUT.lat, HUT.lon)];
    const [hub] = buildDayHubs([{ day: '2025-07-15', index: 0, points: day }]);
    expect(hub!.branches).toEqual([[out1], [out2]]);

    const city = [pt('08:00', 48.1486, 17.1077), pt('10:00', 48.1426, 17.1001), pt('12:00', 48.1445, 17.1135)];
    expect(buildDayHubs([{ day: '2025-07-16', index: 2, points: city }])[0]!.branches).toEqual([]);
  });

  it('has no centre without places', () => {
    expect(dayCenter([], [])).toBeNull();
    expect(buildDayHubs([])).toEqual([]);
  });
});

describe('curve', () => {
  it('starts and ends at the given points and bows to the left for a positive bend', () => {
    const a = { lat: 46.5, lon: 12.0 };
    const b = { lat: 46.5, lon: 12.1 }; // due east
    const left = curve(a, b, 0.3, 10);
    expect(left[0]).toEqual(a);
    expect(left.at(-1)!.lat).toBeCloseTo(b.lat, 9);
    expect(left.at(-1)!.lon).toBeCloseTo(b.lon, 9);
    expect(left[5]!.lat).toBeGreaterThan(46.5); // north = left of eastward travel
    expect(curve(a, b, -0.3, 10)[5]!.lat).toBeLessThan(46.5);
    expect(curve(a, b, 0, 10)[5]!.lat).toBeCloseTo(46.5, 9);
  });
});
