import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const smooth = (t) => t * t * (3 - 2 * t);
const hash = (x, y, seed) => {
  let value = Math.imul(x ^ seed, 374761393) ^ Math.imul(y + seed, 668265263);
  value = Math.imul(value ^ value >>> 13, 1274126177);
  return ((value ^ value >>> 16) >>> 0) / 4294967295;
};
function rng(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
function noise(u, v, frequency, seed, verticalFrequency = frequency) {
  const x = u * frequency, y = v * verticalFrequency, ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const sample = (dx, dy) => hash((ix + dx) % frequency, (iy + dy) % verticalFrequency, seed);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(sample(0, 0), sample(1, 0), fx), THREE.MathUtils.lerp(sample(0, 1), sample(1, 1), fx), fy);
}
function dataTexture(data, size, { color = false, repeat = [1, 1] } = {}) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 8; texture.repeat.set(...repeat);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
function surfaceMaps(kind, size, seed, repeat) {
  const height = new Float32Array(size * size), color = new Uint8Array(size * size * 4), rough = new Uint8Array(color.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x, p = i * 4;
    const broad = noise(u, v, 4, seed), middle = noise(u, v, 16, seed + 9), grain = noise(u, v, 64, seed + 33);
    const grit = hash(x, y, seed + 91);
    let r, g, b, roughness;
    if (kind === 'mud') {
      const wet = smooth(clamp((noise(u, v, 3, seed + 47) - 0.48) * 4.5, 0, 1));
      const clod = Math.pow(Math.abs(middle - 0.5) * 2, 0.45);
      const fissure = Math.exp(-Math.abs(middle - 0.48) * 85) * (1 - wet);
      const mineral = (broad - 0.5) * 35 + (grain - 0.5) * 30 + (grit - 0.5) * 13 - fissure * 28;
      const damp = 1 - wet * 0.32;
      r = (169 + mineral) * damp; g = (146 + mineral * 0.88) * damp; b = (112 + mineral * 0.68) * damp;
      height[i] = broad * 0.14 + clod * 0.07 + grain * 0.035 + grit * 0.009 - fissure * 0.035;
      roughness = 0.92 - wet * 0.49 + (grain - 0.5) * 0.06;
    } else {
      const fibres = noise(u, v, 64, seed + 11, 4);
      const ridges = Math.pow(Math.abs(fibres - 0.5) * 2, 0.55);
      const peel = smooth(clamp((broad + middle * 0.35 - 0.56) * 3.6, 0, 1));
      const variation = (grain - 0.5) * 18 + (grit - 0.5) * 9;
      r = 97 + peel * 60 + variation - ridges * 21;
      g = 90 + peel * 57 + variation - ridges * 24;
      b = 72 + peel * 53 + variation - ridges * 22;
      height[i] = ridges * 0.12 + middle * 0.04 + grain * 0.018 + peel * 0.035;
      roughness = 0.83 + ridges * 0.12;
    }
    color[p] = clamp(r, 0, 255); color[p + 1] = clamp(g, 0, 255); color[p + 2] = clamp(b, 0, 255); color[p + 3] = 255;
    rough[p] = rough[p + 1] = rough[p + 2] = Math.round(clamp(roughness, 0.1, 1) * 255); rough[p + 3] = 255;
  }
  const normal = new Uint8Array(color.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (dx, dy) => height[((y + dy + size) % size) * size + (x + dx + size) % size];
    const nx = (at(-1, 0) - at(1, 0)) * 12, ny = (at(0, -1) - at(0, 1)) * 12;
    const length = Math.hypot(nx, ny, 1), p = (y * size + x) * 4;
    normal[p] = (nx / length * 0.5 + 0.5) * 255; normal[p + 1] = (ny / length * 0.5 + 0.5) * 255;
    normal[p + 2] = (1 / length * 0.5 + 0.5) * 255; normal[p + 3] = 255;
  }
  return {
    map: dataTexture(color, size, { color: true, repeat }),
    normalMap: dataTexture(normal, size, { repeat }),
    roughnessMap: dataTexture(rough, size, { repeat }),
  };
}

/** All maps use typed arrays: no DOM, downloaded assets or canvas dependency. */
export function createMudMaterial({ size = 512, seed = 819, repeat = [24, 72], vertexColors = true, ...options } = {}) {
  const maps = surfaceMaps('mud', size, seed, repeat);
  const material = new THREE.MeshStandardMaterial({ ...maps, roughness: 1, normalScale: new THREE.Vector2(0.65, 0.65), vertexColors, ...options });
  material.name = 'Layered alluvial mud'; material.userData.ownedTextures = Object.values(maps);
  return material;
}

