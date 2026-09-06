import { ESKIES } from '../shared/constants.js';
import { SHOP_ITEMS } from '../shared/items.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';
import { isAtFishingEdge } from '../shared/movement.js';

const names = ['Mick', 'Kel', 'Dazza', 'Trev', 'Shaz', 'Bazza'];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dangerStates = new Set(['windup', 'lunge', 'grab', 'drag', 'touristLunge', 'touristGrab', 'touristDrag']);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bankObstacles = RIVER_ROCKS.filter(r => r.bank).map(r => ({ minX: r.x - r.halfExtents.x - 0.6, maxX: r.x + r.halfExtents.x + 0.6, minZ: r.z - r.halfExtents.z - 0.6, maxZ: r.z + r.halfExtents.z + 0.6 }));
function crossesRock(a, b, r) {
  let enter = 0, exit = 1;
  for (const [axis, low, high] of [['x', r.minX, r.maxX], ['z', r.minZ, r.maxZ]]) {
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-7) { if (a[axis] <= low || a[axis] >= high) return false; continue; }
    const first = (low - a[axis]) / delta, second = (high - a[axis]) / delta;
    enter = Math.max(enter, Math.min(first, second)); exit = Math.min(exit, Math.max(first, second));
    if (enter >= exit - 1e-7) return false;
  }
  return enter < 1 && exit > 0;
}

// Tiny visibility graph around the shared bank boulders: steering remains ordinary validated movement.
export function bankWaypoint(from, target) {
  const obstacles = bankObstacles.filter(r => Math.sign((r.minX + r.maxX) / 2) === Math.sign(from.x));
  const clear = (a, b) => !obstacles.some(r => crossesRock(a, b, r));
  if (clear(from, target)) return target;
  const nodes = [from, target];
  for (const r of obstacles) for (const x of [r.minX - 0.08, r.maxX + 0.08]) for (const z of [r.minZ - 0.08, r.maxZ + 0.08]) if (Math.abs(x) > 18.6 && Math.abs(x) < 35.5) nodes.push({ x, z });
  const costs = nodes.map(() => Infinity), parents = nodes.map(() => -1), visited = new Set(); costs[0] = 0;
  for (let round = 0; round < nodes.length; round++) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && (current < 0 || costs[i] < costs[current])) current = i;
    if (current < 0 || !Number.isFinite(costs[current])) break;
    if (current === 1) { while (parents[current] > 0) current = parents[current]; return nodes[current]; }
    visited.add(current);
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && clear(nodes[current], nodes[i])) {
      const cost = costs[current] + distance(nodes[current], nodes[i]);
      if (cost < costs[i]) { costs[i] = cost; parents[i] = current; }
    }
  }
  // A captured/knocked-back player may begin within the conservative margin; move outward to recover.
  return { x: Math.sign(from.x) * Math.min(34, Math.abs(from.x) + 2), z: from.z };
}

