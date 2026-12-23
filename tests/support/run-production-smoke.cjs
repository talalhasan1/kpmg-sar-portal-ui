const { spawnSync } = require('child_process');
const cli = require.resolve('@playwright/test/cli');
const result = spawnSync(process.execPath, [cli, 'test'], { stdio: 'inherit', env: { ...process.env, SAR_TEST_PRODUCTION: '1' } });
process.exit(result.status === null ? 1 : result.status);
