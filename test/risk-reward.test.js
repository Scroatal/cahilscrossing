import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';
import { SPECIES, ESKIES } from '../shared/constants.js';
import { isAtFishingEdge } from '../shared/movement.js';

async function river(t) {
  const sim = await createSimulation({ random: () => 0.4 });
  t.after(() => sim.dispose());
  for (const croc of sim.crocs) { croc.state = 'stunned'; croc.stunnedUntil = Infinity; croc.nextAmbushAt = Infinity; }
  return sim;
}

function advance(sim, frames, player, reel = false) {
  for (let frame = 0; frame < frames; frame++) {
    if (player) sim.input(player.id, { yaw: player.yaw, reeling: reel });
    sim.step(1 / 30);
  }
}

async function land(sim, player) {
  assert.equal(sim.action(player.id, { kind: 'cast', power: 0.35 }), true);
  const fish = sim.fish.get(player.fishId);
  assert.equal(fish.state, 'casting');
  let reel = true, hooked = false;
  for (let frame = 0; frame < 1800 && player.fishId && !player.heldFishId; frame++) {
    hooked ||= fish.state === 'hooked';
    if (player.tension > 0.72) reel = false;
    if (player.tension < 0.24) reel = true;
    sim.input(player.id, { yaw: player.x < 0 ? Math.PI / 2 : -Math.PI / 2, forward: isAtFishingEdge(player) ? 0 : 1, reeling: fish.state === 'hooked' && reel });
    sim.step(1 / 30);
  }
  assert.ok(hooked, 'fixture must hook and physically reel a fish');
  assert.equal(player.heldFishId, fish.id, `fish must land; state=${fish.state}, tension=${player.tension}`);
  return fish;
}

function bank(sim, player) {
  const esky = [...ESKIES].sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
  for (let frame = 0; frame < 180 && Math.hypot(esky.x - player.x, esky.z - player.z) >= 5.5; frame++) {
    sim.input(player.id, { yaw: Math.atan2(esky.x - player.x, -(esky.z - player.z)), forward: 1 }); sim.step();
  }
  assert.equal(sim.action(player.id, { kind: 'interact' }), true);
}

async function riskOne(sim, player) {
  const fish = await land(sim, player);
  const value = fish.value, before = player.atRisk;
  assert.equal(sim.action(player.id, { kind: 'riskCatch' }), true);
  assert.equal(player.atRisk, before + value);
  assert.equal(player.heldFishId, null);
  assert.equal(sim.fish.has(fish.id), false);
  return value;
}

function resetRisk(player) {
  assert.equal(player.atRisk, 0);
  assert.equal(player.riskStreak, 0);
  assert.equal(player.nextCatchMultiplier, 1);
}

test('real fishing streak raises fresh-catch values to a capped 3x and banks the entire pot once', async (t) => {
  const sim = await river(t), player = sim.addPlayer('angler', 'Angler');
  player.beer = 17;
  let expectedPot = 0;
  for (const [index, multiplier] of [1, 1.5, 2, 2.5, 3].entries()) {
    const fish = await land(sim, player);
    const base = SPECIES.find((species) => species.name === fish.species).value;
    assert.equal(fish.value, Math.round(base * multiplier));
    const value = fish.value;
    assert.equal(sim.action(player.id, { kind: 'riskCatch' }), true);
    expectedPot += value;
    assert.equal(player.atRisk, expectedPot);
    assert.equal(player.riskStreak, index + 1);
    assert.equal(player.nextCatchMultiplier, Math.min(3, 1 + (index + 1) * 0.5));
    assert.equal(player.beer, 17, 'risked fish remain unbanked');
    const snapshot = sim.snapshot().players.find((entry) => entry.id === player.id);
    assert.equal(snapshot.atRisk, expectedPot);
    assert.equal(snapshot.riskStreak, player.riskStreak);
    assert.equal(snapshot.nextCatchMultiplier, player.nextCatchMultiplier);
  }
  const last = await land(sim, player);
  assert.equal(last.value, SPECIES.find((species) => species.name === last.species).value * 3);
  const total = 17 + expectedPot + last.value;
  bank(sim, player);
  assert.equal(player.beer, total);
  resetRisk(player);
  assert.equal(player.heldFishId, null);
  advance(sim, 30, player);
  sim.action(player.id, { kind: 'interact' });
  assert.equal(player.beer, total, 'repeated banking must not award the catch again');
});

test('pot-only banking and replayed or forged risk actions cannot create beer', async (t) => {
  const sim = await river(t), player = sim.addPlayer('honest', 'Honest');
  assert.equal(sim.action(player.id, { kind: 'riskCatch', atRisk: 9999, value: 9999 }), false);
  advance(sim, 30, player);
  const fish = await land(sim, player);
  const value = fish.value;
  assert.equal(sim.action(player.id, { kind: 'riskCatch', value: 99999, multiplier: Infinity, atRisk: 99999, beer: 99999 }), true);
  for (let frame = 0; frame < 90; frame++) {
    sim.input(player.id, { yaw: player.yaw, atRisk: 1e200, riskStreak: 9999, nextCatchMultiplier: 9999, beer: 9999 });
    sim.action(player.id, { kind: 'riskCatch', fishId: fish.id, power: Infinity });
    sim.step();
  }
  assert.equal(player.atRisk, value);
  assert.equal(player.riskStreak, 1);
  assert.equal(player.nextCatchMultiplier, 1.5);
  assert.equal(player.beer, 0);
  bank(sim, player);
  assert.equal(player.beer, value);
  resetRisk(player);
});

