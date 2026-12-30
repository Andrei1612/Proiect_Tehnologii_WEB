import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  envDir: '..',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target:
          process.env.VITE_BACKEND_TARGET ||
          loadEnv(mode, '..', 'VITE_').VITE_BACKEND_TARGET ||
          'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
}));
