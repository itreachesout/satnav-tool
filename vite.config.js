import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative URLs, so the build works from any folder on a host
  // satellite.js bundles an optional WASM worker (unused here) that only builds as an ES module.
  worker: { format: 'es' },
});
