import RAPIER from '@dimforge/rapier3d-compat';
import { CROC_SHAPE, ROUND_SECONDS } from '../shared/constants.js';
import { getVehicleSpec } from '../shared/vehicles.js';
import { getVehiclePassengerHead } from '../shared/vehicle-poses.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = (value) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const direction = (yaw) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
const touristStates = new Set(['touristLunge', 'touristGrab', 'touristDrag', 'touristSubmerge']);
const pickupTypes = ['turbo', 'winch', 'repellent'];

function passengerExit(vehicle) {
  const spec = vehicle.spec || getVehicleSpec(vehicle.variant), bus = spec.kind === 'bus';
  const [sx, , sz] = spec.scale;
  const worldPoint = (x, y, z) => ({
    x: vehicle.x + x * Math.cos(vehicle.yaw) - z * Math.sin(vehicle.yaw),
    y: vehicle.y - spec.rideHeight + y,
    z: vehicle.z + x * Math.sin(vehicle.yaw) + z * Math.cos(vehicle.yaw),
  });
  const head = getVehiclePassengerHead(spec);
  return {
    door: worldPoint((bus ? -1.2 : -0.98) * sx, 0, (bus ? -2.665 : -0.5) * sz),
    // Tourists use the player model's feet origin; align its head with the seat
    // passenger before extracting it through the actual door over the grab.
    passenger: worldPoint(head.x, head.y, head.z),
  };
}

export function touristEventInterval(tide, random = 0.5) {
  return 40 - 24 * clamp((tide - 0.2) / 0.65, 0, 1) + clamp(random, 0, 1) * 8;
}

/** Owns cosmetic tourist encounters and real, collectible physics objects. */
export class RiverEvents {
  constructor(sim) {
    this.sim = sim;
    this.active = new Map();
    this.tourists = new Map();
    this.pickups = new Map();
    this.nextId = 1;
    this.nextEventAt = sim.time + 13;
  }

  tide() { return 0.2 + 0.65 * (this.sim.time % ROUND_SECONDS) / ROUND_SECONDS; }

  available(croc) {
    return croc.state === 'patrol' && !croc.targetPlayerId && !croc.grabbedPlayerId &&
      !(croc.huntPlayerId && this.sim.time < croc.huntUntil) && this.sim.time >= croc.cooldownUntil;
  }

  step() {
    const sim = this.sim;
    for (const pickup of [...this.pickups.values()]) {
      Object.assign(pickup, pickup.body.translation());
      if (sim.time >= pickup.expiresAt || pickup.y < -8 || Math.abs(pickup.x) > 100) {
        this.removePickup(pickup.id);
        continue;
      }
      for (const player of sim.players.values()) {
        if (player.lifeState !== 'active' || Math.hypot(player.x - pickup.x, player.y + 0.65 - pickup.y, player.z - pickup.z) > 1.6) continue;
        if (sim.inventory?.grant(player, pickup.type, 1)) {
          sim.event(`${player.name} pocketed ${pickup.type === 'turbo' ? 'a turbo tin' : pickup.type === 'winch' ? 'a powered reel' : 'croc repellent'}. Tourist tax collected.`, 'pickup', player.id);
          this.removePickup(pickup.id);
          break;
        }
      }
    }
    if (!sim.players.size || this.active.size || sim.time < this.nextEventAt) return;
    const cars = sim.vehicles.filter((vehicle) => Math.abs(vehicle.x) < 13 && !vehicle.touristMissing && sim.time >= (vehicle.touristEventUntil || 0));
    for (const vehicle of cars) {
      const side = Math.sign(vehicle.z) || 1;
      const croc = sim.crocs.filter((entry) => this.available(entry) && entry.riverSide === side && distance(entry, vehicle) < 24)
        .sort((a, b) => distance(a, vehicle) - distance(b, vehicle))[0];
      if (croc && this.beginEvent(vehicle, croc)) {
        this.nextEventAt = sim.time + touristEventInterval(this.tide(), sim.random());
        return;
      }
    }
    this.nextEventAt = sim.time + 2;
  }

