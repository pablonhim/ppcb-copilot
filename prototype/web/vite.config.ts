import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/**
 * Two entry points, mirroring the two front ends the API already serves:
 *   index.html  ->  /        the admin workspace
 *   chat.html   ->  /chat    the staff Policy Assistant
 *
 * They are separate HTML entries rather than one router-driven bundle because
 * they are genuinely separate applications: a staff member never loads the
 * admin code, which keeps their bundle small and means the admin screens are
 * not even shipped to a browser that has no right to them.
 *
 * The design system is NOT copied in. theme.css / styles.css / chat.css stay
 * canonical in ../public so the dependency-free client and this one cannot
 * drift — the approved mockup is the source of truth for both.
 */
export default defineConfig({
  plugins: [react()],
  root: __dirname,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        chat: resolve(__dirname, 'chat.html'),
      },
    },
  },
  server: {
    port: 5173,
    // `npm run dev` talks to the real API on 4000, so the dev server needs no
    // mock layer and cookie auth works unchanged.
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } },
    fs: { allow: [resolve(__dirname, '..')] },
  },
});
