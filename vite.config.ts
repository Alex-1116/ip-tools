import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import { resolve } from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        // Main-Process entry file of the Electron App.
        entry: 'electron/main.mjs',
        onstart(options) {
          if (options.startup) {
            options.startup()
          } else {
            options.reload()
          }
        },
        vite: {
          build: {
            sourcemap: true,
            minify: false,
            outDir: 'dist-electron/main',
            rollupOptions: {
              external: [
                'electron',
                'os',
                'path', 
                'child_process', 
                'util', 
                'dns', 
                'dns/promises',
                'fs',
                'http',
                'https',
                'net',
                'stream',
                'url',
                'zlib',
                'crypto',
                'events',
                'buffer',
                'string_decoder',
                'querystring',
                'axios',
                'follow-redirects',
                'form-data',
                'proxy-from-env',
                'mime-db',
                'mime-types',
                'combined-stream',
                'delayed-stream',
                'asynckit'
              ],
            },
          },
        },
      },
      {
        entry: 'electron/preload.mjs',
        onstart(options) {
          // Notify the Renderer-Process to reload the page when the Preload-Scripts build is complete,
          // instead of restarting the entire Electron App.
          options.reload()
        },
        vite: {
          build: {
            sourcemap: 'inline',
            minify: false,
            outDir: 'dist-electron/preload',
            rollupOptions: {
              external: ['electron'],
            },
          },
        },
      },
    ]),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
