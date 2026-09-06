import { ESKIES } from './constants.js';
import { RIVER_ROCKS } from './river-rocks.js';
import { avoidScenery } from './scenery-solids.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const finite = (n, fallback = 0) => typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const approach = (value, target, amount) => value < target ? Math.min(target, value + amount) : Math.max(target, value - amount);
export const PLAYER_RADIUS = 0.35;
export const NPC_SPEED_MULTIPLIER = 0.8;
export const FISHING_EDGE_REACH = 0.65;

/** Stand with your feet at a bank or causeway edge to lift a hooked fish. */
export function isAtFishingEdge({ x, z }) {
  const dry = Math.abs(x) >= 18 + PLAYER_RADIUS - 1e-6 || Math.abs(z) <= 3 - PLAYER_RADIUS + 1e-6;
  const distanceToWater = Math.hypot(Math.max(0, Math.abs(x) - 18), Math.max(0, 3 - Math.abs(z)));
  return dry && distanceToWater <= FISHING_EDGE_REACH;
}

/** Height of the actual solid terrain; -4 is the riverbed, not the water surface. */
export function terrainHeight(x, z) {
  if (Math.abs(z) <= 3) return 0.5 + clamp((Math.abs(x) - 16) / 4, 0, 1) * 0.7;
  return Math.abs(x) >= 18 ? 1.2 : -4;
}

/** Pure shared movement used for authoritative simulation and local prediction. */
export function stepPlayerMovement(state, input = {}, dt = 1 / 30) {
  dt = clamp(finite(dt, 1 / 30), 0, 0.1);
  let x = finite(state.x), z = finite(state.z), vx = finite(state.vx), vz = finite(state.vz);
  if (state.lifeState && state.lifeState !== 'active') return { x, y: finite(state.y), z, vx: 0, vz: 0, pushX: 0, pushZ: 0 };
  let pushX = clamp(finite(state.pushX), -20, 20), pushZ = clamp(finite(state.pushZ), -20, 20);
  const forward = clamp(finite(input.forward), -1, 1), strafe = clamp(finite(input.strafe), -1, 1);
  const yaw = finite(input.yaw, finite(state.yaw)), divisor = Math.max(1, Math.hypot(forward, strafe));
  const speed = (state.heldFishId ? 7.8 : 8.8) * (state.speedBoost ? 1.35 : 1) * (state.isBot ? NPC_SPEED_MULTIPLIER : 1);
  const targetX = (Math.sin(yaw) * forward + Math.cos(yaw) * strafe) / divisor * speed;
  const targetZ = (-Math.cos(yaw) * forward + Math.sin(yaw) * strafe) / divisor * speed;
  const acceleration = forward || strafe ? 80 : 95;
  vx = approach(vx, targetX, acceleration * dt); vz = approach(vz, targetZ, acceleration * dt);
  const attemptedX = x + (vx + pushX) * dt, attemptedZ = z + (vz + pushZ) * dt;
  let nextX = clamp(attemptedX, -36, 36), nextZ = clamp(attemptedZ, -48, 48);
  const edge = 18 + PLAYER_RADIUS, roadEdge = 3 - PLAYER_RADIUS;
  if (Math.abs(nextX) < edge && Math.abs(nextZ) > roadEdge) {
    if (Math.abs(x) >= edge - 1e-6 || (Math.abs(z) > roadEdge && edge - Math.abs(x) <= Math.abs(z) - roadEdge)) { nextX = x < 0 ? -edge : edge; vx = 0; }
    else { nextZ = z < 0 ? -roadEdge : roadEdge; vz = 0; }
  }
  for (const e of ESKIES) {
    const halfX = 0.85 + PLAYER_RADIUS, halfZ = 0.6 + PLAYER_RADIUS;
    if (Math.abs(nextX - e.x) < halfX && Math.abs(nextZ - e.z) < halfZ) {
      if (Math.abs(x - e.x) >= halfX) { nextX = e.x + Math.sign(x - e.x) * halfX; vx = 0; }
      else { nextZ = e.z + (Math.sign(z - e.z) || 1) * halfZ; vz = 0; }
    }
  }
  // The same bank rocks exist in Rapier and the renderer. Expand their hull
  // bounds by the player radius so local prediction and server movement agree.
  for (const rock of RIVER_ROCKS) {
    const halfX = rock.halfExtents.x + PLAYER_RADIUS, halfZ = rock.halfExtents.z + PLAYER_RADIUS;
    if (Math.abs(nextX - rock.x) < halfX && Math.abs(nextZ - rock.z) < halfZ) {
      if (Math.abs(x - rock.x) >= halfX) { nextX = rock.x + (Math.sign(x - rock.x) || 1) * halfX; vx = 0; }
      else if (Math.abs(z - rock.z) >= halfZ) { nextZ = rock.z + (Math.sign(z - rock.z) || 1) * halfZ; vz = 0; }
      else if (halfX - Math.abs(nextX - rock.x) < halfZ - Math.abs(nextZ - rock.z)) { nextX = rock.x + (Math.sign(nextX - rock.x) || 1) * halfX; vx = 0; }
      else { nextZ = rock.z + (Math.sign(nextZ - rock.z) || 1) * halfZ; vz = 0; }
    }
  }
  const clear=avoidScenery(x,z,nextX,nextZ,PLAYER_RADIUS);
  if(Math.abs(clear.x-nextX)>.0001)vx=0;if(Math.abs(clear.z-nextZ)>.0001)vz=0;
  nextX=clear.x;nextZ=clear.z;
  if (nextX === -36 || nextX === 36) vx = 0;
  if (nextZ === -48 || nextZ === 48) vz = 0;
  pushX = Math.abs(nextX - attemptedX) > 1e-5 ? 0 : pushX * Math.exp(-5 * dt);
  pushZ = Math.abs(nextZ - attemptedZ) > 1e-5 ? 0 : pushZ * Math.exp(-5 * dt);
  return { x: nextX, y: terrainHeight(nextX, nextZ), z: nextZ, vx, vz, pushX, pushZ };
}
