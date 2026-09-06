import test from 'node:test';
import assert from 'node:assert/strict';
import { MovementPrediction } from '../src/prediction.js';
import { stepPlayerMovement } from '../shared/movement.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';

const player = { x: -21, y: 1.2, z: 12, vx: 0, vz: 0, yaw: 0, lifeState: 'active', respawns: 0, inputSeq: 0 };
test('movement starts on the next render frame without a new server packet', () => {
  const predictor = new MovementPrediction(); predictor.receive(player, 0);
  const result = predictor.update({ forward: 1, yaw: 0 }, 1 / 60, 16);
  assert.ok(result.z < player.z); assert.equal(result.x, player.x);
});
test('prediction respects the river bank over repeated movement frames', () => {
  const predictor = new MovementPrediction(); predictor.receive(player, 0);
  for (let i = 0; i < 600; i++) predictor.update({ forward: 1, yaw: Math.PI / 2 }, 1 / 60, i * 16);
  assert.ok(predictor.position.x <= -18.35); assert.equal(predictor.position.y, 1.2);
});
test('capture and respawn replace prediction and block ordinary movement', () => {
  const predictor = new MovementPrediction(); predictor.receive(player, 0);
  predictor.receive({ ...player, x: -12, y: -.8, lifeState: 'submerged' }, 50);
  for (let i = 0; i < 60; i++) predictor.update({ forward: 1, yaw: 0 }, 1 / 60, 50 + i * 16);
  assert.equal(predictor.position.x, -12); assert.equal(predictor.position.y, -.8); assert.equal(predictor.position.z, 12);
  predictor.receive({ ...player, respawns: 1 }, 1200);
  assert.equal(predictor.position.x, player.x); assert.equal(predictor.position.lifeState, 'active');
});
test('server corrections converge smoothly without snapping minor errors', () => {
  const predictor = new MovementPrediction(); predictor.receive(player, 0);
  predictor.position.z += .8;
  predictor.record(1, { forward: 0, strafe: 0, yaw: 0 }, 0);
  predictor.receive({ ...player, inputSeq: 1 }, 0);
  predictor.update({}, 1 / 60, 16);
  const initial = predictor.position.z;
  for (let i = 1; i < 120; i++) {
    if (i % 4 === 0) predictor.receive({ ...player, inputSeq: 1 }, i * 16);
    predictor.update({}, 1 / 60, i * 16);
  }
  assert.ok(initial > player.z + .5);
  assert.ok(Math.abs(predictor.position.z - player.z) <= .11);
});
test('party movement reaches running pace within eight frames and stops within six', () => {
  let p = { ...player, z: -30 };
  for (let i = 0; i < 8; i++) p = { ...p, ...stepPlayerMovement(p, { forward: 1, yaw: 0 }, 1 / 60) };
  assert.ok(Math.hypot(p.vx, p.vz) >= 8, 'running should respond within 134 milliseconds');
  const stopFrom = p.z;
  for (let i = 0; i < 6; i++) p = { ...p, ...stepPlayerMovement(p, {}, 1 / 60) };
  assert.equal(p.vx, 0); assert.equal(p.vz, 0);
  assert.ok(Math.abs(p.z - stopFrom) < .5, 'braking should not feel like ice');
});
test('turbo prediction speeds up movement while retaining river-edge collision', () => {
  const predictor = new MovementPrediction(); predictor.receive({ ...player, speedBoost: true }, 0);
  for (let i = 0; i < 120; i++) predictor.update({ forward: 1, yaw: Math.PI / 2 }, 1 / 60, i * 16);
  assert.ok(predictor.position.x <= -18.35);
});

test('bank boulders stop sprinting and turbo players from every approach', () => {
  for (const rock of RIVER_ROCKS.filter(rock => rock.bank)) {
    for (const [dx, dz, yaw] of [[-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2], [0, -1, Math.PI], [0, 1, 0]]) {
      let p = { ...player, x: rock.x + dx * 3, z: rock.z + dz * 3, speedBoost: true };
      for (let frame = 0; frame < 90; frame++) {
        p = { ...p, ...stepPlayerMovement(p, { forward: 1, yaw }, 1 / 30) };
        const overlaps = Math.abs(p.x - rock.x) < rock.halfExtents.x + .35 - 1e-6 && Math.abs(p.z - rock.z) < rock.halfExtents.z + .35 - 1e-6;
        assert.equal(overlaps, false, `${rock.id}: approached from ${dx},${dz}`);
      }
    }
  }
});

test('the rock barrier leaves both road lanes traversable', () => {
  for (const z of [-1.45, 1.45]) {
    let p = { ...player, x: -30, z };
    for (let frame = 0; frame < 240; frame++) p = { ...p, ...stepPlayerMovement(p, { forward: 1, yaw: Math.PI / 2 }, 1 / 30) };
    assert.ok(p.x > 29); assert.equal(p.z, z);
  }
});
