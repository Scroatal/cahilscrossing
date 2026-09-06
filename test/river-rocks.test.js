import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, Vector3 } from 'three';
import { makeCrocodile } from '../src/models.js';
import { createSimulation } from '../server/simulation.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';

const modelBounds = new Box3().setFromObject(makeCrocodile());
const half = modelBounds.getSize(new Vector3()).multiplyScalar(0.5);
const center = modelBounds.getCenter(new Vector3());
const pose = (croc) => ({ x: croc.x, y: croc.y, z: croc.z, yaw: croc.yaw });

async function fixture(t, quiet = true) {
  const sim = await createSimulation({ random: () => 0.4 });
  t.after(() => sim.dispose());
  if (quiet) for (const croc of sim.crocs) { croc.state = 'stunned'; croc.stunnedUntil = Infinity; }
  for (const croc of sim.crocs) croc.nextAmbushAt = Infinity;
  return sim;
}

function assertSweptClear(sim, before, croc, label) {
  const turn = Math.atan2(Math.sin(croc.yaw - before.yaw), Math.cos(croc.yaw - before.yaw));
  for (let sample = 1; sample <= 4; sample++) {
    const amount = sample / 4, yaw = before.yaw + turn * amount;
    const position = {
      x: before.x + (croc.x - before.x) * amount + center.x * Math.cos(yaw) - center.z * Math.sin(yaw),
      y: before.y + (croc.y - before.y) * amount + center.y,
      z: before.z + (croc.z - before.z) * amount + center.x * Math.sin(yaw) + center.z * Math.cos(yaw),
    };
    const hit = [];
    sim.world.intersectionsWithShape(position, { x: 0, y: Math.sin(-yaw / 2), z: 0, w: Math.cos(-yaw / 2) },
      new RAPIER.Cuboid(half.x - 0.002, half.y - 0.002, half.z - 0.002),
      (collider) => { hit.push(collider.translation()); return true; }, RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    assert.equal(hit.length, 0, `${label}: full croc hull intersects terrain during ${croc.state}, sample ${sample}, pose=${JSON.stringify(position)}, solids=${JSON.stringify(hit)}`);
  }
}

function rockHit(sim, rock) {
  const origin = { x: rock.x, y: rock.y + rock.halfExtents.y + 3, z: rock.z };
  return sim.world.castRay(new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 }), 8, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
}

test('every rendered rock has its exact convex hull as a solid Rapier obstacle', async (t) => {
  const sim = await fixture(t);
  sim.step();
  assert.equal(RIVER_ROCKS.length, 24);
  for (const rock of RIVER_ROCKS) {
    const hit = rockHit(sim, rock);
    assert.ok(hit, `${rock.id} must be ray-hittable`);
    assert.equal(hit.collider.isSensor(), false);
    const position = hit.collider.translation();
    assert.ok(Math.abs(position.x - rock.x) < 0.001 && Math.abs(position.y - rock.y) < 0.001 && Math.abs(position.z - rock.z) < 0.001,
      `${rock.id} ray must hit the matching rock, not a floor below it`);
    assert.equal(hit.collider.shape.type, RAPIER.ShapeType.ConvexPolyhedron);
  }
});

