import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'build', 'hostinger');
const stage = await mkdtemp(join(tmpdir(), 'roomie-hostinger-'));
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed (${result.status}).`);
}
try {
  const mobile = join(root, 'mobile');
  run(process.execPath, [join(mobile, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', join(stage, 'web')], {
    cwd: mobile, env: { ...process.env, EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: '/api' },
  });
  if (process.argv.includes('--include-test-apk')) {
    const apkDirectory = join(root, 'build/apk');
    const info = JSON.parse(await readFile(join(apkDirectory, 'build-info.json'), 'utf8'));
    const hash = createHash('sha256').update(await readFile(join(apkDirectory, 'Roomie-test.apk'))).digest('hex');
    if (hash !== info.sha256) throw Error('APK checksum does not match its build metadata. Rebuild the test APK.');
    const downloads = join(stage, 'web/downloads');
    await mkdir(downloads, { recursive: true });
    for (const name of ['Roomie-test.apk', 'Roomie-test.apk.sha256', 'build-info.json']) await cp(join(apkDirectory, name), join(downloads, name));
    console.log(`Including /downloads/Roomie-test.apk (API: ${info.apiUrl}).`);
  }
  for (const name of ['src', 'sql', 'package-lock.json']) await cp(join(root, 'backend', name), join(stage, name), { recursive: true });
  const pkg = JSON.parse(await readFile(join(root, 'backend/package.json'), 'utf8'));
  pkg.main = 'server.js';
  pkg.scripts = { start: 'node server.js', build: 'node --check server.js' };
  await writeFile(join(stage, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  await writeFile(join(stage, 'server.js'), `import { join } from 'node:path';
process.env.WEB_DIRECTORY ||= join(import.meta.dirname, 'web');
// Hostinger's LiteSpeed launcher loads this entry through require(). Keep the
// entry graph synchronous and load the async production module dynamically.
import('./src/production.js').catch(error => {
  console.error('Roomie startup failed:', error.message);
  process.exit(1);
});
`);
  await mkdir(output, { recursive: true });
  const archive = join(output, 'roomie-hostinger.zip');
  await rm(archive, { force: true });
  run('zip', ['-qr', archive, '.'], { cwd: stage });
  console.log(`Hostinger source package: ${archive}`);
  console.log('Node 22+, entry server.js, build npm run build. Configure DATABASE_URL and TRUST_PROXY_HOPS in hPanel.');
} finally {
  await rm(stage, { recursive: true, force: true });
}
