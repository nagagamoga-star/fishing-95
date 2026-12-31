import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: 'e2e', retries: 2, timeout: 300000, use: { baseURL: 'http://localhost:4173', launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} }, webServer: { command: 'npm run preview -- --port 4173', port: 4173, reuseExistingServer: true } });
