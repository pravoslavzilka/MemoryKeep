import { describe, expect, it } from 'vitest';

import { localizeStyle, slovakTextField } from './style';

describe('Slovak map labels', () => {
  it('swaps English names for Slovak ones and keeps the rest of the expression', () => {
    const expr = ['case', ['has', 'name:nonlatin'], ['get', 'name:latin'], ['coalesce', ['get', 'name_en'], ['get', 'name']]];
    expect(slovakTextField(expr)).toEqual([
      'case',
      ['has', 'name:nonlatin'],
      ['get', 'name:latin'],
      ['coalesce', ['get', 'name:sk'], ['get', 'name:latin'], ['get', 'name']],
    ]);
    expect(slovakTextField(['to-string', ['get', 'ref']])).toBeNull();
  });

  it('rewrites a whole style', () => {
    const style = localizeStyle({ layers: [{ layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] } }, {}] });
    expect(JSON.stringify(style)).toContain('name:sk');
  });
});
