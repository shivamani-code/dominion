import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const release = 'Patrol-20261227T043858673Z-48d09ce16486';
const url = 'http://127.0.0.1:5210/?patrol=1';
const server = fileURLToPath(new URL('../artifacts/' + release + '/serve-patrol.mjs', import.meta.url));
let existing;
try {
  existing = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(2500) });
} catch {}

if (existing) {
  if (existing.ok && existing.headers.get('x-dominion-release') === release) {
    console.log('Current DOMINION release already running: ' + url);
  } else {
    console.error('Port 5210 is occupied by a different or invalid server. No processes were stopped.');
    process.exitCode = 1;
  }
} else {
  const child = spawn(process.execPath, [server, '--port', '5210'], { stdio: 'inherit' });
  child.on('error', err => { console.error(err.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
}
