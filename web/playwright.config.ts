import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 110_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  retries: 0,
  use: { baseURL: process.env.SIXTY_URL ?? 'http://127.0.0.1:4180/', locale: 'fr-FR' },
  // Waits for the message, not for the port: under WSL a closed port never answers.
  webServer: process.env.SIXTY_URL ? undefined : { command: 'npm run preview < /dev/null', wait: { stdout: /Local:/ } },
})
