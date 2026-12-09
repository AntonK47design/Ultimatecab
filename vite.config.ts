import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build runs from any portal sub-path (Playgama, YouTube Playables).
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 3000,
  },
});
