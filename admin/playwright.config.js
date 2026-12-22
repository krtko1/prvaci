import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch: '**/*.spec.js',
  use: { baseURL: 'http://127.0.0.1:38123' },
  webServer: { command: 'bun demo.js', port: 38123, env: { PORT: '38123' } }
})
