import { describe, expect, it } from 'vitest';

import { normalize, padBounds, searchTrips, type SearchDoc } from './search';

const docs: SearchDoc[] = [
  { tripId: 'a', kind: 'title', text: 'High Tatras weekend' },
  { tripId: 'a', kind: 'note', text: 'Swim at **Štrbské Pleso** before the storm came in from the west.', refId: 'n1' },
  { tripId: 'a', kind: 'member', text: 'Anna' },
  { tripId: 'b', kind: 'title', text: 'Dolomites Hut-to-Hut' },
  { tripId: 'b', kind: 'description', text: 'Three days on the Alta Via from Cortina' },
  { tripId: 'b', kind: 'note', text: 'Anna: best strudel ever at the rifugio', refId: 'p1', day: '2025-07-15' },
];

describe('search', () => {
  it('normalises case and accents', () => {
    expect(normalize('Štrbské PLESO')).toBe('strbske pleso');
  });

  it('matches without accents, inside words, and returns a snippet from the original text', () => {
    const [hit, ...rest] = searchTrips(docs, 'strbske');
    expect(rest).toEqual([]);
    expect(hit?.tripId).toBe('a');
    expect(hit?.hits[0]).toMatchObject({ kind: 'note', refId: 'n1' });
    expect(hit?.hits[0]?.snippet).toContain('Štrbské Pleso');
    expect(hit?.hits[0]?.snippet).not.toContain('**');
  });

  it('requires every word somewhere in the trip, across different texts', () => {
    expect(searchTrips(docs, 'cortina strudel').map((r) => r.tripId)).toEqual(['b']);
    expect(searchTrips(docs, 'cortina tatras')).toEqual([]);
  });

  it('ranks title matches above note matches', () => {
    const r = searchTrips(docs, 'anna');
    expect(r.map((x) => x.tripId)).toEqual(['a', 'b']);
    expect(r[1]?.hits[0]).toMatchObject({ kind: 'note', day: '2025-07-15' });
  });

  it('ignores empty queries', () => {
    expect(searchTrips(docs, '  ,. ')).toEqual([]);
  });

  it('pads bounds by kilometres', () => {
    const [w, s, e, n] = padBounds([20, 49, 20.1, 49.1], 11.1);
    expect(s).toBeCloseTo(48.9, 2);
    expect(n).toBeCloseTo(49.2, 2);
    expect(w).toBeLessThan(20);
    expect(e).toBeGreaterThan(20.1);
  });
});
