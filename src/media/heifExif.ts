// Finds the EXIF block inside a HEIC/HEIF file.
// Why: exifr (7.1.3) ignores the iloc "base offset", which libheif-based writers (many Android
// phones, converters) use, so it reads garbage and gives up. iPhone files usually work either way.

const str = (b: Uint8Array, at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);

function uint(view: DataView, at: number, size: number): number {
  switch (size) {
    case 0:
      return 0;
    case 1:
      return view.getUint8(at);
    case 2:
      return view.getUint16(at);
    case 4:
      return view.getUint32(at);
    case 8:
      return view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);
    default:
      throw new Error(`bad field size ${size}`);
  }
}

interface Box {
  type: string;
  /** Start of the payload (after size/type). */
  start: number;
  end: number;
}

function* boxes(b: Uint8Array, view: DataView, start: number, end: number): Generator<Box> {
  let at = start;
  while (at + 8 <= end) {
    let size = view.getUint32(at);
    const type = str(b, at + 4);
    let header = 8;
    if (size === 1) {
      size = uint(view, at + 8, 8);
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || at + size > end) return;
    yield { type, start: at + header, end: at + size };
    at += size;
  }
}

const find = (b: Uint8Array, view: DataView, start: number, end: number, type: string) => {
  for (const box of boxes(b, view, start, end)) if (box.type === type) return box;
  return undefined;
};

/** Item id of the 'Exif' item from the iinf box. */
function exifItemId(b: Uint8Array, view: DataView, iinf: Box): number | null {
  const version = b[iinf.start]!;
  const countSize = version === 0 ? 2 : 4;
  const first = iinf.start + 4 + countSize;
  for (const infe of boxes(b, view, first, iinf.end)) {
    if (infe.type !== 'infe') continue;
    const v = b[infe.start]!;
    if (v < 2) continue;
    const idSize = v === 3 ? 4 : 2;
    const at = infe.start + 4;
    const id = uint(view, at, idSize);
    const type = str(b, at + idSize + 2);
    if (type === 'Exif') return id;
  }
  return null;
}

/** [offset, length] of the item's data in the file, from the iloc box. */
function itemExtent(b: Uint8Array, view: DataView, iloc: Box, itemId: number): [number, number] | null {
  const version = b[iloc.start]!;
  let at = iloc.start + 4;
  const offsetSize = b[at]! >> 4;
  const lengthSize = b[at]! & 15;
  const baseOffsetSize = b[at + 1]! >> 4;
  const indexSize = version === 1 || version === 2 ? b[at + 1]! & 15 : 0;
  at += 2;
  const countSize = version < 2 ? 2 : 4;
  let count = uint(view, at, countSize);
  at += countSize;
  while (count-- > 0) {
    const idSize = version < 2 ? 2 : 4;
    const id = uint(view, at, idSize);
    at += idSize;
    let construction = 0;
    if (version === 1 || version === 2) {
      construction = view.getUint16(at) & 15;
      at += 2;
    }
    at += 2; // data_reference_index
    const base = uint(view, at, baseOffsetSize);
    at += baseOffsetSize;
    const extents = view.getUint16(at);
    at += 2;
    if (id === itemId) {
      if (construction !== 0 || extents < 1) return null; // only plain file offsets
      at += indexSize;
      const offset = uint(view, at, offsetSize);
      const length = uint(view, at + offsetSize, lengthSize);
      return [base + offset, length];
    }
    at += extents * (indexSize + offsetSize + lengthSize);
  }
  return null;
}

/**
 * The TIFF block ("MM\0*" / "II*\0" …) of a HEIF file's EXIF item, or null if there is none
 * or the file isn't HEIF. Never throws.
 */
export function findHeifExif(input: Uint8Array): Uint8Array | null {
  try {
    const b = input;
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length < 16 || str(b, 4) !== 'ftyp') return null;
    const meta = find(b, view, 0, b.length, 'meta');
    if (!meta) return null;
    const inner = meta.start + 4; // full box: version + flags
    const iinf = find(b, view, inner, meta.end, 'iinf');
    const iloc = find(b, view, inner, meta.end, 'iloc');
    if (!iinf || !iloc) return null;
    const id = exifItemId(b, view, iinf);
    if (id === null) return null;
    const extent = itemExtent(b, view, iloc, id);
    if (!extent) return null;
    const [offset, length] = extent;
    if (offset + length > b.length || length < 12) return null;
    // Item data: 4-byte offset to the TIFF header (usually 6, skipping "Exif\0\0").
    const skip = 4 + view.getUint32(offset);
    if (skip >= length) return null;
    const tiff = b.subarray(offset + skip, offset + length);
    const head = str(tiff, 0);
    return head === 'MM\0*' || head === 'II*\0' ? tiff : null;
  } catch {
    return null;
  }
}
