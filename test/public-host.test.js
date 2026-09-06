import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
import { createStaticHandler } from '../server/static.js';
import { createGameServer } from '../server/index.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'cahills-public-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<title>Fishing</title>');
  await writeFile(join(root, 'assets', 'fish.glb'), Buffer.from([0x67, 0x6c, 0x54, 0x46, 0, 1, 2, 3]));
  await writeFile(join(root, '.env'), 'private');
  await writeFile(join(root, 'source.map'), 'private');
  const game = await createGameServer({ host: '127.0.0.1', port: 0, npcCount: 0, maxPlayers: 2, maxRooms: 1, requestHandler: await createStaticHandler(root) });
  t.after(() => game.close());
  return game;
}
function request(game, path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: game.port, path, ...options }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.end();
  });
}
test('public host serves built HTML and exact binary assets alongside health, HEAD and cache validation', async t => {
  const game = await fixture(t);
  assert.match((await request(game, '/?room=mates')).body.toString(), /Fishing/);
  const asset = await request(game, '/assets/fish.glb');
  assert.equal(asset.status, 200);
  assert.equal(asset.headers['content-type'], 'model/gltf-binary');
  assert.deepEqual([...asset.body], [0x67, 0x6c, 0x54, 0x46, 0, 1, 2, 3]);
  assert.equal((await request(game, '/assets/fish.glb', { method: 'HEAD' })).body.length, 0);
  assert.equal((await request(game, '/assets/fish.glb', { headers: { 'If-None-Match': asset.headers.etag } })).status, 304);
  const health = JSON.parse((await request(game, '/api/health')).body);
  assert.equal(health.ok, true); assert.equal(health.maxRooms, 1);
});
test('public host rejects traversal, dotfiles, source routes and write methods', async t => {
  const game = await fixture(t);
  for (const path of ['/.env', '/source.map', '/server/index.js', '/@fs/C:/Windows/win.ini', '/../package.json', '/%2e%2e/package.json', '/assets/%2e%2e/index.html', '/..%5cpackage.json', '/index.html%00']) {
    assert.equal((await request(game, path)).status, 404, path);
  }
  assert.equal((await request(game, '/%ZZ')).status, 400);
  assert.equal((await request(game, '/', { method: 'POST' })).status, 405);
});
test('public room limit allows shared multiplayer but rejects extra rooms and releases empty rooms', async t => {
  const game = await fixture(t);
  const sockets = [];
  t.after(() => sockets.forEach(socket => socket.terminate()));
  async function joinRoom(room) {
    const socket = new WebSocket(`ws://127.0.0.1:${game.port}/ws`); sockets.push(socket);
    const reply = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('No join response')), 3000);
      socket.once('error', reject);
      socket.on('message', raw => { const message = JSON.parse(raw); if (message.type === 'welcome' || message.type === 'error') { clearTimeout(timeout); resolve(message); } });
    });
    socket.once('open', () => socket.send(JSON.stringify({ type: 'join', name: 'Test fisher', room })));
    return { socket, message: await reply };
  }
  const one = await joinRoom(undefined), two = await joinRoom('flesh');
  assert.equal(one.message.type, 'welcome'); assert.equal(two.message.type, 'welcome');
  assert.equal(one.message.room, 'flesh', 'missing join code defaults to the shared flesh room');
  assert.match((await joinRoom('other')).message.message, /camps are busy/);
  assert.match((await joinRoom('flesh')).message.message, /room is full/);
  await Promise.all([one, two].map(({ socket }) => new Promise(resolve => { socket.once('close', resolve); socket.close(); })));
  // A same-host HTTP round trip lets the server process both close frames.
  await request(game, '/api/health');
  assert.equal((await joinRoom('new-river')).message.type, 'welcome');
});
