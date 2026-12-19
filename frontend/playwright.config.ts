import { defineConfig } from "@playwright/test";

const baseURL = process.env.APP_URL || "http://127.0.0.1:5173";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    channel: process.env.CHROME_CHANNEL,
    trace: "retain-on-failure",
  },
  webServer: process.env.APP_URL
    ? undefined
    : [
        {
          command: "python ../manage.py runserver 127.0.0.1:8000 --noreload",
          url: "http://127.0.0.1:8000/api/health",
          reuseExistingServer: !process.env.CI,
        },
        {
          command: "npm run dev -- --host 127.0.0.1",
          url: baseURL,
          reuseExistingServer: !process.env.CI,
        },
      ],
});
