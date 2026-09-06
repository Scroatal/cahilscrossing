import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';

async function river(t) {
  const sim = await createSimulation({ random: () => 0.4 }); t.after(() => sim.dispose());
  for (const croc of sim.crocs) { croc.state = 'stunned'; croc.stunnedUntil = Infinity; }
  sim.time = 10;
  const one = sim.addPlayer('one', 'One'), two = sim.addPlayer('two', 'Two');
  Object.assign(one, { x: -27, z: 30, yaw: 0, pitch: 0, invulnerableUntil: 0 });
  Object.assign(two, { x: -27, z: 28, invulnerableUntil: 0 });
  return { sim, one, two };
}
function advance(sim, frames) { for (let i = 0; i < frames; i++) sim.step(); }
function held(sim, p, value = 9) {
  const fish = sim.spawnFish({ x: p.x, z: p.z, y: p.y + 1.3, species: 'Barramundi', value, size: 1.2, strength: 1, state: 'thrown', ownerId: null });
  sim.holdFish(p, fish); p.invulnerableUntil = 0; return fish;
}

test('a slap sends a rival backwards and drops their catch without stealing banked beer', async t => {
  const { sim, one, two } = await river(t), fish = held(sim, two); two.beer = 42;
  assert.equal(sim.action(one.id, { kind: 'slap' }), true);
  assert.equal(two.heldFishId, null); assert.equal(fish.state, 'thrown');
  assert.equal(sim.action(one.id, { kind: 'punch' }), false, 'alternating keys cannot bypass the melee cooldown');
  const before = two.z; advance(sim, 15);
  assert.ok(two.z < before - 1, 'knockback moves through the ordinary collision solver');
  assert.equal(two.beer, 42); assert.equal(one.beer, 0);
});

test('three timed melee hits produce a stronger finisher and a barge hits a forward crowd only', async t => {
  const { sim, one, two } = await river(t);
  for (let hit = 1; hit <= 3; hit++) {
    Object.assign(two, { x: one.x, z: one.z - 2 });
    assert.equal(sim.action(one.id, { kind: 'punch' }), true);
    assert.equal(one.combo, hit);
    assert.equal(Math.hypot(two.pushX, two.pushZ), hit === 3 ? 17 : 10);
    advance(sim, 13);
  }
  advance(sim, 20);
  Object.assign(two, { x: one.x, z: one.z - 2 });
  const beside = sim.addPlayer('beside'), behind = sim.addPlayer('behind');
  Object.assign(beside, { x: one.x + 1, z: one.z - 2, invulnerableUntil: 0 });
  Object.assign(behind, { x: one.x, z: one.z + 2, invulnerableUntil: 0 });
  assert.equal(sim.action(one.id, { kind: 'shove' }), true);
  assert.ok(two.pushZ < -15 && beside.pushZ < -15);
  assert.equal(behind.pushZ, 0); assert.ok(one.shoveReadyAt > sim.time);
});

test('snatching transfers one real fish once, validates reach and clears the previous holder', async t => {
  const { sim, one, two } = await river(t), fish = held(sim, two, 18);
  one.nextCatchMultiplier = 3; two.atRisk = 12; two.riskStreak = 2;
  one.yaw = Math.PI;
  assert.equal(sim.action(one.id, { kind: 'interact', targetId: two.id, value: 9999 }), false, 'cannot snatch behind your back');
  advance(sim, 11); one.yaw = 0;
  assert.equal(sim.action(one.id, { kind: 'interact', value: 9999 }), true);
  assert.equal(one.heldFishId, fish.id); assert.equal(two.heldFishId, null);
  assert.equal(fish.ownerId, one.id); assert.equal(fish.value, 18, 'the stolen fish cannot receive another multiplier');
  assert.equal(sim.fish.size, 1); assert.equal(one.fishSteals, 1); assert.equal(two.atRisk, 0);
  advance(sim, 12); sim.action(one.id, { kind: 'interact' });
  assert.equal(one.fishSteals, 1); assert.equal(sim.fish.size, 1);
});

test('a thrown fish hits a rival through the actual swept physics path and remains recoverable', async t => {
  const { sim, one, two } = await river(t);
  two.z = 24; const fish = held(sim, one);
  // Synchronize the standing players before the projectile leaves the hand.
  advance(sim, 2);
  assert.equal(sim.action(one.id, { kind: 'throwFish', power: 0.6 }), true);
  for (let i = 0; i < 50 && !sim.events.some(e => e.kind === 'fishHit'); i++) sim.step();
  assert.ok(sim.events.some(e => e.kind === 'fishHit' && e.playerId === two.id));
  assert.ok(two.pushZ < 0); assert.equal(fish.state, 'thrown'); assert.equal(fish.value, 9);
  assert.equal(fish.projectileUntil, 0, 'one fish throw cannot repeatedly hit the same player');
});

test('brawler forces respect the bank and newcomers remain protected', async t => {
  const { sim, one, two } = await river(t);
  two.invulnerableUntil = sim.time + 3;
  assert.equal(sim.action(one.id, { kind: 'shove' }), false);
  assert.equal(two.pushX, 0); assert.equal(two.pushZ, 0);
  advance(sim, 91);
  Object.assign(one, { x: -21, z: 15, yaw: Math.PI / 2 });
  Object.assign(two, { x: -18.4, z: 15, pushX: 0, pushZ: 0 });
  assert.equal(sim.action(one.id, { kind: 'shove' }), true);
  advance(sim, 30);
  assert.ok(two.x <= -18.35, 'shoves cannot teleport players into the river or through bank terrain');
  assert.equal(two.y, 1.2);
});
