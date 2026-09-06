import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import { createGameServer } from '../server/index.js';

// An optional URL exercises a running host. Neither mode measures browser rendering.
const clientsRequested = Number(process.argv[2] ?? 16);
const durationSeconds = Number(process.argv[3] ?? 12);
const npcCount = Number(process.argv[4] ?? 6);
const remoteUrl = process.argv[5] ? new URL(process.argv[5]) : null;
if (remoteUrl && !['http:', 'https:'].includes(remoteUrl.protocol)) throw new Error('Host URL must use HTTP or HTTPS.');
if (!Number.isInteger(clientsRequested) || clientsRequested < 2 || clientsRequested > 128) {
  throw new Error('Client count must be an integer between 2 and 128.');
}
if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 60) {
  throw new Error('Duration must be between 1 and 60 seconds.');
}
if (!Number.isInteger(npcCount) || npcCount < 0 || npcCount > 16) throw new Error('NPC count must be between 0 and 16.');

const game = remoteUrl ? null : await createGameServer({ port: 0, host: '127.0.0.1', maxPlayers: clientsRequested, npcCount });
const socketUrl = remoteUrl ? `${remoteUrl.protocol === 'https:' ? 'wss:' : 'ws:'}//${remoteUrl.host}/ws` : `ws://127.0.0.1:${game.port}/ws`;
const testRoom = remoteUrl?.searchParams.get('room') || 'party-load-test';
const clients = [];
let driveTimer;
let worldError;

function inspectNumbers(value) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), 'world contains a nonfinite number');
  if (value && typeof value === 'object') for (const child of Object.values(value)) inspectNumbers(child);
}

