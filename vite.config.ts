import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Capacitor serves the bundle from the app's local server; relative paths keep it portable.
  base: './',
  plugins: [react(), tailwindcss()],
  build: { outDir: 'dist', target: 'es2020' },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
