import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'fs';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const useHttps = env.VITE_DEV_HTTPS === 'true';
  const keyPath = env.VITE_SSL_KEY_PATH;
  const certPath = env.VITE_SSL_CERT_PATH;

  const https =
    useHttps && keyPath && certPath
      ? {
          key: readFileSync(path.resolve(keyPath)),
          cert: readFileSync(path.resolve(certPath))
        }
      : undefined;

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg'],
        manifest: {
          name: 'Inventory Hub',
          short_name: 'Inventory',
          description: 'Local Wi-Fi inventory management system',
          theme_color: '#2f3b2f',
          background_color: '#f4efe7',
          display: 'standalone',
          start_url: '/login',
          icons: [
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable'
            }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico}']
        }
      })
    ],
    server: {
      host: true,
      port: 5173,
      https
    }
  };
});
