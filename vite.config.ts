import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createMarketData, marketMiddleware } from './server/marketData.ts'
import process from 'node:process'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const service = createMarketData({
    fmp: { key: env.FMP_API_KEY ?? '', minuteLimit: 5, dailyLimit: 250 },
    twelve: {
      key: env.TWELVE_DATA_API_KEY ?? '',
      minuteLimit: 8,
      dailyLimit: 800,
    },
  })
  return {
    plugins: [
      react(),
      {
        name: 'local-research-api',
        configureServer(server) {
          server.middlewares.use(marketMiddleware(service))
        },
        configurePreviewServer(server) {
          server.middlewares.use(marketMiddleware(service))
        },
      },
    ],
    server: { host: '127.0.0.1' },
    resolve: {
      alias: {
        '@app': fileURLToPath(new URL('./src/app', import.meta.url)),
        '@ui': fileURLToPath(
          new URL('./src/design-system/index.ts', import.meta.url),
        ),
        '@features': fileURLToPath(new URL('./src/features', import.meta.url)),
        '@domain': fileURLToPath(new URL('./src/domain', import.meta.url)),
      },
    },
  }
})
