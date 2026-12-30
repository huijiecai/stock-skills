/// <reference types="vitest" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://127.0.0.1:8601',
    },
  },
  test: {
    server: { deps: { inline: ['@ant-design/icons', '@ant-design/colors'] } },
    environment: 'jsdom',
    globals: true,               // RTL 依赖全局 afterEach 自动清理
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
