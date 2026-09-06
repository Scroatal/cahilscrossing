import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../server/simulation.js';

async function river(t) {
  const sim = await createSimulation({ random: () => 0.4 }); t.after(() => sim.dispose());
  for (const c of sim.crocs) { c.state = 'stunned'; c.stunnedUntil = Infinity; }
  return sim;
}

test('esky shop spends only banked beer, enforces stock capacity and rejects remote or forged purchases', async t => {
  const sim = await river(t), p = sim.addPlayer('shopper', 'Shopper'); p.beer = 20; p.atRisk = 100;
  for (let i = 0; i < 3; i++) assert.equal(sim.action(p.id, { kind: 'buy', item: 'spear', cost: 0, count: 100 }), true);
  assert.equal(p.inventory.spear, 3); assert.equal(p.beer, 8); assert.equal(p.atRisk, 100);
  assert.equal(sim.action(p.id, { kind: 'buy', item: 'spear' }), false); assert.equal(p.beer, 8);
  assert.equal(sim.action(p.id, { kind: 'buy', item: 'constructor' }), false);
  p.x = 0; p.z = 0; assert.equal(sim.action(p.id, { kind: 'buy', item: 'winch' }), false);
  p.x = -21; p.z = 12; p.beer = 0; assert.equal(sim.action(p.id, { kind: 'buy', item: 'turbo' }), false); assert.equal(p.atRisk, 100);
});

test('stored powerups require activation, consume one item and expire on the server clock', async t => {
  const sim = await river(t), p = sim.addPlayer('boosted', 'Boosted'); sim.time = 10;
  assert.equal(sim.inventory.grant(p, 'turbo', 2), true); assert.equal(p.speedUntil, 0); assert.equal(p.speedBoost, false);
  assert.equal(sim.inventory.grant(p, 'turbo'), false); assert.equal(sim.action(p.id, { kind: 'useItem', item: 'turbo' }), true);
  assert.equal(p.inventory.turbo, 1); assert.equal(p.speedUntil, 20);
  assert.equal(sim.action(p.id, { kind: 'useItem', item: 'turbo' }), false); assert.equal(p.inventory.turbo, 1); assert.equal(p.speedUntil, 20, 'active boost cannot waste another stored item');
  for (let i = 0; i < 12; i++) { sim.input(p.id, { yaw: Math.PI / 2, strafe: 1 }); sim.step(); }
  assert.ok(Math.hypot(p.vx, p.vz) > 11.7 && Math.hypot(p.vx, p.vz) <= 11.88 + 1e-6);
  sim.time = 20.1; sim.step(); assert.equal(p.speedBoost, false);
  sim.inventory.grant(p, 'winch'); sim.action(p.id, { kind: 'useItem', item: 'winch' }); assert.ok(p.winchUntil >= sim.time + 11.99); assert.equal(p.inventory.winch, 0);
  sim.inventory.grant(p, 'repellent'); sim.action(p.id, { kind: 'useItem', item: 'repellent' }); assert.ok(p.invulnerableUntil >= sim.time + 9.99); assert.equal(p.inventory.repellent, 0);
  p.lifeState = 'grabbed'; assert.equal(sim.action(p.id, { kind: 'useItem', item: 'turbo' }), false); assert.equal(p.inventory.turbo, 1);
});

test('a physical spear hits a mate once, drops their held fish and risk pot, and cleans up on owner disconnect', async t => {
  const sim = await river(t), thrower = sim.addPlayer('thrower', 'Thrower'), victim = sim.addPlayer('victim', 'Victim'); sim.time = 10;
  Object.assign(victim, { x: -21, z: 20, invulnerableUntil: 0, atRisk: 9, riskStreak: 2, nextCatchMultiplier: 2 });
  const f = sim.spawnFish({ x: victim.x, y: 2.5, z: victim.z, species: 'Barramundi', value: 6, strength: 1.2, size: 1.25, state: 'thrown', ownerId: null });
  sim.holdFish(victim, f); victim.invulnerableUntil = 0; sim.step();
  sim.inventory.grant(thrower, 'spear', 2);
  assert.equal(sim.action(thrower.id, { kind: 'throwSpear' }), false, 'rod equipped prevents spear throw');
  sim.action(thrower.id, { kind: 'equip', item: 'spear' }); sim.input(thrower.id, { yaw: Math.PI, pitch: -0.03 });
  assert.equal(sim.action(thrower.id, { kind: 'throwSpear', power: 1 }), true); assert.equal(thrower.inventory.spear, 1);
  assert.equal(sim.action(thrower.id, { kind: 'throwSpear', power: 1 }), false, 'cooldown prevents a second projectile');
  let hit = false;
  for (let i = 0; i < 60; i++) { sim.step(); if (sim.events.some(e => e.kind === 'spearHit')) { hit = true; break; } }
  assert.equal(hit, true); assert.equal(victim.heldFishId, null); assert.equal(victim.atRisk, 0); assert.equal(victim.riskStreak, 0); assert.equal(victim.health, 100); assert.ok(victim.stunUntil > sim.time);
  for (let i = 0; i < 30; i++) sim.step(); assert.equal(sim.events.filter(e => e.kind === 'spearHit').length, 1);
  assert.equal(sim.snapshot().spears.length, 1); assert.equal(sim.snapshot().spears[0].stuck, true);
  sim.removePlayer(thrower.id); assert.equal(sim.snapshot().spears.length, 0);
});

test('fast downward spear shape sweep stops above the solid bank instead of tunnelling underground', async t => {
  const sim = await river(t), p = sim.addPlayer('thrower', 'Thrower');
  sim.inventory.grant(p, 'spear'); sim.action(p.id, { kind: 'equip', item: 'spear' }); sim.input(p.id, { yaw: Math.PI / 2, pitch: -0.7 });
  sim.action(p.id, { kind: 'throwSpear', power: 1 });
  for (let i = 0; i < 12 && !sim.snapshot().spears[0]?.stuck; i++) sim.step(0.05);
  const s = sim.snapshot().spears[0]; assert.ok(s?.stuck); assert.ok(s.x < -18, 'spear hits the near bank before reaching water'); assert.ok(s.y >= 1.2, `tip stayed above solid ground: y=${s.y}`);
});
