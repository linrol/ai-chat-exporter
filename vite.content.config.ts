import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * Separate Vite config for the Chrome MV3 content script.
 * Bundles everything into a single self-contained IIFE file (dist/content.js)
 * so Chrome injects it cleanly without ES module chunk resolution issues.
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/content/content.ts'),
      name: 'ChatVaultContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: {
        extend: false,
      },
    },
  },
});
