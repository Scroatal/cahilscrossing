import * as THREE from 'three';
import { createAsset, assetTemplate, tickAsset } from './blender-assets.js';
import { makeEsky, makeRod, makePickup } from './models.js';
import { ESKIES } from '../shared/constants.js';

function place(parent, id, pos = [0, 0, 0], scale = 1) {
  const object = createAsset(id); if (!object) return null;
  object.position.set(...pos); object.scale.setScalar(scale); parent.add(object); return object;
}
export function buildBlenderCrossing(world) {
  const g = new THREE.Group(); g.name = 'Blender crossing and supply points'; world.scene.add(g);
  place(g, 'crossing'); place(g, 'lookout'); place(g, 'camp_details', [0,1.2,0]);
  world.eskies = [];
  for (const [i,e] of ESKIES.entries()) {
    const shop = new THREE.Group(); shop.position.set(e.x,e.y,e.z); shop.rotation.y = i ? -2.2 : .8; g.add(shop);
    place(shop, 'supply_stall');
    const esky = makeEsky(); shop.add(esky); world.eskies.push(esky);
    for (let j = 0; j < 3; j++) {
      place(shop,'can',[-.44+j*.22,1.09,.06]);
      place(shop,'bait_tub',[-1+j*.38,.94,-1.8],.8);
      const rod=makeRod(['spin','baitcaster','estuary'][j]); rod.position.set(1.42,.32,-1.8+j*.27);rod.rotation.x=Math.PI/2;rod.scale.setScalar(.77);shop.add(rod);
    }
    place(shop,'tackle_box',[-.58,.33,-2.34],.8);
    for (let j=0;j<4;j++) place(shop,'repellent',[-.1+j*.28,1.4,-2.34],.7);
    place(shop,'bucket',[-1.23,0,-.55]);
    const reel=makePickup('winch');reel.position.set(.67,.91,-1.81);reel.scale.setScalar(.65);shop.add(reel);
    const title=world.makeSign([{text:'ESKY EMPORIUM',size:78},{text:'E  BANK FISH   /   B  BUY GEAR',size:35}],3.4,.63);
    // Keep only the sign face here; canopy supplies its supports.
    title.position.set(0,.16,-.64); shop.add(title);
    const prices=world.makeSign([{text:'CREEK SPIN  FREE',size:46},{text:'BAITCASTER  10 VB',size:46},{text:'HEAVY ESTUARY  14 VB',size:46}],1,.83,'#243b29','#e5d7a5');
    prices.position.set(-1,-1.01,-1.45);shop.add(prices);
  }
  const crossing=world.makeSign([{text:'CAHILLS CROSSING',size:82},{text:'EAST ALLIGATOR RIVER',size:44},{text:'KAKADU  /  NORTHERN TERRITORY',size:28}],4.8,2);
  crossing.position.set(-24.5,1.2,-7.4);crossing.rotation.y=.38;g.add(crossing);
  const warning=world.makeSign([{text:'!  CROCODILES',size:80},{text:'THEY WERE HERE FIRST.',size:43},{text:'KEEP YOUR MATES CLOSER.',size:36}],2.6,1.6,'#b99645','#282d23');
  warning.position.set(23.6,1.2,6.7);warning.rotation.y=-1.2;g.add(warning);
  world.crossing=g;
}
export function buildBlenderVegetation(world) {
  let seed=2111; const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const group=new THREE.Group();group.name='Blender instanced riparian vegetation';world.scene.add(group);
  const transform=new THREE.Object3D(),matrix=new THREE.Matrix4();
  const meshes=[],wind={value:0};
  for (const [id,count] of [['tree_paperbark',200],['tree_palm',35],['tree_pandanus',55],['reeds',180],['grass',220],['shrub',130]]) {
    const template=assetTemplate(id);if(!template)continue;
    const placements=[];
    for(let i=0;i<count;i++){
      const side=i%2?1:-1,tree=id.startsWith('tree_');
      const distance=tree?22+rand()*90:1.2+rand()*70,x=side*(18+distance),z=(rand()-.5)*350;
      if(Math.abs(z)<8 || (Math.abs(x)<38 && Math.abs(z)<51))continue;
      const y=1.2+Math.max(0,distance-22)*.04+Math.sin(z*.09+distance*.23)*.35*Math.min(1,Math.max(0,(distance-22)/20));
      transform.position.set(x,y,z);transform.rotation.set(0,rand()*Math.PI*2,0);transform.scale.setScalar(tree?.85+rand()*.9:.8+rand()*1.3);transform.updateMatrix();placements.push(transform.matrix.clone());
    }
    template.scene.updateMatrixWorld(true);
    template.scene.traverse(o=>{
      if(!o.isMesh)return;
      if(o.material.name.startsWith('Leaf sprays')){
        o.material.alphaToCoverage=true;o.material.forceSinglePass=true;
        o.material.onBeforeCompile=shader=>{
          shader.uniforms.bankWind=wind;
          shader.vertexShader='uniform float bankWind;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x += sin(bankWind*1.1 + position.y*.9 + position.z*.7)*.055*clamp(position.y/5.,0.,1.);');
        };
        o.material.customProgramCacheKey=()=> 'cahills-leaf-wind-v1';
      }
      const inst=new THREE.InstancedMesh(o.geometry,o.material,placements.length);inst.name=id;
      placements.forEach((m,i)=>inst.setMatrixAt(i,matrix.multiplyMatrices(m,o.matrixWorld)));
      inst.castShadow=true;inst.receiveShadow=true;inst.userData.fullCount=placements.length;group.add(inst);meshes.push(inst);
    });
  }
  world.blenderVegetation={group,update(time){wind.value=time;},setQuality(quality){for(const m of meshes)m.count=Math.ceil(m.userData.fullCount*(quality==='low'?.4:quality==='medium'?.7:1));}};
}
export function updateBlenderEskies(world,snapshot,dt){
  for(const esky of world.eskies||[]){
    tickAsset(esky,dt,'idle');
    const position=esky.getWorldPosition(new THREE.Vector3());
    const near=snapshot?.players?.some(p=>p.heldFishId&&Math.hypot(p.x-position.x,p.z-position.z)<3.5);
    const lid=esky.userData.bones?.Lid;if(lid){esky.userData.lidAngle=THREE.MathUtils.damp(esky.userData.lidAngle||0,near?-1.05:0,5,dt);lid.rotation.x=esky.userData.lidAngle;}
  }
}