  beginEvent(vehicle, croc) {
    if (!this.available(croc) || this.active.size || vehicle.touristMissing || Math.abs(vehicle.x) > 16) return false;
    const sim = this.sim, side = croc.riverSide;
    if ((Math.sign(vehicle.z) || 1) !== side) return false;
    const { door, passenger } = passengerExit(vehicle);
    passenger.y -= 1.66;
    const length = Math.max(0.001, distance(croc, door));
    const aim = { x: (door.x - croc.x) / length, z: (door.z - croc.z) / length };
    const tourist = { id: `tourist-${this.nextId++}`, name: ['Barry', 'Cheryl', 'Gazza', 'Shaz'][Math.floor(sim.random() * 4) % 4], x: door.x, y: 0.5, z: door.z, yaw: 0, state: 'passenger' };
    const end = { x: door.x - aim.x * 1.7, z: door.z - aim.z * 1.7 };
    const yaw = Math.atan2(aim.x, -aim.z);
    const event = { croc, vehicle, tourist, passenger, startedAt: sim.time, from: { x: croc.x, y: croc.y, z: croc.z, yaw: croc.yaw }, end, yaw,
      endY: Math.max(sim.waterLevel() - 0.34, sim.crocGroundHeight({ ...croc, ...end, yaw }) + CROC_SHAPE.halfHeight + 0.14) };
    this.active.set(croc.id, event);
    this.tourists.set(tourist.id, tourist);
    Object.assign(croc, { state: 'touristLunge', targetTouristId: tourist.id, targetPlayerId: null, grabbedPlayerId: null, huntPlayerId: null });
    vehicle.brakeUntil = sim.time + 5.5;
    vehicle.touristEventUntil = sim.time + 55;
    sim.event('Someone wound the window down for a better photo. Bold strategy.', 'tourist');
    return true;
  }

  handleCroc(croc, dt) {
    const event = this.active.get(croc.id);
    if (!event) return false;
    if (!touristStates.has(croc.state)) { this.finish(event, true); return false; }
    const sim = this.sim, tourist = event.tourist;
    if (croc.state === 'touristLunge') {
      const t = clamp((sim.time - event.startedAt) / 0.82, 0, 1);
      const travel = smooth((t - 0.32) / 0.68);
      const turn = Math.atan2(Math.sin(event.yaw - event.from.yaw), Math.cos(event.yaw - event.from.yaw));
      croc.yaw = event.from.yaw + turn * smooth((t - 0.12) / 0.22);
      croc.x = event.from.x + (event.end.x - event.from.x) * travel;
      croc.z = event.from.z + (event.end.z - event.from.z) * travel;
      croc.y = event.from.y + (event.endY - event.from.y) * smooth(t) + Math.sin(Math.PI * t) * 3.2;
      croc.y = Math.max(croc.y, sim.crocGroundHeight(croc) + CROC_SHAPE.halfHeight + 0.14);
      if (t >= 1) {
        croc.state = 'touristGrab'; croc.phaseUntil = sim.time + 0.35;
        tourist.state = 'grabbed'; event.grabbedAt = sim.time; event.vehicle.touristMissing = true;
        this.spillLoot(event.vehicle, croc.riverSide);
        sim.event(`${tourist.name} has been selected for the crocodile experience. Free upgrades on the bank!`, 'tourist');
      }
    } else if (croc.state === 'touristGrab') {
      croc.y = Math.max(sim.crocGroundHeight(croc) + CROC_SHAPE.halfHeight + 0.14, croc.y - dt * 3.5);
      if (sim.time >= croc.phaseUntil) { croc.state = 'touristDrag'; tourist.state = 'dragged'; event.dragTarget = sim.retreatTarget(croc); }
    } else if (croc.state === 'touristDrag') {
      sim.moveCroc(croc, event.dragTarget, 4.6, dt, true);
      const sin = Math.abs(Math.sin(croc.yaw)), cos = Math.abs(Math.cos(croc.yaw));
      const extentX = sin * CROC_SHAPE.halfLength + cos * CROC_SHAPE.halfWidth;
      const extentZ = cos * CROC_SHAPE.halfLength + sin * CROC_SHAPE.halfWidth;
      const inWater = Math.abs(croc.x) + extentX < 18 && Math.abs(croc.z) - extentZ > 3;
      if (inWater && distance(croc, event.dragTarget) < 0.5 && croc.y < sim.waterLevel() + 0.05) {
        croc.state = 'touristSubmerge'; tourist.state = 'submerged'; event.submergeAt = sim.time; event.submergeY = croc.y;
      }
    } else {
      const t = clamp((sim.time - event.submergeAt) / 1.05, 0, 1);
      croc.y = event.submergeY - smooth(t) * 1.8;
      if (t >= 1) { this.finish(event); return true; }
    }
    if (tourist.state !== 'passenger') {
      const aim = direction(croc.yaw);
      tourist.x = croc.x + aim.x * 1.7; tourist.z = croc.z + aim.z * 1.7;
      tourist.y = tourist.state === 'submerged' ? croc.y - 0.4 : croc.y - 0.12;
      if (croc.state === 'touristGrab') {
        const extraction = smooth((sim.time - event.grabbedAt) / 0.35);
        tourist.x = event.passenger.x + (tourist.x - event.passenger.x) * extraction;
        tourist.y = event.passenger.y + (tourist.y - event.passenger.y) * extraction;
        tourist.z = event.passenger.z + (tourist.z - event.passenger.z) * extraction;
      }
      tourist.yaw = croc.yaw;
    }
    return true;
  }

