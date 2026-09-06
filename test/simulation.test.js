import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { isAtFishingEdge } from '../shared/movement.js';
import { Box3, Vector3 } from 'three';
import { makeVehicle } from '../src/models.js';
import { createSimulation } from '../server/simulation.js';
import { terrainHeight } from '../shared/movement.js';
import { TRAFFIC_VEHICLES, getVehicleSpec } from '../shared/vehicles.js';

const quietRiver = async () => {
  const sim = await createSimulation({ random: () => 0.4 });
  for (const c of sim.crocs) { c.state = 'stunned'; c.stunnedUntil = Infinity; }
  return sim;
};
const step = (sim, n, player, reeling = false) => { for (let i = 0; i < n; i++) { if (player) sim.input(player.id, { yaw: player.yaw, pitch: player.pitch, reeling }); sim.step(); } };

test('cast, manage tension, physically land a fish, then trade its real value once', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('angler', 'Angler');
    assert.equal(sim.action(p.id, { kind: 'cast', power: 0.4 }), true);
    const f = sim.fish.get(p.fishId); assert.equal(f.state, 'casting'); assert.equal(p.casts, 1);
    step(sim, 100, p); assert.equal(f.state, 'hooked');
    let reel = true;
    for (let i = 0; i < 1200 && !p.heldFishId && p.fishId; i++) {
      if (p.tension > 0.72) reel = false; if (p.tension < 0.24) reel = true;
      sim.input(p.id, { yaw: p.yaw, forward: isAtFishingEdge(p) ? 0 : 1, reeling: reel }); sim.step();
    }
    assert.equal(p.heldFishId, f.id, `Fish should land; distance=${Math.hypot(f.x - p.x, f.z - p.z)} tension=${p.tension} state=${f.state}`);
    assert.equal(f.state, 'held'); assert.equal(p.fishId, null);
    p.x = -25; p.z = 10;
    assert.equal(sim.action(p.id, { kind: 'interact' }), true);
    assert.equal(p.beer, f.value); assert.equal(p.heldFishId, null); assert.equal(sim.fish.has(f.id), false);
    step(sim, 20, p); sim.action(p.id, { kind: 'interact' }); assert.equal(p.beer, f.value);
  } finally { sim.dispose(); }
});

test('holding the reel through sustained tension snaps the line', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('greedy', 'Greedy'); sim.action(p.id, { kind: 'cast', power: 1 }); step(sim, 110, p);
    for (let i = 0; i < 450 && p.fishId; i++) { sim.input(p.id, { yaw: p.yaw, reeling: true }); sim.step(); }
    assert.equal(p.fishId, null); assert.equal(p.heldFishId, null); assert.ok(sim.events.some(e => e.kind === 'snap')); assert.equal(p.beer, 0);
  } finally { sim.dispose(); }
});

test('aiming the rod sideways physically redirects a hooked fish towards a rival fishing spot', async () => {
  const left = await quietRiver(), right = await quietRiver();
  try {
    const a = left.addPlayer('angler', 'Angler'), b = right.addPlayer('angler', 'Angler');
    left.action(a.id, { kind: 'cast', power: 0.6 }); right.action(b.id, { kind: 'cast', power: 0.6 });
    step(left, 110, a); step(right, 110, b); a.yaw = Math.PI / 2 - 0.65; b.yaw = Math.PI / 2 + 0.65;
    step(left, 65, a); step(right, 65, b);
    const fa = left.fish.get(a.fishId), fb = right.fish.get(b.fishId);
    assert.ok(fb.z - fa.z > 1.5, 'Opposite rod aim should produce a visible lateral fish displacement');
  } finally { left.dispose(); right.dispose(); }
});

test('croc counter requires aim and timing and awards only one beer', async () => {
  const sim = await createSimulation({ random: () => 0.4 });
  try {
    const p = sim.addPlayer('brave', 'Brave'), c = sim.crocs[0];
    c.x = p.x + 4; c.z = p.z; c.state = 'windup'; c.attackAt = sim.time + 0.5; c.targetPlayerId = p.id;
    p.yaw = -Math.PI / 2; assert.equal(sim.action(p.id, { kind: 'slap' }), false); assert.equal(p.beer, 0);
    p.yaw = Math.PI / 2; p.cooldowns.slap = -1;
    assert.equal(sim.action(p.id, { kind: 'slap' }), true); assert.equal(c.state, 'stunned'); assert.equal(p.beer, 1);
    p.cooldowns.slap = -1; sim.action(p.id, { kind: 'slap' }); assert.equal(p.beer, 1);
  } finally { sim.dispose(); }
});

