import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD, ESKIES, SPECIES, ROUND_SECONDS, DEFAULT_MAX_PLAYERS, CROC_SHAPE, waterHeight } from '../shared/constants.js';
import { stepPlayerMovement, terrainHeight, isAtFishingEdge } from '../shared/movement.js';
import { Inventory } from './inventory.js';
import { RiverEvents } from './river-events.js';
import { Competition } from './competition.js';
import { Brawl } from './brawl.js';
import { TRAFFIC_VEHICLES, getVehicleSpec } from '../shared/vehicles.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';
import { SCENERY_SOLIDS } from '../shared/scenery-solids.js';

let ready;
export async function initializePhysics() { ready ??= RAPIER.init(); await ready; }
export async function createSimulation(options = {}) { await initializePhysics(); return new Simulation(options); }

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v, fallback = 0) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const direction = (yaw) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
const normalize = (x, z) => { const n = Math.hypot(x, z) || 1; return { x: x / n, z: z / n }; };
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const angleDifference = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export function crocHullBounds(c) {
  const sx = Math.abs(Math.sin(c.yaw)), cz = Math.abs(Math.cos(c.yaw));
  const x = sx * CROC_SHAPE.halfLength + cz * CROC_SHAPE.halfWidth, z = cz * CROC_SHAPE.halfLength + sx * CROC_SHAPE.halfWidth;
  return { minX: c.x - x, maxX: c.x + x, minZ: c.z - z, maxZ: c.z + z, minY: c.y - CROC_SHAPE.halfHeight, maxY: c.y + CROC_SHAPE.halfHeight, extentX: x, extentZ: z };
}

