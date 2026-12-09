import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Відносні шляхи: застосунок працює з будь-якої адреси (GitHub Pages, підпапка тощо).
  base: './',
  plugins: [react()],
});
