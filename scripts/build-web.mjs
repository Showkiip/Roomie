import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mobile = join(root, 'mobile');
const result = spawnSync(process.execPath, [
  join(mobile, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', 'dist',
], {
  cwd: mobile,
  stdio: 'inherit',
  // Local development URLs and environment files must never enter a hosted build.
  env: { ...process.env, EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: '/api' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
