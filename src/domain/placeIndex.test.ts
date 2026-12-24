import { describe, expect, it } from 'vitest';

import { matchesQuery, nameTokens, normalizeName, shardFor, type PlaceRow } from './placeIndex';

const row = (name: string, sk = ''): PlaceRow => [1, name, sk, 48, 17, 'PPL', 'SK', '02', 10];

describe('place index', () => {
  it('normalizes accents and special letters', () => {
    expect(normalizeName('Štrbské Pleso')).toBe('strbske pleso');
    expect(nameTokens("Großglockner / Łódź – Cortina d'Ampezzo")).toEqual(['grossglockner', 'lodz', 'cortina', 'd', 'ampezzo']);
  });

  it('picks the deepest split prefix the word allows', () => {
    const split = new Set(['ma', 'mar']);
    expect(shardFor('ma', split)).toBe('ma');
    expect(shardFor('mar', split)).toBe('mar');
    expect(shardFor('martin', split)).toBe('mart');
    expect(shardFor('bratislava', split)).toBe('br');
  });

  it('matches every typed word against any name word, Slovak names included', () => {
    expect(matchesQuery(['vys', 'tat'], row('Vysoké Tatry'))).toBe(true);
    expect(matchesQuery(['vie'], row('Wien', 'Viedeň'))).toBe(true);
    expect(matchesQuery(['tatry', 'nizke'], row('Vysoké Tatry'))).toBe(false);
  });
});
