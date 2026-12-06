import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  // Unit tests (npm test): pure logic only, no browser.
  test: { include: ['src/**/*.test.js'], environment: 'node' },
});