  finish(event, interrupted = false) {
    this.tourists.delete(event.tourist.id);
    this.active.delete(event.croc.id);
    event.croc.targetTouristId = null;
    if (!interrupted) { event.croc.state = 'retreat'; event.croc.cooldownUntil = this.sim.time + 7; }
  }

  spillLoot(vehicle, side) {
    pickupTypes.forEach((type, index) => {
      const targetX = index === 0 ? -22 : index === 1 ? 22 : (Math.sign(vehicle.x) || 1) * 24;
      const targetZ = side * (8 + index * 2);
      const spec = vehicle.spec || getVehicleSpec(vehicle.variant);
      const roof = vehicle.y + 2 * spec.halfHeight - spec.rideHeight;
      const position = { x: vehicle.x, y: roof + 0.3, z: vehicle.z };
      const flight = 1.5;
      this.spawnPickup(type, position, {
        x: (targetX - position.x) / flight,
        y: (1.5 - position.y + 4.905 * flight * flight) / flight,
        z: (targetZ - position.z) / flight,
      });
    });
  }

  spawnPickup(type, position, velocity = { x: 0, y: 0, z: 0 }) {
    if (!pickupTypes.includes(type)) return null;
    const body = this.sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z).setLinearDamping(0.02).setCcdEnabled(true));
    this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 0.2, 0.2).setMass(0.45).setRestitution(0.25).setFriction(0.6), body);
    body.setLinvel(velocity, true);
    const pickup = { id: `loot-${this.nextId++}`, type, ...position, expiresAt: this.sim.time + 60, body };
    this.pickups.set(pickup.id, pickup);
    return pickup;
  }

  removePickup(id) {
    const pickup = this.pickups.get(id);
    if (!pickup) return;
    this.sim.world.removeRigidBody(pickup.body);
    this.pickups.delete(id);
  }

  snapshot() {
    return {
      tourists: [...this.tourists.values()].filter((tourist) => tourist.state !== 'passenger').map(({ id, name, x, y, z, yaw, state }) => ({ id, name, x, y, z, yaw, state })),
      pickups: [...this.pickups.values()].map((pickup) => ({ id: pickup.id, type: pickup.type, ...pickup.body.translation() })),
    };
  }

  dispose() {
    for (const pickup of [...this.pickups.values()]) this.removePickup(pickup.id);
    this.active.clear(); this.tourists.clear();
  }
}
