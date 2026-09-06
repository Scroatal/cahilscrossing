import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import { createGameServer } from '../server/index.js';

let game;
const sockets = new Set();

before(async () => {
  game = await createGameServer({ port: 0, host: '127.0.0.1', npcCount: 0 });
});

after(async () => {
  await Promise.all([...sockets].map((client) => client.close()));
  await game?.close();
});

function roomName(label) {
  return `${label}-${randomUUID().slice(0, 8)}`;
}

function eventually(check, label, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const inspect = () => {
      try {
        const value = check();
        if (value) return resolve(value);
      } catch (error) {
        return reject(error);
      }
      if (Date.now() - started > timeout) {
        return reject(new Error(`Timed out waiting for ${label}`));
      }
      setTimeout(inspect, 15);
    };
    inspect();
  });
}

async function connect(t, room, name, server = game) {
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  const messages = [];
  const arrivalTimes = new WeakMap();
  const client = {
    socket,
    messages,
    arrivalTimes,
    send(value) { socket.send(JSON.stringify(value)); },
    waitFor(predicate, afterIndex = 0) {
      return eventually(
        () => messages.slice(afterIndex).find(predicate),
        `${name}: matching message (received ${messages.length} messages)`,
      );
    },
    snapshot(predicate = () => true, afterIndex = 0) {
      return this.waitFor((message) => message.type === 'snapshot' && predicate(message), afterIndex);
    },
    async close() {
      if (socket.readyState === WebSocket.CLOSED) return;
      await new Promise((resolve) => {
        const timeout = setTimeout(() => { socket.terminate(); resolve(); }, 500);
        socket.once('close', () => { clearTimeout(timeout); resolve(); });
        socket.close();
      });
      sockets.delete(client);
    },
  };
  sockets.add(client);
  t.after(() => client.close());
  socket.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());
      if (message && typeof message === 'object') arrivalTimes.set(message, performance.now());
      messages.push(message);
    } catch { /* Assertions will fail on missing valid messages. */ }
  });
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  client.send({ type: 'join', name, room });
  client.welcome = await client.waitFor((message) => message.type === 'welcome');
  return client;
}

function player(snapshot, id) {
  return snapshot.players.find((entry) => entry.id === id);
}