try {
  await Promise.all(Array.from({ length: clientsRequested }, (_, index) => new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    const record = { socket, snapshots: 0, bytes: 0, id: null, maxPlayersSeen: 0, maxHumansSeen: 0, maxNpcsSeen: 0, last: null, firstTime: null, lastTime: null };
    clients.push(record);
    const timeout = setTimeout(() => reject(new Error(`Client ${index} did not join`)), remoteUrl ? 15000 : 5000);
    socket.once('error', reject);
    socket.once('open', () => socket.send(JSON.stringify({ type: 'join', name: `Load ${index + 1}`, room: testRoom })));
    socket.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === 'welcome') {
          record.id = message.id;
          clearTimeout(timeout);
          resolve();
        }
        if (message.type === 'snapshot') {
          const timing = { wall: performance.now(), simulation: message.time };
          record.firstTime ??= timing;
          record.lastTime = timing;
          inspectNumbers(message);
          for (const collection of ['players', 'fish', 'crocs', 'vehicles']) {
            for (const entity of message[collection]) {
              for (const field of ['x', 'z']) {
                assert.ok(Number.isFinite(entity[field]), `${collection}.${field} must be a finite number`);
              }
            }
          }
          record.snapshots++;
          record.bytes += data.length;
          record.maxPlayersSeen = Math.max(record.maxPlayersSeen, message.players.length);
          record.maxHumansSeen = Math.max(record.maxHumansSeen, message.players.filter((entry) => !entry.isBot).length);
          record.maxNpcsSeen = Math.max(record.maxNpcsSeen, message.players.filter((entry) => entry.isBot).length);
          record.last = message;
        }
      } catch (error) { worldError = error; }
    });
  })));

  const started = performance.now();
  let tick = 0;
  driveTimer = setInterval(() => {
    tick++;
    for (const [index, record] of clients.entries()) {
      if (record.socket.readyState !== WebSocket.OPEN) continue;
      record.socket.send(JSON.stringify({
        type: 'input', forward: tick < 8 ? 0.3 : 0,
        strafe: Math.sin(index + tick / 10) * 0.2,
        yaw: Math.PI / 2, pitch: 0, reeling: tick > 25,
      }));
      if (tick === 4) record.socket.send(JSON.stringify({ type: 'action', kind: 'cast', power: 0.5 + index % 5 * 0.1 }));
      if (tick === 15 && index % 3 === 0) record.socket.send(JSON.stringify({ type: 'action', kind: 'chum' }));
      if (tick === 22 && index % 4 === 0) record.socket.send(JSON.stringify({ type: 'action', kind: 'slap' }));
    }
  }, 100);
  await new Promise((resolve) => setTimeout(resolve, durationSeconds * 1000));
  clearInterval(driveTimer);
  const elapsed = (performance.now() - started) / 1000;
  if (worldError) throw worldError;
  const allIds = clients.map((record) => record.id).sort();
  assert.equal(new Set(allIds).size, clientsRequested, 'all clients receive unique IDs');
  for (const record of clients) {
    assert.equal(record.socket.readyState, WebSocket.OPEN, 'all clients remain connected');
    assert.equal(record.maxHumansSeen, clientsRequested, 'each client sees the whole human party');
    assert.equal(record.maxNpcsSeen, npcCount, 'each client sees the configured NPC competitors');
    assert.equal(record.maxPlayersSeen, clientsRequested + npcCount, 'NPCs coexist with full human capacity');
    assert.ok(record.snapshots >= durationSeconds * 5, 'each client receives regular updates');
    assert.deepEqual(record.last.players.filter((entry) => !entry.isBot).map((entry) => entry.id).sort(), allIds, 'final human party state agrees');
    assert.equal(record.last.players.filter((entry) => entry.isBot).length, npcCount);
  }
  const totalSnapshots = clients.reduce((sum, record) => sum + record.snapshots, 0);
  const totalBytes = clients.reduce((sum, record) => sum + record.bytes, 0);
  const timings = clients.map((record) => {
    const wallSeconds = (record.lastTime.wall - record.firstTime.wall) / 1000;
    return {
      rate: (record.snapshots - 1) / wallSeconds,
      drift: Math.abs(wallSeconds - (record.lastTime.simulation - record.firstTime.simulation)),
    };
  });
  const maxClockDriftSeconds = Math.max(...timings.map((timing) => timing.drift));
  if (!remoteUrl) assert.ok(maxClockDriftSeconds < 0.2, `loaded server clock drift must remain below 0.2s; actual=${maxClockDriftSeconds}`);
  const npcs = clients[0].last.players.filter((entry) => entry.isBot);
  if (durationSeconds >= 10) assert.ok(npcs.every((entry) => entry.casts > 0), 'every NPC must begin actual fishing during a longer smoke test');
  console.log(JSON.stringify({
    result: 'PASS', scope: remoteUrl ? 'public WebSocket path from this workstation; remote player latency and browser rendering unmeasured' : 'local server and WebSocket simulation; browser rendering unmeasured',
    clients: clientsRequested, humanPlayers: clientsRequested, npcPlayers: npcCount,
    totalPlayers: clientsRequested + npcCount, seconds: Number(elapsed.toFixed(2)),
    totalSnapshots, minSnapshotsPerClient: Math.min(...clients.map((record) => record.snapshots)),
    meanSnapshotBytes: Math.round(totalBytes / totalSnapshots),
    totalOutboundKiB: Math.round(totalBytes / 1024),
    minObservedSnapshotsPerSecond: Number(Math.min(...timings.map((timing) => timing.rate)).toFixed(2)),
    maxClockDriftSeconds: Number(maxClockDriftSeconds.toFixed(4)),
    timingNote: remoteUrl ? 'Arrival timing includes network jitter; this is not an isolated server-clock measurement.' : 'Local arrival timing.',
    npcCasts: npcs.reduce((sum, entry) => sum + entry.casts, 0),
    npcsActivelyFishing: npcs.filter((entry) => entry.casts > 0).length,
    allPlayersVisible: true, allWorldNumbersFinite: true,
  }, null, 2));
} finally {
  clearInterval(driveTimer);
  for (const record of clients) record.socket.terminate();
  await game?.close();
}
