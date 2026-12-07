import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';

export default defineConfig({
  root: import.meta.dirname + '/firebase-app',
  publicDir: import.meta.dirname + '/public',
  server: { host: '127.0.0.1', port: 5178, strictPort: true, fs: { allow: [import.meta.dirname] } },
  plugins: [react()],
  resolve: { alias: [{ find: '@/lib/firebase', replacement: import.meta.dirname + '/firebase-app/stitch-test-firebase.ts' }, { find: '@', replacement: import.meta.dirname }] },
  define: { __STITCH_BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  css: { postcss: { plugins: [tailwindcss()] } },
  build: {
    outDir: '/tmp/stitch-stage2-build',
    emptyOutDir: true,
    rollupOptions: { input: import.meta.dirname + '/firebase-app/stitch-shell-preview.html' },
  },
});
