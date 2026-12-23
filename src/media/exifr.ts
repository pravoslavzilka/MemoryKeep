// Native (Hermes): exifr's default build contains a dynamic `import()` (for Node's fs) that
// Hermes can't compile, so native uses the ES5 "legacy" UMD build — same features, no dynamic import.
import * as legacy from 'exifr/dist/full.legacy.umd.js';

// Metro (CommonJS) exposes `parse` directly; Node's ESM loader (tests) only via `default`.
const mod: { parse: typeof legacy.parse } = (legacy as { default?: { parse: typeof legacy.parse } }).default ?? legacy;

export const parse: typeof legacy.parse = (...args) => mod.parse(...args);
