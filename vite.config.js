import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  // `npm run dev` next to `npm run server`: the page talks to the local site server. Without it, the
  // page finds no server and opens the demo.
  server: { proxy: { '/api': 'http://127.0.0.1:' + (process.env.DD_PORT || 8080) } },
  // Unit tests (npm test): pure logic only, no browser.
  test: { include: ['src/**/*.test.js'], environment: 'node' },
});