test('thrown fish obeys gravity, can be stolen, and bait attracts nearby crocs', async () => {
  const sim = await createSimulation({ random: () => 0.4 });
  try {
    const p = sim.addPlayer('thrower', 'Thrower'), thief = sim.addPlayer('thief', 'Thief');
    const f = sim.spawnFish({ x: p.x, y: 2, z: p.z, species: 'Barramundi', value: 6, size: 1.25, strength: 1.2, state: 'thrown', ownerId: null });
    sim.holdFish(p, f); assert.equal(sim.action(p.id, { kind: 'throwFish', power: 0.5 }), true); assert.equal(p.heldFishId, null);
    const originalVelocity = f.body.linvel().y; step(sim, 6, p);
    assert.ok(f.body.linvel().y < originalVelocity, 'Rapier gravity accelerates thrown fish downward');
    thief.x = f.x; thief.z = f.z; assert.equal(sim.action(thief.id, { kind: 'interact' }), true); assert.equal(thief.heldFishId, f.id);
    sim.action(p.id, { kind: 'chum', power: 0.5 }); const chum = [...sim.fish.values()].find(f => f.state === 'chum');
    assert.ok(chum); assert.equal(p.bait, 4);
    const c = sim.crocs[4]; c.x = chum.x + 10; c.z = chum.z; c.state = 'patrol'; c.cooldownUntil = 999;
    const before = Math.hypot(c.x - chum.x, c.z - chum.z); sim.step();
    assert.equal(c.state, 'chase'); assert.ok(Math.hypot(c.x - chum.x, c.z - chum.z) < before + 0.5);
  } finally { sim.dispose(); }
});

test('untrusted inputs cannot set scores, teleport, exceed movement speed or leak nonfinite coordinates', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('client', '<Client>');
    sim.input(p.id, { forward: Infinity, strafe: { bad: true }, yaw: NaN, pitch: Infinity, beer: 9000, x: 999, reeling: 'true' }); sim.step();
    assert.equal(p.beer, 0); assert.equal(p.x, -21); assert.equal(p.name, 'Client'); assert.equal(p.reeling, false);
    sim.input(p.id, { forward: 0, strafe: 999999, yaw: Math.PI / 2, pitch: 999 }); const initial = { x: p.x, z: p.z }; sim.step();
    assert.ok(Math.hypot(p.x - initial.x, p.z - initial.z) <= 8.8 / 30 + 1e-6); assert.equal(p.pitch, 1.2);
    const snapshot = JSON.stringify(sim.snapshot()); assert.ok(!snapshot.includes('NaN')); assert.ok(Number.isFinite(p.yaw));
  } finally { sim.dispose(); }
});

test('room capacity exceeds four and disconnected fish ownership is cleaned up', async () => {
  const sim = await quietRiver();
  try {
    for (let i = 0; i < 16; i++) assert.ok(sim.addPlayer(`p${i}`, `Fisho ${i}`));
    assert.equal(sim.addPlayer('overflow', 'Overflow'), null);
    const p = sim.players.get('p0'); sim.action(p.id, { kind: 'cast', power: 0.5 }); const id = p.fishId;
    sim.removePlayer(p.id); assert.equal(sim.players.size, 15); assert.equal(sim.fish.has(id), false);
  } finally { sim.dispose(); }
});

test('multiple crocs share one player encounter budget and cannot chain immediately after a counter', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('fisho', 'Fisho'); sim.time = 30;
    const fish = sim.spawnFish({ x: p.x, y: 2.5, z: p.z, species: 'Barramundi', value: 6, size: 1.25, strength: 1.2, state: 'thrown', ownerId: null });
    sim.holdFish(p, fish); p.invulnerableUntil = 0; p.attackCooldownUntil = 0;
    for (const [i, c] of sim.crocs.slice(3, 6).entries()) Object.assign(c, { x: p.x + 4.5 + i * 0.2, z: p.z + i * 0.3, state: 'patrol', cooldownUntil: 0, nextAmbushAt: Infinity });
    const active = () => sim.crocs.filter(c => c.targetPlayerId === p.id && ['windup', 'lunge'].includes(c.state));
    sim.step(); assert.equal(active().length, 1, 'only one croc may reserve a windup in the same tick');
    step(sim, 15, p); const attacker = active()[0]; assert.ok(attacker);
    p.yaw = Math.atan2(attacker.x - p.x, -(attacker.z - p.z)); assert.equal(sim.action(p.id, { kind: 'slap' }), true);
    const counterAt = sim.time; assert.equal(active().length, 0);
    for (let i = 0; i < 170; i++) { sim.step(); assert.equal(active().length, 0, 'nearby crocs must respect the counter recovery window'); }
    assert.ok(sim.time - counterAt < 6); assert.ok(p.attackCooldownUntil > sim.time);
    let nextAttackAt = null;
    for (let i = 0; i < 60; i++) { sim.step(); assert.ok(active().length <= 1); if (active().length && nextAttackAt === null) nextAttackAt = sim.time; }
    assert.ok(nextAttackAt >= counterAt + 6, 'normal danger resumes after the bounded six-second recovery');
  } finally { sim.dispose(); }
});

