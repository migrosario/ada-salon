import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:4217';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: 'npm start -- --port 4217 --proxy-config e2e/fixtures/proxy.json',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
