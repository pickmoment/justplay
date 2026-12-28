import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Cache the React runtime independently of instrument and editor releases.
        manualChunks: { react: ['react', 'react-dom/client', 'react/jsx-runtime'] },
      },
    },
  },
  // Windows can lock audio exports while they are being written.
  server: { watch: { ignored: ['**/release/**', '**/.qa/**'] } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        // The manifest ID resolves from the origin, while launch and scope use the manifest directory.
        id: '/justplay/',
        name: 'JustPlay · 나만의 밴드',
        short_name: 'JustPlay',
        lang: 'ko',
        display: 'standalone',
        description: '건반과 터치로 네 가지 악기를 연주하고 나만의 합주를 녹음하세요.',
        background_color: '#111215',
        theme_color: '#111215',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-mask.png', sizes: '512x512', purpose: 'maskable', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,mp3,wav,ogg,txt,webmanifest}'],
        maximumFileSizeToCacheInBytes: 6000000,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
