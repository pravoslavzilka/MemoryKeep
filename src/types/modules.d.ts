declare module '*.sql' {
  const source: string;
  export default source;
}

declare module 'exifr/dist/full.legacy.umd.js' {
  export { parse } from 'exifr';
  const legacy: { parse: typeof import('exifr').parse };
  export default legacy;
}
