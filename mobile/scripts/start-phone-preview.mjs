import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(mobile, 'node_modules/expo/bin/cli');
const apiUrl = 'https://roomie.skarduadventures.com/api';
const env = { ...process.env, EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: apiUrl };
const port = process.env.ROOMIE_PREVIEW_PORT || '8083';
if (!/^\d+$/.test(port) || Number(port) > 65535) throw Error('ROOMIE_PREVIEW_PORT must be between 0 and 65535.');

function run(args, capture = false) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: mobile, env, ...(capture ? { encoding: 'utf8' } : { stdio: 'inherit' }),
  });
  if (result.error) throw result.error;
  return result;
}

console.log('Roomie — free phone preview with Expo Go');
console.log(`Checking ${apiUrl}/health/database`);
const health = await fetch(`${apiUrl}/health/database`, { signal: AbortSignal.timeout(30000), redirect: 'error' });
if (!health.ok || (await health.json()).status !== 'ok') throw Error('Roomie’s hosted database is unavailable. Try again when the backend is healthy.');

const account = run(['whoami'], true);
if (/Not logged in/i.test(`${account.stdout}\n${account.stderr}`)) {
  console.log('Sign in to your own free Expo account in the browser.');
  if (run(['login', '--browser']).status !== 0) process.exit(1);
} else if (account.status !== 0) {
  console.error('Could not check Expo sign-in. Check your internet connection and run this preview again.');
  process.exit(1);
} else {
  console.log(`Expo account: ${account.stdout.trim()}`);
}
console.log('Install Expo Go on the iPhone and sign in with the same Expo account as this computer.');
console.log('Scan the QR code with the iPhone Camera, then open it in Expo Go.');
console.log('Keep this terminal open and this computer awake during testing. Press Ctrl+C to stop.');
process.exit(run(['start', '--go', '--tunnel', 'ngrok', '--clear', '--port', port]).status ?? 1);
