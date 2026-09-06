import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';
import { ESKIES } from '../shared/constants.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';

test('six local competitors leave all sixteen human places and original human spawn rows available', async t => {
  const sim = await createSimulation({ npcCount: 6, random: () => 0.4 }); t.after(() => sim.dispose());
  assert.equal(sim.players.size, 6); assert.equal(sim.humanCount(), 0);
  assert.deepEqual([...sim.players.values()].map(p => p.name), ['Mick', 'Kel', 'Dazza', 'Trev', 'Shaz', 'Bazza']);
  const first = sim.addPlayer('human0', 'First Human'); assert.equal(first.x, -21); assert.equal(first.z, 12); assert.equal(first.isBot, false);
  for (let i = 1; i < 16; i++) assert.ok(sim.addPlayer(`human${i}`, `Human ${i}`));
  assert.equal(sim.humanCount(), 16); assert.equal(sim.players.size, 22); assert.equal(sim.addPlayer('overflow', 'Overflow'), null);
  const snapshot = sim.snapshot(); assert.equal(snapshot.players.filter(p => p.isBot).length, 6); assert.equal(snapshot.players.filter(p => !p.isBot).length, 16);
});

test('NPCs complete real cast-hook-land-bank cycles over ninety seconds without fabricated score', async t => {
  const sim = await createSimulation({ npcCount: 6, random: () => 0.4 }); t.after(() => sim.dispose());
  const actualAction = sim.action.bind(sim), ledger = new Map(), phases = new Map(), activities = new Set(), travelled = new Map();
  sim.action = (id, data) => {
    const p = sim.players.get(id), fish = sim.fish.get(p?.heldFishId), beforeBeer = p?.beer || 0, payout = (fish?.value || 0) + (p?.atRisk || 0);
    const result = actualAction(id, data);
    if (p && p.beer > beforeBeer) {
      assert.equal(data.kind, 'interact', 'NPC score must come from a real cash-out action');
      assert.ok(fish || p.atRisk > 0); assert.ok(ESKIES.some(e => Math.hypot(e.x - p.x, e.z - p.z) < 6));
      assert.equal(p.beer - beforeBeer, payout); ledger.set(id, (ledger.get(id) || 0) + payout);
    }
    return result;
  };
  for (let i = 0; i < 2700; i++) {
    sim.step();
    for (const fish of sim.fish.values()) { if (!phases.has(fish.id)) phases.set(fish.id, new Set()); phases.get(fish.id).add(fish.state); }
    for (const p of sim.players.values()) {
      assert.ok([p.x, p.y, p.z, p.tension, p.beer].every(Number.isFinite)); activities.add(p.activity);
      const previous = travelled.get(p.id); travelled.set(p.id, { x: p.x, z: p.z, length: (previous?.length || 0) + (previous ? Math.hypot(p.x - previous.x, p.z - previous.z) : 0) });
    }
  }
  for (const p of sim.players.values()) { assert.ok(p.casts > 2 && p.catches > 0 && p.beer > 0, `${p.name} must take part in actual fishing`); assert.equal(p.beer, ledger.get(p.id)); }
  assert.ok([...phases.values()].some(states => ['casting', 'waiting', 'hooked', 'held'].every(state => states.has(state))));
  for (const state of ['jogging', 'panicking', 'banking', 'celebrating', 'reeling']) assert.ok(activities.has(state), `real competition exhibits ${state}`);
  for (const brain of sim.competition.brains.values()) { assert.ok(brain.spotChanges > 0, 'competitors seek different fishing spots'); assert.ok(travelled.get(brain.id).length > 20, 'competitors actually move around the bank'); }
  assert.ok(sim.snapshot().players.every(p => typeof p.activity === 'string' && typeof p.emote === 'string'));
});

test('NPC brains cannot escape capture with movement inputs and resume fishing after the normal respawn', async t => {
  const sim = await createSimulation({ npcCount: 1, random: () => 0.4 }); t.after(() => sim.dispose());
  for (const c of sim.crocs) { c.state = 'stunned'; c.stunnedUntil = Infinity; }
  for (let i = 0; i < 120; i++) sim.step();
  const p = [...sim.players.values()][0], c = sim.crocs[4]; p.invulnerableUntil = 0; p.beer = 12;
  Object.assign(c, { x: -18, z: p.z, y: 1.7, yaw: -Math.PI / 2 });
  assert.equal(sim.capturePlayer(c, p), true); assert.equal(p.body.isEnabled(), false);
  const phases = new Set([p.lifeState]);
  for (let i = 0; i < 600 && !p.respawns; i++) {
    sim.step(); phases.add(p.lifeState);
    if (p.lifeState !== 'active') { assert.equal(p.input.forward, 0); assert.equal(p.input.reeling, false); assert.equal(p.body.isEnabled(), false); }
  }
  assert.equal(p.respawns, 1); assert.equal(p.lifeState, 'active'); assert.equal(p.body.isEnabled(), true); assert.equal(p.beer, 12);
  assert.ok(['grabbed', 'dragged', 'submerged', 'respawning', 'active'].every(state => phases.has(state)));
  const casts = p.casts; for (let i = 0; i < 120; i++) sim.step(); assert.ok(p.casts > casts, 'the normal brain resumes real casts after recovery');
});

