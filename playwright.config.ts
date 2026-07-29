import { defineConfig } from '@playwright/test';

// Next 16's turbopack dev server is a project-wide singleton — a second
// `next dev` in this directory refuses to start while one is already
// running. So tests target the default dev port and reuse whatever server
// is already up (starting one via `npm run dev` if none is running yet)
// instead of spawning an isolated instance on another port.
const baseURL = 'http://localhost:3000';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL,
  },
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