export class Simulation {
  constructor({ room = 'crossing', maxPlayers = DEFAULT_MAX_PLAYERS, random = Math.random, npcCount = 0 } = {}) {
    this.room = room; this.maxPlayers = maxPlayers; this.random = random;
    this.time = 0; this.players = new Map(); this.fish = new Map(); this.events = []; this.nextId = 1;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 30;
    for (const side of [-1, 1]) {
      this.ground(side * 29, 0.2, -61.5, 11, 1, 58.5); this.ground(side * 29, 0.2, 61.5, 11, 1, 58.5);
      this.ground(side * 30, 0.2, 0, 10, 1, 3);
      const vertices = [];
      for (const x of [16, 20]) for (const y of [-1, terrainHeight(x, 0)]) for (const z of [-3, 3]) vertices.push(side * x, y, z);
      this.world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(vertices)).setFriction(0.75));
    }
    this.ground(0, -0.3, 0, 16, 0.8, 3); this.ground(0, -4.5, 0, 18, 0.5, 120);
    for (const e of ESKIES) this.ground(e.x, e.y + 0.35, e.z, 0.85, 0.35, 0.6);
    for(const b of SCENERY_SOLIDS)this.world.createCollider(RAPIER.ColliderDesc.cuboid(b.halfX,b.halfY,b.halfZ).setTranslation(b.x,b.y,b.z).setRotation({x:0,y:Math.sin(b.yaw/2),z:0,w:Math.cos(b.yaw/2)}).setFriction(.8));
    for (const rock of RIVER_ROCKS) {
      this.world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(rock.vertices))
        .setTranslation(rock.x, rock.y, rock.z).setFriction(0.95).setRestitution(0.04));
    }
    this.crocs = Array.from({ length: 7 }, (_, i) => {
      const homeZ = [-32, -22, -12, 9, 18, 28, 38][i];
      const c = { id: `c${i}`, x: (i % 2 ? 1 : -1) * (7 + this.random() * 7), y: this.waterLevel() - 0.34, z: homeZ, yaw: 0, state: 'patrol', targetPlayerId: null, attackAt: 0, cooldownUntil: 8 + i * 1.5, homeZ, riverSide: Math.sign(homeZ), phaseUntil: 0, nextAmbushAt: 30 + i * 12 + this.random() * 15 };
      c.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(CROC_SHAPE.halfWidth, CROC_SHAPE.halfHeight, CROC_SHAPE.halfLength).setFriction(0.2), c.body);
      return c;
    });
    this.nextVehicleIndex = 3;
    this.vehicles = [{ id: 'ute1', variant: 'ranger', x: -58, z: -1.45 }, { id: 'ute2', variant: 'tourbus', x: 56, z: 1.45 }, { id: 'ute3', variant: 'hilux', x: -94, z: -1.45 }, { id: 'ute4', variant: 'dmax', x: 94, z: 1.45 }].map(v => {
      v.direction = v.z < 0 ? 1 : -1; v.yaw = v.direction * Math.PI / 2;
      v.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      this.setVehicleVariant(v, v.variant); this.placeVehicle(v, true); return v;
    });
    this.inventory = new Inventory(this);
    this.riverEvents = new RiverEvents(this);
    this.brawl = new Brawl(this);
    this.competition = new Competition(this, npcCount);
    this.event('Incoming tide. Outgoing common sense.', 'info');
  }

  ground(x, y, z, sx, sy, sz) { this.world.createCollider(RAPIER.ColliderDesc.cuboid(sx, sy, sz).setTranslation(x, y, z).setFriction(0.75)); }
  waterLevel() { return waterHeight(0.2 + 0.65 * (this.time % ROUND_SECONDS) / ROUND_SECONDS); }
  event(text, kind = 'info', playerId, details = {}) { this.events.push({ id: `${this.room}-${this.nextId++}`, text, kind, ...(playerId ? { playerId } : {}), ...details, time: this.time }); this.events = this.events.slice(-16); }
  humanCount() { let count = 0; for (const p of this.players.values()) if (!p.isBot) count++; return count; }
  setNpcCount(count) {
    count = Number.isFinite(count) ? Math.max(0, Math.min(16, Math.floor(count))) : 0;
    if (this.competition.brains.size === count) return;
    for (const p of [...this.players.values()]) if (p.isBot) {
      if (p.heldFishId) this.removeFish(p.heldFishId);
      this.removePlayer(p.id);
    }
    this.competition.dispose();
    this.competition = new Competition(this, count);
    this.event(count ? 'The locals are back. Hide your catch!' : 'The locals have clocked off. Just you and your mates.', 'info');
  }
  addPlayer(id, name = 'Fisho', { isBot = false, spawnX, spawnZ } = {}) {
    if ((!isBot && this.humanCount() >= this.maxPlayers) || this.players.has(id)) return null;
    const index = this.humanCount(), east = index % 2 === 1;
    const p = { id, name: String(name).replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 20) || 'Fisho', x: east ? 21 : -21, y: 1.2, z: (east ? -12 : 12) + Math.floor(index / 2) * 3.5, yaw: east ? -Math.PI / 2 : Math.PI / 2, pitch: -0.05, beer: 0, health: 100, fishId: null, heldFishId: null, tension: 0, bait: 5, stunUntil: 0, invulnerableUntil: this.time + 8, counterUntil: 0, attackCooldownUntil: 0, firstCastAt: null, introductionDone: false, reeling: false, casts: 0, catches: 0, input: { forward: 0, strafe: 0, reeling: false }, cooldowns: {}, joinedAt: this.time, inputAt: this.time, baitAt: this.time + 12, lastHintAt: -10 };
    p.isBot = isBot === true;
    if (Number.isFinite(spawnX)) p.x = clamp(spawnX, -36, 36); if (Number.isFinite(spawnZ)) p.z = clamp(spawnZ, -48, 48);
    p.y = terrainHeight(p.x, p.z); if (p.isBot) p.yaw = p.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    Object.assign(p, { vx: 0, vz: 0, inputSeq: 0, lifeState: 'active', grabbedBy: null, phaseUntil: 0, respawns: 0, spawnX: p.x, spawnZ: p.z, atRisk: 0, riskStreak: 0, nextCatchMultiplier: 1, speedUntil: 0, winchUntil: 0, repellentUntil: 0, speedBoost: false, winchBoost: false, powerupUntil: 0, castCharge: 0, lastCastAt: -100, activity: 'fishing', emote: '' });
    this.inventory.initializePlayer(p);
    this.brawl.initialize(p);
    p.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y + 0.85, p.z));
    this.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.35).setFriction(0), p.body);
    this.players.set(id, p); this.event(`${p.name} has arrived. Hide your barra.`, 'join', id); return p;
  }
  removePlayer(id) {
    const p = this.players.get(id); if (!p) return;
    this.competition?.removePlayer(id);
    this.inventory.removePlayer(id);
    if (p.fishId) this.removeFish(p.fishId);
    if (p.heldFishId) { const f = this.fish.get(p.heldFishId); if (f) this.releaseFish(f, p, 0.15); }
    this.world.removeRigidBody(p.body); this.players.delete(id);
    for (const c of this.crocs) if (c.targetPlayerId === id || c.grabbedPlayerId === id) { c.targetPlayerId = null; c.grabbedPlayerId = null; c.state = 'retreat'; c.cooldownUntil = this.time + 5; }
    this.event(`${p.name} went for a servo pie.`, 'leave');
  }
  input(id, data) {
    const p = this.players.get(id); if (!p || !data || typeof data !== 'object') return;
    if (Number.isSafeInteger(data.seq) && data.seq >= 0) { if (data.seq < p.inputSeq) return; p.inputSeq = data.seq; }
    if (p.lifeState !== 'active') { p.castCharge = 0; p.input = { forward: 0, strafe: 0, reeling: false }; return; }
    p.castCharge = clamp(finite(data.castCharge), 0, 1);
    p.input = { forward: clamp(finite(data.forward), -1, 1), strafe: clamp(finite(data.strafe), -1, 1), reeling: data.reeling === true };
    p.yaw = finite(data.yaw, p.yaw) % (Math.PI * 2); p.pitch = clamp(finite(data.pitch, p.pitch), -1.2, 1.2); p.inputAt = this.time;
  }
  hint(p, text) { if (this.time - p.lastHintAt > 2) { this.event(text, 'hint', p.id); p.lastHintAt = this.time; } }
  resetRisk(p) { p.atRisk = 0; p.riskStreak = 0; p.nextCatchMultiplier = 1; }
  loseRisk(p, reason) {
    const lost = p.atRisk; const active = p.riskStreak > 0 || lost > 0; this.resetRisk(p);
    if (active) this.event(`${p.name} lost ${lost} unbanked VB: ${reason}. Should've gone to the esky.`, 'riskLost', p.id);
  }
  riskTier(p) { return Math.min(4, p?.riskStreak || 0); }
  introductionProtected(p) { return !p.introductionDone && (p.firstCastAt === null || this.time - p.firstCastAt < 15); }
  canAttackPlayer(p, bypassIntroduction = false) {
    return p.lifeState === 'active' && this.time > p.invulnerableUntil && this.time >= p.attackCooldownUntil && (bypassIntroduction || !this.introductionProtected(p)) && !this.crocs.some(c => c.targetPlayerId === p.id && ['windup', 'lunge', 'grab', 'drag', 'submerge'].includes(c.state));
  }
  beginAttack(c, p, text) {
    c.state = 'windup'; c.targetPlayerId = p.id; c.attackAt = this.time + 0.65; c.revealAt = this.time; c.attackTarget = { x: p.x, z: p.z };
    // Reserve this player's encounter immediately so later crocs in this same tick cannot pile on.
    p.attackCooldownUntil = c.attackAt + 0.64 + 6;
    this.event(text, 'warning', p.id);
  }
  action(id, data) {
    const p = this.players.get(id); if (!p || !data || this.time < p.stunUntil || p.lifeState !== 'active') return false;
    if (['buy', 'equip', 'useItem', 'throwSpear','buyRod','equipRod'].includes(data.kind)) return this.inventory.action(p, data);
    const kind = data.kind; if (!['cast', 'chum', 'slap', 'punch', 'shove', 'throwFish', 'interact', 'cut', 'riskCatch'].includes(kind)) return false;
    if ((p.cooldowns[kind] ?? -1) > this.time) return false;
    p.cooldowns[kind] = this.time + ({ cast: 0.7, chum: 1.8, slap: 0.38, punch: 0.38, shove: 2, throwFish: 0.7, interact: 0.35, cut: 0.4, riskCatch: 0.35 }[kind]);
    const power = clamp(finite(data.power, 0.6), 0, 1);
    if (kind === 'cast') {
      if (p.equipped !== 'rod') { this.hint(p, 'Equip your rod to cast a line.'); return false; }
      if (p.heldFishId) { this.hint(p, 'E at an esky trades your fish. G throws it to a mate.'); return false; }
      if (p.fishId) { this.hint(p, 'Already fishing, mate. Reel it or X to cut loose.'); return false; }
      return this.cast(p, power);
    }
    if (kind === 'cut') { if (p.fishId) { this.loseRisk(p, 'line cut'); const f = this.fish.get(p.fishId); if (f) { f.state = 'thrown'; f.ownerId = null; f.expiresAt = this.time + 18; } p.fishId = null; p.tension = 0; } return true; }
    if (kind === 'riskCatch') {
      const f = this.fish.get(p.heldFishId);
      if (!f) { this.hint(p, 'Land a fish before risking it. Your existing pot stays on the line.'); return false; }
      p.atRisk += f.value; p.riskStreak++; p.nextCatchMultiplier = Math.min(3, 1 + 0.5 * p.riskStreak);
      this.removeFish(f.id); this.event(`${p.name} risks ${p.atRisk} VB! Next fresh catch pays ${p.nextCatchMultiplier}x.`, 'risk', p.id); return true;
    }
    if (kind === 'chum') {
      if (p.bait < 1) { this.hint(p, 'No scraps left. They refill over time.'); return false; }
      p.bait--; const d = direction(p.yaw), f = this.spawnFish({ x: p.x, y: p.y + 1.4, z: p.z, species: 'Fish scraps', value: 0, size: 0.38, strength: 0, state: 'chum', ownerId: null });
      f.body.setLinvel({ x: d.x * (10 + power * 7), y: 5 + Math.max(0, p.pitch) * 2, z: d.z * (10 + power * 7) }, true); f.expiresAt = this.time + 18; f.instigatorId = p.id;
      this.event(`${p.name} has distributed some questionable seafood.`, 'chum', p.id); return true;
    }
    if (kind === 'slap' || kind === 'punch') return this.counter(p, kind);
    if (kind === 'shove') return this.brawl.melee(p, kind);
    if (kind === 'throwFish') {
      const f = this.fish.get(p.heldFishId); if (!f) { this.hint(p, 'Land a fish first, then G to serve it hot.'); return false; }
      this.releaseFish(f, p, power); this.brawl.armFish(f, p); this.event(`${p.name}: catch this, ya pelican!`, 'throw', p.id); return true;
    }
    if (kind === 'interact') {
      const f = this.fish.get(p.heldFishId);
      if ((f || p.atRisk > 0) && ESKIES.some(e => distance(e, p) < 6)) {
        const payout = p.atRisk + (f?.value || 0);
        p.beer += payout; this.event(`${p.name} banked ${payout} VB${f ? ` with a ${f.species}` : ''}. Financial genius.`, 'bank', p.id);
        if (f) this.removeFish(f.id); p.heldFishId = null; this.resetRisk(p); return true;
      }
      if (f) { this.hint(p, 'Take your fish and unbanked pot to an esky. Follow the beer marker.'); return false; }
      if (p.fishId) { this.hint(p, 'X cuts your line before you grab another fish.'); return false; }
      if (this.brawl.snatch(p)) return true;
      const loose = [...this.fish.values()].filter(f => f.state === 'thrown' && f.value > 0 && distance(p, f) < 3.5).sort((a, b) => distance(p, a) - distance(p, b))[0];
      if (loose) { this.holdFish(p, loose); this.event(`${p.name} found a fish. Ownership is a state of mind.`, 'catch', p.id); return true; }
      this.hint(p, p.atRisk > 0 ? 'Take your unbanked pot to an esky, or keep fishing for the next multiplier.' : 'Catch a fish and bring it to either esky for VB.'); return false;
    }
    return false;
  }

  spawnFish(data) {
    const f = { id: `f${this.nextId++}`, vx: 0, vy: 0, vz: 0, age: 0, bornAt: this.time, catchBoostApplied: false, ...data, baseValue: data.value };
    f.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(f.x, f.y, f.z).setLinearDamping(0.15).setAngularDamping(1).setCcdEnabled(true));
    f.collider = this.world.createCollider(RAPIER.ColliderDesc.ball(f.state === 'chum' ? 0.13 : 0.22).setMass(0.7).setRestitution(0.35).setFriction(0.35), f.body);
    this.fish.set(f.id, f); return f;
  }
  removeFish(id) {
    const f = this.fish.get(id); if (!f) return;
    this.world.removeRigidBody(f.body); this.fish.delete(id);
    for (const p of this.players.values()) { if (p.fishId === id) { p.fishId = null; p.tension = 0; } if (p.heldFishId === id) p.heldFishId = null; }
  }
  cast(p, power) {
    const d = direction(p.yaw), range = 9 + power * 23;
    const target = { x: clamp(p.x + d.x * range, -15.5, 15.5), y: this.waterLevel() + 0.04, z: clamp(p.z + d.z * range, -95, 95) };
    if (Math.abs(target.z) < 4.5) target.z = target.z >= 0 ? 5 : -5;
    const flight = 0.7 + power * 0.65;
    const pick = this.random(); const spec = SPECIES[pick > 0.94 ? 2 : pick > 0.86 ? 4 : pick > 0.74 ? 3 : pick > 0.62 ? 1 : 0];
    const f = this.spawnFish({ x: p.x, y: p.y + 1.55, z: p.z, species: spec.name, value: spec.value, size: spec.size, strength: spec.strength, state: 'casting', ownerId: p.id });
    f.target = target; f.splashAt = this.time + flight; f.biteAt = f.splashAt + 1.4 + this.random() * 1.3; f.phase = this.random() * Math.PI * 2; f.lineLength = distance(p, target); f.expiresAt = this.time + 100;
    f.body.setLinvel({ x: (target.x - p.x) / flight, y: (target.y - f.y + 4.905 * flight * flight) / flight, z: (target.z - p.z) / flight }, true);
    p.fishId = f.id; p.tension = 0; p.casts++; p.firstCastAt ??= this.time; p.lastCastAt = this.time; p.castCharge = 0; return true;
  }
  holdFish(p, f) {
    const firstCatch = p.catches === 0;
    if (f.state === 'hooked' && f.ownerId === p.id && !f.catchBoostApplied) { f.value = Math.round(f.baseValue * p.nextCatchMultiplier); f.catchBoostApplied = true; }
    for (const other of this.players.values()) {
      if (other.fishId === f.id) { other.fishId = null; other.tension = 0; }
      if (other.heldFishId === f.id) other.heldFishId = null;
    }
    f.projectileUntil = 0;
    f.state = 'held'; f.ownerId = p.id; f.expiresAt = Infinity; f.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); f.body.setGravityScale(0, true); f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.heldFishId = f.id; p.catches++; p.introductionDone = true;
    if (firstCatch) { p.attackCooldownUntil = Math.max(p.attackCooldownUntil, this.time + 5); p.invulnerableUntil = Math.max(p.invulnerableUntil, this.time + 5); }
  }
  releaseFish(f, p, power) {
    if (!f) { p.heldFishId = null; return; }
    f.projectileUntil = 0;
    f.state = 'thrown'; f.ownerId = null; f.expiresAt = this.time + 45; f.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); f.body.setGravityScale(1, true); f.body.setLinearDamping(0.15);
    const d = direction(p.yaw); f.body.setTranslation({ x: p.x + d.x * 0.8, y: p.y + 1.45, z: p.z + d.z * 0.8 }, true);
    f.body.setLinvel({ x: d.x * (5 + power * 12), y: 4 + p.pitch * 3, z: d.z * (5 + power * 12) }, true); p.heldFishId = null;
  }
  counter(p, kind) {
    const d = direction(p.yaw), reach = kind === 'slap' ? 6.5 : 4.8; p.counterUntil = this.time + 0.28;
    for (const c of this.crocs) {
      const delta = normalize(c.x - p.x, c.z - p.z), aimed = d.x * delta.x + d.z * delta.z > 0.45;
      const forward = direction(c.yaw), head = { x: c.x + forward.x * 2, z: c.z + forward.z * 2 };
      if (Math.min(distance(c, p), distance(head, p)) < reach && aimed && ((c.state === 'windup' && c.attackAt - this.time <= 0.5) || ['lunge', 'grab', 'drag'].includes(c.state))) {
        const victim = this.players.get(c.targetPlayerId); if (victim) victim.attackCooldownUntil = this.time + 6;
        if (victim && victim.lifeState !== 'active') this.respawnPlayer(victim, true);
        c.state = 'stunned'; c.stunnedUntil = this.time + 0.9; c.targetPlayerId = null; c.grabbedPlayerId = null; c.cooldownUntil = this.time + 8; c.attackAt = 0;
        p.beer++; p.invulnerableUntil = this.time + 1.5;
        this.event(`${p.name} ${kind === 'slap' ? 'double-plugga’d' : 'punched'} a croc. +1 VB for poor judgement.`, 'counter', p.id); return true;
      }
    }
    return this.brawl.melee(p, kind);
  }
  knockback(p, text, kind = 'attack') {
    if (this.time < p.invulnerableUntil || p.lifeState !== 'active') return;
    p.health = Math.max(15, p.health - 30); p.stunUntil = this.time + 1.1; p.invulnerableUntil = this.time + 5;
    if (p.heldFishId) this.releaseFish(this.fish.get(p.heldFishId), p, 0.12);
    if (p.fishId) this.removeFish(p.fishId);
    p.x = p.x < 0 ? -22 : 22; p.z = clamp(p.z, -43, 43); if (Math.abs(p.z) < 5) p.z = p.z < 0 ? -6 : 6; p.y = 1.2; p.vx = 0; p.vz = 0;
    this.event(text, kind, p.id);
  }
  updatePlayers(dt) {
    for (const p of this.players.values()) {
      if (p.lifeState === 'respawning' && this.time >= p.phaseUntil) this.respawnPlayer(p);
      p.speedBoost = this.time < p.speedUntil; p.winchBoost = this.time < p.winchUntil; p.powerupUntil = Math.max(p.speedUntil, p.winchUntil, p.repellentUntil);
      const active = p.lifeState === 'active' && this.time >= p.stunUntil && this.time - p.inputAt < 0.7;
      p.reeling = active && p.input.reeling;
      Object.assign(p, stepPlayerMovement(p, active ? p.input : {}, dt));
      p.body.setNextKinematicTranslation({ x: p.x, y: p.y + 0.85, z: p.z });
      if (this.time >= p.baitAt) { p.bait = Math.min(5, p.bait + 1); p.baitAt = this.time + 12; }
      if (p.lifeState === 'active') p.health = Math.min(100, p.health + dt * 2);
    }
  }
  updateFish(dt) {
    for (const f of [...this.fish.values()]) {
      if (f.expiresAt < this.time || Math.abs(f.x) > 130 || Math.abs(f.z) > 160 || f.y < -12) { this.removeFish(f.id); continue; }
      f.age = this.time - f.bornAt;
      const p = this.players.get(f.ownerId);
      if (f.state === 'held') { if (!p) { this.removeFish(f.id); continue; } const d = direction(p.yaw); f.body.setNextKinematicTranslation({ x: p.x + d.x * 0.85, y: p.y + 1.3, z: p.z + d.z * 0.85 }); continue; }
      if (f.state === 'casting' && this.time >= f.splashAt) { f.state = 'waiting'; f.body.setTranslation(f.target, true); f.body.setGravityScale(0, true); f.body.setLinvel({ x: 0, y: 0, z: 0 }, true); f.x = f.target.x; f.z = f.target.z; }
      if (f.state === 'waiting') {
        f.body.setLinvel({ x: 0, y: (this.waterLevel() + 0.04 - f.y) * 5, z: 0.05 }, true);
        if (this.time >= f.biteAt && p) { f.state = 'hooked'; p.tension = 0.12; this.event(`${p.name} hooked a ${f.species}! Reel, release, repeat.`, 'bite', p.id); }
      }
      if (f.state === 'hooked' && p) {
        const stretch = distance(f, p) - f.lineLength, surge = (Math.sin(this.time * 2.1 + f.phase) + 1) / 2;
        if (p.reeling) f.lineLength = Math.max(0.75, f.lineLength - dt * 3.7 * (p.winchBoost ? 1.6 : 1));
        p.tension = clamp(p.tension + dt * (p.reeling ? 0.105 + 0.11 * surge * f.strength + Math.max(0, stretch - 3) * 0.035 : -0.33), 0, 1.05);
        if (p.tension >= 1) { p.introductionDone = true; this.loseRisk(p, 'line snapped'); this.event(`${p.name} snapped the line. Ease off when it goes red!`, 'snap', p.id); this.removeFish(f.id); continue; }
        f.body.setGravityScale(0, true); f.body.setLinearDamping(2.8); f.body.resetForces(true);
        const to = normalize(p.x - f.x, p.z - f.z), rod = direction(p.yaw), force = clamp(Math.max(0, stretch) * 10, 0, 38);
        const projection = rod.x * to.x + rod.z * to.z, steerX = rod.x - to.x * projection, steerZ = rod.z - to.z * projection;
        const surface = Math.abs(f.x) > 16.3 ? 1.65 : Math.abs(f.z) < 4.5 ? 0.95 : this.waterLevel() + 0.04;
        f.body.addForce({ x: to.x * force + Math.cos(this.time * 2.2 + f.phase) * 1.7 * f.strength + steerX * 4.2, y: (surface - f.y) * 15 - f.vy * 3 + (surge > 0.96 ? 4 : 0), z: to.z * force + Math.sin(this.time * 1.7 + f.phase) * 2.5 * f.strength + steerZ * 4.2 + 0.35 }, true);
        if (distance(f, p) < 3.1 && f.lineLength < 3.2) {
          if (isAtFishingEdge(p)) { this.holdFish(p, f); this.event(`${p.name} landed a ${f.species}. Get it to the esky!`, 'catch', p.id); }
          else this.hint(p, 'Step right to the water’s edge to land your fish. Watch for crocs!');
        }
      }
      if ((f.state === 'thrown' || f.state === 'chum') && f.y < this.waterLevel() + 0.2 && Math.abs(f.x) < 18 && Math.abs(f.z) > 3.2) {
        f.body.setGravityScale(0, true); f.body.setLinearDamping(1.6); f.body.resetForces(true); f.body.addForce({ x: 0, y: (this.waterLevel() + 0.04 - f.y) * 12 - f.vy * 3, z: 0.6 }, true);
      }
    }
  }
  crocGroundHeight(c) {
    // The full oriented hull's conservative AABB, not just its centre, must clear
    // the banks, ramp, crossing and eskies. Conservative clearance may lift a
    // corner slightly early, but cannot allow a snout or tail through a solid.
    const b = crocHullBounds(c); let height = -4;
    if ((b.minX < -18 || b.maxX > 18) && (b.minZ < -3 || b.maxZ > 3)) height = 1.2;
    if (b.minZ <= 3 && b.maxZ >= -3) height = Math.max(height, terrainHeight(Math.max(Math.abs(b.minX), Math.abs(b.maxX)), 0));
    for (const e of ESKIES) if (b.minX <= e.x + 0.85 && b.maxX >= e.x - 0.85 && b.minZ <= e.z + 0.6 && b.maxZ >= e.z - 0.6) height = Math.max(height, e.y + 0.7);
    for (const rock of RIVER_ROCKS) {
      if (b.minX <= rock.x + rock.halfExtents.x && b.maxX >= rock.x - rock.halfExtents.x &&
          b.minZ <= rock.z + rock.halfExtents.z && b.maxZ >= rock.z - rock.halfExtents.z) {
        height = Math.max(height, rock.y + rock.halfExtents.y);
      }
    }
    return height;
  }
  waterPose(c, pose) {
    const b = crocHullBounds(pose), margin = 0.08;
    // The submerged hull stays riverward of the complete rock row. A continuous
    // envelope avoids sideways nudges or teleporting through gaps between rocks.
    const riverEdge = c.riverSide < 0 ? RIVER_ROCKS.reduce((edge, rock) => rock.bank ? edge : Math.max(edge, -rock.z + rock.halfExtents.z), 3) : 3;
    return { ...pose, x: clamp(pose.x, -18 + b.extentX + margin, 18 - b.extentX - margin), z: c.riverSide * clamp(pose.z * c.riverSide, riverEdge + b.extentZ + margin, 60 - b.extentZ) };
  }
  moveCroc(c, target, speed, dt, overGround = false) {
    const substeps = Math.max(4, Math.ceil(speed * dt / 0.1));
    for (let i = 0; i < substeps; i++) {
      const step = dt / substeps, to = normalize(target.x - c.x, target.z - c.z), remaining = distance(c, target);
      const desiredYaw = Math.atan2(to.x, -to.z), yaw = c.yaw + clamp(angleDifference(desiredYaw, c.yaw), -2.8 * step, 2.8 * step);
      let pose = { x: c.x + to.x * Math.min(speed * step, remaining), y: c.y, z: c.z + to.z * Math.min(speed * step, remaining), yaw };
      if (!overGround) pose = this.waterPose(c, pose);
      Object.assign(c, pose);
      const cruiseY = this.waterLevel() - 0.34;
      c.y = overGround ? Math.max(this.crocGroundHeight(c) + CROC_SHAPE.halfHeight + 0.1, c.y + clamp(cruiseY - c.y, -3.5 * step, 3.5 * step)) : cruiseY;
    }
  }
  retreatTarget(c) { return { x: clamp(c.x, -11, 11), z: c.riverSide * Math.max(10, Math.min(48, Math.abs(c.z))) }; }
  syncCrocBody(c) {
    c.body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.z });
    c.body.setNextKinematicRotation({ x: 0, y: -Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) });
  }
  capturePlayer(c, p) {
    if (p.lifeState !== 'active' || this.time < p.invulnerableUntil) return false;
    this.loseRisk(p, 'crocodile grabbed you');
    if (p.fishId) this.removeFish(p.fishId); if (p.heldFishId) this.removeFish(p.heldFishId);
    Object.assign(p, { lifeState: 'grabbed', grabbedBy: c.id, phaseUntil: this.time + 0.4, vx: 0, vz: 0, reeling: false, health: 45, castCharge: 0 });
    p.input = { forward: 0, strafe: 0, reeling: false }; p.body.setEnabled(false);
    c.state = 'grab'; c.grabbedPlayerId = p.id; c.phaseUntil = p.phaseUntil; c.targetPlayerId = p.id;
    this.event(`${p.name} has been grabbed! A mate can slap the croc free!`, 'grab', p.id); return true;
  }
  respawnPlayer(p, rescued = false) {
    p.lifeState = 'active'; p.grabbedBy = null; p.phaseUntil = 0; p.vx = 0; p.vz = 0; p.reeling = false;
    p.x = rescued ? (p.x < 0 ? -22 : 22) : p.spawnX; p.z = rescued ? (Math.sign(p.z) || 1) * Math.max(7, Math.min(43, Math.abs(p.z))) : p.spawnZ; p.y = terrainHeight(p.x, p.z);
    p.health = 100; p.invulnerableUntil = this.time + 8; p.attackCooldownUntil = this.time + 8; p.stunUntil = 0; p.inputAt = -10; p.body.setEnabled(true);
    p.body.setTranslation({ x: p.x, y: p.y + 0.85, z: p.z }, true);
    if (!rescued) p.respawns++;
    this.event(rescued ? `${p.name} was rescued. Friendship briefly restored.` : `${p.name} washed back ashore. Banked VB survived.`, rescued ? 'rescue' : 'respawn', p.id);
  }
  updateCrocs(dt) {
    for (const c of this.crocs) {
      if (this.riverEvents.handleCroc(c, dt)) { this.syncCrocBody(c); continue; }
      if (c.state === 'stunned') {
        c.y = Math.max(this.crocGroundHeight(c) + CROC_SHAPE.halfHeight + 0.1, c.y - 3.5 * dt, this.waterLevel() - 0.34);
        if (this.time > c.stunnedUntil) c.state = 'retreat';
      } else if (c.state === 'windup') {
        const p = this.players.get(c.targetPlayerId);
        if (!p || p.lifeState !== 'active') { c.state = 'retreat'; c.targetPlayerId = null; }
        else {
          this.moveCroc(c, c.attackTarget ?? p, 0, dt); c.y = this.waterLevel() - 0.17;
          if (this.time >= c.attackAt) {
            const target = c.attackTarget ?? p, d = normalize(target.x - c.x, target.z - c.z);
            c.state = 'lunge'; c.lungeStartedAt = this.time; c.lungeUntil = this.time + 0.64;
            c.lungeYawFrom = c.yaw; c.lungeYaw = Math.atan2(d.x, -d.z);
            c.lungeFrom = { x: c.x, y: c.y, z: c.z }; c.lungeTo = { x: target.x - d.x * 1.65, z: target.z - d.z * 1.65 };
            c.lungeEndY = Math.max(this.waterLevel() - 0.34, this.crocGroundHeight({ ...c, ...c.lungeTo, yaw: c.lungeYaw }) + CROC_SHAPE.halfHeight + 0.12);
          }
        }
      } else if (c.state === 'lunge') {
        const p = this.players.get(c.targetPlayerId), t = clamp((this.time - c.lungeStartedAt) / 0.64, 0, 1), travel = smooth((t - 0.2) / 0.8);
        // Rise clear of shore before turning the whole hull. Finish the turn
        // before contact, so the visible snout and authoritative bite agree.
        c.yaw = c.lungeYawFrom + angleDifference(c.lungeYaw, c.lungeYawFrom) * smooth((t - 0.2) / 0.4);
        c.x = c.lungeFrom.x + (c.lungeTo.x - c.lungeFrom.x) * travel; c.z = c.lungeFrom.z + (c.lungeTo.z - c.lungeFrom.z) * travel;
        c.y = c.lungeFrom.y + (c.lungeEndY - c.lungeFrom.y) * smooth(t) + Math.sin(Math.PI * t) * 3.2;
        c.y = Math.max(c.y, this.crocGroundHeight(c) + CROC_SHAPE.halfHeight + 0.12);
        if (t >= 0.75 && p) {
          const d = direction(c.yaw), head = { x: c.x + d.x * 1.65, z: c.z + d.z * 1.65 };
          if (distance(head, p) < 1.55) this.capturePlayer(c, p);
        }
        if (c.state === 'lunge' && this.time >= c.lungeUntil) { if (p) p.attackCooldownUntil = this.time + 6; c.state = 'retreat'; c.cooldownUntil = this.time + 7; c.targetPlayerId = null; c.attackAt = 0; }
      } else if (['grab', 'drag', 'submerge'].includes(c.state)) {
        const p = this.players.get(c.grabbedPlayerId);
        if (!p) { c.state = 'retreat'; c.targetPlayerId = null; c.grabbedPlayerId = null; }
        else {
          if (c.state === 'grab') {
            c.y = Math.max(this.crocGroundHeight(c) + CROC_SHAPE.halfHeight + 0.12, c.y - 4 * dt);
            if (this.time >= c.phaseUntil) { c.state = 'drag'; c.dragTarget = this.retreatTarget(c); c.phaseUntil = this.time + Math.max(1.5, distance(c, c.dragTarget) / 4.8 + 1); p.lifeState = 'dragged'; p.phaseUntil = c.phaseUntil; }
          } else if (c.state === 'drag') {
            this.moveCroc(c, c.dragTarget, 4.8, dt, true);
            const b = crocHullBounds(c), clear = b.minX > -18 && b.maxX < 18 && (c.riverSide > 0 ? b.minZ > 3 : b.maxZ < -3);
            if (clear && distance(c, c.dragTarget) < 0.5 && c.y < this.waterLevel() + 0.05) { c.state = 'submerge'; c.phaseUntil = this.time + 1.1; c.submergeAt = this.time; c.submergeY = c.y; p.lifeState = 'submerged'; p.phaseUntil = c.phaseUntil; this.event(`${p.name} is going under. The river claims another plugga.`, 'submerge', p.id); }
          } else {
            c.y = c.submergeY - smooth((this.time - c.submergeAt) / 1.1) * 2.1;
            if (this.time >= c.phaseUntil) { p.lifeState = 'respawning'; p.phaseUntil = this.time + 0.6; p.health = 0; c.state = 'retreat'; c.cooldownUntil = this.time + 8; c.targetPlayerId = null; c.grabbedPlayerId = null; }
          }
          if (p.lifeState !== 'respawning') { const d = direction(c.yaw); p.x = c.x + d.x * 1.5; p.z = c.z + d.z * 1.5; p.y = c.state === 'submerge' ? c.y - 0.35 : Math.max(terrainHeight(p.x, p.z), c.y - 0.2); }
        }
      } else if (c.state === 'retreat') {
        this.moveCroc(c, this.retreatTarget(c), 3.5, dt, true);
        if (this.time >= c.cooldownUntil && this.crocGroundHeight(c) < -3 && c.y <= this.waterLevel() - 0.3) c.state = 'patrol';
      } else {
        const food = [...this.fish.values()].filter(f => {
          if (!['hooked', 'thrown', 'chum', 'held'].includes(f.state) || f.z * c.riverSide < -2.65) return false;
          if (f.state === 'chum') return true;
          const owner = this.players.get(f.ownerId); return this.time > c.cooldownUntil && (!owner || !this.introductionProtected(owner));
        }).map(f => ({ f, risk: this.riskTier(this.players.get(f.ownerId)), score: distance(c, f) / ((f.state === 'chum' ? 2.2 : f.state === 'hooked' ? 1.5 : 1) * (1 + this.riskTier(this.players.get(f.ownerId)) * 0.12)) })).sort((a, b) => a.score - b.score)[0];
        let target = { x: Math.sin(this.time * 0.09 + Number(c.id.slice(1))) * 12, z: c.riverSide * Math.max(8, Math.abs(c.homeZ + Math.cos(this.time * 0.1) * 7)) }, speed = 1.15;
        if (food && food.score < 30) {
          target = food.f; c.state = 'chase'; speed = (food.f.state === 'hooked' ? 2.7 : 4.2) + food.risk * 0.1;
          if (c.targetFoodId !== food.f.id) { c.targetFoodId = food.f.id; c.chaseAt = this.time; }
          const near = [...this.players.values()].filter(p => p.z * c.riverSide >= -2.65 && distance(p, target) < 8 && distance(p, c) < 7.4 && this.canAttackPlayer(p, food.f.state === 'chum' && food.f.instigatorId !== p.id)).sort((a, b) => distance(c, a) - distance(c, b))[0];
          if (near && this.time > c.cooldownUntil) this.beginAttack(c, near, `CROC! ${near.name}, slap the snout!`);
          else {
            const heading = direction(c.yaw), snout = { x: c.x + heading.x * 2, z: c.z + heading.z * 2 };
            if (distance(snout, food.f) < 1.25 && food.f.state !== 'held' && this.time - c.chaseAt > (food.f.state === 'hooked' ? 2.5 : 0.25)) { const owner = this.players.get(food.f.ownerId); if (owner) { this.loseRisk(owner, 'croc stole the catch'); this.event(`${owner.name} paid the river tax. Croc kept the fish.`, 'stolen', owner.id); } this.removeFish(food.f.id); c.state = 'retreat'; c.cooldownUntil = this.time + 5; }
          }
        } else {
          c.state = 'patrol';
          if (this.time > c.nextAmbushAt && this.time > c.cooldownUntil) { const victim = [...this.players.values()].filter(p => p.z * c.riverSide >= -2.65 && distance(p, c) < 35 + this.riskTier(p) * 1.5 && this.canAttackPlayer(p)).sort((a, b) => distance(a, c) / (1 + this.riskTier(a) * 0.2) - distance(b, c) / (1 + this.riskTier(b) * 0.2))[0]; c.huntPlayerId = victim?.id; c.huntUntil = this.time + 14; c.nextAmbushAt = this.time + 35 + this.random() * 35; }
          const victim = this.players.get(c.huntPlayerId);
          if (victim && this.time < c.huntUntil && this.time > c.cooldownUntil && this.canAttackPlayer(victim)) { target = victim; c.state = 'chase'; speed = 2.8 + this.riskTier(victim) * 0.1; if (distance(c, victim) < 7.4) { this.beginAttack(c, victim, `That log moved! ${victim.name}, slap now!`); c.huntPlayerId = null; } }
        }
        this.moveCroc(c, target, speed, dt);
      }
      this.syncCrocBody(c);
    }
  }
  setVehicleVariant(v, variant) {
    v.variant = variant; v.spec = getVehicleSpec(variant); v.speed = v.direction * v.spec.speed;
    if (v.collider) this.world.removeCollider(v.collider, false);
    v.collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(v.spec.halfLength, v.spec.halfHeight, v.spec.halfWidth).setFriction(0.8), v.body);
  }
  placeVehicle(v, teleport = false) {
    const ground = terrainHeight(v.x, v.z);
    v.y = ground + v.spec.rideHeight;
    const position = { x: v.x, y: ground + v.spec.halfHeight, z: v.z };
    // Wrapping happens outside the play area. Teleport the body too, avoiding a swept trip through the whole river.
    if (teleport) v.body.setTranslation(position, true);
    v.body.setNextKinematicTranslation(position);
  }
  updateVehicles(dt) {
    const moves = new Map(this.vehicles.map(v => [v, this.time >= (v.brakeUntil || 0) ? Math.abs(v.speed) * dt : 0]));
    // Circular lanes: propagate a stopped leader back through every following vehicle before moving any body.
    for (let pass = 0; pass < this.vehicles.length; pass++) for (const v of this.vehicles) {
      for (const other of this.vehicles) {
        if (other === v || other.direction !== v.direction) continue;
        const gap = ((other.x - v.x) * v.direction + 210) % 210;
        const clearance = gap - v.spec.halfLength - other.spec.halfLength - 2.1;
        moves.set(v, Math.max(0, Math.min(moves.get(v), clearance + moves.get(other))));
      }
    }
    for (const v of this.vehicles) {
      v.x += v.direction * moves.get(v);
      const wrapped = Math.abs(v.x) > 105;
      if (wrapped) {
        v.x -= v.direction * 210; v.touristMissing = false; v.brakeUntil = 0;
        this.setVehicleVariant(v, TRAFFIC_VEHICLES[this.nextVehicleIndex++ % TRAFFIC_VEHICLES.length].id);
      }
      this.placeVehicle(v, wrapped);
      for (const p of this.players.values()) if (Math.abs(p.x - v.x) < v.spec.halfLength + 0.35 && Math.abs(p.z - v.z) < v.spec.halfWidth + 0.35) this.knockback(p, `${p.name} met a bloke who owns the road.`, 'vehicle');
    }
  }
  step(dt = 1 / 30) {
    dt = clamp(finite(dt, 1 / 30), 0.001, 0.05); this.time += dt;
    this.competition.step(dt); this.updatePlayers(dt); this.updateFish(dt); this.riverEvents.step(dt); this.updateCrocs(dt); this.updateVehicles(dt);
    for (const p of this.players.values()) if (p.lifeState === 'active') p.body.setNextKinematicTranslation({ x: p.x, y: p.y + 0.85, z: p.z });
    this.world.timestep = dt; this.world.step();
    this.inventory.step(dt);
    this.brawl.step(dt);
    for (const f of this.fish.values()) { const pos = f.body.translation(), vel = f.body.linvel(); Object.assign(f, { x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z }); }
  }
  snapshot() {
    return { type: 'snapshot', time: this.time, roundLeft: Math.max(0, ROUND_SECONDS - this.time % ROUND_SECONDS), tide: 0.2 + 0.65 * (this.time % ROUND_SECONDS) / ROUND_SECONDS, room: this.room, maxPlayers: this.maxPlayers,
      players: [...this.players.values()].map(p => Object.fromEntries(['id', 'name', 'isBot', 'activity', 'emote', 'x', 'y', 'z', 'vx', 'vz', 'inputSeq', 'yaw', 'pitch', 'beer', 'health', 'fishId', 'heldFishId', 'tension', 'bait', 'stunUntil', 'invulnerableUntil', 'counterUntil', 'reeling', 'casts', 'catches', 'castCharge', 'lastCastAt', 'lifeState', 'grabbedBy', 'phaseUntil', 'respawns', 'atRisk', 'riskStreak', 'nextCatchMultiplier', 'speedUntil', 'winchUntil', 'repellentUntil', 'speedBoost', 'winchBoost', 'powerupUntil', 'inventory', 'equipped', 'spearReadyAt', 'rodType', 'ownedRods', 'pushX', 'pushZ', 'brawlSafeUntil', 'shoveReadyAt', 'combo', 'comboUntil', 'brawlHits', 'fishSteals'].map(k => [k, p[k]]))),
      fish: [...this.fish.values()].map(f => Object.fromEntries(['id', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'species', 'value', 'baseValue', 'size', 'state', 'ownerId', 'age'].map(k => [k, f[k]]))),
      crocs: this.crocs.map(c => Object.fromEntries(['id', 'x', 'y', 'z', 'yaw', 'state', 'targetPlayerId', 'targetTouristId', 'attackAt', 'riverSide', 'phaseUntil', 'grabbedPlayerId'].map(k => [k, c[k]]))),
      vehicles: this.vehicles.map(v => ({ id: v.id, variant: v.variant, x: v.x, y: v.y, z: v.z, yaw: v.yaw, touristMissing: v.touristMissing || false })), ...this.inventory.snapshot(), ...this.riverEvents.snapshot(), events: this.events };
  }
  dispose() { this.competition.dispose(); this.inventory.dispose(); this.riverEvents.dispose(); this.world.free(); this.players.clear(); this.fish.clear(); }
}