test('unit simulations keep NPC competition disabled unless explicitly requested', async t => {
  const sim = await createSimulation(); t.after(() => sim.dispose()); assert.equal(sim.players.size, 0); assert.equal(sim.competition.brains.size, 0);
});

test('a real nearby tourist eruption makes local anglers physically sprint inland without free rewards', async t => {
  const sim = await createSimulation({ npcCount: 1, random: () => 0.4 }); t.after(() => sim.dispose());
  const p = [...sim.players.values()][0], c = sim.crocs.find(c => c.riverSide > 0), vehicle = sim.vehicles.find(v => v.z > 0);
  for (const other of sim.crocs) { other.state = 'stunned'; other.stunnedUntil = Infinity; }
  Object.assign(c, { state: 'patrol', cooldownUntil: 0, x: -10, z: 9 }); vehicle.x = -10;
  assert.equal(sim.riverEvents.beginEvent(vehicle, c), true);
  const beforeX = p.x;
  for (let i = 0; i < 39; i++) sim.step();
  assert.equal(p.activity, 'panicking'); assert.ok(p.emote.length > 0);
  assert.ok(p.x < beforeX - 3, 'ordinary movement inputs visibly carry the NPC away from the water');
  assert.ok(Math.abs(p.x) > 18.35 && p.y === 1.2); assert.equal(p.beer, 0); assert.equal(p.catches, 0);
});

test('NPCs race for real loose fish and collectible loot using ordinary player rules', async t => {
  for (const prize of ['fish', 'loot']) {
    const sim = await createSimulation({ npcCount: 1, random: () => 0.4 }); t.after(() => sim.dispose());
    for (const c of sim.crocs) { c.state = 'stunned'; c.stunnedUntil = Infinity; }
    const p = [...sim.players.values()][0]; let fish, loot;
    if (prize === 'fish') fish = sim.spawnFish({ x: -23, y: 1.5, z: 12, species: 'Dropped barra', value: 6, size: 1, strength: 1, state: 'thrown', ownerId: null });
    else loot = sim.riverEvents.spawnPickup('turbo', { x: -24, y: 1.5, z: 8 });
    let scrambled = false;
    for (let i = 0; i < 160; i++) { sim.step(); scrambled ||= p.activity === 'scrambling'; if (prize === 'fish' ? p.beer > 0 : p.inventory.turbo > 0) break; }
    assert.equal(scrambled, true, `${prize} causes a visible competitive dash`);
    if (fish) { assert.equal(sim.fish.has(fish.id), false); assert.equal(p.beer, 6, 'only the actual recovered fish value is banked'); }
    if (loot) { assert.equal(sim.riverEvents.pickups.has(loot.id), false); assert.equal(p.inventory.turbo, 1); assert.equal(p.speedUntil, 0, 'loot is stored rather than automatically activated'); }
  }
});

test('competitors carry real fish around bank boulders to the esky without getting stuck or entering rocks', async t => {
  for (const side of [-1, 1]) {
    const sim = await createSimulation({ npcCount: 2, random: () => 0.4 }); t.after(() => sim.dispose());
    for (const c of sim.crocs) { c.state = 'stunned'; c.stunnedUntil = Infinity; }
    const p = [...sim.players.values()].find(p => Math.sign(p.x) === side);
    Object.assign(p, { x: side * 21, z: -40 });
    const fish = sim.spawnFish({ x: p.x, y: 2.4, z: p.z, species: 'Recovered barra', value: 6, size: 1, strength: 1, state: 'thrown', ownerId: null });
    sim.holdFish(p, fish);
    for (let i = 0; i < 900 && p.beer === 0; i++) {
      sim.step();
      for (const rock of RIVER_ROCKS.filter(r => r.bank)) assert.ok(Math.abs(p.x - rock.x) >= rock.halfExtents.x + 0.34 || Math.abs(p.z - rock.z) >= rock.halfExtents.z + 0.34, 'the full player capsule clears visible bank rocks');
    }
    assert.equal(p.beer, 6, `bank ${side}: the NPC finds a collision-free route to a real cash-out`); assert.equal(sim.fish.has(fish.id), false);
  }
});
