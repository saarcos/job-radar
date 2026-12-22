import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  // The testbed, never your own Job Radar: each test empties the database first.
  // 127.0.0.1 and not localhost, which Windows resolves to ::1, where it does not listen.
  use: {
    baseURL: 'http://127.0.0.1:8100',
    // What happened, step by step, to open when a test fails.
    trace: 'retain-on-failure',
  },
  // One at a time: they share a database, and one would empty it under another.
  workers: 1,
  // A test that only passes when it is run again is a problem to look at, not to hide.
  retries: 0,
  // A forgotten test.only would leave the others out, and CI would still be green.
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
})
