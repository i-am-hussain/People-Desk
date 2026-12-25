import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const viteEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const maxUploadMb = viteEnv.VITE_MAX_UPLOAD_MB ?? (process.env.VERCEL === '1' ? '3' : '5');

  return {
    define: {
      'import.meta.env.VITE_MAX_UPLOAD_MB': JSON.stringify(maxUploadMb),
    },
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
    },
  };
});
