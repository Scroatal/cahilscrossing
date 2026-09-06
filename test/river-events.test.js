import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, Vector3 } from 'three';
import { makeCrocodile, makeVehicle } from '../src/models.js';
import { createSimulation } from '../server/simulation.js';
import { RiverEvents, touristEventInterval } from '../server/river-events.js';

const bounds = new Box3().setFromObject(makeCrocodile());
const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
const center = bounds.getCenter(new Vector3());
const pose = (croc) => ({ x: croc.x, y: croc.y, z: croc.z, yaw: croc.yaw });

async function fixture(t, time = 0, occupied = true) {
  const sim = await createSimulation({ random: () => 0.4 });
  t.after(() => sim.dispose());
  assert.ok(sim.riverEvents instanceof RiverEvents, 'director must be integrated into the real simulation');
  sim.time = time;
  const player = occupied ? sim.addPlayer('spectator', 'Spectator') : null;
  if (player) Object.assign(player, { x: -32, z: 40 });
  const croc = sim.crocs.find((entry) => entry.riverSide > 0);
  for (const entry of sim.crocs) {
    entry.nextAmbushAt = Infinity;
    if (entry !== croc) { entry.state = 'stunned'; entry.stunnedUntil = Infinity; }
  }
  Object.assign(croc, { x: 7, y: sim.waterLevel() - 0.34, z: 9, yaw: 0, state: 'patrol', cooldownUntil: 0 });
  const vehicle = sim.vehicles.find((entry) => entry.z > 0);
  vehicle.x = 0;
  vehicle.y = 1.25;
  for (const other of sim.vehicles) if (other !== vehicle) other.x = -80;
  sim.riverEvents.nextEventAt = time;
  return { sim, director: sim.riverEvents, croc, vehicle, player };
}

