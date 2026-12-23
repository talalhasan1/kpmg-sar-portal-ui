const { defineConfig } = require('@playwright/test');
const browserPath = process.env.PLAYWRIGHT_BROWSER_EXECUTABLE || undefined;
const useProduction = process.env.SAR_TEST_PRODUCTION === '1';
const port = useProduction ? 4338 : 4337;
const origin = `http://127.0.0.1:${port}`;
const mode = useProduction ? 'production' : 'development';
const runDirectory = `security-assessment/07-validation/runs/${mode}-${Date.now()}-${process.pid}`;
module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  workers: 1,
  outputDir: `${runDirectory}/artifacts`,
  reporter: [['list'], ['json', { outputFile: `${runDirectory}/results.json` }]],
  use: {
    baseURL: origin,
    browserName: 'chromium',
    launchOptions: browserPath ? { executablePath: browserPath } : {},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: useProduction ? 'node tests/support/static-server.cjs' : `npx ng serve --host 127.0.0.1 --port ${port}`,
    env: { SAR_SMOKE_PORT: String(port) },
    url: `${origin}/`,
    timeout: 120000,
    reuseExistingServer: false
  }
});
