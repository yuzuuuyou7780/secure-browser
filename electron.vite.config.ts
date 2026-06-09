import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        // ネイティブモジュールはバンドルせず require させる
        external: ['@ghostery/adblocker-electron', 'adm-zip']
      }
    }
  },
  preload: {},
  renderer: {
    // localhost が IPv6(::1) に解決される環境で dev サーバー(IPv4)へ繋がらず
    // ERR_CONNECTION_REFUSED になるのを防ぐため、明示的に 127.0.0.1 に固定する。
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true
    },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()]
  }
})
