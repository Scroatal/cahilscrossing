import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadBlenderAssets, assetManifest, createAsset, tickAsset, playClip, releaseAsset, assetStatus } from './blender-assets.js';

const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
const scene=new THREE.Scene();scene.background=new THREE.Color(0x929c87);
scene.add(new THREE.HemisphereLight(0xdceadd,0x5b533d,2));
for(const [x,y,z,power] of [[-4,8,-6,2.8],[5,4,2,1.8]]){const light=new THREE.DirectionalLight(0xffedcc,power);light.position.set(x,y,z);scene.add(light);}
const camera=new THREE.PerspectiveCamera(38,1,.01,1600),controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
const ground=new THREE.Mesh(new THREE.PlaneGeometry(1500,1500),new THREE.MeshStandardMaterial({color:0x686e56,roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.28;scene.add(ground);
const group=new THREE.Group();scene.add(group);
let current,entry,playing=true,previous=performance.now(),error=null;
const select=document.querySelector('#animation');
function choose(id){
  if(current)releaseAsset(current);
  entry=assetManifest.assets.find(a=>a.id===id);if(!entry)return;
  current=createAsset(id);if(!current)return;group.add(current);
  current.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(current),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const halfFov=Math.min(THREE.MathUtils.degToRad(19),Math.atan(Math.tan(THREE.MathUtils.degToRad(19))*camera.aspect));
  const radius=size.length()*.53/Math.sin(halfFov);
  controls.target.copy(center);camera.position.set(center.x+radius*.64,center.y+radius*.32,center.z-radius*.83);camera.near=Math.min(.05,radius/100);camera.far=Math.max(100,radius*8);camera.updateProjectionMatrix();controls.update();
  ground.position.y=box.min.y-.015;group.rotation.set(0,0,0);
  document.querySelector('#name').textContent=id.replaceAll('_',' ').toUpperCase();
  document.querySelector('#details').textContent=`${entry.triangles.toLocaleString()} triangles · ${entry.bones} bones · ${(entry.bytes/1024).toFixed(0)} KB · ${entry.animations.length} clips`;
  select.replaceChildren(...(entry.animations.length?entry.animations:['Static']).map(name=>new Option(name,name)));
  select.value=entry.animations.includes('idle')?'idle':entry.animations[0]||'Static';select.disabled=!entry.animations.length;playClip(current,select.value,0);
  for(const b of document.querySelectorAll('[data-asset]'))b.setAttribute('aria-pressed',String(b.dataset.asset===id));
  history.replaceState(null,'',`#${id}`);
}
select.addEventListener('change',()=>playClip(current,select.value,.12));
document.querySelector('#play').addEventListener('click',e=>{playing=!playing;e.target.textContent=playing?'Pause':'Play';});
function resize(){const panel=innerWidth<700?180:280,width=Math.max(180,innerWidth-panel);renderer.domElement.style.left=`${panel}px`;renderer.domElement.style.width=`${width}px`;renderer.setSize(width,innerHeight,false);camera.aspect=width/innerHeight;camera.updateProjectionMatrix();if(entry)choose(entry.id);}
addEventListener('resize',resize);resize();
try{
  await loadBlenderAssets(s=>document.querySelector('#status').textContent=`Loading ${s.loaded}/${s.total}`);
  for(const kind of ['character','fish','crocodile','rod','equipment','vegetation','scenery']){
    const title=document.createElement('h3');title.textContent=kind.toUpperCase();document.querySelector('#list').append(title);
    for(const asset of assetManifest.assets.filter(a=>a.kind===kind)){
      const b=document.createElement('button');b.dataset.asset=asset.id;b.textContent=asset.id.replaceAll('_',' ');b.addEventListener('click',()=>choose(asset.id));document.querySelector('#list').append(b);
    }
  }
  choose(location.hash.slice(1)||'croc_olive');document.querySelector('#status').textContent=`${assetStatus.loaded}/${assetStatus.total} ASSETS · BLENDER 5.1.2`;
}catch(e){error=e.message;document.querySelector('#status').textContent=error;console.error(e);}
function frame(now){const dt=Math.min(.05,(now-previous)/1000);previous=now;if(playing&&current)tickAsset(current,dt);controls.update();renderer.render(scene,camera);requestAnimationFrame(frame);}requestAnimationFrame(frame);
Object.defineProperty(window,'__ASSET_SHED__',{get:()=>({id:entry?.id,clip:current?.userData.clip,loaded:assetStatus.loaded,total:assetStatus.total,error,bones:Object.keys(current?.userData.bones||{}),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,animations:entry?.animations,sockets:Object.fromEntries(Object.entries(current?.userData.sockets||{}).map(([k,v])=>[k,v.getWorldPosition(new THREE.Vector3()).toArray()]))})});
