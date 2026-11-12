// Starts the Roomie API (with its built-in database) and the browser app preview
// together. Press Ctrl+C once to stop both.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const part of ['backend', 'mobile']) {
  if (!existsSync(join(root, part, 'node_modules'))) {
    console.error(`Dependencies are missing in ${part}/. Run \`npm run setup\` from the Roomie folder first.`);
    process.exit(1);
  }
}

// Optional: APP_PORT=8082 npm start (when 8081 is busy). The API port comes from PORT or backend/.env.
const appPort = process.env.APP_PORT;
if (appPort && !/^\d+$/.test(appPort)) { console.error('APP_PORT must be a number.'); process.exit(1); }
const children = [
  ['api', 'backend', ['run', 'dev']],
  ['app', 'mobile', ['run', 'preview', ...(appPort ? ['--', '--port', appPort] : [])]],
].map(([name, folder, args]) => {
  const child = spawn('npm', args, { cwd: join(root, folder), shell: process.platform === 'win32', stdio: ['inherit', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => process.stdout.write(chunk.toString().replace(/^(?=.)/gm, `[${name}] `)));
  }
  child.on('exit', code => { if (!stopping) { console.log(`[${name}] stopped (exit ${code}). Stopping Roomie.`); stop(); } });
  return child;
});

console.log(`Roomie is starting…  App: http://localhost:${appPort || 8081}/preview.html  API: http://localhost:${process.env.PORT || 3000}/health (or the port in backend/.env)`);
let stopping = false;
function stop() {
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGINT');
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
