import { defineConfig } from 'vite';
import playgamaBridge from '@playgama/bridge/vite';

export default defineConfig({
  // Relative base so the build runs from any portal sub-path (Playgama, YouTube Playables).
  base: './',
  // Bridge SDK shipped inside the build (no external requests), first script in <head>
  plugins: [playgamaBridge({ mode: 'local' })],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 3000,
  },
});
