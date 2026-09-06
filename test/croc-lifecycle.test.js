import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, Vector3 } from 'three';
import { makeCrocodile } from '../src/models.js';
import { createSimulation } from '../server/simulation.js';

// Measure the rendered animal, rather than assuming the server collider contains its tail and snout.
const meshBounds = new Box3().setFromObject(makeCrocodile());
const halfSize = meshBounds.getSize(new Vector3()).multiplyScalar(0.5);
const localCenter = meshBounds.getCenter(new Vector3());
const pose = (croc) => ({ x: croc.x, y: croc.y, z: croc.z, yaw: croc.yaw, state: croc.state });

async function fixture(t) {
  const sim = await createSimulation({ random: () => 0.42 });
  t.after(() => sim.dispose());
  return sim;
}

function assertClearOfTerrain(sim, crocPose, description) {
  const { x, y, z, yaw } = crocPose;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const center = {
    x: x + localCenter.x * cos - localCenter.z * sin,
    y: y + localCenter.y,
    z: z + localCenter.x * sin + localCenter.z * cos,
  };
  // A 2 mm inset avoids counting contact at the surface as ground penetration.
  const shape = new RAPIER.Cuboid(halfSize.x - 0.002, halfSize.y - 0.002, halfSize.z - 0.002);
  const rotation = { x: 0, y: Math.sin(-yaw / 2), z: 0, w: Math.cos(-yaw / 2) };
  const hits = [];
  sim.world.intersectionsWithShape(center, rotation, shape, (collider) => {
    hits.push(collider.translation());
    return true;
  }, RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  assert.equal(hits.length, 0,
    `${description}: rendered croc hull intersects fixed terrain; pose=${JSON.stringify(crocPose)}, terrain=${JSON.stringify(hits)}`);
}

function assertSweptClear(sim, before, croc, description) {
  const turn = Math.atan2(Math.sin(croc.yaw - before.yaw), Math.cos(croc.yaw - before.yaw));
  for (let sample = 1; sample <= 4; sample++) {
    const fraction = sample / 4;
    assertClearOfTerrain(sim, {
      x: before.x + (croc.x - before.x) * fraction,
      y: before.y + (croc.y - before.y) * fraction,
      z: before.z + (croc.z - before.z) * fraction,
      yaw: before.yaw + turn * fraction,
      state: `${before.state}->${croc.state}`,
    }, `${description}, swept sample ${sample}/4`);
  }
}

function isolateCroc(sim) {
  const active = sim.crocs.find((croc) => croc.z > 8);
  assert.ok(active, 'fixture needs a crocodile on the positive side of the crossing');
  for (const croc of sim.crocs) {
    croc.nextAmbushAt = Infinity;
    if (croc !== active) { croc.state = 'stunned'; croc.stunnedUntil = Infinity; }
  }
  active.cooldownUntil = 0;
  return active;
}

function place(croc, location) {
  Object.assign(croc, location);
  croc.body.setTranslation({ x: croc.x, y: croc.y, z: croc.z }, true);
  croc.body.setRotation({ x: 0, y: Math.sin(-croc.yaw / 2), z: 0, w: Math.cos(-croc.yaw / 2) }, true);
}

function stationaryBait(sim, x, z) {
  const bait = sim.spawnFish({ x, y: -0.1, z, species: 'Fish scraps', value: 0, size: 0.38, strength: 0, state: 'chum', ownerId: null });
  bait.expiresAt = Infinity;
  bait.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  return bait;
}

test('all patrolling crocodiles keep their complete rendered hull out of terrain for one simulated minute', async (t) => {
  const sim = await fixture(t);
  for (const croc of sim.crocs) assertClearOfTerrain(sim, pose(croc), 'initial spawn');
  for (let frame = 0; frame < 1800; frame++) {
    const previous = sim.crocs.map(pose);
    sim.step(1 / 30);
    for (const [index, croc] of sim.crocs.entries()) {
      assertSweptClear(sim, previous[index], croc, `patrol frame ${frame}, ${croc.id}`);
    }
  }
});

test('bait beyond the opposite side of the causeway cannot draw a swimming croc through the road', async (t) => {
  const sim = await fixture(t);
  const croc = isolateCroc(sim);
  place(croc, { x: 0, z: 13, yaw: 0, state: 'patrol' });
  const bait = stationaryBait(sim, 0, 7);
  let chased = false;
  const startingZ = croc.z;
  for (let frame = 0; frame < 900; frame++) {
    // First establish a real chase, then send the same lure to the far side.
    if (frame === 15) {
      bait.z = -13;
      bait.body.setTranslation({ x: bait.x, y: bait.y, z: bait.z }, true);
      bait.body.setNextKinematicTranslation({ x: bait.x, y: bait.y, z: bait.z });
    }
    const before = pose(croc);
    sim.step(1 / 30);
    chased ||= croc.state === 'chase';
    assert.ok(croc.z > 3, 'swimming crocodile must remain on its original side of the road');
    assertSweptClear(sim, before, croc, `opposite-side bait frame ${frame}`);
  }
  assert.ok(chased, 'fixture must exercise food attraction');
  assert.ok(startingZ > 3, 'fixture starts in open water');
});

test('bank bait and a retreat target across the causeway cannot pull the full hull into solids', async (t) => {
  const sim = await fixture(t);
  const croc = isolateCroc(sim);
  place(croc, { x: -8, z: 15, yaw: -Math.PI / 2, state: 'patrol' });
  stationaryBait(sim, -29, 15);
  for (let frame = 0; frame < 450; frame++) {
    const before = pose(croc);
    sim.step(1 / 30);
    assertSweptClear(sim, before, croc, `bank bait frame ${frame}`);
  }
  croc.state = 'retreat';
  croc.cooldownUntil = sim.time + 35;
  croc.homeZ = -20;
  for (let frame = 0; frame < 900; frame++) {
    const before = pose(croc);
    sim.step(1 / 30);
    assert.ok(croc.z > 3);
    assertSweptClear(sim, before, croc, `retreat frame ${frame}`);
  }
});

async function capturedFixture(t, { held = false, corner = false } = {}) {
  const sim = await fixture(t);
  const croc = isolateCroc(sim);
  const victim = sim.addPlayer('victim', 'The Mate');
  sim.time = 20;
  Object.assign(victim, {
    x: corner ? 19 : -20.5, z: corner ? 3.2 : 20, y: 1.2,
    beer: 11, introductionDone: true, invulnerableUntil: 0, attackCooldownUntil: 0,
  });
  victim.body.setTranslation({ x: victim.x, y: victim.y + 0.85, z: victim.z }, true);
  place(croc, { x: corner ? 14.2 : -14.8, z: corner ? 6.5 : 20, yaw: corner ? 1 : -Math.PI / 2, state: 'patrol' });
  let fish;
  if (held) {
    fish = sim.spawnFish({ x: victim.x, y: 2.2, z: victim.z, species: 'Barramundi', value: 6, size: 1.25, strength: 1.2, state: 'thrown', ownerId: null });
    sim.holdFish(victim, fish);
  } else {
    sim.action(victim.id, { kind: 'cast', power: 0.5 });
    fish = sim.fish.get(victim.fishId);
  }
  assert.ok(fish);
  victim.invulnerableUntil = 0;
  victim.attackCooldownUntil = 0;
  victim.introductionDone = true;
  sim.beginAttack(croc, victim, 'A crocodile is approaching.');
  const states = new Set([croc.state]);
  for (let frame = 0; frame < 120 && victim.lifeState === 'active'; frame++) {
    const before = pose(croc);
    sim.step(1 / 30);
    states.add(croc.state);
    assertSweptClear(sim, before, croc, `${corner ? 'diagonal corner' : 'bank'} attack frame ${frame}`);
  }
  assert.ok(states.has('lunge'), 'fixture must use an actual leap before capture');
  assert.equal(victim.lifeState, 'grabbed', `unanswered leap must grab its target; state=${victim.lifeState}`);
  assert.equal(victim.grabbedBy, croc.id);
  assert.equal(croc.targetPlayerId, victim.id);
  assert.equal(sim.fish.has(fish.id), false, 'capture removes the unbanked catch');
  return { sim, croc, victim, states, fish };
}

test('solid croc colliders contain the real rendered body including its snout, feet and tail', async (t) => {
  const sim = await fixture(t);
  sim.step(1 / 30);
  assert.throws(() => assertClearOfTerrain(sim, { x: 0, y: 0, z: 0, yaw: 0 }, 'deliberate causeway overlap'),
    /intersects fixed terrain/, 'collision oracle must detect an intentionally buried animal');
  for (const croc of sim.crocs) {
    const collider = croc.body.collider(0);
    const half = collider.halfExtents();
    assert.equal(collider.isSensor(), false, 'croc body must collide with terrain');
    assert.ok(half, 'collision body is a cuboid');
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(half[axis] >= Math.max(Math.abs(meshBounds.min[axis]), Math.abs(meshBounds.max[axis])) - 1e-5,
        `collider must contain actual model bounds on ${axis}`);
    }
  }
});

