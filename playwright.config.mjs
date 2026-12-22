import { defineConfig } from '@playwright/test'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseURL = 'http://127.0.0.1:4395'
const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/local/bin/chromium') ? '/usr/local/bin/chromium' : undefined)
export default defineConfig({
  testDir: './e2e',
  workers: 2,
  use: { baseURL, launchOptions: { executablePath }, trace: 'retain-on-failure' },
  webServer: {
    command: 'node server/index.mjs',
    url: `${baseURL}/api/me`,
    env: { PORT: '4395', RUSH_DATA: mkdtempSync(join(tmpdir(), 'rush-e2e-')), RUSH_MODE: 'local' },
  },
})
