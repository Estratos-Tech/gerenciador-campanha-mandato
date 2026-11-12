import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'firebase-app',
  publicDir: '../public',
  css: { postcss: { plugins: [tailwindcss()] } },
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('.', import.meta.url)) },
      { find: /^tailwindcss$/, replacement: fileURLToPath(new URL('./node_modules/tailwindcss/index.css', import.meta.url)) },
      { find: /^tw-animate-css$/, replacement: fileURLToPath(new URL('./node_modules/tw-animate-css/dist/tw-animate.css', import.meta.url)) },
      { find: /^shadcn\/tailwind\.css$/, replacement: fileURLToPath(new URL('./node_modules/shadcn/dist/tailwind.css', import.meta.url)) },
    ],
  },
  build: {
    outDir: '../firebase-dist',
    emptyOutDir: true,
  },
});
