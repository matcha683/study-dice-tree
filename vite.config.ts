import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Fontsource lists every font file twice (woff2 + legacy woff), and Vite would
 * bundle both (~7.6 MB extra for Zen Maru Gothic). Every WebView the app runs in
 * supports woff2, so the woff fallbacks are dropped from the CSS.
 */
const fontsourceWoff2Only = (): Plugin => ({
  name: 'fontsource-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('@fontsource') || !id.split('?')[0].endsWith('.css')) return null;
    return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '');
  },
});

export default defineConfig({
  // Capacitor serves the bundle from the app's local server; relative paths keep it portable.
  base: './',
  plugins: [fontsourceWoff2Only(), react(), tailwindcss()],
  build: { outDir: 'dist', target: 'es2020' },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
