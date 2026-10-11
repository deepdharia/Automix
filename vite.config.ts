import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { appShell } from './scripts/app-shell';
export default defineConfig({
  plugins: [react(), appShell()],
  worker: { format: 'es' },
  optimizeDeps: {
    noDiscovery: true,
    include: [
      'react',
      'react-dom/client',
      'music-metadata',
      'web-audio-beat-detector',
      'signalsmith-stretch-js',
    ],
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