test('a dodged lunge still grants six seconds before another croc can attack that player', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('dodger', 'Dodger'); sim.time = 30; p.introductionDone = true; p.invulnerableUntil = 0;
    const c = sim.crocs[4]; Object.assign(c, { x: p.x + 4, z: p.z, state: 'patrol', cooldownUntil: 0 });
    sim.beginAttack(c, p, 'Incoming croc');
    p.z += 20;
    for (let i = 0; i < 50; i++) sim.step();
    assert.equal(c.state, 'retreat'); assert.equal(p.health, 100, 'player successfully moved out of the lunge');
    assert.ok(p.attackCooldownUntil > sim.time + 5.5); assert.equal(sim.canAttackPlayer(p), false);
  } finally { sim.dispose(); }
});

test('idle newcomer and their first cast stay protected, while a mate can still chum them', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('newbie', 'Newbie'); sim.time = 90; p.invulnerableUntil = 0;
    const c = sim.crocs[4]; Object.assign(c, { x: p.x + 4, z: p.z, state: 'patrol', cooldownUntil: 0, nextAmbushAt: 0 });
    sim.step(); assert.notEqual(c.state, 'windup'); assert.equal(sim.introductionProtected(p), true);
    sim.action(p.id, { kind: 'cast', power: 0.6 });
    assert.equal(p.firstCastAt, sim.time); step(sim, 120, p);
    assert.equal(sim.fish.get(p.fishId)?.state, 'hooked'); assert.equal(sim.introductionProtected(p), true);
    assert.equal(sim.canAttackPlayer(p), false); assert.equal(sim.canAttackPlayer(p, true), true, 'friend chum bypasses the introduction only');
    const chum = sim.spawnFish({ x: p.x + 2, y: 1.4, z: p.z, species: 'Fish scraps', value: 0, size: 0.3, strength: 0, state: 'chum', ownerId: null }); chum.instigatorId = 'a-mate';
    c.x = p.x + 4; c.z = p.z; c.state = 'patrol'; c.cooldownUntil = 0; sim.step();
    assert.equal(c.state, 'windup'); assert.equal(c.targetPlayerId, p.id);
  } finally { sim.dispose(); }
});

test('first landing gives five seconds to bank a fish at the spawn esky', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('learner', 'Learner'); sim.time = 40; p.invulnerableUntil = 0;
    const f = sim.spawnFish({ x: p.x, y: 2.5, z: p.z, species: 'Mullet', value: 3, size: 0.8, strength: 0.8, state: 'thrown', ownerId: null });
    sim.holdFish(p, f); const landedAt = sim.time;
    for (const [i, c] of sim.crocs.slice(3, 6).entries()) Object.assign(c, { x: p.x + 4 + i * 0.3, z: p.z, state: 'patrol', cooldownUntil: 0, nextAmbushAt: 0 });
    for (let i = 0; i < 120; i++) sim.step();
    assert.equal(p.heldFishId, f.id); assert.equal(p.health, 100); assert.ok(p.invulnerableUntil >= landedAt + 5);
    assert.equal(sim.action(p.id, { kind: 'interact' }), true, 'spawn is already within trading reach'); assert.equal(p.beer, 3);
  } finally { sim.dispose(); }
});

test('bank movement accelerates smoothly and gently stops at water without damage or teleporting', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('walker', 'Walker'); p.invulnerableUntil = 0;
    sim.input(p.id, { yaw: Math.PI / 2, forward: 1, seq: 10 }); sim.step();
    assert.ok(p.vx > 0 && p.vx < 8.8, 'movement accelerates instead of instantly jumping to top speed');
    for (let i = 0; i < 100; i++) { const before = { x: p.x, z: p.z }; sim.input(p.id, { yaw: p.yaw, forward: 1, seq: 11 + i }); sim.step(); assert.ok(Math.hypot(p.x - before.x, p.z - before.z) <= 8.8 / 30 + 1e-6); }
    assert.equal(p.x, -18.35); assert.equal(p.z, 12); assert.equal(p.vx, 0); assert.equal(p.health, 100); assert.equal(p.lifeState, 'active');
    assert.equal(p.inputSeq, 110); sim.input(p.id, { yaw: 0, forward: -1, seq: 5 }); assert.equal(p.inputSeq, 110); assert.equal(p.yaw, Math.PI / 2, 'late input does not overwrite a newer acknowledged command');
  } finally { sim.dispose(); }
});