export function createBarkMaterial({ size = 256, seed = 139, repeat = [2, 5], ...options } = {}) {
  const maps = surfaceMaps('bark', size, seed, repeat);
  const material = new THREE.MeshStandardMaterial({ ...maps, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8), ...options });
  material.name = 'Weathered paperbark'; material.userData.ownedTextures = Object.values(maps);
  return material;
}

function foliageTexture(size = 256) {
  const data = new Uint8Array(size * size * 4), random = rng(217), leaves = [];
  for (let branch = 0; branch < 8; branch++) {
    const angle = random() * Math.PI * 2;
    for (let n = 1; n <= 6; n++) for (const side of [-1, 1]) {
      const radius = n * 0.059, sideOffset = side * (0.024 + n * 0.006);
      leaves.push({ x: 0.5 + Math.cos(angle) * radius - Math.sin(angle) * sideOffset, y: 0.5 + Math.sin(angle) * radius + Math.cos(angle) * sideOffset,
        angle: angle + side * 0.75, length: 0.028 + random() * 0.027, width: 0.009 + random() * 0.008, shade: random() });
    }
  }
  for (const leaf of leaves) {
    const radius = leaf.length + 0.01;
    for (let y = Math.max(0, Math.floor((leaf.y - radius) * size)); y < Math.min(size, Math.ceil((leaf.y + radius) * size)); y++) {
      for (let x = Math.max(0, Math.floor((leaf.x - radius) * size)); x < Math.min(size, Math.ceil((leaf.x + radius) * size)); x++) {
        const dx = (x + 0.5) / size - leaf.x, dy = (y + 0.5) / size - leaf.y;
        const along = (dx * Math.cos(leaf.angle) + dy * Math.sin(leaf.angle)) / leaf.length;
        const across = (-dx * Math.sin(leaf.angle) + dy * Math.cos(leaf.angle)) / leaf.width;
        const oval = along * along + across * across;
        if (oval >= 1) continue;
        const vein = Math.exp(-Math.abs(across) * 25) * 13, p = (y * size + x) * 4;
        data[p] = 73 + leaf.shade * 43 + vein; data[p + 1] = 85 + leaf.shade * 39 + vein;
        data[p + 2] = 45 + leaf.shade * 28; data[p + 3] = clamp((1 - oval) * 9, 0, 1) * 255;
      }
    }
  }
  const texture = dataTexture(data, size, { color: true }); texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function softTexture(size = 64, irregular = false) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    const radius = Math.hypot(dx, dy), p = (y * size + x) * 4;
    const variation = irregular ? 0.72 + noise(x / size, y / size, 5, 122) * 0.5 : 1;
    data[p] = data[p + 1] = data[p + 2] = 255;
    data[p + 3] = Math.pow(clamp(1 - radius * variation, 0, 1), irregular ? 1.2 : 2.4) * 255;
  }
  const texture = dataTexture(data, size); texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function grassGeometry(blades = 5) {
  const positions = [], uvs = [];
  for (let blade = 0; blade < blades; blade++) {
    const a = blade / blades * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const points = [[-0.035, 0, 0], [0.035, 0, 0], [-0.018, 0.55, 0.085], [0.018, 0.55, 0.085], [0, 1, 0.22]];
    for (const index of [0, 1, 2, 1, 3, 2, 2, 3, 4]) {
      const [x, y, z] = points[index]; positions.push(x * ca + z * sa, y, -x * sa + z * ca); uvs.push(x * 10 + 0.5, y);
    }
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geometry.computeVertexNormals(); return geometry;
}

export function createRiverAtmosphere(scene, { terrainHeight = () => 1.2, quality = 'high' } = {}) {
  const group = new THREE.Group(); group.name = 'Top End river atmosphere'; scene.add(group);
  const random = rng(5701), dummy = new THREE.Object3D(), meshes = [], ownedTextures = new Set(), timeUniform = { value: 0 };
  const leafMap = foliageTexture(), softMap = softTexture(), patchMap = softTexture(128, true);
  [leafMap, softMap, patchMap].forEach((map) => ownedTextures.add(map));
  const bark = createBarkMaterial({ size: 256 }); bark.userData.ownedTextures.forEach((map) => ownedTextures.add(map));
  const leafMaterial = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.4, roughness: 0.9, side: THREE.DoubleSide, color: 0xb9b79b });
  leafMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.riverWindTime = timeUniform;
    shader.vertexShader = `uniform float riverWindTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.x += sin(riverWindTime * 0.75 + instanceMatrix[3].x * 0.19 + instanceMatrix[3].z * 0.11) * 0.045 * uv.y;');
  };
  leafMaterial.customProgramCacheKey = () => 'river-foliage-wind-1';
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x73804f, roughness: 0.92, side: THREE.DoubleSide });
  const reedMaterial = new THREE.MeshStandardMaterial({ color: 0x687449, roughness: 0.9, side: THREE.DoubleSide });
  const cylinder = new THREE.CylinderGeometry(0.65, 1, 1, 6), leafPlane = new THREE.PlaneGeometry(1, 1);
  const branchData = [], rootData = [], leafData = [], reeds = [], tussocks = [], litter = [], patches = [];
  const scenicHeight = (x, z) => {
    const distance = Math.abs(x) - 18, exterior = clamp((distance - 22) / 20, 0, 1);
    return 1.2 + Math.max(0, distance - 22) * 0.04 + Math.sin(z * 0.09 + distance * 0.23) * 0.35 * exterior;
  };
  const cylinderTransform = (from, to, radius) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), delta = b.clone().sub(a);
    dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
    dummy.scale.set(radius, delta.length(), radius); dummy.updateMatrix(); return dummy.matrix.clone();
  };
  const transform = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); return dummy.matrix.clone();
  };
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? -1 : 1, x = side * (48 + random() * 47), z = (random() - 0.5) * 390;
    if (Math.abs(z) < 12) continue;
    const y = scenicHeight(x, z), height = 5.5 + random() * 8, lean = (random() - 0.5) * 2.2;
    branchData.push(cylinderTransform([x, y, z], [x + lean, y + height, z + 0.9], 0.18 + random() * 0.2));
    for (let limb = 0; limb < 4; limb++) {
      const angle = random() * Math.PI * 2, endX = x + lean + Math.cos(angle) * (1.5 + random() * 2), endZ = z + Math.sin(angle) * 3;
      const endY = y + height - 0.8 + random() * 2;
      branchData.push(cylinderTransform([x + lean * 0.6, y + height * 0.65, z], [endX, endY, endZ], 0.07 + random() * 0.075));
      for (let leaf = 0; leaf < 6; leaf++) {
        leafData.push(transform(endX + (random() - 0.5) * 2.5, endY + (random() - 0.5) * 1.8, endZ + (random() - 0.5) * 2.5,
          2.4 + random() * 1.8, 1.6 + random() * 1.4, 1, random() * Math.PI, random() * Math.PI * 2, random()));
      }
    }
    for (let root = 0; root < 5; root++) {
      const angle = root / 5 * Math.PI * 2, ex = x + Math.cos(angle) * 1.8, ez = z + Math.sin(angle) * 1.8;
      rootData.push(cylinderTransform([x, y + 0.85, z], [ex, scenicHeight(ex, ez) + 0.025, ez], 0.055 + random() * 0.045));
    }
  }
  for (let i = 0; i < 900; i++) {
    const side = i % 2 ? -1 : 1, x = side * (40 + random() * 52), z = (random() - 0.5) * 390;
    if (Math.abs(z) < 10) continue;
    tussocks.push(transform(x, scenicHeight(x, z), z, 0.9 + random() * 1.5, 0.25 + random() * 0.6, 1.2, 0, random() * 6.28));
    if (i % 3 === 0) litter.push(transform(x, scenicHeight(x, z) + 0.025, z, 0.8 + random(), 0.8 + random(), 1, -Math.PI / 2, 0, random() * 6.28));
  }
  for (let i = 0; i < 520; i++) {
    const side = i % 2 ? -1 : 1, z = (i % 4 < 2 ? -1 : 1) * (53 + random() * 144), x = side * (18.55 + random() * 1.05);
    reeds.push(transform(x, terrainHeight(x, z), z, 0.8 + random() * 0.8, 0.3 + random() * 0.8, 1, 0, random() * 6.28));
  }
  for (let i = 0; i < 70; i++) {
    const side = i % 2 ? -1 : 1, x = side * (19.15 + random() * 0.35), z = (i % 4 < 2 ? -1 : 1) * (8 + random() * 160);
    patches.push(transform(x, terrainHeight(x, z) + 0.012, z, 0.6 + random() * 0.4, 1 + random() * 2.5, 1, -Math.PI / 2));
  }
  function instances(name, geometry, material, matrices, { region, shadows = false, lowFraction = 0.42, tint = true } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length); mesh.name = name;
    matrices.forEach((matrix, index) => { mesh.setMatrixAt(index, matrix); if (tint) mesh.setColorAt(index, new THREE.Color().setHSL(0.17 + random() * 0.05, 0.1 + random() * 0.13, 0.56 + random() * 0.3)); });
    mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.userData = { region, fullCount: matrices.length, lowFraction };
    mesh.computeBoundingSphere(); group.add(mesh); meshes.push(mesh); return mesh;
  }
  instances('Paperbark limbs', cylinder, bark, branchData, { region: 'outer-bank', shadows: true });
  instances('Mangrove buttress roots', cylinder, bark, rootData, { region: 'outer-bank' });
  instances('Varied leaf clusters', leafPlane, leafMaterial, leafData, { region: 'outer-bank', shadows: true, lowFraction: 0.35 });
  instances('Riverbank tussocks', grassGeometry(5), grassMaterial, tussocks, { region: 'outer-bank', lowFraction: 0.3 });
  instances('Distant shoreline reeds', grassGeometry(3), reedMaterial, reeds, { region: 'distant-shore' });
  const litterMaterial = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.4, color: 0x8e754f, roughness: 1, side: THREE.DoubleSide });
  instances('Dry leaf litter', leafPlane, litterMaterial, litter, { region: 'outer-bank', lowFraction: 0.25 });
  const wetMaterial = new THREE.MeshStandardMaterial({ color: 0x493b29, alphaMap: patchMap, transparent: true, opacity: 0.2, roughness: 0.28, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  instances('Damp shoreline patches', leafPlane, wetMaterial, patches, { region: 'shore', tint: false });

  const mistPositions = new Float32Array(26 * 3), dustPositions = new Float32Array(100 * 3);
  for (let i = 0; i < 26; i++) { mistPositions[i * 3] = (i % 2 ? -1 : 1) * (48 + random() * 80); mistPositions[i * 3 + 1] = 5 + random() * 11; mistPositions[i * 3 + 2] = (random() - 0.5) * 420; }
  for (let i = 0; i < 100; i++) { dustPositions[i * 3] = (i % 2 ? -1 : 1) * (24 + random() * 55); dustPositions[i * 3 + 1] = 1.8 + random() * 5; dustPositions[i * 3 + 2] = (random() - 0.5) * 190; }
  const mistGeometry = new THREE.BufferGeometry(); mistGeometry.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
  const mist = new THREE.Points(mistGeometry, new THREE.PointsMaterial({ map: softMap, color: 0xc6c4af, size: 42, opacity: 0.038, transparent: true, depthWrite: false, fog: true })); mist.name = 'Distant warm river haze'; group.add(mist);
  const dustGeometry = new THREE.BufferGeometry(); dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ map: softMap, color: 0xe1cf9b, size: 0.055, opacity: 0.32, transparent: true, depthWrite: false, fog: true })); dust.name = 'Sparse sunlit insects'; group.add(dust);
  let currentQuality = quality, disposed = false;
  function setQuality(next) {
    currentQuality = next === 'low' ? 'low' : 'high';
    for (const mesh of meshes) { mesh.count = currentQuality === 'low' ? Math.ceil(mesh.userData.fullCount * mesh.userData.lowFraction) : mesh.userData.fullCount; mesh.castShadow = currentQuality === 'high' && ['Paperbark limbs', 'Varied leaf clusters'].includes(mesh.name); }
    mistGeometry.setDrawRange(0, currentQuality === 'low' ? 10 : 26);
    dust.visible = currentQuality === 'high';
  }
  setQuality(quality);
  return {
    group,
    update(dt, time, camera) {
      if (disposed) return;
      timeUniform.value = time;
      const underwater = (camera?.position.y ?? 2) < 0;
      mist.visible = !underwater; dust.visible = !underwater && currentQuality === 'high';
      mist.position.z = Math.sin(time * 0.015) * 4;
      dust.position.x = Math.sin(time * 0.19) * 0.6; dust.position.y = Math.sin(time * 0.33) * 0.12;
    },
    setQuality,
    dispose() {
      if (disposed) return; disposed = true; scene.remove(group);
      const geometries = new Set(), materials = new Set();
      group.traverse((object) => { if (object.geometry) geometries.add(object.geometry); if (object.material) materials.add(object.material); });
      geometries.forEach((geometry) => geometry.dispose()); materials.forEach((material) => material.dispose()); ownedTextures.forEach((texture) => texture.dispose());
    },
  };
}
