import { defineConfig, devices } from '@playwright/test';

/** The tests use their own ports, database and build folder, so they never touch your demo data. */
const API_URL = 'http://localhost:4100';
const WEB_URL = 'http://localhost:3100';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: WEB_URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node e2e/start-backend.mjs',
      url: `${API_URL}/api/v1/health/readiness`,
      env: { PORT: '4100', FRONTEND_ORIGIN: WEB_URL },
      timeout: 120_000,
    },
    {
      command: 'npx next build && npx next start --port 3100',
      url: WEB_URL,
      env: { NEXT_PUBLIC_API_URL: API_URL, NEXT_DIST_DIR: '.next-e2e' },
      timeout: 180_000,
    },
  ],
});