test('diagonal bank-road corner leap, grab, drag and retreat keep the swept hull above solid terrain', async (t) => {
  const { sim, croc, victim, states } = await capturedFixture(t, { corner: true });
  let completed = false;
  for (let frame = 0; frame < 600; frame++) {
    const before = pose(croc);
    sim.step(1 / 30);
    states.add(croc.state);
    assertSweptClear(sim, before, croc, `corner capture and retreat frame ${frame}`);
    if (victim.lifeState === 'active') completed = true;
    if (completed && frame > 300) break;
  }
  assert.ok(completed, 'victim must eventually respawn');
  for (const state of ['windup', 'lunge', 'grab', 'drag', 'submerge', 'retreat']) {
    assert.ok(states.has(state), `collision fixture must exercise ${state}`);
  }
});

for (const held of [false, true]) {
  test(`captured player loses ${held ? 'held' : 'line-attached'} fish, ignores control spam and respawns with banked beer`, async (t) => {
    const controlled = await capturedFixture(t, { held });
    const idle = await capturedFixture(t, { held });
    const { sim, croc, victim } = controlled;
    const starting = { x: victim.x, z: victim.z };
    const phases = new Set([victim.lifeState]);
    const initialRespawns = victim.respawns;
    let enteredWater = false, submerged = false, completed = false;
    for (let frame = 0; frame < 600; frame++) {
      assert.notEqual(victim.lifeState, 'active');
      sim.input(victim.id, { seq: frame + 1, yaw: Math.PI, forward: 1, strafe: 1, reeling: true });
      for (const kind of ['cast', 'chum', 'slap', 'punch', 'throwFish', 'interact', 'cut']) {
        assert.equal(sim.action(victim.id, { kind, power: 1 }), false, `${kind} must be blocked while ${victim.lifeState}`);
      }
      const before = pose(croc);
      sim.step(1 / 30);
      idle.sim.step(1 / 30);
      phases.add(victim.lifeState);
      assertSweptClear(sim, before, croc, `drag lifecycle frame ${frame}`);
      for (const field of ['x', 'y', 'z', 'vx', 'vz']) {
        assert.ok(Math.abs(victim[field] - idle.victim[field]) < 1e-5,
          `normal control spam cannot change captured ${field}; phase=${victim.lifeState}`);
      }
      enteredWater ||= Math.abs(victim.x) < 18 && Math.abs(victim.z) > 3;
      submerged ||= victim.lifeState === 'submerged' && victim.y < -0.3;
      assert.equal(victim.beer, 11, 'banked beer survives capture and respawn');
      if (victim.lifeState === 'active') { completed = true; break; }
    }
    assert.ok(completed, 'capture must finish with a playable respawn');
    for (const phase of ['grabbed', 'dragged', 'submerged', 'respawning', 'active']) {
      assert.ok(phases.has(phase), `lifecycle must include ${phase}`);
    }
    assert.ok(enteredWater, 'victim must be physically dragged from the bank into the river');
    assert.ok(submerged, 'submerge state must place the victim below the water');
    assert.ok(Math.hypot(starting.x - victim.x, starting.z - victim.z) > 0.5, 'respawn places the victim safely away from capture');
    assert.equal(victim.health, 100);
    assert.equal(victim.respawns, initialRespawns + 1);
    assert.equal(victim.grabbedBy, null);
    assert.equal(victim.fishId, null);
    assert.equal(victim.heldFishId, null);
    assert.ok(Math.abs(victim.x) >= 18 && victim.y >= 1.19, 'respawn is on dry bank');
    assert.ok(victim.invulnerableUntil > sim.time, 'respawn receives protection against an immediate repeat grab');
    assert.notEqual(croc.targetPlayerId, victim.id);
  });
}

test('disconnect during capture removes player physics and releases the crocodile encounter', async (t) => {
  const { sim, croc, victim } = await capturedFixture(t);
  const handle = victim.body.handle;
  sim.removePlayer(victim.id);
  assert.equal(sim.players.has(victim.id), false);
  assert.equal(sim.world.getRigidBody(handle), null);
  for (let frame = 0; frame < 180; frame++) {
    const before = pose(croc);
    sim.step(1 / 30);
    assert.notEqual(croc.targetPlayerId, victim.id);
    assert.notEqual(croc.grabbedPlayerId, victim.id);
    assert.ok(!sim.fish.size, 'disconnected victim leaves no orphaned catch');
    assertSweptClear(sim, before, croc, `disconnect recovery frame ${frame}`);
  }
});
