import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, WebSocket } from 'ws';
import { Simulation, initializePhysics } from './simulation.js';
import { DEFAULT_MAX_PLAYERS, DEFAULT_ROOM_CODE, TICK_RATE, SNAPSHOT_RATE } from '../shared/constants.js';

export async function createGameServer({ port = Number(process.env.PORT) || 8787, host = '0.0.0.0', maxPlayers = Number(process.env.MAX_PLAYERS) || DEFAULT_MAX_PLAYERS, npcCount = process.env.NPC_ANGLERS === undefined ? 6 : Number(process.env.NPC_ANGLERS), maxRooms = 32, requestHandler = null } = {}) {
  await initializePhysics();
  maxPlayers = Number.isFinite(maxPlayers) ? Math.max(2, Math.min(128, Math.floor(maxPlayers))) : DEFAULT_MAX_PLAYERS;
  npcCount = Number.isFinite(npcCount) ? Math.max(0, Math.min(16, Math.floor(npcCount))) : 6;
  maxRooms = Number.isFinite(maxRooms) ? Math.max(1, Math.min(32, Math.floor(maxRooms))) : 32;
  const rooms = new Map(), clients = new Map(); let closing = false;
  const server = http.createServer((req, res) => {
    if (req.url?.split('?')[0] === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.sim.humanCount(), 0), npcPlayers: [...rooms.values()].reduce((n, r) => n + r.sim.players.size - r.sim.humanCount(), 0), npcCount, maxPlayers, maxRooms, tickRate: TICK_RATE, physics: 'Rapier 3D', version: '0.4.0' }));
    } else if (requestHandler) requestHandler(req, res);
    else { res.writeHead(404); res.end('Not found'); }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] !== '/ws') { socket.destroy(); return; }
    if (clients.size >= maxRooms * maxPlayers + 8) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  const send = (ws, data) => { if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 512 * 1024) ws.send(JSON.stringify(data)); };
  const roomSnapshot = state => ({ ...state.sim.snapshot(), roomSettings: { hostId: state.hostId, npcAnglers: state.sim.competition.brains.size > 0, npcCount: state.sim.competition.brains.size } });
  wss.on('connection', ws => {
    const client = { id: randomUUID(), room: null, alive: true, bucketAt: Date.now(), count: 0, actions: 0, joinedAt: Date.now(), lastActive: Date.now(), malformed: 0 }; clients.set(ws, client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('error', () => {});
    ws.on('message', raw => {
      const now = Date.now(); client.lastActive = now; if (now - client.bucketAt > 1000) { client.bucketAt = now; client.count = 0; client.actions = 0; }
      if (++client.count > 120) { ws.close(1008, 'Too many messages'); return; }
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { send(ws, { type: 'error', message: 'Invalid JSON message.' }); if (++client.malformed > 5) ws.close(1008, 'Malformed messages'); return; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) { send(ws, { type: 'error', message: 'Expected a message object.' }); return; }
      if (msg.type === 'join') {
        if (client.room) { send(ws, { type: 'error', message: 'Already joined a room.' }); return; }
        const room = (typeof msg.room === 'string' ? msg.room : DEFAULT_ROOM_CODE).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 28) || DEFAULT_ROOM_CODE;
        if (!rooms.has(room)) {
          if (rooms.size >= maxRooms) { send(ws, { type: 'error', message: 'All river camps are busy. Try an existing room.' }); return; }
          const roomNpcs = msg.npcAnglers === false ? 0 : msg.npcAnglers === true ? npcCount || 6 : npcCount;
          rooms.set(room, { sim: new Simulation({ room, maxPlayers, npcCount: roomNpcs }), hostId: client.id, settingsAt: -Infinity, lastActive: now });
        }
        const state = rooms.get(room), name = typeof msg.name === 'string' ? msg.name : 'Fisho';
        const player = state.sim.addPlayer(client.id, name);
        if (!player) { send(ws, { type: 'error', message: `That room is full (${maxPlayers} players). Choose another room.` }); return; }
        client.room = room; send(ws, { type: 'welcome', id: client.id, room, maxPlayers }); send(ws, roomSnapshot(state)); return;
      }
      if (!client.room) { send(ws, { type: 'error', message: 'Join a room first.' }); return; }
      const state = rooms.get(client.room); if (!state) return;
      state.lastActive = now;
      if (msg.type === 'input') state.sim.input(client.id, msg);
      else if (msg.type === 'roomSettings') {
        if (client.id !== state.hostId) { send(ws, { type: 'error', message: 'Only the room host can change NPC fishermen.' }); return; }
        if (typeof msg.npcAnglers !== 'boolean' || now - state.settingsAt < 1000) return;
        state.settingsAt = now; state.sim.setNpcCount(msg.npcAnglers ? npcCount || 6 : 0);
        send(ws, roomSnapshot(state));
      }
      else if (msg.type === 'action' && ++client.actions <= 15) state.sim.action(client.id, msg);
      else if (msg.type === 'ping') send(ws, { type: 'pong', time: state.sim.time });
    });
    ws.on('close', () => {
      clients.delete(ws); if (!client.room) return;
      const state = rooms.get(client.room); if (!state) return;
      state.sim.removePlayer(client.id);
      if (state.hostId === client.id) state.hostId = [...state.sim.players.values()].find(p => !p.isBot)?.id || null;
      if (state.sim.humanCount() === 0) { state.sim.dispose(); rooms.delete(client.room); }
    });
  });
  const fixedStep = 1 / TICK_RATE, ticksPerSnapshot = TICK_RATE / SNAPSHOT_RATE, maxCatchupTicks = 5;
  let ticks = 0, accumulator = 0, previousTime = performance.now();
  const timer = setInterval(() => {
    if (closing) return;
    const now = performance.now();
    // Timer callbacks can be rounded or delayed on Windows. Simulate elapsed time,
    // keeping each physics step fixed and bounding catch-up after a stalled process.
    accumulator = Math.min(accumulator + Math.max(0, (now - previousTime) / 1000), fixedStep * maxCatchupTicks);
    previousTime = now;
    let advanced = 0, publishSnapshot = false;
    while (accumulator + 1e-9 >= fixedStep && advanced < maxCatchupTicks) {
      for (const state of rooms.values()) state.sim.step(fixedStep);
      accumulator -= fixedStep; advanced++;
      if (++ticks % ticksPerSnapshot === 0) publishSnapshot = true;
    }
    if (!publishSnapshot) return;
    // Send only the newest state if several physics ticks were caught up together.
    const snapshots = new Map([...rooms].map(([name, state]) => [name, roomSnapshot(state)]));
    for (const [ws, client] of clients) { const snapshot = snapshots.get(client.room); if (snapshot) send(ws, snapshot); }
  }, 8);
  const heartbeat = setInterval(() => {
    for (const [ws, client] of clients) {
      if (!client.alive || Date.now() - client.lastActive > 15 * 60 * 1000 || (!client.room && Date.now() - client.joinedAt > 15000)) { ws.terminate(); continue; }
      client.alive = false; ws.ping();
    }
  }, 15000);
  try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); }); }
  catch (error) { clearInterval(timer); clearInterval(heartbeat); wss.close(); throw error; }
  const close = async () => {
    if (closing) return; closing = true; clearInterval(timer); clearInterval(heartbeat);
    for (const ws of clients.keys()) ws.terminate();
    await new Promise(resolve => wss.close(resolve));
    for (const state of rooms.values()) state.sim.dispose(); rooms.clear();
    await new Promise(resolve => server.close(resolve));
  };
  return { server, wss, rooms, address: server.address(), port: server.address().port, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const game = await createGameServer(); console.log(`Cahills multiplayer listening on http://0.0.0.0:${game.port} (${Number(process.env.MAX_PLAYERS) || DEFAULT_MAX_PLAYERS} fishos per room)`);
  const stop = async () => { await game.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
