import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/doctor/': {
        target: loadEnv(mode, process.cwd()).VITE_BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, request) => {
            // Vite can choose another local port. Only strip the redundant
            // Origin on same-origin requests from this dev server.
            const { origin, host } = request.headers;
            if (origin === 'http://' + host || origin === 'https://' + host) outgoing.removeHeader('origin');
          });
        },
      },
    },
  },
}));
