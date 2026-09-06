import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createGameServer } from '../server/index.js';
import { createStaticHandler } from '../server/static.js';
import { DEFAULT_ROOM_CODE } from '../shared/constants.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, '.runtime');
const [players = '8', rooms = '1', port = '8788', executable = 'cloudflared'] = process.argv.slice(2);
for (const [value, min, max] of [[players, 2, 128], [rooms, 1, 32], [port, 1024, 65535]]) {
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) throw new Error('Invalid public host settings.');
}
await mkdir(runtime, { recursive: true });
const config = join(runtime, 'public-tunnel.yml');
// An explicit empty config keeps this temporary tunnel independent of any
// existing Cloudflare domains, named tunnels or credentials on the workstation.
await writeFile(config, '{}\n');
const game = await createGameServer({
  host: '127.0.0.1', port: Number(port), maxPlayers: Number(players), maxRooms: Number(rooms),
  requestHandler: await createStaticHandler(join(root, 'dist')),
});
const state = { pid: process.pid, port: game.port, maxPlayers: Number(players), maxRooms: Number(rooms), started: new Date().toISOString(), url: null };
const statePath = join(runtime, 'public-host.json');
await writeFile(statePath, JSON.stringify(state, null, 2));
const childEnv = { ...process.env };
for (const key of Object.keys(childEnv)) if (/^(TUNNEL_|CLOUDFLARED_)/i.test(key)) delete childEnv[key];
const tunnel = spawn(executable, ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${game.port}`, '--metrics', '127.0.0.1:0'], {
  cwd: root, env: childEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
});
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  tunnel.kill();
  await game.close();
  await writeFile(statePath, JSON.stringify({ ...state, stopped: new Date().toISOString() }, null, 2));
  process.exitCode = code;
}
let logTail = '';
function readLog(chunk) {
  const message = chunk.toString();
  process.stdout.write(message);
  logTail = (logTail + message).slice(-8192);
  const match = logTail.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
  if (match && !state.url) {
    state.url = `${match[0]}/?room=${DEFAULT_ROOM_CODE}`;
    console.log(`\nPublic playtest: ${state.url}\nKeep this PC awake. Stop-Public-Fishing.ps1 takes this playtest offline.\n`);
    void writeFile(statePath, JSON.stringify(state, null, 2)).catch(error => console.error(error.message));
  }
}
tunnel.stdout.on('data', readLog);
tunnel.stderr.on('data', readLog);
tunnel.on('error', error => { console.error(error.message); void stop(1); });
tunnel.on('exit', code => { if (!stopping) void stop(code || 1); });
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
console.log(`Built game ready on http://127.0.0.1:${game.port}; requesting temporary HTTPS tunnel.`);
