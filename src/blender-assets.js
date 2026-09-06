import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const templates = new Map();
const loader = new GLTFLoader();
export const assetStatus = { ready: false, loaded: 0, total: 0, failed: [], version: null };
export let assetManifest;
let loading;
export function loadBlenderAssets(onProgress = () => {}) {
  return loading ??= (async () => {
    const response = await fetch('/assets/blender/manifest.json');
    if (!response.ok) throw new Error(`Asset catalogue: HTTP ${response.status}`);
    assetManifest = await response.json(); assetStatus.version = assetManifest.version;
    assetStatus.total = assetManifest.assets.length;
    // Bounded parallel decoding avoids a large upload/texture spike on startup.
    const queue = [...assetManifest.assets];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const entry = queue.shift();
        try {
          const gltf = await loader.loadAsync(entry.url);
          gltf.scene.traverse(o => {
            if (o.isMesh) {
              o.castShadow = true; o.receiveShadow = true;
              o.geometry.userData.blenderShared = true;
              // Animated bounds can exceed their bind pose; small actors need
              // stable visibility through jaw opening and overhead casting.
              if (o.isSkinnedMesh) o.frustumCulled = false;
            }
          });
          templates.set(entry.id, { ...gltf, entry }); assetStatus.loaded++;
        } catch (error) { assetStatus.failed.push(entry.id); console.error(`Blender asset ${entry.id}`, error); }
        onProgress({ ...assetStatus });
      }
    }));
    assetStatus.ready = assetStatus.failed.length === 0;
    return assetStatus;
  })();
}
export const hasAsset = id => templates.has(id);
export function assetTemplate(id) { return templates.get(id); }
export function createAsset(id, { color } = {}) {
  const template = templates.get(id); if (!template) return null;
  const root = new THREE.Group(); root.name = id;
  const model = cloneSkeleton(template.scene); root.add(model);
  const bones = {}, ownedMaterials = [];
  model.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (color && o.isMesh) {
      const tint = m => {
        if (!m.name.startsWith('Shirt')) return m;
        const copy = m.clone(); copy.color.set(color); ownedMaterials.push(copy); return copy;
      };
      o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
    }
  });
  const mixer = template.animations.length ? new THREE.AnimationMixer(model) : null;
  const actions = Object.fromEntries(template.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  root.userData = { blender: true, assetId: id, model, bones, mixer, actions, ownedMaterials, sockets: {} };
  for (const name of ['tip_socket', 'reel_socket', 'mouth_socket', 'grip_socket', 'left_grip_socket']) {
    const socket = model.getObjectByName(name);
    if (socket) root.userData.sockets[name] = socket;
  }
  playClip(root, 'idle', 0);
  return root;
}
export function playClip(root, name, fade = .14) {
  const data = root?.userData;
  const next = data?.actions?.[name];
  if (!next || data.clip === name) return;
  const previous = data.actions[data.clip];
  next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
  if (previous && fade) previous.crossFadeTo(next, fade, false);
  else previous?.stop();
  data.clip = name;
}
export function tickAsset(root, dt, clip) {
  if (!root?.userData.blender) return false;
  if (clip) playClip(root, clip);
  root.userData.mixer?.update(dt); return true;
}
export function releaseAsset(root) {
  root?.traverse(o => {
    if (o.userData.mixer) { o.userData.mixer.stopAllAction(); o.userData.mixer.uncacheRoot(o.userData.model); }
    for (const m of o.userData.ownedMaterials || []) {for(const texture of m.userData.ownedTextures||[])texture.dispose();m.dispose();}
    if (o.isSkinnedMesh) o.skeleton.dispose();
    if (o.geometry && !o.geometry.userData.blenderShared) o.geometry.dispose();
  });
  root?.removeFromParent();
}
export const fishAssetId = species => {
  const text = String(species).toLowerCase();
  return text.includes('mullet') ? 'fish_mullet' : text.includes('million') ? 'fish_trophy' : text.includes('jack') ? 'fish_jack' : text.includes('threadfin') ? 'fish_threadfin' : text.includes('scraps') ? 'chum' : 'fish_barra';
};
export const rodAssetId = type => ({ spin: 'rod_spin', baitcaster: 'rod_baitcaster', estuary: 'rod_estuary' })[type] || 'rod_spin';
export function variation(id, count) { let n = 0; for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n % count; }

export function poseBlenderAngler(root, pose) {
  const d = root.userData; d.castPose = pose;
  if (!d.blender || !d.bones.Spine || pose.windup + pose.follow < .001) return;
  d.bones.Spine.rotation.set(pose.body, pose.twist, pose.roll * .2);
  d.bones.ArmR.rotation.set(pose.arm, pose.windup * .14, pose.roll);
  d.bones.ArmL.rotation.set(pose.arm * .82, -pose.windup * .1, -pose.roll * .6);
  d.rod.rotation.x = pose.rod - pose.body - pose.arm;
}
export function animateBlenderActor(root, state, dt, moving = false, serverTime = Infinity) {
  if (!root.userData.blender) return;
  const d = root.userData;
  if (d.bones.Spine) {
    const life = state.lifeState || state.state;
    const clip = ['grabbed','dragged','submerged','grab','drag'].includes(life) || state.stunUntil > serverTime ? 'grabbed' : state.counterUntil>serverTime ? 'slap' :
      state.activity === 'celebrating' ? 'celebrate' : ['panicking','scrambling'].includes(state.activity) ? 'panic' :
      Math.hypot(state.vx || 0, state.vz || 0) > 4 ? 'run' : moving ? 'walk' : state.reeling ? 'reel' : 'idle';
    tickAsset(root, dt, clip);
    if (d.castPose) poseBlenderAngler(root, d.castPose);
    if (!(d.castPose?.windup + d.castPose?.follow > .001)) d.rod.rotation.x = .13;
    animateRod(d.rod, dt, state.reeling, state.tension || 0);
  } else if (d.assetId.startsWith('fish_')) {
    tickAsset(root, dt, state.state === 'held' ? 'held' : ['thrown','chum'].includes(state.state) ? 'flop' : state.state === 'hooked' ? 'struggle' : 'swim');
  }
}
export function animateRod(rod, dt, reeling, tension) {
  if (!rod?.userData.blender) return;
  tickAsset(rod, dt, reeling ? 'reel' : 'idle');
  for (let i = 1; i <= 4; i++) {
    const b = rod.userData.bones[`Blank${i}`];
    if (b) b.rotation.x = THREE.MathUtils.clamp(tension, 0, 1) * (.045 + i * .018);
  }
  rod.updateMatrixWorld(true);
}
