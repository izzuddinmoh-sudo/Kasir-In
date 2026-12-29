import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'Kasir-In',
        short_name: 'Kasir-In',
        description: 'Aplikasi kasir FnB terintegrasi Firebase',
        theme_color: '#1B4332',
        background_color: '#F4F6F4',
        display: 'standalone',
        start_url: './',
        icons: []
      }
    })
  ]
});
