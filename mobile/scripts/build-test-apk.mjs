import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/build-test-apk.mjs https://YOUR-ROOMIE-DOMAIN/api [--allow-offline-api]');
  process.exit(1);
}
const url = new URL(input);
if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw Error('Use the public HTTPS API URL without credentials, a query or a fragment.');
}
const apiUrl = url.href.replace(/\/+$/, '');
console.log(`Checking public database health at ${apiUrl}/health/database`);
let apiVerified = false;
try {
  const response = await fetch(`${apiUrl}/health/database`, { signal: AbortSignal.timeout(30000), redirect: 'error' });
  apiVerified = response.ok && (await response.json()).status === 'ok';
  if (!apiVerified) throw Error('The public backend/database is not ready.');
} catch (error) {
  if (!process.argv.includes('--allow-offline-api')) throw error;
  console.warn('The selected API is unavailable. Building as requested; online features need that server restored.');
}

const env = { ...process.env, NODE_ENV: 'production', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: apiUrl };
function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed (${result.status}).`);
}
if (!existsSync(join(mobile, 'android/gradlew'))) {
  run(process.execPath, [join(mobile, 'node_modules/expo/bin/cli'), 'prebuild', '--platform', 'android', '--no-install'], mobile);
}
// Gradle does not track environment changes in the JS bundle task. Remove its
// generated bundle so a previously embedded localhost URL cannot be reused.
await rm(join(mobile, 'android/app/build/generated/assets/react/release'), { recursive: true, force: true });
// Removing the bundle leaves Gradle's packaging task thinking it is up to date, and an
// interrupted build can leave an APK with no JavaScript in it at all. Repackage from scratch.
await rm(join(mobile, 'android/app/build/outputs/apk/release'), { recursive: true, force: true });
await rm(join(mobile, 'android/app/build/intermediates/packaged_res/release'), { recursive: true, force: true });
run('./gradlew', [':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a,x86_64', '-Pexpo.useLegacyPackaging=true', '--console=plain'], join(mobile, 'android'));
const output = join(mobile, '../build/apk');
await mkdir(output, { recursive: true });
const target = join(output, 'Roomie-test.apk');
await cp(join(mobile, 'android/app/build/outputs/apk/release/app-release.apk'), target);
// An APK without its embedded JavaScript installs but cannot start, so never ship one.
const listing = spawnSync('unzip', ['-l', target], { encoding: 'utf8' });
if (listing.error || listing.status !== 0) console.warn('Could not inspect the APK contents: unzip is unavailable.');
else if (!listing.stdout.includes('assets/index.android.bundle')) throw Error('The APK has no assets/index.android.bundle. Run "./gradlew :app:clean" in mobile/android and build again.');
const hash = createHash('sha256').update(await readFile(target)).digest('hex');
await writeFile(join(output, 'Roomie-test.apk.sha256'), `${hash}  Roomie-test.apk\n`);
await writeFile(join(output, 'build-info.json'), JSON.stringify({ apiUrl, apiVerified, builtAt: new Date().toISOString(), architectures: ['arm64-v8a', 'x86_64'], signing: 'Generated Android debug/test key', sha256: hash }, null, 2) + '\n');
console.log(`Standalone test APK: ${target}`);
console.log('Uses the generated test signing key. No Metro or Expo Go is needed.');
