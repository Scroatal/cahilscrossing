import RAPIER from '@dimforge/rapier3d-compat';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const facing = (a, b) => {
  const length = distance(a, b) || 1;
  return (Math.sin(a.yaw) * (b.x - a.x) - Math.cos(a.yaw) * (b.z - a.z)) / length;
};

/** Server-owned slapstick: no client-supplied targets, damage or rewards. */
export class Brawl {
  constructor(sim) { this.sim = sim; }
  initialize(p) {
    Object.assign(p, { pushX: 0, pushZ: 0, brawlSafeUntil: 0, meleeReadyAt: 0, shoveReadyAt: 0, snatchReadyAt: 0, combo: 0, comboUntil: 0, brawlHits: 0, fishSteals: 0, retaliateUntil: 0, brawledBy: null });
  }
  vulnerable(p) { return p.lifeState === 'active' && this.sim.time >= p.invulnerableUntil && this.sim.time >= p.brawlSafeUntil; }
  hit(attacker, victim, { force = 11, stun = 0.3, kind = 'brawl', text, drop = true } = {}) {
    const sim = this.sim;
    if (!this.vulnerable(victim) || victim.id === attacker.id) return false;
    const length = distance(attacker, victim) || 1;
    victim.pushX = (victim.x - attacker.x) / length * force;
    victim.pushZ = (victim.z - attacker.z) / length * force;
    victim.stunUntil = Math.max(victim.stunUntil, sim.time + stun);
    victim.brawlSafeUntil = sim.time + stun + 0.12;
    victim.brawledBy = attacker.id; victim.retaliateUntil = sim.time + 4;
    victim.tension = Math.min(0.95, victim.tension + 0.15);
    if (drop && victim.heldFishId) sim.releaseFish(sim.fish.get(victim.heldFishId), victim, 0.12);
    attacker.brawlHits++;
    sim.event(text || `${attacker.name} sent ${victim.name} packing!`, kind, victim.id, { actorId: attacker.id });
    return true;
  }
  melee(p, kind) {
    const sim = this.sim, shove = kind === 'shove';
    if (sim.time < p.meleeReadyAt || (shove && sim.time < p.shoveReadyAt)) return false;
    p.meleeReadyAt = sim.time + (shove ? 0.7 : 0.38);
    if (shove) p.shoveReadyAt = sim.time + 2;
    p.counterUntil = sim.time + (shove ? 0.45 : 0.28);
    const targets = [...sim.players.values()].filter(other => other.id !== p.id && this.vulnerable(other) && distance(p, other) <= (shove ? 3.5 : 2.7) && facing(p, other) > (shove ? 0.2 : 0.55)).sort((a, b) => distance(p, a) - distance(p, b));
    if (!targets.length) { p.combo = 0; return false; }
    p.combo = !shove && sim.time < p.comboUntil ? p.combo % 3 + 1 : 1;
    p.comboUntil = sim.time + 1.6;
    const finisher = p.combo === 3;
    let hits = 0;
    for (const victim of targets.slice(0, shove ? 3 : 1)) {
      const move = shove ? 'BARGE!' : finisher ? 'THREE-PIECE COMBO!' : p.heldFishId ? 'FISH SLAP!' : kind === 'punch' ? 'BIFF!' : 'WHACK!';
      if (this.hit(p, victim, { force: shove ? 18 : finisher ? 17 : p.heldFishId ? 13 : 10, stun: shove || finisher ? 0.48 : 0.24, text: `${move} ${p.name} launched ${victim.name}'s fishing plans.` })) hits++;
    }
    return hits > 0;
  }
  snatch(p) {
    const sim = this.sim;
    if (p.heldFishId || p.fishId || sim.time < p.snatchReadyAt) return false;
    const victim = [...sim.players.values()].filter(other => other.id !== p.id && other.heldFishId && this.vulnerable(other) && distance(p, other) < 2.5 && facing(p, other) > 0.45).sort((a, b) => distance(p, a) - distance(p, b))[0];
    if (!victim) return false;
    const fish = sim.fish.get(victim.heldFishId);
    if (!fish || fish.state !== 'held' || fish.ownerId !== victim.id) return false;
    p.snatchReadyAt = sim.time + 1.2;
    victim.heldFishId = null;
    sim.loseRisk(victim, 'a mate nicked the fish');
    sim.holdFish(p, fish); p.fishSteals++;
    this.hit(p, victim, { force: 5, stun: 0.2, drop: false, kind: 'snatch', text: `YOINK! ${p.name} nicked ${victim.name}'s ${fish.species}!` });
    return true;
  }
  armFish(f, thrower) {
    f.throwerId = thrower.id; f.projectileUntil = this.sim.time + 2.5;
    const velocity = f.body.linvel();
    f.body.setLinvel({ ...velocity, y: 1.2 + Math.sin(thrower.pitch) * 6 }, true);
    f.projectilePrevious = { ...f.body.translation() };
  }
  step() {
    const sim = this.sim;
    for (const f of sim.fish.values()) {
      if (f.state !== 'thrown' || !(f.projectileUntil > sim.time)) continue;
      const p = sim.players.get(f.throwerId); if (!p) { f.projectileUntil = 0; continue; }
      const pos = f.body.translation(), prev = f.projectilePrevious;
      const delta = { x: pos.x - prev.x, y: pos.y - prev.y, z: pos.z - prev.z };
      const length = Math.hypot(delta.x, delta.y, delta.z);
      const hit = length > 1e-7 ? sim.world.castShape(prev, { x: 0, y: 0, z: 0, w: 1 }, delta, new RAPIER.Ball(0.22), 0.001, 1, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, f.collider, f.body, collider => collider.parent()?.handle !== p.body.handle) : null;
      if (hit) {
        f.projectileUntil = 0;
        const victim = [...sim.players.values()].find(other => other.id !== p.id && other.body.handle === hit.collider.parent()?.handle);
        if (victim) this.hit(p, victim, { force: 15, stun: 0.48, kind: 'fishHit', text: `FISH'D! ${p.name} delivered express seafood to ${victim.name}.` });
      }
      f.projectilePrevious = { ...pos };
    }
  }
}