for (const failure of ['cut', 'snap', 'capture', 'croc theft']) {
  test(`${failure} forfeits the unbanked pot and multiplier while preserving banked beer`, async (t) => {
    const sim = await river(t), player = sim.addPlayer('risk', 'Risk Taker');
    player.beer = 17;
    await riskOne(sim, player);
    assert.equal(sim.action(player.id, { kind: 'cast', power: 1 }), true);
    const fish = sim.fish.get(player.fishId);
    if (failure === 'cut') {
      assert.equal(sim.action(player.id, { kind: 'cut' }), true);
    } else if (failure === 'snap') {
      for (let frame = 0; frame < 600 && player.fishId; frame++) advance(sim, 1, player, true);
      assert.ok(sim.events.some((event) => event.kind === 'snap'));
    } else if (failure === 'capture') {
      const croc = sim.crocs.find((entry) => entry.z > 8);
      Object.assign(croc, { x: player.x + 5.8, z: player.z, yaw: -Math.PI / 2, state: 'patrol', cooldownUntil: 0 });
      Object.assign(player, { invulnerableUntil: 0, attackCooldownUntil: 0, introductionDone: true });
      sim.beginAttack(croc, player, 'Risk capture fixture.');
      for (let frame = 0; frame < 120 && player.lifeState === 'active'; frame++) advance(sim, 1, player);
      assert.equal(player.lifeState, 'grabbed');
    } else {
      for (let frame = 0; frame < 180 && fish.state !== 'hooked'; frame++) advance(sim, 1, player);
      assert.equal(fish.state, 'hooked');
      const croc = sim.crocs.find((entry) => entry.z > 8);
      Object.assign(croc, { x: fish.x - 4, z: fish.z, yaw: Math.PI / 2, state: 'patrol', cooldownUntil: 0 });
      for (let frame = 0; frame < 600 && sim.fish.has(fish.id); frame++) advance(sim, 1, player);
      assert.equal(sim.fish.has(fish.id), false, 'a croc at the fish must be able to take it using its real snout');
      assert.ok(sim.events.some((event) => event.kind === 'stolen'));
    }
    resetRisk(player);
    assert.equal(player.beer, 17);
  });
}

test('throwing, stealing and returning a boosted fish never reapplies either player multiplier', async (t) => {
  const sim = await river(t), one = sim.addPlayer('one', 'One'), two = sim.addPlayer('two', 'Two');
  one.z = 25; two.z = 25;
  await riskOne(sim, one);
  await riskOne(sim, two);
  await riskOne(sim, two);
  const fish = await land(sim, one);
  const originalValue = fish.value, originalPot = one.atRisk + two.atRisk;
  assert.equal(originalValue, 9);
  two.x = one.x; two.z = one.z + 0.7;
  let holder = one, catcher = two;
  for (let exchange = 0; exchange < 4; exchange++) {
    assert.equal(sim.action(holder.id, { kind: 'throwFish', power: 0 }), true);
    advance(sim, 2);
    assert.equal(sim.action(catcher.id, { kind: 'interact' }), true,
      `exchange=${exchange}, fish=(${fish.x},${fish.z}) ${fish.state}, catcher=(${catcher.x},${catcher.z}), esky cooldown=${catcher.cooldowns.interact}`);
    assert.equal(catcher.heldFishId, fish.id);
    assert.equal(fish.value, originalValue, 'pickup must preserve the already-priced catch');
    assert.equal(one.atRisk + two.atRisk, originalPot);
    [holder, catcher] = [catcher, holder];
    advance(sim, 25);
  }
  assert.equal(sim.action(holder.id, { kind: 'riskCatch' }), true);
  assert.equal(one.atRisk + two.atRisk, originalPot + originalValue);
  assert.equal(sim.fish.has(fish.id), false);
});

test('maximum-risk croc pressure remains bounded and respects introduction and encounter cooldowns', async (t) => {
  const sim = await river(t), player = sim.addPlayer('risk', 'Risk Taker');
  for (let count = 0; count < 4; count++) await riskOne(sim, player);
  const newcomer = sim.addPlayer('new', 'New Mate');
  Object.assign(newcomer, { x: player.x + 0.5, z: player.z + 1, invulnerableUntil: 0 });
  const croc = sim.crocs.find((entry) => entry.z > 8);
  Object.assign(croc, { x: 0, z: player.z, yaw: -Math.PI / 2, state: 'patrol', cooldownUntil: sim.time + 2, huntPlayerId: player.id, huntUntil: sim.time + 20, nextAmbushAt: sim.time - 1 });
  player.invulnerableUntil = sim.time + 1;
  player.attackCooldownUntil = sim.time + 4;
  for (let frame = 0; frame < 105; frame++) {
    sim.step();
    assert.notEqual(croc.state, 'windup', 'risk must not bypass encounter cooldown');
    assert.equal(newcomer.lifeState, 'active');
  }
  croc.huntPlayerId = player.id;
  croc.huntUntil = sim.time + 20;
  croc.nextAmbushAt = Infinity;
  let chased = false;
  for (let frame = 0; frame < 240 && croc.state !== 'windup'; frame++) {
    const before = { x: croc.x, z: croc.z };
    sim.step();
    if (croc.state === 'chase') {
      chased = true;
      assert.ok(Math.hypot(croc.x - before.x, croc.z - before.z) <= 3.21 / 30,
        'maximum-risk ambush chase speed stays bounded at 3.2 m/s');
    }
  }
  assert.ok(chased);
  assert.equal(croc.state, 'windup');
  assert.equal(croc.targetPlayerId, player.id);
  assert.ok(!sim.events.some((event) => event.kind === 'warning' && event.playerId === newcomer.id));
});