function clearSweptHull(sim, previous, croc, frame) {
  const turn = Math.atan2(Math.sin(croc.yaw - previous.yaw), Math.cos(croc.yaw - previous.yaw));
  for (let sample = 1; sample <= 4; sample++) {
    const f = sample / 4, yaw = previous.yaw + turn * f;
    const position = {
      x: previous.x + (croc.x - previous.x) * f + center.x * Math.cos(yaw) - center.z * Math.sin(yaw),
      y: previous.y + (croc.y - previous.y) * f + center.y,
      z: previous.z + (croc.z - previous.z) * f + center.x * Math.sin(yaw) + center.z * Math.cos(yaw),
    };
    let hit = false;
    sim.world.intersectionsWithShape(position, { x: 0, y: Math.sin(-yaw / 2), z: 0, w: Math.cos(-yaw / 2) },
      new RAPIER.Cuboid(half.x - 0.002, half.y - 0.002, half.z - 0.002), () => { hit = true; return false; },
      RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    assert.equal(hit, false, `tourist croc hull penetrates terrain at frame ${frame}, sample ${sample}, state=${croc.state}, pose=${JSON.stringify(position)}`);
  }
}

test('high tide shortens the real event schedule, with one encounter reserved at a time', async (t) => {
  const low = await fixture(t), high = await fixture(t, 285);
  assert.ok(touristEventInterval(0.85, 0.4) < touristEventInterval(0.2, 0.4) * 0.6);
  low.sim.step(); high.sim.step();
  assert.equal(low.director.active.size, 1);
  assert.equal(high.director.active.size, 1);
  const lowDelay = low.director.nextEventAt - low.sim.time;
  const highDelay = high.director.nextEventAt - high.sim.time;
  assert.ok(highDelay < lowDelay * 0.65, `high tide=${highDelay}s, low tide=${lowDelay}s`);
  const startX = low.vehicle.x;
  for (let frame = 0; frame < 20; frame++) {
    low.sim.step();
    assert.equal(low.director.active.size, 1);
    assert.equal(low.vehicle.x, startX, 'vehicle brakes during the eruption');
  }
});

test('empty rooms and stunned or player-occupied crocodiles cannot start tourist encounters', async (t) => {
  const empty = await fixture(t, 0, false);
  for (let frame = 0; frame < 60; frame++) empty.sim.step();
  assert.equal(empty.director.active.size, 0);
  assert.equal(empty.director.pickups.size, 0);
  const busy = await fixture(t);
  busy.croc.state = 'stunned'; busy.croc.stunnedUntil = Infinity;
  busy.sim.step();
  assert.equal(busy.director.active.size, 0);
  busy.croc.state = 'patrol'; busy.croc.targetPlayerId = busy.player.id;
  assert.equal(busy.director.beginEvent(busy.vehicle, busy.croc), false);
});

test('car encounter leaps over the full causeway hull, drags its NPC under water and spills reachable physical loot', async (t) => {
  const { sim, director, croc, vehicle, player } = await fixture(t);
  const phases = new Set();
  let sawNpc = false, wentUnder = false, lootVelocity, lootId;
  for (let frame = 0; frame < 330; frame++) {
    const previous = pose(croc);
    sim.step();
    phases.add(croc.state);
    clearSweptHull(sim, previous, croc, frame);
    const snapshot = sim.snapshot();
    sawNpc ||= snapshot.tourists.length === 1;
    wentUnder ||= snapshot.tourists.some((tourist) => tourist.state === 'submerged' && tourist.y < -0.3);
    assert.equal(snapshot.players.length, 1, 'tourist must never be counted as a multiplayer client');
    assert.equal(player.lifeState, 'active');
    assert.notEqual(croc.targetPlayerId, player.id);
    if (director.pickups.size && lootVelocity === undefined) {
      const item = [...director.pickups.values()][0]; lootVelocity = item.body.linvel().y; lootId = item.id;
    } else if (lootId && frame < 45) {
      assert.ok(director.pickups.get(lootId).body.linvel().y < lootVelocity, 'Rapier gravity acts on newly spilled loot');
    }
  }
  for (const phase of ['touristLunge', 'touristGrab', 'touristDrag', 'touristSubmerge', 'retreat']) assert.ok(phases.has(phase), `event must exercise ${phase}`);
  assert.ok(sawNpc && wentUnder);
  assert.equal(director.active.size, 0);
  assert.equal(sim.snapshot().tourists.length, 0, 'NPC disappears after submersion');
  assert.equal(vehicle.touristMissing, true);
  const loot = sim.snapshot().pickups;
  assert.deepEqual(loot.map((item) => item.type).sort(), ['repellent', 'turbo', 'winch']);
  for (const item of loot) {
    assert.ok(Math.abs(item.x) > 18.35 && Math.abs(item.z) > 3, `loot must land on a reachable bank: ${JSON.stringify(item)}`);
    assert.ok(item.y >= 1.35 && item.y < 1.8, 'loot settles physically on the bank');
  }
});

test('pickup collection stores one inventory item, respects capacity and excludes captured players', async (t) => {
  const { sim, director, player, croc } = await fixture(t);
  croc.state = 'stunned'; croc.stunnedUntil = Infinity;
  const item = director.spawnPickup('turbo', { x: player.x, y: player.y + 0.65, z: player.z });
  player.lifeState = 'grabbed';
  sim.step();
  assert.ok(director.pickups.has(item.id));
  assert.equal(player.inventory.turbo, 0);
  player.lifeState = 'active';
  assert.equal(sim.inventory.grant(player, 'turbo', 2), true);
  sim.step();
  assert.ok(director.pickups.has(item.id), 'full inventory leaves loot available on the ground');
  assert.equal(sim.action(player.id, { kind: 'useItem', item: 'turbo' }), true);
  const activationEnd = player.speedUntil;
  sim.step();
  assert.equal(director.pickups.has(item.id), false);
  assert.equal(player.inventory.turbo, 2);
  assert.equal(player.speedUntil, activationEnd, 'collecting inventory must not activate another boost');
  for (let frame = 0; frame < 10; frame++) sim.step();
  assert.equal(player.inventory.turbo, 2, 'removed pickup cannot be collected twice');
  assert.equal(sim.events.filter((event) => event.kind === 'pickup' && event.playerId === player.id).length, 1);
});

test('uncollected loot expires and frees its Rapier body', async (t) => {
  const { sim, director, croc } = await fixture(t);
  croc.state = 'stunned'; croc.stunnedUntil = Infinity;
  const item = director.spawnPickup('repellent', { x: 24, y: 3, z: 25 }, { x: 0, y: 5, z: 0 });
  const handle = item.body.handle, velocity = item.body.linvel().y;
  for (let frame = 0; frame < 8; frame++) sim.step();
  assert.ok(item.body.linvel().y < velocity);
  sim.time = item.expiresAt + 0.01;
  sim.step();
  assert.equal(director.pickups.has(item.id), false);
  assert.equal(sim.world.getRigidBody(handle), null);
});

test('interrupting an NPC eruption releases its reservation without leaving an orphan tourist', async (t) => {
  const { sim, director, croc } = await fixture(t);
  sim.step();
  assert.equal(director.active.size, 1);
  croc.state = 'stunned'; croc.stunnedUntil = sim.time + 4;
  sim.step();
  assert.equal(croc.state, 'stunned');
  assert.equal(director.active.size, 0);
  assert.equal(director.tourists.size, 0);
  assert.equal(croc.targetTouristId, null);
});

for (const [variant, side] of [['tourbus', -1], ['tourbus', 1], ['ranger', 1], ['hilux', 1], ['prado', 1]]) test(`${variant} passenger exits its actual front seat and door on river side ${side}`, async (t) => {
  const { sim, director, croc, vehicle } = await fixture(t);
  Object.assign(croc, { x: 6, z: side * 9, homeZ: side * 9, riverSide: side, yaw: side < 0 ? Math.PI : 0 });
  Object.assign(vehicle, { z: side * 1.45, direction: -side, yaw: -side * Math.PI / 2 });
  sim.setVehicleVariant(vehicle, variant); sim.placeVehicle(vehicle, true);
  director.nextEventAt = Infinity;
  // The canvas is irrelevant to geometry; preserve the real model hierarchy and
  // passenger transform while supplying only its number-plate drawing surface.
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }) }) };
  let model;
  try { model = makeVehicle(undefined, variant); }
  finally { if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument; }
  model.position.set(vehicle.x, vehicle.y - vehicle.spec.rideHeight, vehicle.z);
  model.rotation.y = -vehicle.yaw; model.updateMatrixWorld(true);
  let passengerHead;
  model.userData.passenger.traverse((object) => {
    if (!passengerHead && object.geometry?.type === 'SphereGeometry') passengerHead = new Box3().setFromObject(object).getCenter(new Vector3());
  });
  assert.ok(passengerHead, 'use the actual designated passenger head geometry, including cab rake');
  assert.equal(director.beginEvent(vehicle, croc), true);
  const event = director.active.get(croc.id);
  const nose = { x: event.end.x + Math.sin(event.yaw) * 1.7, z: event.end.z - Math.cos(event.yaw) * 1.7 };
  const bus = variant === 'tourbus';
  assert.ok(Math.abs(nose.x - (vehicle.x + vehicle.direction * (bus ? 2.665 : 0.5) * vehicle.spec.scale[2])) < 0.001, 'the grab aims at the actual front passenger door');
  assert.ok(Math.abs(nose.z - (vehicle.z + side * (bus ? 1.2 : 0.98) * vehicle.spec.scale[0])) < 0.001);
  let checkedHead = false;
  for (let frame = 0; frame < 330; frame++) {
    const previous = pose(croc); sim.step(); clearSweptHull(sim, previous, croc, frame);
    if (!checkedHead && croc.state === 'touristGrab') {
      const tourist = sim.snapshot().tourists[0];
      assert.ok(tourist && vehicle.touristMissing);
      assert.ok(Math.hypot(tourist.x - passengerHead.x, tourist.y + 1.66 - passengerHead.y, tourist.z - passengerHead.z) < 0.012,
        'the NPC head starts where the disappearing visible passenger was seated');
      checkedHead = true;
    }
  }
  assert.ok(checkedHead);
  assert.equal(director.active.size, 0, 'passenger extraction must still finish its full drag and submersion');
});
