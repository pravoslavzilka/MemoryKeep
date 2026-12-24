import { getSodium } from './sodium';

/** Crockford base32: no I, L, O, U, so codes are easy to read aloud and retype. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Random code like `K7QM-3XRT-…` (5 bits per character). */
export async function generateCode(groups: number, groupLength = 4): Promise<string> {
  const s = await getSodium();
  const out: string[] = [];
  for (let g = 0; g < groups; g++) {
    let part = '';
    for (let i = 0; i < groupLength; i++) part += ALPHABET[s.randombytes_uniform(ALPHABET.length)];
    out.push(part);
  }
  return out.join('-');
}

/** A starting password the admin can hand out: 16 characters, 80 bits. */
export const generatePassword = () => generateCode(4);

/** A recovery code: 32 characters, 160 bits. Printed on the member's sheet. */
export const generateRecoveryCode = () => generateCode(8);

/** How a typed recovery code is compared: case, spaces and dashes don't matter, O/I/L read as 0/1/1. */
export function normalizeRecoveryCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}