test('shared ramp heights agree with actual Rapier solid terrain on both approaches', async () => {
  const sim = await quietRiver();
  try {
    sim.step();
    for (const x of [-21, -19.5, -18, -17, -15, 0, 15, 17, 18, 19.5, 21]) {
      const hit = sim.world.castRay(new RAPIER.Ray({ x, y: 4, z: 0 }, { x: 0, y: -1, z: 0 }), 10, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
      assert.ok(hit, `missing terrain at x=${x}`); assert.ok(Math.abs(4 - hit.timeOfImpact - terrainHeight(x, 0)) < 0.002, `ramp mismatch at x=${x}`);
    }
  } finally { sim.dispose(); }
});

test('a croc initially facing away turns its real snout to the locked leap trajectory before grabbing', async () => {
  const sim = await quietRiver();
  try {
    const p = sim.addPlayer('target', 'Target'); sim.time = 30; p.introductionDone = true; p.invulnerableUntil = 0;
    const c = sim.crocs[4]; Object.assign(c, { x: -15, y: sim.waterLevel() - 0.34, z: p.z, yaw: Math.PI / 2, state: 'patrol', cooldownUntil: 0 });
    sim.beginAttack(c, p, 'Incoming croc');
    for (let i = 0; i < 80 && p.lifeState === 'active'; i++) sim.step();
    assert.equal(p.lifeState, 'grabbed');
    const headingError = Math.abs(Math.atan2(Math.sin(c.yaw - c.lungeYaw), Math.cos(c.yaw - c.lungeYaw)));
    assert.ok(headingError < 0.001, 'visible and physical hull heading matches the bite trajectory');
    const head = { x: c.x + Math.sin(c.yaw) * 1.65, z: c.z - Math.cos(c.yaw) * 1.65 };
    assert.ok(Math.hypot(head.x - p.x, head.z - p.z) < 1.55, 'contact occurs at the actual snout, not an unrelated trajectory direction');
  } finally { sim.dispose(); }
});

test('wide rendered 4WDs and their physical footprints pass without overlapping or leaving the crossing', async () => {
  const sim = await quietRiver(); const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }) }) };
    const variantBounds = new Map(TRAFFIC_VEHICLES.map(spec => [spec.id, new Box3().setFromObject(makeVehicle(undefined, spec.id))]));
    const width = Math.max(...[...variantBounds.values()].map(bounds => bounds.getSize(new Vector3()).x));
    const [a, b] = sim.vehicles; a.x = -6; b.x = 6;
    const halfA = a.body.collider(0).halfExtents(), halfB = b.body.collider(0).halfExtents();
    assert.ok(halfA.z >= width / 2 && halfB.z >= width / 2, 'vehicle collision widths contain the rendered wheels');
    for (const [variant, bounds] of variantBounds) {
      const spec = getVehicleSpec(variant);
      assert.ok(spec.halfLength >= Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)), `${variant} fits its physical length`);
      assert.ok(spec.halfWidth >= Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)), `${variant} fits its physical width`);
      assert.ok(spec.halfHeight * 2 >= bounds.max.y, `${variant} roof fits its physical height above the road-level render root`);
    }
    let passed = false;
    for (let i = 0; i < 180; i++) {
      sim.step();
      if (Math.abs(a.x - b.x) < 5.1) {
        passed = true; assert.ok(Math.abs(a.z - b.z) > width, 'actual rendered bodies remain separated while passing');
        assert.ok(Math.abs(a.z - b.z) > halfA.z + halfB.z, 'solid vehicle footprints remain separated');
      }
      for (const v of sim.vehicles) assert.ok(Math.abs(v.z) + width / 2 < 3, 'outer wheels stay on the six-metre crossing');
    }
    assert.equal(passed, true);
  } finally { if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument; sim.dispose(); }
});

