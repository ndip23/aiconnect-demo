import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { demoPlugin } from './server/vitePlugin.ts';

export default defineConfig({
  plugins: [react(), demoPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        callback: 'callback.html',
      },
    },
  },
});
