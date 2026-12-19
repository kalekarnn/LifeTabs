import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(({ command, mode }) => {
  const isProductionBuild = command === 'build' && mode !== 'test';
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: [
        ...(isProductionBuild
          ? [
              {
                find: '@/src/services/browser/providerRegistry',
                replacement: path.resolve(
                  import.meta.dirname,
                  'src/services/browser/providerRegistry.prod.ts'
                ),
              },
            ]
          : []),
        {
          find: '@',
          replacement: path.resolve(import.meta.dirname, '.'),
        },
      ],
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          dashboard: path.resolve(import.meta.dirname, 'dashboard.html'),
          popup: path.resolve(import.meta.dirname, 'popup.html'),
          newtab: path.resolve(import.meta.dirname, 'newtab.html'),
          options: path.resolve(import.meta.dirname, 'options.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
