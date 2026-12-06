// Single-file build for the claude.ai artifact (iOS test version): `npm run build:artifact`
// Mode 'artifact': the page is always the demo, with no site server behind it.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
export default defineConfig({ mode: 'artifact', plugins: [react(), viteSingleFile()], build: { outDir: 'dist-artifact' } });
