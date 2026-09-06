import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { createMudMaterial, createBarkMaterial, createRiverAtmosphere } from '../src/environment.js';

const digest = (texture) => createHash('sha256').update(texture.image.data).digest('hex');
const disposeMaterial = (material) => { material.userData.ownedTextures.forEach((texture) => texture.dispose()); material.dispose(); };

test('procedural mud and bark produce deterministic, distinct PBR maps without a DOM', () => {
  const mud = createMudMaterial({ size: 64 }), repeat = createMudMaterial({ size: 64 }), bark = createBarkMaterial({ size: 64 });
  try {
    assert.equal(typeof document, 'undefined');
    assert.equal(digest(mud.map), digest(repeat.map));
    assert.notEqual(digest(mud.map), digest(bark.map));
    for (const material of [mud, bark]) {
      assert.equal(material.map.colorSpace, THREE.SRGBColorSpace);
      assert.equal(material.normalMap.colorSpace, THREE.NoColorSpace);
      assert.equal(material.roughnessMap.colorSpace, THREE.NoColorSpace);
      assert.notEqual(digest(material.map), digest(material.roughnessMap));
      const roughness = material.roughnessMap.image.data.filter((_, index) => index % 4 === 1);
      assert.ok(Math.max(...roughness) - Math.min(...roughness) > 20, 'surface has variable roughness rather than painted-on shine');
      assert.ok(new Set(material.normalMap.image.data).size > 40, 'normal map contains real micro-surface variation');
    }
  } finally { [mud, repeat, bark].forEach(disposeMaterial); }
});

test('scenery stays outside navigation and fishing spots within a small draw budget', () => {
  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0x8d957b, 0.01); scene.fog = fog;
  const atmosphere = createRiverAtmosphere(scene, { terrainHeight: () => 1.2 });
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  try {
    assert.ok(atmosphere.group.children.length <= 12, 'instancing keeps additional main-pass draw calls bounded');
    for (const mesh of atmosphere.group.children.filter((entry) => entry.isInstancedMesh)) {
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix); point.setFromMatrixPosition(matrix);
        assert.ok([point.x, point.y, point.z].every(Number.isFinite));
        if (mesh.userData.region === 'outer-bank') assert.ok(Math.abs(point.x) >= 38, `${mesh.name} blocks the playable bank`);
        else {
          assert.ok(Math.abs(point.x) >= 18.5 && Math.abs(point.x) <= 20);
          assert.ok(Math.abs(point.z) >= (mesh.userData.region === 'distant-shore' ? 53 : 8));
        }
      }
    }
    const total = atmosphere.group.children.filter((entry) => entry.isInstancedMesh).reduce((sum, mesh) => sum + mesh.count, 0);
    atmosphere.setQuality('low');
    const reduced = atmosphere.group.children.filter((entry) => entry.isInstancedMesh).reduce((sum, mesh) => sum + mesh.count, 0);
    assert.ok(reduced < total * 0.5);
    atmosphere.update(1 / 60, 12, { position: { y: -1 } });
    assert.equal(atmosphere.group.children.find((entry) => entry.name === 'Distant warm river haze').visible, false);
    assert.equal(scene.fog, fog, 'land/underwater fog remains owned by the main renderer');
  } finally { atmosphere.dispose(); atmosphere.dispose(); }
  assert.ok(!scene.children.includes(atmosphere.group));
});
