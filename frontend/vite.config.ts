import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000';

  return {
    plugins: [react()],
    // hls.js (~600 kB) is its own chunk, downloaded only when a Bluesky video is
    // shown (dynamic import in HlsVideo.tsx), so the main bundle stays small.
    build: { chunkSizeWarningLimit: 700 },
    server: {
      port: 5173,
      // In development the browser talks to /api on the Vite origin and Vite
      // forwards to the backend. Same origin means the httpOnly session cookie
      // works with sameSite=lax and we avoid CORS preflights.
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
  };
});
