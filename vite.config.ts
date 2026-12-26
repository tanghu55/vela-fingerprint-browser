import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'src/renderer/index.html'),
        browser: resolve(__dirname, 'src/renderer/browser.html'),
        newtab: resolve(__dirname, 'src/renderer/newtab.html'),
        diagnostic: resolve(__dirname, 'src/renderer/diagnostic.html')
      }
    }
  },
  server: { port: 5273, strictPort: true }
});
