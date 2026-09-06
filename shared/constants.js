export const WORLD = Object.freeze({ riverHalfWidth: 18, riverHalfLength: 110, bankHeight: 1.2, causewayHeight: 0.5, causewayHalfWidth: 3, minX: -37, maxX: 37, minZ: -50, maxZ: 50 });
export const ESKIES = Object.freeze([{ x: -25, y: 1.2, z: 10 }, { x: 25, y: 1.2, z: -10 }]);
export const SPECIES = Object.freeze([
  { name: 'Barramundi', value: 6, size: 1.25, strength: 1.2 },
  { name: 'Mullet', value: 3, size: 0.8, strength: 0.8 },
  { name: 'Million Dollar Barra', value: 18, size: 1.7, strength: 1.55 },
  { name: 'Mangrove Jack', value: 8, size: 1.05, strength: 1.35 },
  { name: 'Threadfin Salmon', value: 10, size: 1.45, strength: 1.45 },
]);
export const TICK_RATE = 30;
export const SNAPSHOT_RATE = 15;
export const ROUND_SECONDS = 300;
export const DEFAULT_MAX_PLAYERS = 16;
export const DEFAULT_ROOM_CODE = 'flesh';
export const CROC_SHAPE = Object.freeze({ halfLength: 2.4, halfWidth: 0.7, halfHeight: 0.4 });
export const waterHeight = (tide = 0.2) => 0.3 + tide * 0.32;
