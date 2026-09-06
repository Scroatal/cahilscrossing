import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createGameServer } from '../server/index.js';

async function connect(t, game, npcAnglers) {
  const socket = new WebSocket(`ws://127.0.0.1:${game.port}/ws`), messages = [];
  t.after(() => socket.terminate());
  socket.on('message', raw => messages.push(JSON.parse(raw)));
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  const wait = (predicate, from = 0) => new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => { const found = messages.slice(from).find(predicate); if (found) resolve(found); else if (Date.now() - start > 4000) reject(new Error('Timed out waiting for room settings')); else setTimeout(check, 10); };
    check();
  });
  socket.send(JSON.stringify({ type: 'join', name: 'Test fisher', room: 'flesh', npcAnglers }));
  const welcome = await wait(message => message.type === 'welcome');
  return { socket, messages, wait, id: welcome.id, send: message => socket.send(JSON.stringify(message)) };
}

test('room host can switch NPC fishermen live; guests cannot override settings and inherit hosting on disconnect', async t => {
  const game = await createGameServer({ host: '127.0.0.1', port: 0, npcCount: 6 }); t.after(() => game.close());
  const host = await connect(t, game, false), guest = await connect(t, game, true);
  const initial = await guest.wait(m => m.type === 'snapshot');
  assert.equal(initial.roomSettings.npcAnglers, false, 'joining an existing room keeps its actual setting');
  assert.equal(initial.players.filter(p => p.isBot).length, 0);
  guest.send({ type: 'roomSettings', npcAnglers: true, hostId: guest.id });
  assert.match((await guest.wait(m => m.type === 'error')).message, /Only the room host/);
  host.send({ type: 'roomSettings', npcAnglers: true });
  const enabled = await guest.wait(m => m.type === 'snapshot' && m.roomSettings.npcAnglers);
  assert.equal(enabled.players.filter(p => p.isBot).length, 6);
  assert.equal(enabled.players.filter(p => !p.isBot).length, 2);
  const sim = game.rooms.get('flesh').sim, human = sim.players.get(host.id), bot = [...sim.players.values()].find(p => p.isBot);
  const fishFor = p => sim.spawnFish({ x: p.x, y: 2.5, z: p.z, state: 'thrown', species: 'Test barra', value: 6, size: 1, strength: 1 });
  const humanFish = fishFor(human), botFish = fishFor(bot); sim.holdFish(human, humanFish); sim.holdFish(bot, botFish); human.beer = 20;
  await new Promise(resolve => setTimeout(resolve, 1100));
  const next = guest.messages.length;
  host.send({ type: 'roomSettings', npcAnglers: false });
  await guest.wait(m => m.type === 'snapshot' && !m.roomSettings.npcAnglers, next);
  assert.equal(sim.competition.brains.size, 0);
  assert.equal(human.beer, 20); assert.equal(human.heldFishId, humanFish.id);
  assert.equal(sim.fish.has(botFish.id), false, 'disabled NPC catches do not become farmable free loot');
  await new Promise(resolve => { host.socket.once('close', resolve); host.socket.close(); });
  const inherited = await guest.wait(m => m.type === 'snapshot' && m.roomSettings.hostId === guest.id);
  assert.equal(inherited.players.filter(p => !p.isBot).length, 1);
  await new Promise(resolve => setTimeout(resolve, 1100));
  guest.send({ type: 'roomSettings', npcAnglers: true });
  await guest.wait(m => m.type === 'snapshot' && m.roomSettings.hostId === guest.id && m.roomSettings.npcAnglers);
  assert.equal(sim.competition.brains.size, 6);
});
