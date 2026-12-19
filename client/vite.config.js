import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_TARGET = process.env.VITE_PROXY_TARGET || 'http://localhost:5050';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the API runs separately; proxying avoids CORS and keeps URLs relative.
    proxy: {
      '/api': API_TARGET,
      '/uploads': API_TARGET,
    },
  },
  // Map pages are lazy-loaded; pre-bundle their deps at start-up so the first visit
  // to a map page doesn't trigger a dependency re-optimisation and full reload.
  optimizeDeps: {
    include: ['react', 'react-dom/client', 'react-router-dom', 'axios', 'leaflet', 'react-leaflet'],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
});
