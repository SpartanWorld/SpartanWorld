import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Відносні шляхи: застосунок працює з будь-якої адреси (GitHub Pages, підпапка тощо).
  base: './',
  plugins: [react()],
  // Firebase (синхронізація) — окремий шматок, вантажиться лише після входу.
  build: { chunkSizeWarningLimit: 700 },
});
