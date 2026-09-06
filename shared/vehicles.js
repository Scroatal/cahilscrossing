// Research basis: complete Australian 2025 model-family sales, including 4x2
// where a family sells both drivetrains. See VEHICLE-RESEARCH.md for scope/sources.
// Shapes and dimensions below are original game art, not manufacturer CAD/specs.
const families = [
  ['ranger', 'Ford Ranger', 56555, 'ute', 0xb27737, 'modern', 'clamp', 'bar', [1, 1, 1]],
  ['hilux', 'Toyota HiLux', 51297, 'ute', 0xd7d7c9, 'rounded', 'swept', 'hex', [.97, .95, .97]],
  ['dmax', 'Isuzu D-Max', 26839, 'ute', 0xb55332, 'creased', 'swept', 'fang', [.98, .98, .99]],
  ['everest', 'Ford Everest', 26161, 'wagon', 0x7c8c83, 'modern', 'clamp', 'bar', [1, 1.04, .98]],
  ['prado', 'Toyota LandCruiser Prado', 26106, 'wagon', 0xb5a47b, 'box', 'round', 'slot', [.98, 1.07, .97]],
  ['triton', 'Mitsubishi Triton', 18900, 'ute', 0xc8c8c3, 'creased', 'split', 'shield', [.98, .98, 1]],
  ['shark', 'BYD Shark 6', 18073, 'ute', 0x526774, 'block', 'bar', 'wide', [1, 1.04, 1]],
  ['mux', 'Isuzu MU-X', 15458, 'wagon', 0xc0c5be, 'rounded', 'swept', 'fang', [.97, 1.02, .95]],
  ['bt50', 'Mazda BT-50', 14797, 'ute', 0x854840, 'rounded', 'slim', 'shield', [.97, .97, .98]],
  ['lc300', 'Toyota LandCruiser 300', 12290, 'wagon', 0xc8c6b6, 'block', 'split', 'wide', [1, 1.08, 1]],
  ['lc79', 'Toyota LandCruiser 79', 10301, 'ute', 0xd3c3a0, 'tray', 'round', 'slot', [.94, 1.05, .98]],
  ['cannon', 'GWM Cannon', 9888, 'ute', 0x505e6e, 'rounded', 'vertical', 'chrome', [.99, 1.02, .99]],
  ['navara', 'Nissan Navara', 7249, 'ute', 0xaaa596, 'creased', 'squared', 'v', [.97, .97, .97]],
  ['jimny', 'Suzuki Jimny', 7027, 'wagon', 0xa6ad55, 'shortbox', 'round', 'slot', [.83, .99, .73]],
  ['patrol', 'Nissan Patrol', 6263, 'wagon', 0xe0d5bc, 'rounded', 'squared', 'v', [1, 1.08, 1]],
  ['pajero', 'Mitsubishi Pajero Sport', 6052, 'wagon', 0x956e54, 'creased', 'split', 'shield', [.96, 1.03, .96]],
  ['amarok', 'Volkswagen Amarok', 5392, 'ute', 0x64787b, 'modern', 'squared', 'bar', [.99, 1.01, 1]],
  ['tank300', 'GWM Tank 300', 5035, 'wagon', 0xb27237, 'box', 'roundbar', 'bar', [.97, 1.06, .9]],
  ['t60', 'LDV T60 Max', 4301, 'ute', 0x803d32, 'creased', 'split', 'wide', [.98, 1, .99]],
  ['tasman', 'Kia Tasman', 4196, 'ute', 0x77856a, 'block', 'vertical', 'slot', [1, 1.06, 1]],
];

export const VEHICLE_CATALOG = Object.freeze(families.map(([id, name, sales2025, kind, color, bodyStyle, headlights, grille, scale], index) => Object.freeze({
  id, name, rank: index + 1, sales2025, kind, color, bodyStyle, headlights, grille,
  scale: Object.freeze(scale), halfLength: id === 'jimny' ? 2 : 2.55,
  halfWidth: id === 'jimny' ? 1.1 : 1.3, halfHeight: 1.55,
  rideHeight: .75, speed: 5.2 + (index % 4) * .35,
})));

export const TOUR_BUS = Object.freeze({
  id: 'tourbus', name: 'Top End Tourist Bus', kind: 'bus', rank: null, sales2025: null,
  color: 0xd7cfad, bodyStyle: 'coach', headlights: 'squared', grille: 'bar',
  scale: Object.freeze([1, 1, 1]), halfLength: 3.95, halfWidth: 1.3, halfHeight: 1.8,
  rideHeight: .75, speed: 4.3,
});

export const TRAFFIC_VEHICLES = Object.freeze([...VEHICLE_CATALOG, TOUR_BUS]);
const byId = new Map(TRAFFIC_VEHICLES.map(spec => [spec.id, spec]));
export function getVehicleSpec(id) {
  return byId.get(id === 'wagon' ? 'prado' : id === 'ute' ? 'lc79' : id) || VEHICLE_CATALOG[0];
}