function assertFiniteNumbers(value, path = 'snapshot') {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} must be finite`);
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) assertFiniteNumbers(child, `${path}.${key}`);
  }
}

function assertFiniteWorld(snapshot) {
  assertFiniteNumbers(snapshot);
  // JSON.stringify turns NaN/Infinity into null, so numeric type checks are also necessary.
  for (const entry of snapshot.players) {
    for (const field of ['x', 'y', 'z', 'vx', 'vz', 'inputSeq', 'yaw', 'pitch', 'beer', 'health', 'tension']) {
      assert.ok(Number.isFinite(entry[field]), `player ${entry.id}.${field} must be a finite number`);
    }
  }
  for (const collection of ['fish', 'crocs', 'vehicles']) {
    for (const entry of snapshot[collection]) {
      for (const field of ['x', 'z']) assert.ok(Number.isFinite(entry[field]), `${collection} ${entry.id}.${field} must be finite`);
      if ('y' in entry) assert.ok(Number.isFinite(entry.y), `${collection} ${entry.id}.y must be finite`);
    }
  }
}

test('two WebSocket players share player IDs and the same world entities', async (t) => {
  const room = roomName('shared');
  const alice = await connect(t, room, 'Alice');
  const bob = await connect(t, room, 'Bob');
  assert.notEqual(alice.welcome.id, bob.welcome.id);
  assert.equal(alice.welcome.room, bob.welcome.room);
  assert.ok(alice.welcome.maxPlayers >= 16, 'party capacity should exceed four players');

  const [a, b] = await Promise.all([
    alice.snapshot((snapshot) => snapshot.players.length === 2),
    bob.snapshot((snapshot) => snapshot.players.length === 2),
  ]);
  const expected = [alice.welcome.id, bob.welcome.id].sort();
  assert.deepEqual(a.players.map((entry) => entry.id).sort(), expected);
  assert.deepEqual(b.players.map((entry) => entry.id).sort(), expected);
  assert.equal(player(a, bob.welcome.id).name, 'Bob');
  assert.equal(player(b, alice.welcome.id).name, 'Alice');
  for (const collection of ['fish', 'crocs', 'vehicles']) {
    assert.ok(Array.isArray(a[collection]), `${collection} is present in snapshots`);
    assert.deepEqual(a[collection].map((entry) => entry.id).sort(), b[collection].map((entry) => entry.id).sort());
  }
  assertFiniteWorld(a);
  assertFiniteWorld(b);
});

test('movement and a cast propagate to another player through the server', async (t) => {
  const room = roomName('actions');
  const angler = await connect(t, room, 'Angler');
  const observer = await connect(t, room, 'Observer');
  const initial = await observer.snapshot((snapshot) => snapshot.players.length === 2);
  const start = player(initial, angler.welcome.id);
  const observerStart = player(initial, observer.welcome.id);
  const moveIndex = observer.messages.length;
  angler.send({ type: 'input', id: observer.welcome.id, seq: 7, forward: 1, strafe: 0, yaw: Math.PI / 2, pitch: 0, reeling: false });
  const moved = await observer.snapshot((snapshot) => {
    const current = player(snapshot, angler.welcome.id);
    return current && Math.hypot(current.x - start.x, current.z - start.z) > 0.25;
  }, moveIndex);
  angler.send({ type: 'input', seq: 8, forward: 0, strafe: 0, yaw: Math.PI / 2, pitch: 0, reeling: false });
  assertFiniteWorld(moved);
  assert.equal(player(moved, angler.welcome.id).inputSeq, 7, 'snapshots acknowledge input sequence for prediction');
  assert.equal(player(moved, angler.welcome.id).lifeState, 'active');
  const observerAfter = player(moved, observer.welcome.id);
  assert.ok(Math.hypot(observerAfter.x - observerStart.x, observerAfter.z - observerStart.z) < 0.02,
    'a spoofed input ID cannot move another player');

  const castIndex = observer.messages.length;
  angler.send({ type: 'action', kind: 'cast', power: 0.75 });
  const cast = await observer.snapshot((snapshot) => Boolean(player(snapshot, angler.welcome.id)?.fishId), castIndex);
  const hookedFishId = player(cast, angler.welcome.id).fishId;
  assert.ok(cast.fish.some((fish) => fish.id === hookedFishId), 'line references an actual server fish');
  await angler.snapshot((snapshot) => player(snapshot, angler.welcome.id)?.fishId === hookedFishId);
});

test('separate rooms isolate players and fishing actions', async (t) => {
  const one = await connect(t, roomName('private-one'), 'One');
  const two = await connect(t, roomName('private-two'), 'Two');
  assert.notEqual(one.welcome.room, two.welcome.room);
  const [first, second] = await Promise.all([one.snapshot(), two.snapshot()]);
  assert.deepEqual(first.players.map((entry) => entry.id), [one.welcome.id]);
  assert.deepEqual(second.players.map((entry) => entry.id), [two.welcome.id]);

  one.send({ type: 'action', kind: 'cast', power: 0.6 });
  await one.snapshot((snapshot) => Boolean(player(snapshot, one.welcome.id)?.fishId));
  const otherIndex = two.messages.length;
  const unaffected = await two.snapshot(() => true, otherIndex);
  assert.equal(unaffected.players.length, 1);
  assert.ok(!unaffected.players.some((entry) => entry.id === one.welcome.id));
  assert.ok(!player(unaffected, two.welcome.id).fishId, 'casting in one room must not cast for another room');
  assert.equal(unaffected.fish.length, second.fish.length, 'other room gains no fish from the cast');
  assert.ok(!unaffected.fish.some((fish) => fish.ownerId === one.welcome.id));
});

test('disconnect removes the player and the final disconnect removes its room', async (t) => {
  const room = roomName('cleanup');
  const one = await connect(t, room, 'Leaving');
  const two = await connect(t, room, 'Staying');
  await two.snapshot((snapshot) => snapshot.players.length === 2);
  const index = two.messages.length;
  await one.close();
  const remaining = await two.snapshot((snapshot) => snapshot.players.length === 1, index);
  assert.equal(remaining.players[0].id, two.welcome.id);
  await two.close();
  await eventually(() => !game.rooms.has(room), 'empty room disposal');
});

test('malformed and nonfinite input cannot poison authoritative world state', async (t) => {
  const room = roomName('invalid-input');
  const client = await connect(t, room, 'Chaos Tester');
  await client.snapshot();
  const index = client.messages.length;
  for (const input of [
    'not json',
    'null',
    '[]',
    '{"type":"input","forward":1e309,"strafe":-1e309,"yaw":1e309,"pitch":-1e309,"reeling":{}}',
    '{"type":"input","forward":"nope","strafe":{},"yaw":[],"pitch":null}',
    '{"type":"action","kind":"cast","power":1e309}',
    '{"type":"action","kind":"missing-action","power":-1e309}',
  ]) client.socket.send(input);
  const healthy = await client.snapshot(() => true, index);
  assertFiniteWorld(healthy);
  assert.ok(player(healthy, client.welcome.id));

  const newcomer = await connect(t, room, 'Still Works');
  const snapshot = await newcomer.snapshot((message) => message.players.length === 2);
  assertFiniteWorld(snapshot);
  assert.ok(player(snapshot, client.welcome.id));
});

test('authoritative simulation clock tracks elapsed wall time', async (t) => {
  const client = await connect(t, roomName('clock'), 'Timekeeper');
  const first = await client.snapshot(() => true, client.messages.length);
  const last = await client.snapshot((snapshot) => snapshot.time - first.time >= 2, client.messages.length);
  const wallSeconds = (client.arrivalTimes.get(last) - client.arrivalTimes.get(first)) / 1000;
  const simulatedSeconds = last.time - first.time;
  const driftSeconds = Math.abs(wallSeconds - simulatedSeconds);
  assert.ok(driftSeconds < 0.15,
    `simulation must track real time: wall=${wallSeconds.toFixed(3)}s, simulation=${simulatedSeconds.toFixed(3)}s, drift=${driftSeconds.toFixed(3)}s`);
  t.diagnostic(JSON.stringify({
    wallSeconds: Number(wallSeconds.toFixed(4)),
    simulatedSeconds: Number(simulatedSeconds.toFixed(4)),
    driftSeconds: Number(driftSeconds.toFixed(4)),
  }));
});

test('capture is replicated and disconnect releases the crocodile for remaining players', async (t) => {
  const room = roomName('captured-disconnect');
  const victim = await connect(t, room, 'Captured');
  const observer = await connect(t, room, 'Witness');
  const sim = game.rooms.get(victim.welcome.room).sim;
  const target = sim.players.get(victim.welcome.id);
  const croc = sim.crocs.find((entry) => entry.z > 8);
  for (const entry of sim.crocs) {
    entry.nextAmbushAt = Infinity;
    if (entry !== croc) { entry.state = 'stunned'; entry.stunnedUntil = Infinity; }
  }
  Object.assign(target, { introductionDone: true, invulnerableUntil: -1, attackCooldownUntil: 0 });
  Object.assign(croc, { x: target.x + 5.7, z: target.z, yaw: -Math.PI / 2, state: 'patrol', cooldownUntil: -1 });
  croc.body.setTranslation({ x: croc.x, y: croc.y, z: croc.z }, true);
  sim.beginAttack(croc, target, 'Capture replication fixture.');
  const captured = await observer.snapshot((snapshot) => player(snapshot, victim.welcome.id)?.lifeState === 'grabbed', observer.messages.length);
  assert.equal(player(captured, victim.welcome.id).grabbedBy, croc.id);
  assert.equal(captured.crocs.find((entry) => entry.id === croc.id).targetPlayerId, victim.welcome.id);
  assertFiniteWorld(captured);
  const index = observer.messages.length;
  await victim.close();
  const cleared = await observer.snapshot((snapshot) => snapshot.players.length === 1, index);
  assert.equal(cleared.players[0].id, observer.welcome.id);
  for (const entry of cleared.crocs) {
    assert.notEqual(entry.targetPlayerId, victim.welcome.id);
    assert.notEqual(entry.grabbedPlayerId, victim.welcome.id);
  }
  assertFiniteWorld(cleared);
});

test('six NPC competitors do not consume human capacity or keep an empty room alive', async (t) => {
  const server = await createGameServer({ port: 0, host: '127.0.0.1', npcCount: 6 });
  t.after(() => server.close());
  const room = roomName('npc-cleanup');
  const human = await connect(t, room, 'Only Human', server);
  const populated = await human.snapshot((snapshot) => snapshot.players.filter((entry) => entry.isBot).length === 6);
  assert.equal(populated.players.filter((entry) => !entry.isBot).length, 1);
  assert.equal(human.welcome.maxPlayers, 16, 'NPCs do not subtract from configured human capacity');
  assertFiniteWorld(populated);
  const occupiedHealth = await fetch(`http://127.0.0.1:${server.port}/api/health`).then((response) => response.json());
  assert.equal(occupiedHealth.players, 1);
  assert.equal(occupiedHealth.npcPlayers, 6);
  await human.close();
  await eventually(() => !server.rooms.has(room), 'room disposal after its final human leaves');
  const emptyHealth = await fetch(`http://127.0.0.1:${server.port}/api/health`).then((response) => response.json());
  assert.equal(emptyHealth.players, 0);
  assert.equal(emptyHealth.npcPlayers, 0);
  assert.equal(emptyHealth.rooms, 0);
});