/** Local competitors use the same validated inputs, fish and cash-out actions as humans. */
export class Competition {
  constructor(sim, count = 0) {
    this.sim = sim; this.brains = new Map();
    count = Number.isFinite(count) ? Math.max(0, Math.min(16, Math.floor(count))) : 0;
    for (let i = 0; i < count; i++) {
      const east = i % 2 === 1, row = Math.floor(i / 2), z = (east ? -1 : 1) * (8 + (row % 3) * 12);
      const x = (east ? 1 : -1) * (19.5 + Math.floor(row / 3) * 1.5), id = `bot-${sim.room}-${i}`;
      const player = sim.addPlayer(id, names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ''), { isBot: true, spawnX: x, spawnZ: z });
      if (player) this.brains.set(id, { id, index: i, side: east ? 1 : -1, spot: { x: (east ? 1 : -1) * 18.4, z }, riverYaw: east ? -Math.PI / 2 : Math.PI / 2,
        nextInputAt: sim.time + 0.75 + i * 0.8, nextActionAt: 0, reeling: false, seq: 0, nextSpotAt: sim.time + 13 + i * 2,
        nextPanicAt: 0, panicUntil: 0, celebrateUntil: 0, previousCatches: 0, previousBeer: 0, spotChanges: 0 });
    }
  }

  input(p, brain, { target, yaw = brain.riverYaw, reeling = false, stop = false, arrivalDistance = 0.3 } = {}) {
    const destination = target;
    if (target && !stop) target = bankWaypoint(p, target);
    const remaining = target ? distance(p, target) : 0;
    if (target && remaining > 0.02) yaw = Math.atan2(target.x - p.x, -(target.z - p.z));
    this.sim.input(p.id, { yaw, pitch: -0.04, forward: !stop && remaining > (target === destination ? arrivalDistance : 0.035) ? Math.min(1, remaining / 1.15) : 0, strafe: 0, reeling, seq: ++brain.seq });
  }

  // Only real loose fish and physical loot on this bank are worth a cheeky detour.
  opportunity(p, brain) {
    const candidates = [];
    for (const f of this.sim.fish.values()) if (f.state === 'thrown' && f.x * brain.side > 18.6 && distance(p, f) < 9 && f.y > 0.7 && f.y < 2.8) candidates.push({ object: f, kind: 'fish' });
    for (const f of this.sim.riverEvents.pickups.values()) if (f.x * brain.side > 18.6 && distance(p, f) < 9 && f.y > 0.7 && f.y < 2.8 && p.inventory[f.type] < SHOP_ITEMS[f.type].cap) candidates.push({ object: f, kind: 'loot' });
    return candidates.sort((a, b) => distance(p, a.object) - distance(p, b.object))[0];
  }

  chooseSpot(brain) {
    const locations = [8, 17, 27, 38];
    brain.spotChanges++;
    const z = -brain.side * locations[(Math.floor(brain.index / 2) + brain.spotChanges) % locations.length];
    brain.spot = { x: brain.side * 18.4, z };
    brain.nextSpotAt = this.sim.time + 18 + brain.index * 0.7;
  }

  step() {
    const sim = this.sim;
    for (const brain of this.brains.values()) {
      const p = sim.players.get(brain.id); if (!p || sim.time < brain.nextInputAt) continue;
      brain.nextInputAt = sim.time + 0.1;
      p.emote = '';
      if (p.lifeState !== 'active' || sim.time < p.stunUntil) { p.activity = p.lifeState !== 'active' ? p.lifeState : 'stunned'; this.input(p, brain, { stop: true }); continue; }
      if (p.catches > brain.previousCatches) { brain.celebrateUntil = sim.time + 0.65; brain.celebration = 'How good is that!'; }
      if (p.beer > brain.previousBeer) { brain.celebrateUntil = sim.time + 0.85; brain.celebration = 'Put it on the scoreboard!'; }
      brain.previousCatches = p.catches; brain.previousBeer = p.beer;

      const threat = sim.crocs.find(c => dangerStates.has(c.state) && (c.targetPlayerId === p.id || distance(c, p) < (c.state.startsWith('tourist') ? 18 : 10)));
      if (threat && sim.time >= brain.nextPanicAt) {
        brain.panicUntil = sim.time + 1.15; brain.nextPanicAt = sim.time + 8;
        brain.panicTarget = { x: brain.side * Math.min(29, Math.abs(p.x) + 5.5), z: clamp(p.z + (p.z >= threat.z ? 4 : -4), -44, 44) };
      }
      if (sim.time < brain.panicUntil) { p.activity = 'panicking'; p.emote = ['Yeah, nah!', 'Every fisho for themselves!', 'That log moved!'][brain.index % 3]; this.input(p, brain, { target: brain.panicTarget }); continue; }

      const offender = sim.time < p.retaliateUntil ? sim.players.get(p.brawledBy) : null;
      if (offender && sim.brawl.vulnerable(offender) && distance(p, offender) < 3 && sim.time >= brain.nextActionAt) {
        p.activity = 'scrapping'; p.emote = 'You want a piece?';
        this.input(p, brain, { stop: true, yaw: Math.atan2(offender.x - p.x, -(offender.z - p.z)) });
        sim.action(p.id, { kind: brain.index % 2 ? 'slap' : 'punch' }); brain.nextActionAt = sim.time + 0.8; continue;
      }
      const rival = !p.heldFishId && !p.fishId ? [...sim.players.values()].find(other => other.id !== p.id && other.heldFishId && other.x * brain.side > 18.35 && distance(p, other) < 4.5 && sim.brawl.vulnerable(other)) : null;
      if (rival) {
        p.activity = 'scrambling'; p.emote = 'That fish looks like mine!';
        this.input(p, brain, { target: rival, arrivalDistance: 1.5 });
        if (distance(p, rival) < 2.5 && sim.time >= brain.nextActionAt) { sim.action(p.id, { kind: 'interact' }); brain.nextActionAt = sim.time + 0.8; }
        continue;
      }

      let target = brain.spot;
      if (p.heldFishId || p.atRisk > 0) {
        target = [...ESKIES].sort((a, b) => distance(a, p) - distance(b, p))[0];
        p.activity = 'banking';
        if (distance(p, target) < 5.3 && sim.time >= brain.nextActionAt) { sim.action(p.id, { kind: 'interact' }); brain.nextActionAt = sim.time + 0.35; }
        this.input(p, brain, { target, stop: !p.heldFishId && p.atRisk === 0 }); continue;
      }
      if (sim.time < brain.celebrateUntil) { p.activity = 'celebrating'; p.emote = brain.celebration; this.input(p, brain, { stop: true, yaw: brain.riverYaw + Math.sin(sim.time * 14) * 0.6 }); continue; }
      if (p.fishId) {
        const fish = sim.fish.get(p.fishId); let reeling = false;
        if (fish?.state === 'hooked') { if (p.tension > 0.67) brain.reeling = false; if (p.tension < 0.24) brain.reeling = true; reeling = brain.reeling; }
        p.activity = fish?.state === 'hooked' ? 'reeling' : 'fishing';
        this.input(p, brain, { reeling, target: isAtFishingEdge(p) ? undefined : brain.spot, arrivalDistance: 0.08 }); continue;
      }
      const prize = this.opportunity(p, brain);
      if (prize) {
        p.activity = 'scrambling'; p.emote = prize.kind === 'fish' ? 'Finders keepers!' : 'Tourist tax!';
        if (prize.kind === 'fish' && distance(p, prize.object) < 2.6 && sim.time >= brain.nextActionAt) { sim.action(p.id, { kind: 'interact' }); brain.nextActionAt = sim.time + 0.35; }
        this.input(p, brain, { target: prize.object }); continue;
      }
      if (sim.time >= brain.nextSpotAt) this.chooseSpot(brain);
      target = brain.spot; p.activity = 'jogging'; p.emote = distance(p, target) > 3 ? ['Fish are over here!', 'Move over, amateurs!', 'Secret spot, mate!'][brain.index % 3] : '';
      if (distance(p, target) < 0.22 && isAtFishingEdge(p) && sim.time >= brain.nextActionAt) {
        this.input(p, brain, { stop: true });
        if (sim.action(p.id, { kind: 'cast', power: 0.22 + (brain.index % 3) * 0.07 })) p.activity = 'fishing';
        brain.nextActionAt = sim.time + 1.2;
      } else this.input(p, brain, { target, arrivalDistance: 0.08 });
    }
  }
  removePlayer(id) { this.brains.delete(id); }
  dispose() { this.brains.clear(); }
}
