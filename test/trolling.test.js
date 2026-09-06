import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';

function seededRandom(seed = 0xca4115) {
  return () => {
    seed |= 0;
    seed = seed + 0x6d2b79f5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function face(from, to) { return Math.atan2(to.x - from.x, -(to.z - from.z)); }

async function quietRiver(t) {
  const sim = await createSimulation({ random: seededRandom() });
  t.after(() => sim.dispose());
  for (const croc of sim.crocs) {
    croc.state = 'stunned';
    croc.stunnedUntil = Infinity;
    croc.nextAmbushAt = Infinity;
  }
  return sim;
}

function advance(sim, frames, input) {
  for (let frame = 0; frame < frames; frame++) {
    input?.(frame);
    sim.step(1 / 30);
  }
}

async function lureTowardsFriend(t) {
  const sim = await quietRiver(t);
  const troll = sim.addPlayer('troll', 'The Instigator');
  const friend = sim.addPlayer('friend', 'The Mate');
  // Put two players on the same bank; only the intended victim stands near the landing point.
  Object.assign(troll, { x: -21, z: 34, invulnerableUntil: 0 });
  Object.assign(friend, { x: -20.5, z: 20, invulnerableUntil: 0 });
  sim.time = 10;
  const croc = sim.crocs.find((entry) => entry.z > 8);
  Object.assign(croc, {
    x: -8, y: 0.1, z: 20, homeZ: 20, state: 'patrol', cooldownUntil: 0,
    targetPlayerId: null, nextAmbushAt: Infinity,
  });
  const initialDistance = distance(croc, friend);
  sim.input(troll.id, { yaw: face(troll, { x: -17, z: 20 }), pitch: 0 });
  assert.equal(sim.action(troll.id, { kind: 'chum', power: 0 }), true);
  const chum = [...sim.fish.values()].find((fish) => fish.state === 'chum');
  assert.ok(chum);
  assert.equal(chum.instigatorId, troll.id);
  const launch = { x: chum.x, z: chum.z };
  let chased = false;
  for (let frame = 0; frame < 240 && croc.state !== 'windup'; frame++) {
    sim.step(1 / 30);
    chased ||= croc.state === 'chase';
  }
  assert.ok(chased, 'croc should visibly chase the thrown food before attacking');
  assert.equal(croc.state, 'windup', `food should create a warning near the friend; croc=${croc.state}, chum=(${chum.x},${chum.z})`);
  return { sim, troll, friend, croc, chum, initialDistance, launch };
}

test('walking a hooked fish along the bank redirects it toward another fishing spot', async (t) => {
  const stationary = await quietRiver(t);
  const walking = await quietRiver(t);
  const stillAngler = stationary.addPlayer('angler', 'Still');
  const movingAngler = walking.addPlayer('angler', 'Moving');
  for (const [sim, angler] of [[stationary, stillAngler], [walking, movingAngler]]) {
    assert.equal(sim.action(angler.id, { kind: 'cast', power: 0.6 }), true);
    advance(sim, 120, () => sim.input(angler.id, { yaw: Math.PI / 2, reeling: false }));
    assert.equal(sim.fish.get(angler.fishId)?.state, 'hooked');
  }
  const originalZ = movingAngler.z;
  advance(stationary, 120, () => stationary.input(stillAngler.id, { yaw: Math.PI / 2, reeling: false }));
  advance(walking, 120, () => walking.input(movingAngler.id, { yaw: Math.PI / 2, strafe: 1, reeling: false }));
  const stillFish = stationary.fish.get(stillAngler.fishId);
  const movedFish = walking.fish.get(movingAngler.fishId);
  assert.ok(stillFish && movedFish, 'both lines should remain intact during steering');
  assert.ok(movingAngler.z - originalZ > 15, 'angler walks along the bank');
  assert.ok(movedFish.z - stillFish.z > 3, `line should pull fish laterally toward the new spot; separation=${movedFish.z - stillFish.z}`);
  assert.equal(movedFish.ownerId, movingAngler.id);
  assert.ok(movingAngler.tension < 1, 'controlled lateral movement must not automatically snap the line');
});

test('a thrown chum projectile draws a crocodile to a different player and telegraphs its attack', async (t) => {
  const { sim, troll, friend, croc, chum, initialDistance, launch } = await lureTowardsFriend(t);
  assert.ok(distance(chum, launch) > 5, 'bait must travel physically from its thrower');
  assert.ok(distance(croc, friend) < initialDistance - 5, 'food should draw the croc across the river toward the victim');
  assert.equal(croc.targetPlayerId, friend.id);
  assert.notEqual(croc.targetPlayerId, troll.id);
  assert.ok(croc.attackAt - sim.time >= 0.6, 'victim receives a readable warning before the lunge');
  assert.ok(sim.events.some((event) => event.kind === 'warning' && event.playerId === friend.id));
  assert.equal(friend.health, 100, 'telegraph itself must not deal damage');
});

test('an early slap misses, then an aimed slap inside the warning window reverses the prank', async (t) => {
  const { sim, friend, croc } = await lureTowardsFriend(t);
  sim.input(friend.id, { yaw: face(friend, croc) });
  assert.equal(sim.action(friend.id, { kind: 'slap' }), false, 'pressing before the timing window must miss');
  assert.equal(croc.state, 'windup');
  assert.equal(friend.beer, 0);
  advance(sim, 13, () => sim.input(friend.id, { yaw: face(friend, croc) }));
  assert.ok(croc.attackAt > sim.time, 'retry occurs before the lunge');
  assert.equal(sim.action(friend.id, { kind: 'slap' }), true);
  assert.equal(croc.state, 'stunned');
  assert.equal(croc.targetPlayerId, null);
  assert.equal(friend.beer, 1, 'successful defence earns the victim the counter reward');
  advance(sim, 60);
  assert.equal(friend.health, 100, 'countered lunge cannot damage its former target');
  assert.ok(sim.events.some((event) => event.kind === 'counter' && event.playerId === friend.id));
});

test('a victim can escape a baited lunge by retreating during its warning', async (t) => {
  const { sim, friend, croc } = await lureTowardsFriend(t);
  const start = { x: friend.x, z: friend.z };
  const awayYaw = face(friend, croc) + Math.PI;
  let lunged = false;
  advance(sim, 70, () => {
    lunged ||= croc.state === 'lunge';
    sim.input(friend.id, { yaw: awayYaw, forward: 1 });
  });
  assert.ok(lunged, 'test must exercise the actual attack, not merely avoid a warning');
  assert.ok(distance(friend, start) > 8, 'victim uses normal movement to get away');
  assert.equal(friend.health, 100);
  assert.ok(!sim.events.some((event) => event.kind === 'attack' && event.playerId === friend.id));
});

test('ignoring the same baited warning results in capture followed by a playable respawn', async (t) => {
  const { sim, friend, croc } = await lureTowardsFriend(t);
  sim.input(friend.id, { yaw: face(friend, croc) + Math.PI });
  let captured = false, submerged = false, recovered = false;
  for (let frame = 0; frame < 450; frame++) {
    sim.step(1 / 30);
    captured ||= friend.lifeState === 'grabbed' || friend.lifeState === 'dragged';
    submerged ||= friend.lifeState === 'submerged';
    if (captured && friend.lifeState === 'active') { recovered = true; break; }
  }
  assert.ok(captured, 'unanswered lunge should capture its victim');
  assert.ok(submerged, 'croc should drag its victim under water');
  assert.ok(recovered, 'victim must return to normal play');
  assert.ok(sim.events.some((event) => event.kind === 'respawn' && event.playerId === friend.id));
  assert.ok(friend.invulnerableUntil > sim.time, 'victim gets recovery protection against repeated grabs');
});
