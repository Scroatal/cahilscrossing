import RAPIER from '@dimforge/rapier3d-compat';
import { ESKIES } from '../shared/constants.js';
import { SHOP_ITEMS, ROD_TYPES } from '../shared/items.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const validItem = item => typeof item === 'string' && Object.hasOwn(SHOP_ITEMS, item);

export class Inventory {
  constructor(sim) { this.sim = sim; this.spears = new Map(); this.nextId = 1; }
  initializePlayer(p) { p.inventory = { spear: 0, turbo: 0, winch: 0, repellent: 0 }; p.equipped = 'rod'; p.spearReadyAt = 0; p.ownedRods=['spin'];p.rodType='spin'; }
  grant(p, item, count = 1) {
    if (!validItem(item) || !Number.isSafeInteger(count) || count < 1 || p.inventory[item] + count > SHOP_ITEMS[item].cap) return false;
    p.inventory[item] += count; return true;
  }
  action(p, data) {
    const sim = this.sim, item = data.item;
    if (p.lifeState !== 'active' || sim.time < p.stunUntil) return false;
    if(data.kind==='buyRod'||data.kind==='equipRod'){
      if(typeof item!=='string'||!Object.hasOwn(ROD_TYPES,item))return false;
      if(data.kind==='buyRod'){
        if(!ESKIES.some(e=>Math.hypot(p.x-e.x,p.z-e.z)<6))return false;
        if(p.ownedRods.includes(item)||p.beer<ROD_TYPES[item].cost)return false;
        p.beer-=ROD_TYPES[item].cost;p.ownedRods.push(item);
        sim.event(`${p.name} bought a ${ROD_TYPES[item].name}.`,'buy',p.id);
      }
      if(!p.ownedRods.includes(item))return false;
      p.rodType=item;p.equipped='rod';return true;
    }
    if (data.kind === 'equip') {
      if (item !== 'rod' && item !== 'spear') return false;
      p.equipped = item; return true;
    }
    if (data.kind === 'buy') {
      if (!validItem(item)) return false;
      if (!ESKIES.some(e => Math.hypot(p.x - e.x, p.z - e.z) < 6)) { sim.hint(p, 'The esky shop is back on the bank.'); return false; }
      const stock = SHOP_ITEMS[item];
      if (p.beer < stock.cost) { sim.hint(p, `${stock.name} costs ${stock.cost} banked VB.`); return false; }
      if (!this.grant(p, item)) { sim.hint(p, `Your ${stock.name} inventory is full.`); return false; }
      p.beer -= stock.cost; sim.event(`${p.name} bought ${stock.name} for ${stock.cost} VB.`, 'buy', p.id); return true;
    }
    if (data.kind === 'useItem') {
      if (!validItem(item) || item === 'spear' || p.inventory[item] < 1) return false;
      const activeUntil = item === 'turbo' ? p.speedUntil : item === 'winch' ? p.winchUntil : p.repellentUntil;
      if (sim.time < activeUntil) { sim.hint(p, `${SHOP_ITEMS[item].name} is already active. Save the next one.`); return false; }
      p.inventory[item]--;
      if (item === 'turbo') { p.speedUntil = Math.max(p.speedUntil, sim.time + 10); p.speedBoost = true; }
      if (item === 'winch') { p.winchUntil = Math.max(p.winchUntil, sim.time + 12); p.winchBoost = true; }
      if (item === 'repellent') { p.repellentUntil = Math.max(p.repellentUntil, sim.time + 10); p.invulnerableUntil = Math.max(p.invulnerableUntil, p.repellentUntil); }
      p.powerupUntil = Math.max(p.speedUntil, p.winchUntil, p.repellentUntil);
      sim.event(`${p.name} activated ${SHOP_ITEMS[item].name}.`, 'powerup', p.id); return true;
    }
    if (data.kind === 'throwSpear') {
      if (p.equipped !== 'spear') { sim.hint(p, 'Equip the spear first.'); return false; }
      if (p.inventory.spear < 1) { sim.hint(p, 'Out of spears. Buy more at an esky.'); return false; }
      if (sim.time < p.spearReadyAt) return false;
      const power = clamp(typeof data.power === 'number' && Number.isFinite(data.power) ? data.power : 0.6, 0.15, 1);
      p.inventory.spear--; p.spearReadyAt = sim.time + 6;
      const direction = { x: Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch) };
      const position = { x: p.x + direction.x * 0.85, y: p.y + 1.45 + direction.y * 0.85, z: p.z + direction.z * 0.85 };
      const speed = 16 + power * 16, velocity = { x: direction.x * speed, y: direction.y * speed + 2.4, z: direction.z * speed };
      const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z).setCcdEnabled(true).setLinearDamping(0.02));
      const collider = sim.world.createCollider(RAPIER.ColliderDesc.ball(0.09).setMass(0.45).setRestitution(0.02), body); body.setLinvel(velocity, true);
      const spear = { id: `spear-${this.nextId++}`, ownerId: p.id, ...position, vx: velocity.x, vy: velocity.y, vz: velocity.z, previous: { ...position }, stuck: false, expiresAt: sim.time + 12, body, collider };
      this.spears.set(spear.id, spear); return true;
    }
    return false;
  }
  hitPlayer(spear, p) {
    const sim = this.sim;
    if (p.lifeState !== 'active' || sim.time < p.invulnerableUntil) return;
    p.stunUntil = Math.max(p.stunUntil, sim.time + 0.75); p.invulnerableUntil = Math.max(p.invulnerableUntil, sim.time + 1.25); p.vx = 0; p.vz = 0;
    sim.loseRisk(p, 'a mate speared your fishing plans');
    if (p.heldFishId) { const f = sim.fish.get(p.heldFishId); if (f) sim.releaseFish(f, p, 0.12); }
    if (p.fishId) { const f = sim.fish.get(p.fishId); if (f) { f.state = 'thrown'; f.ownerId = null; f.expiresAt = sim.time + 18; f.body.setGravityScale(1, true); } p.fishId = null; p.tension = 0; }
    const owner = sim.players.get(spear.ownerId); sim.event(`${owner?.name || 'A mate'} pinned ${p.name}'s plans to the wall. Catch dropped!`, 'spearHit', p.id);
  }
  remove(id) { const s = this.spears.get(id); if (!s) return; this.sim.world.removeRigidBody(s.body); this.spears.delete(id); }
  step() {
    const sim = this.sim;
    for (const s of [...this.spears.values()]) {
      if (sim.time > s.expiresAt || !sim.players.has(s.ownerId)) { this.remove(s.id); continue; }
      if (s.stuck) continue;
      const position = s.body.translation(), delta = { x: position.x - s.previous.x, y: position.y - s.previous.y, z: position.z - s.previous.z }, length = Math.hypot(delta.x, delta.y, delta.z);
      const ownerBody = sim.players.get(s.ownerId)?.body;
      const hit = length > 1e-7 ? sim.world.castShape(s.previous, { x: 0, y: 0, z: 0, w: 1 }, delta, new RAPIER.Ball(0.09), 0.001, 1, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, s.collider, s.body, collider => collider.parent()?.handle !== ownerBody?.handle) : null;
      if (hit) {
        const fraction = clamp(hit.time_of_impact, 0, 1);
        Object.assign(s, { x: s.previous.x + delta.x * fraction, y: s.previous.y + delta.y * fraction, z: s.previous.z + delta.z * fraction, stuck: true, expiresAt: sim.time + 8 });
        const bodyHandle = hit.collider.parent()?.handle, victim = [...sim.players.values()].find(p => p.id !== s.ownerId && p.body.handle === bodyHandle);
        if (victim) this.hitPlayer(s, victim);
        s.body.setEnabled(false);
      } else {
        const velocity = s.body.linvel(); Object.assign(s, { x: position.x, y: position.y, z: position.z, vx: velocity.x, vy: velocity.y, vz: velocity.z });
        if (s.y < -6 || Math.abs(s.x) > 110 || Math.abs(s.z) > 130) { this.remove(s.id); continue; }
      }
      s.previous = { x: s.x, y: s.y, z: s.z };
    }
  }
  snapshot() { return { spears: [...this.spears.values()].map(s => ({ id: s.id, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, ownerId: s.ownerId, stuck: s.stuck })) }; }
  removePlayer(id) { for (const s of [...this.spears.values()]) if (s.ownerId === id) this.remove(s.id); }
  dispose() { for (const s of [...this.spears.values()]) this.remove(s.id); }
}
