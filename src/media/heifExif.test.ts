import { describe, expect, it } from 'vitest';

import { findHeifExif } from './heifExif';

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const box = (type: string, body: number[]) => [...u32(8 + body.length), ...ascii(type), ...body];
const full = (type: string, version: number, body: number[]) => box(type, [version, 0, 0, 0, ...body]);

const TIFF = [...ascii('MM'), 0, 42, ...u32(8), 1, 2, 3, 4];
const ITEM = [...u32(6), ...ascii('Exif'), 0, 0, ...TIFF];

/** Minimal HEIF: ftyp, meta(iinf, iloc), then the Exif item data. */
function heif(useBaseOffset: boolean): Uint8Array {
  const ftyp = box('ftyp', [...ascii('heic'), 0, 0, 0, 0, ...ascii('mif1heic')]);
  const iinf = full('iinf', 0, [
    ...u16(2),
    ...full('infe', 2, [...u16(1), ...u16(0), ...ascii('hvc1'), 0]),
    ...full('infe', 2, [...u16(2), ...u16(0), ...ascii('Exif'), 0]),
  ]);
  const ilocFor = (dataAt: number) =>
    full('iloc', 0, [
      0x44, // offset_size 4, length_size 4
      0x40, // base_offset_size 4
      ...u16(2),
      // item 1 (image): irrelevant
      ...u16(1),
      ...u16(0),
      ...u32(0),
      ...u16(1),
      ...u32(0),
      ...u32(0),
      // item 2 (Exif)
      ...u16(2),
      ...u16(0),
      ...u32(useBaseOffset ? dataAt : 0),
      ...u16(1),
      ...u32(useBaseOffset ? 0 : dataAt),
      ...u32(ITEM.length),
    ]);
  const metaLen = full('meta', 0, [
    ...full('hdlr', 0, [0, 0, 0, 0, ...ascii('pict'), ...Array(13).fill(0)]),
    ...iinf,
    ...ilocFor(0),
  ]).length;
  const dataAt = ftyp.length + metaLen;
  const meta = full('meta', 0, [...full('hdlr', 0, [0, 0, 0, 0, ...ascii('pict'), ...Array(13).fill(0)]), ...iinf, ...ilocFor(dataAt)]);
  return new Uint8Array([...ftyp, ...meta, ...ITEM]);
}

describe('findHeifExif', () => {
  it('finds the TIFF block when the item uses a base offset (libheif / many Android phones)', () => {
    expect([...(findHeifExif(heif(true)) ?? [])]).toEqual(TIFF);
  });

  it('finds the TIFF block when the item uses an extent offset (iPhone)', () => {
    expect([...(findHeifExif(heif(false)) ?? [])]).toEqual(TIFF);
  });

  it('returns null for other files and broken input', () => {
    expect(findHeifExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(findHeifExif(heif(true).slice(0, 60))).toBeNull();
    expect(findHeifExif(new Uint8Array())).toBeNull();
  });
});
