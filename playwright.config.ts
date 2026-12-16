import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'iphone-15-pro-max',
      use: {
        viewport: { width: 430, height: 932 },
        hasTouch: true,
        isMobile: true
      }
    },
    {
      name: 's26-ultra',
      use: {
        viewport: { width: 412, height: 915 },
        hasTouch: true,
        isMobile: true
      }
    }
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000
  }
});
