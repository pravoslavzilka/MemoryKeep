// Learn more: https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web ships a wa-sqlite WebAssembly build.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');
// Drizzle migrations are .sql files inlined by babel-plugin-inline-import.
if (!config.resolver.sourceExts.includes('sql')) config.resolver.sourceExts.push('sql');

// Note: no COOP/COEP headers. Expo's docs add them for SharedArrayBuffer, which expo-sqlite
// only needs for its *synchronous* API on web. We use the async API exclusively
// (see src/db/client.ts), so the app works without cross-origin isolation.

module.exports = config;
