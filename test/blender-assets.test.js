import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { createSimulation } from '../server/simulation.js';
import { SPECIES } from '../shared/constants.js';
import { SCENERY_SOLIDS, avoidScenery } from '../shared/scenery-solids.js';
import RAPIER from '@dimforge/rapier3d-compat';

const manifest=JSON.parse(await readFile(new URL('../public/assets/blender/manifest.json',import.meta.url),'utf8'));
globalThis.ProgressEvent ??= class {constructor(type,options={}){this.type=type;Object.assign(this,options);}};
async function parseAsset(id){
  const buffer=await readFile(new URL(`../public/assets/blender/${id}.glb`,import.meta.url));
  assert.equal(buffer.toString('utf8',0,4),'glTF');assert.equal(buffer.readUInt32LE(4),2);
  const length=buffer.readUInt32LE(12),json=JSON.parse(buffer.toString('utf8',20,20+length));
  const bin=buffer.subarray(28+length);
  // Headless rig test: image decoding is covered by the rendered browser check.
  // Retain original geometry, indices, bones, inverse binds and animations.
  json.buffers[0].uri=`data:application/octet-stream;base64,${bin.toString('base64')}`;
  json.images=[];json.textures=[];
  json.materials=(json.materials||[]).map(m=>({name:m.name,pbrMetallicRoughness:{baseColorFactor:[1,1,1,1]}}));
  const gltf=await new GLTFLoader().parseAsync(JSON.stringify(json),'');
  return {gltf,json,buffer};
}

test('all Blender exports load with finite meshes and normalized skin weights',async()=>{
  assert.equal(manifest.assets.length,40);
  for(const entry of manifest.assets){
    const {gltf,json,buffer}=await parseAsset(entry.id);
    assert.equal(buffer.length,entry.bytes,entry.id+' size drift');
    assert.equal(gltf.animations.length,entry.animations.length,entry.id+' clips');
    let skinCount=0;
    gltf.scene.traverse(o=>{
      if(!o.isMesh)return;
      for(const n of o.geometry.attributes.position.array)assert.ok(Number.isFinite(n),entry.id);
      if(o.isSkinnedMesh){
        skinCount++;assert.equal(o.skeleton.bones.length,entry.bones);
        const weights=o.geometry.attributes.skinWeight;
        for(let i=0;i<weights.count;i++)assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-4,entry.id+' weight normalization');
      }
    });
    if(entry.bones)assert.ok(skinCount>0,entry.id+' has skinned geometry');
    for(const animation of gltf.animations){assert.ok(animation.duration>0);for(const track of animation.tracks)for(const value of track.values)assert.ok(Number.isFinite(value));}
    if(json.images?.length)assert.ok(json.images.every(image=>image.bufferView!==undefined));
  }
});

test('rigs deform vertices, clones animate independently and rod sockets follow the blank',async()=>{
  for(const [id,clip] of [['fish_barra','struggle'],['croc_olive','lunge'],['angler_bush','run'],['rod_spin','flex']]){
    const {gltf}=await parseAsset(id),first=clone(gltf.scene),second=clone(gltf.scene);
    const mixer=new THREE.AnimationMixer(first);first.updateMatrixWorld(true);second.updateMatrixWorld(true);
    const before=[],after=[];
    first.traverse(o=>{if(o.isSkinnedMesh){for(let i=0;i<o.geometry.attributes.position.count;i+=31)before.push(o.getVertexPosition(i,new THREE.Vector3()).clone());}});
    mixer.clipAction(gltf.animations.find(a=>a.name===clip)).play();mixer.update(.24);first.updateMatrixWorld(true);
    first.traverse(o=>{if(o.isSkinnedMesh){for(let i=0;i<o.geometry.attributes.position.count;i+=31)after.push(o.getVertexPosition(i,new THREE.Vector3()).clone());}});
    assert.ok(after.some((p,i)=>p.distanceTo(before[i])>.001),id+' actually deforms');
    const skeletons=[];first.traverse(o=>{if(o.isSkinnedMesh)skeletons.push(o.skeleton);});
    second.traverse(o=>{if(o.isSkinnedMesh)assert.ok(skeletons.every(s=>s.bones[0]!==o.skeleton.bones[0]));});
    if(id==='rod_spin'){
      const rest=second.getObjectByName('tip_socket').getWorldPosition(new THREE.Vector3());
      assert.ok(rest.distanceTo(new THREE.Vector3(0,.18,-2.8))<.001,`tip rest ${rest.toArray()}`);
      assert.ok(first.getObjectByName('tip_socket').getWorldPosition(new THREE.Vector3()).distanceTo(rest)>.03);
      const rotation=second.getObjectByName('tip_socket').getWorldQuaternion(new THREE.Quaternion());
      assert.ok(rotation.angleTo(new THREE.Quaternion())<.001,'socket frame agrees with game axes');
    }
  }
});

test('rod purchase and selection require funds, shop proximity and ownership',async t=>{
  const sim=await createSimulation({npcCount:0});t.after(()=>sim.dispose());const p=sim.addPlayer('rod-buyer','Rod buyer');sim.time=10;
  assert.equal(sim.action(p.id,{kind:'equipRod',item:'estuary'}),false);
  p.beer=40;p.x=-25;p.z=10;
  assert.equal(sim.action(p.id,{kind:'buyRod',item:'baitcaster'}),true);assert.equal(p.beer,30);assert.equal(p.rodType,'baitcaster');
  assert.equal(sim.action(p.id,{kind:'buyRod',item:'baitcaster'}),false);assert.equal(p.beer,30);
  p.x=25;p.z=35;assert.equal(sim.action(p.id,{kind:'buyRod',item:'estuary'}),false);
  assert.equal(sim.action(p.id,{kind:'equipRod',item:'spin'}),true);
  assert.equal(sim.action(p.id,{kind:'equipRod',item:'__proto__'}),false);
  p.lifeState='grabbed';assert.equal(sim.action(p.id,{kind:'equipRod',item:'baitcaster'}),false);
  const state=sim.snapshot().players.find(x=>x.id===p.id);assert.deepEqual(state.ownedRods,['spin','baitcaster']);assert.equal(state.rodType,'spin');
});

test('all five species can spawn through the normal casting path',async t=>{
  const sim=await createSimulation({npcCount:0});t.after(()=>sim.dispose());const p=sim.addPlayer('species','Species');sim.time=10;
  const expected=[0,1,3,4,2],picks=[.4,.7,.8,.9,.98];
  for(let i=0;i<picks.length;i++){
    sim.random=()=>picks[i];p.fishId=null;p.heldFishId=null;
    assert.equal(sim.cast(p,.5),true);
    const f=sim.fish.get(p.fishId);assert.equal(f.species,SPECIES[expected[i]].name);sim.removeFish(f.id);
  }
});

test('supply counters and lookout rails have server solids and block predicted movement',async t=>{
  const sim=await createSimulation();t.after(()=>sim.dispose());sim.step();
  for(const b of SCENERY_SOLIDS){
    const hit=sim.world.castRay(new RAPIER.Ray({x:b.x,y:b.y+b.halfY+.3,z:b.z},{x:0,y:-1,z:0}),.6,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
    assert.ok(hit,b.name+' is solid');
    if(b.name==='canopy roof')continue;
    const x=b.x+(b.halfX+.6)*Math.cos(b.yaw),z=b.z-(b.halfX+.6)*Math.sin(b.yaw);
    const stopped=avoidScenery(x,z,b.x,b.z,.35);
    assert.ok(Math.hypot(stopped.x-b.x,stopped.z-b.z)>.3,b.name+' blocks the player');
  }
});
