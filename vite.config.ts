import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import path from 'node:path';

const isSingleFile = process.env.SINGLE_FILE === '1';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@src': path.resolve(__dirname, 'src'),
    },
  },
  plugins: isSingleFile ? [viteSingleFile()] : [],
  build: {
    outDir: isSingleFile ? 'dist-single' : 'dist',
    target: 'es2022',
    minify: 'esbuild',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 1600,
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
});
