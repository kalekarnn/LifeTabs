import path from 'path';
import { defineConfig } from 'vite';

/**
 * Dedicated Vite configuration to bundle the Chrome Manifest V3
 * background service worker as a self-contained ES module (`dist/background.js`)
 * with zero DOM or React runtime dependencies.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: path.resolve(import.meta.dirname, 'src/background/serviceWorker.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