test('traffic queues behind a stopped tourist bus, resumes, and uses the full bus collision footprint', async () => {
  const sim = await quietRiver();
  try {
    const bus = sim.vehicles.find(v => v.variant === 'tourbus'), follower = sim.vehicles.find(v => v !== bus && v.direction === bus.direction);
    bus.x = 0; bus.brakeUntil = 10; follower.x = 20;
    let stationaryFrames = 0, previousX = follower.x;
    for (let i = 0; i < 390; i++) {
      sim.step();
      assert.ok(follower.x - bus.x >= follower.spec.halfLength + bus.spec.halfLength + 2.09, 'full physical vehicle hulls keep their stopping gap');
      if (sim.time < 10 && Math.abs(previousX - follower.x) < 0.001) stationaryFrames++;
      previousX = follower.x;
    }
    assert.ok(stationaryFrames > 90, 'following traffic waits for the tourist encounter');
    assert.ok(bus.x < -10 && follower.x < 2, 'the queue moves after the bus releases its brake');
    bus.x = 0; bus.brakeUntil = sim.time + 10; sim.placeVehicle(bus, true);
    for (const v of sim.vehicles) if (v !== bus) { v.x = 80; sim.placeVehicle(v, true); }
    const p = sim.addPlayer('bus-nose', 'Bus Nose'); Object.assign(p, { x: -3.8, y: 0.5, z: bus.z, invulnerableUntil: 0 });
    sim.step(); assert.equal(p.health, 70, 'a bus nose beyond a normal ute length still hits the player');
    assert.ok(Math.abs(p.x) >= 22, 'the ordinary traffic recovery returns the player to shore');
    assert.ok(Math.abs(bus.collider.halfExtents().y - bus.spec.halfHeight) < 1e-5);
    assert.ok(Math.abs(bus.body.translation().y - (terrainHeight(bus.x, bus.z) + bus.spec.halfHeight)) < 1e-5, 'the tall collider starts at the ground rather than around the render root');
  } finally { sim.dispose(); }
});

test('four live traffic actors rotate through all twenty families plus the bus without high-speed wrap sweeps', async () => {
  const sim = await quietRiver();
  try {
    const seen = new Set(); let wrapped = 0;
    assert.equal(sim.vehicles.length, 4); assert.ok(sim.vehicles.some(v => v.variant === 'tourbus'));
    for (let i = 0; i < 12000 && seen.size < TRAFFIC_VEHICLES.length; i++) {
      const before = new Map(sim.vehicles.map(v => [v.id, v.x])); sim.step();
      for (const v of sim.vehicles) {
        seen.add(v.variant);
        assert.ok([v.x, v.y, v.z, v.body.linvel().x].every(Number.isFinite));
        if (Math.abs(v.x - before.get(v.id)) > 150) { wrapped++; assert.ok(Math.abs(v.body.linvel().x) < 1, 'wrap teleports outside play without sweeping the body across the road'); }
        for (const other of sim.vehicles) if (v !== other && v.direction === other.direction) assert.ok(Math.abs(v.x - other.x) >= v.spec.halfLength + other.spec.halfLength, 'same-lane catalogue replacements never overlap');
      }
    }
    assert.ok(wrapped >= 17); assert.deepEqual([...seen].sort(), TRAFFIC_VEHICLES.map(v => v.id).sort());
    assert.equal(sim.vehicles.length, 4, 'catalogue variety does not accumulate actors or colliders');
  } finally { sim.dispose(); }
});

test('tourist bus loot clears the physical roof and follows real ballistic trajectories to reachable banks', async () => {
  const sim = await quietRiver();
  try {
    const bus = sim.vehicles.find(v => v.variant === 'tourbus'); bus.x = 0; bus.brakeUntil = 10; sim.placeVehicle(bus, true);
    sim.riverEvents.spillLoot(bus, 1);
    const roof = terrainHeight(bus.x, bus.z) + bus.spec.halfHeight * 2;
    const drops = [...sim.riverEvents.pickups.values()]; assert.equal(drops.length, 3);
    for (const drop of drops) assert.ok(drop.body.translation().y - 0.2 > roof, 'the entire physical drop starts above the bus roof');
    for (let i = 0; i < 210; i++) {
      sim.step();
      for (const drop of drops) {
        const p = drop.body.translation(); assert.ok([p.x, p.y, p.z].every(Number.isFinite));
        assert.ok(Math.abs(p.x - bus.x) >= bus.spec.halfLength + 0.19 || Math.abs(p.z - bus.z) >= bus.spec.halfWidth + 0.19 || p.y - 0.19 >= roof, 'loot does not begin or travel inside the solid bus');
      }
    }
    for (const drop of drops) {
      const p = drop.body.translation();
      assert.ok(Math.abs(p.x) > 18.35 && Math.abs(p.x) < 37.6, `bank landing stays within ordinary pickup reach: ${JSON.stringify(p)}`);
      assert.ok(Math.abs(p.z) < 48 && Math.abs(p.z) > 3.5); assert.ok(p.y > 1.25 && p.y < 2.2, 'loot has settled above bank terrain');
    }
  } finally { sim.dispose(); }
});