test('rock row leaves the full six-metre causeway corridor clear above its road surface', async (t) => {
  const sim = await fixture(t);
  sim.step();
  for (const z of [-2.98, 0, 2.98]) {
    const hit = sim.world.castRay(new RAPIER.Ray({ x: -15.9, y: 0.75, z }, { x: 1, y: 0, z: 0 }), 31.8, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
    assert.equal(hit, null, `road corridor at z=${z} must not intersect a rock`);
  }
});

test('a real thrown fish collides with the rock face instead of passing through it', async (t) => {
  const sim = await fixture(t);
  const rock = RIVER_ROCKS.find((entry) => entry.id === 'crossing-rock-10');
  sim.step();
  const collider = rockHit(sim, rock).collider;
  const fish = sim.spawnFish({ x: rock.x, y: rock.y + 0.1, z: rock.z - 3, species: 'Barramundi', value: 6, size: 1, strength: 1, state: 'thrown', ownerId: null });
  fish.expiresAt = sim.time + 10;
  fish.body.setGravityScale(0, true);
  fish.body.setLinvel({ x: 0, y: 0, z: 14 }, true);
  let touched = false;
  for (let frame = 0; frame < 22; frame++) {
    sim.step();
    sim.world.contactPair(fish.body.collider(0), collider, (manifold) => { touched ||= manifold.numContacts() > 0; });
  }
  assert.ok(touched, 'Rapier must report a physical fish/rock contact');
  assert.ok(fish.z < rock.z + 0.2, 'the throw does not tunnel through the rock row');
  assert.ok(fish.body.linvel().z < 5, 'collision changes the incoming velocity');
});

test('an equipped spear stops on the bank boulder using the actual projectile collision path', async (t) => {
  const sim = await fixture(t), player = sim.addPlayer('thrower', 'Thrower');
  const rock = RIVER_ROCKS.find((entry) => entry.id === 'west-bank-rock');
  Object.assign(player, { x: rock.x - 4.4, z: rock.z, y: 1.2, yaw: Math.PI / 2, pitch: 0 });
  assert.equal(sim.inventory.grant(player, 'spear'), true);
  assert.equal(sim.action(player.id, { kind: 'equip', item: 'spear' }), true);
  assert.equal(sim.action(player.id, { kind: 'throwSpear', power: 0.5 }), true);
  const spear = [...sim.inventory.spears.values()][0];
  for (let frame = 0; frame < 90 && !spear.stuck; frame++) sim.step();
  assert.equal(spear.stuck, true);
  assert.ok(Math.abs(spear.x - rock.x) <= rock.halfExtents.x + 0.3 && Math.abs(spear.z - rock.z) <= rock.halfExtents.z + 0.3,
    'projectile sticks on the boulder rather than a distant bank or riverbed');
  assert.ok(spear.y > 1.3 && spear.y < rock.y + rock.halfExtents.y + 0.3);
});

test('a minute of swimming keeps full crocodile hulls below the surface and clear of the rock barrier', async (t) => {
  const sim = await fixture(t, false);
  for (let frame = 0; frame < 1800; frame++) {
    const previous = sim.crocs.map(pose);
    sim.step();
    for (const [index, croc] of sim.crocs.entries()) {
      assertSweptClear(sim, previous[index], croc, `patrol frame ${frame}`);
      assert.ok(croc.y < sim.waterLevel(), 'cruising crocs must not float over a barrier');
    }
  }
});

test('bait at the rock row attracts a croc without allowing its snout or tail through the rocks', async (t) => {
  const sim = await fixture(t), croc = sim.crocs.find((entry) => entry.riverSide < 0);
  Object.assign(croc, { x: 0, z: -9, yaw: Math.PI, state: 'patrol', cooldownUntil: 0 });
  const bait = sim.spawnFish({ x: 0, y: 0.4, z: -3.5, species: 'Fish scraps', value: 0, size: 0.3, strength: 0, state: 'chum', ownerId: null });
  bait.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); bait.expiresAt = Infinity;
  let chased = false;
  for (let frame = 0; frame < 450; frame++) {
    const previous = pose(croc);
    sim.step();
    chased ||= croc.state === 'chase';
    assertSweptClear(sim, previous, croc, `bait chase frame ${frame}`);
    assert.ok(croc.y < sim.waterLevel(), 'chasing does not raise a swimming croc above the rocks');
  }
  assert.ok(chased);
});

for (const site of ['rock row', 'shore boulder']) {
  test(`leap, grab and waterward drag clear the ${site} with the whole animal`, async (t) => {
    const sim = await fixture(t), player = sim.addPlayer('victim', 'Victim');
    const croc = sim.crocs.find((entry) => entry.riverSide < 0);
    const shore = RIVER_ROCKS.find((entry) => entry.id === 'west-shore-rock');
    if (site === 'rock row') {
      Object.assign(player, { x: 0, y: 0.5, z: -2.5 });
      Object.assign(croc, { x: 0, z: -8.5, yaw: Math.PI });
    } else {
      Object.assign(player, { x: shore.x - shore.halfExtents.x - 0.6, y: 1.2, z: shore.z });
      Object.assign(croc, { x: -14.8, z: shore.z, yaw: -Math.PI / 2 });
    }
    Object.assign(player, { invulnerableUntil: 0, attackCooldownUntil: 0, introductionDone: true });
    croc.cooldownUntil = 0;
    sim.beginAttack(croc, player, 'Rock clearance fixture.');
    const states = new Set();
    let captured = false, recovered = false;
    for (let frame = 0; frame < 540; frame++) {
      const previous = pose(croc);
      sim.step();
      states.add(croc.state);
      captured ||= player.lifeState === 'grabbed';
      recovered ||= captured && player.lifeState === 'active';
      assertSweptClear(sim, previous, croc, `${site} capture frame ${frame}`);
    }
    assert.ok(captured && recovered, 'real attack must capture and finish with a playable respawn');
    for (const state of ['lunge', 'grab', 'drag', 'submerge', 'retreat']) assert.ok(states.has(state), `fixture must exercise ${state}`);
  });
}
