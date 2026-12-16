import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './': relative Pfade, damit die Seite auch in einem Unterordner läuft
// (GitHub Pages: .../webbase-DSP-system/v2/).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  // Ionic ist groß (~1,5 MB, gepackt ~340 kB); als PWA kommt es später aus dem Cache.
  build: { chunkSizeWarningLimit: 2000 },
});
