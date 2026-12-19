import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./browser",
  testMatch: "**/*.e2e.mts",
  outputDir: "../test-results",
  fullyParallel: true,
  workers: 2,
  use: { channel: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1024 } } },
    { name: "narrow", use: { viewport: { width: 390, height: 844 } } },
  ],
});
