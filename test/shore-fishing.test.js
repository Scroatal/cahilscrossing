import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';
import { isAtFishingEdge, stepPlayerMovement } from '../shared/movement.js';

test('hooked fish cannot land inland or in the middle of the crossing, but land at either bank and crossing edge', async t => {
  for (const [inland, edge] of [
    [{ x: -21, z: 12 }, { x: -18.5, z: 12 }],
    [{ x: 21, z: -12 }, { x: 18.5, z: -12 }],
    [{ x: 0, z: 0 }, { x: 0, z: 2.5 }],
    [{ x: 0, z: 0 }, { x: 0, z: -2.5 }],
  ]) {
    const sim = await createSimulation({ random: () => 0.4 }); t.after(() => sim.dispose());
    const p = sim.addPlayer('edge-test'); Object.assign(p, inland);
    const f = sim.spawnFish({ ...edge, y: 1.5, species: 'Barramundi', value: 6, size: 1, strength: 0, phase: 0, lineLength: 2, state: 'hooked', ownerId: p.id });
    p.fishId = f.id;
    sim.updateFish(1 / 30);
    assert.equal(p.heldFishId, null, 'nearby fish cannot bypass the shoreline requirement');
    assert.equal(f.state, 'hooked');
    assert.ok(sim.events.some(event => event.kind === 'hint' && event.text.includes('water’s edge')));
    Object.assign(p, edge);
    sim.updateFish(1 / 30);
    assert.equal(p.heldFishId, f.id); assert.equal(p.catches, 1);
  }
});

test('the landing strip is narrow and stays on walkable ground', () => {
  assert.equal(isAtFishingEdge({ x: -18.35, z: 20 }), true);
  assert.equal(isAtFishingEdge({ x: 18.6, z: -20 }), true);
  assert.equal(isAtFishingEdge({ x: 18.8, z: -20 }), false);
  assert.equal(isAtFishingEdge({ x: 0, z: 2.4 }), true);
  assert.equal(isAtFishingEdge({ x: 0, z: 2.2 }), false);
  assert.equal(isAtFishingEdge({ x: 17, z: 20 }), false, 'river water is not walkable landing ground');
});

test('NPC walking, carrying and boosted movement are twenty percent slower while human speed stays unchanged', () => {
  for (const [heldFishId, speedBoost, humanSpeed] of [[null, false, 8.8], ['fish', false, 7.8], [null, true, 8.8 * 1.35]]) {
    const run = isBot => {
      let state = { x: -28, z: 40, vx: 0, vz: 0, heldFishId, speedBoost, isBot, lifeState: 'active' };
      for (let i = 0; i < 15; i++) state = { ...state, ...stepPlayerMovement(state, { forward: 1, yaw: 0 }, 1 / 30) };
      return Math.hypot(state.vx, state.vz);
    };
    assert.ok(Math.abs(run(false) - humanSpeed) < 1e-8);
    assert.ok(Math.abs(run(true) - humanSpeed * 0.8) < 1e-8);
  }
});

test('NPCs land real fish at the edge and naturally get captured during normal fishing', async t => {
  let seed = 11;
  const sim = await createSimulation({ npcCount: 6, random: () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) });
  t.after(() => sim.dispose());
  const originalHold = sim.holdFish.bind(sim); let landings = 0, captured = false;
  sim.holdFish = (p, fish) => {
    if (fish.state === 'hooked') { assert.equal(isAtFishingEdge(p), true); landings++; }
    return originalHold(p, fish);
  };
  for (let frame = 0; frame < 5400; frame++) {
    sim.step();
    captured ||= [...sim.players.values()].some(p => p.lifeState === 'grabbed');
  }
  assert.ok(landings > 6, 'competitors still complete real catches');
  assert.equal(captured, true, 'ordinary croc encounters can catch the fishing NPCs');
  assert.ok([...sim.players.values()].some(p => p.respawns > 0), 'captured NPCs return through the normal respawn');
});
