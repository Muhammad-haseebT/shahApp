import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  use: {
    viewport: { width: 390, height: 844 },
  },
  projects: [
    {
      name: 'local',
      testIgnore: /negative-control\.spec\.ts|phase12-offline\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:4180',
      },
    },
    {
      name: 'preview-offline',
      testMatch: /phase12-offline\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:4182',
      },
    },
    {
      name: 'supabase-negative-control',
      testMatch: /negative-control\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:4181',
      },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 4180',
      url: 'http://localhost:4180',
      reuseExistingServer: false,
      timeout: 30000,
      env: {
        VITE_BACKEND_MODE: 'local',
      },
    },
    {
      command: 'npm run dev -- --port 4181',
      url: 'http://localhost:4181',
      reuseExistingServer: false,
      timeout: 30000,
      env: {
        VITE_BACKEND_MODE: 'supabase',
        VITE_SUPABASE_URL: 'https://example-project.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'dummy',
      },
    },
    {
      command: 'npm run preview -- --port 4182',
      url: 'http://localhost:4182',
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
