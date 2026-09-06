import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getVehicleSpec } from '../shared/vehicles.js';
import { deformVehicleCabPoint } from '../shared/vehicle-poses.js';
import { createAsset, fishAssetId, rodAssetId, variation } from './blender-assets.js';

const materials = new Map();
export function mat(color, roughness = 0.8, metalness = 0) {
  const key = `${color}-${roughness}-${metalness}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return materials.get(key);
}

export function mesh(geometry, material, parent, pos = [0, 0, 0], scale) {
  const result = new THREE.Mesh(geometry, typeof material === 'number' ? mat(material) : material);
  result.position.set(...pos);
  if (scale) result.scale.set(...scale);
  result.castShadow = true;
  result.receiveShadow = true;
  parent?.add(result);
  return result;
}

const sphere = new THREE.SphereGeometry(1, 16, 10);
const box = new THREE.BoxGeometry(1, 1, 1);
export function ellipsoid(parent, color, pos, scale) { return mesh(sphere, color, parent, pos, scale); }
export function block(parent, color, pos, scale) { return mesh(box, color, parent, pos, scale); }

export function cylinderBetween(parent, a, b, radius, color, radiusTop = radius) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), d = end.clone().sub(start);
  const object = mesh(new THREE.CylinderGeometry(radiusTop, radius, d.length(), 8), color, parent);
  object.position.copy(start.add(end).multiplyScalar(0.5));
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return object;
}

export function textTexture(lines, { width = 1024, height = 512, background = '#214136', color = '#ede9c9', border = true } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
  if (border) { ctx.strokeStyle = color; ctx.lineWidth = 10; ctx.strokeRect(18, 18, width - 36, height - 36); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const list = Array.isArray(lines) ? lines : [lines];
  list.forEach((line, i) => {
    ctx.fillStyle = line.color || color;
    ctx.font = `${line.weight || 800} ${line.size || 72}px Arial, sans-serif`;
    ctx.fillText(line.text || line, width / 2, (i + 0.62) * height / list.length + 15, width - 70);
  });
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function makeFish(species = 'barramundi') {
  const asset = createAsset(fishAssetId(species));
  if (asset) {
    asset.userData.tail = new THREE.Group();
    if(asset.userData.assetId.startsWith('fish_')){
      const float=createAsset('float'),lure=createAsset('lure');
      if(float){float.visible=false;asset.add(float);asset.userData.float=float;}
      if(lure){lure.visible=false;lure.position.y=-.26;asset.add(lure);asset.userData.lure=lure;}
    }
    return asset;
  }
  const g = new THREE.Group();
  const isMullet = species.toLowerCase().includes('mullet');
  const scales = mat(isMullet ? 0xa7b7a7 : 0xb8c5b2, 0.3, 0.55);
  ellipsoid(g, scales, [0, 0, 0], [0.18, 0.32, 0.68]);
  ellipsoid(g, mat(0xe4ddbd, 0.5, 0.2), [0, -0.1, -0.04], [0.167, 0.22, 0.58]);
  ellipsoid(g, mat(0x4b665a, 0.4, 0.3), [0, 0.19, 0.01], [0.14, 0.13, 0.55]);
  ellipsoid(g, scales, [0, 0.03, -0.52], [0.19, 0.24, 0.22]);
  const mouth = mesh(new THREE.TorusGeometry(0.1, 0.024, 6, 12), mat(0x697e68, 0.6), g, [0, -0.02, -0.711]); mouth.scale.set(0.8, 1, 1);
  for (const s of [-1, 1]) {
    ellipsoid(g, 0xf1e3a8, [s * 0.178, 0.09, -0.56], [0.034, 0.046, 0.046]);
    ellipsoid(g, 0x080e0d, [s * 0.207, 0.09, -0.57], [0.018, 0.032, 0.032]);
    const fin = mesh(new THREE.ConeGeometry(0.2, 0.3, 3), mat(0x71867a, 0.6), g, [s * 0.2, -0.1, -0.2]);
    fin.rotation.z = s * -1.1; fin.scale.z = 0.12;
    // Subtle gill plates and body bars give silver fish a readable silhouette.
    const gill = mesh(new THREE.TorusGeometry(0.2, 0.009, 4, 12, 2.8), 0x6c8071, g, [s * 0.173, 0.01, -0.37]);
    gill.rotation.y = Math.PI / 2;
  }
  const tail = new THREE.Group(); tail.position.z = 0.58; g.add(tail);
  const tailFin = mesh(new THREE.ConeGeometry(0.37, 0.36, 3), mat(0x7c978a, 0.42, 0.25), tail, [0, 0, 0.25]);
  tailFin.rotation.x = -Math.PI / 2; tailFin.rotation.z = Math.PI / 2; tailFin.scale.x = 0.16;
  for (let i = 0; i < 7; i++) {
    const dorsal = mesh(new THREE.ConeGeometry(0.065, 0.2 - i * 0.009, 3), 0x667d68, g, [0, 0.33, -0.24 + i * 0.092]);
    dorsal.scale.x = 0.35;
  }
  if (isMullet) g.scale.set(0.8, 0.78, 0.86);
  g.userData.tail = tail;
  return g;
}

let crocodileMaterials;

function crocodileSkin() {
  if (crocodileMaterials) return crocodileMaterials;
  const n = 512, albedo = new Uint8Array(n * n * 4), relief = new Uint8Array(n * n * 4);
  const hash = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const row = Math.floor(y / 21), sx = x + (row % 2) * 13;
    const col = Math.floor(sx / 26), u = (sx % 26) / 26, v = (y % 21) / 21;
    const edge = Math.min(u, 1-u, v, 1-v), scale = Math.min(1, edge * 18);
    const spot = hash(col, row), grain = hash(x, y), mottling = Math.sin(x * 0.041 + Math.sin(y * 0.031) * 3) * 0.5 + 0.5;
    const shade = 0.64 + spot * 0.23 + mottling * 0.16 + grain * 0.065;
    const i = (y*n+x)*4;
    albedo[i] = (scale > 0.3 ? 80 : 48) * shade; albedo[i+1] = (scale > 0.3 ? 79 : 49) * shade; albedo[i+2] = (scale > 0.3 ? 57 : 37) * shade; albedo[i+3] = 255;
    const bump = Math.floor(45 + scale * 125 + grain * 32 + Math.sin(u*Math.PI)*Math.sin(v*Math.PI)*26);
    relief[i] = relief[i+1] = relief[i+2] = bump; relief[i+3] = 255;
  }
  const texture = data => { const t = new THREE.DataTexture(data,n,n); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t; };
  const diffuse=texture(albedo),bump=texture(relief);diffuse.colorSpace=THREE.SRGBColorSpace;
  const hide = new THREE.MeshStandardMaterial({color:0xc9c3a6,map:diffuse,bumpMap:bump,bumpScale:0.017,roughness:0.52,roughnessMap:bump,metalness:0});
  const belly = new THREE.MeshStandardMaterial({color:0xb2a682,map:diffuse,bumpMap:bump,bumpScale:0.009,roughness:0.7});
  const armour = new THREE.MeshStandardMaterial({color:0x9e9b7d,map:diffuse,bumpMap:bump,bumpScale:0.012,roughness:0.56});
  crocodileMaterials={hide,belly,armour,mouth:mat(0x47372d,0.82),teeth:mat(0xb9b099,0.44),eye:mat(0x76602d,0.21),pupil:mat(0x0d0e09,0.13)};
  return crocodileMaterials;
}

// A continuous anatomical loft. Each section is z, half-width, top, bottom,
// centre-y. Flattened cross-sections avoid the old stacked-spheres silhouette.
function animalLoft(sections, radial = 24, flatten = 0.84) {
  const vertices=[],uvs=[],indices=[];
  for(let j=0;j<sections.length;j++) {
    const [z,width,top,bottom,cy=0]=sections[j];
    for(let i=0;i<=radial;i++) {
      const a=i/radial*Math.PI*2,s=Math.sin(a),c=Math.cos(a);
      vertices.push(Math.sign(s)*Math.pow(Math.abs(s),flatten)*width,cy+c*(c>=0?top:bottom),z);
      uvs.push(i/radial*1.4,z*0.72);
      if(j<sections.length-1&&i<radial){const k=j*(radial+1)+i;indices.push(k,k+radial+1,k+1,k+1,k+radial+1,k+radial+2);}
    }
  }
  for(const end of [0,sections.length-1]) {
    const [z,,,,cy=0]=sections[end],center=vertices.length/3;vertices.push(0,cy,z);uvs.push(.5,z*.72);
    for(let i=0;i<radial;i++){const k=end*(radial+1)+i;if(end===0)indices.push(center,k,k+1);else indices.push(center,k+1,k);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
}

export function makeCrocodile(id = '0') {
  const asset = createAsset(['croc_olive','croc_dark','croc_scarred'][variation(id,3)]);
  if (asset) {
    Object.assign(asset.userData,{head:asset.userData.bones.Head,jaw:asset.userData.bones.Jaw,tail:new THREE.Group(),tailSegments:[],mouthTarget:asset.userData.sockets.mouth_socket,hull:{front:2.15,rear:2.35,halfWidth:.65,bottom:-.27,top:.37}});
    return asset;
  }
  const g=new THREE.Group(), {hide,belly,armour,mouth,teeth,eye,pupil}=crocodileSkin();
  // Envelope: snout -2.15m, tail +2.35m; torso radius .48m; folded legs .65m.
  mesh(animalLoft([
    [-.76,.15,.14,.14],[-.66,.29,.19,.18],[-.43,.4,.215,.21],[-.1,.48,.21,.23],
    [.22,.46,.2,.225],[.52,.39,.18,.2],[.79,.27,.15,.16],[1.01,.18,.12,.12],
  ]),hide,g);
  const tail=new THREE.Group();tail.position.set(0,0,.79);g.add(tail);
  const tailSegments=[];
  let parent=tail;
  for(let i=0;i<4;i++) {
    const part=new THREE.Group();part.position.z=i===0?0:.39;parent.add(part);
    const w=.26-i*.061,h=.145-i*.031;
    mesh(animalLoft([[0,w,h,h],[.2,w*.78,h*.9,h*.87],[.39,Math.max(.008,w-.06),Math.max(.009,h-.029),Math.max(.008,h-.03)]]),hide,part);
    for(let j=0;j<3;j++) for(const side of (i<2?[-1,1]:[0])) {
      const ridge=mesh(new THREE.BoxGeometry(.055,.05-i*.006,.12),armour,part,[side*(w*.48),h-.015,.065+j*.12]);ridge.rotation.x=-.08;ridge.rotation.z=side*.24;
    }
    tailSegments.push(part);parent=part;
  }
  // Compact limbs swept alongside the body, with long individually tapered toes.
  for(const side of [-1,1]) for(const z of [-.43,.57]) {
    const back=z>0;
    cylinderBetween(g,[side*.31,-.06,z],[side*.54,-.13,z+(back?.08:.13)],.105,hide,.082);
    cylinderBetween(g,[side*.54,-.13,z+(back?.08:.13)],[side*.54,-.17,z+.36],.073,hide,.045);
    ellipsoid(g,hide,[side*.53,-.18,z+.37],[.09,.045,.11]);
    for(let j=0;j<4;j++) {
      const x=side*(.465+j*.043),toeZ=z+.49+(j===1?.04:0);
      cylinderBetween(g,[x,-.18,z+.37],[x+side*.025,-.21,toeZ],.021,hide,.008);
      const claw=mesh(new THREE.ConeGeometry(.011,.049,6),mat(0x817d64,.52),g,[x+side*.024,-.207,toeZ+.024]);claw.rotation.x=Math.PI/2;
    }
  }
  const head=new THREE.Group();head.position.set(0,.07,-.7);g.add(head);
  // Narrow long snout, broad skull and raised nasal bridge. No giant eyeballs.
  mesh(animalLoft([
    [-1.45,.035,.035,.025,.135],[-1.43,.12,.062,.036,.13],[-1.33,.145,.073,.036,.12],
    [-1.12,.17,.055,.04,.10],[-.89,.186,.064,.055,.085],[-.65,.21,.085,.07,.08],
    [-.47,.27,.128,.09,.08],[-.25,.325,.165,.12,.08],[0,.275,.15,.115,.035],[.08,.14,.09,.08,0],
  ],28,.72),hide,head);
  const jaw=new THREE.Group();jaw.position.copy(head.position);g.add(jaw);
  mesh(animalLoft([
    [-1.43,.025,.017,.017,.07],[-1.38,.123,.024,.045,.065],[-1.1,.159,.021,.055,.04],
    [-.77,.188,.028,.064,.02],[-.44,.246,.033,.067,-.015],[-.17,.28,.055,.085,-.035],[.06,.13,.042,.06,-.03],
  ],24,.69),belly,jaw);
  mesh(animalLoft([[-1.36,.105,.003,.002,.092],[-1.04,.137,.005,.003,.072],[-.65,.176,.009,.006,.055],[-.27,.233,.012,.008,.018]],20,.75),mouth,jaw);
  mesh(animalLoft([[-1.35,.106,.003,.003,.09],[-1.05,.14,.003,.003,.057],[-.64,.185,.005,.005,.021],[-.23,.254,.01,.01,-.026]],20,.8),mouth,head);
  for(const side of [-1,1]) {
    // Bone crests protect the small inset eyes. Only these and the nostrils peek out.
    const brow=ellipsoid(head,hide,[side*.222,.225,-.365],[.102,.062,.15]);brow.rotation.z=side*-.12;
    ellipsoid(head,eye,[side*.253,.256,-.425],[.024,.022,.026]);
    ellipsoid(head,pupil,[side*.259,.263,-.444],[.005,.017,.008]);
    ellipsoid(head,hide,[side*.065,.216,-1.335],[.045,.036,.074]);
    ellipsoid(head,pupil,[side*.066,.245,-1.352],[.016,.009,.025]);
    for(let i=0;i<16;i++) {
      const t=i/15,z=-1.31+t*1.05,width=.126+t*.117;
      const height=.037+(i%5===1?.05:.012)+(i%3)*.008;
      const tooth=mesh(new THREE.ConeGeometry(.012+(i%4)*.002,height,7),teeth,head,[side*width,.051-t*.055-height*.3,z]);tooth.rotation.x=Math.PI+.1;tooth.rotation.z=side*-.06;
      if(i<14){const lower=mesh(new THREE.ConeGeometry(.012,height*.75,7),teeth,jaw,[side*(width-.008),.077-t*.061+height*.2,z+.037]);lower.rotation.z=side*.07;}
    }
  }
  // Flat osteoderms arranged in real longitudinal rows, rather than cone spikes.
  for(let row=0;row<9;row++) for(let column=-2;column<=2;column++) {
    const z=-.52+row*.158,width=.085*(1-Math.abs(row-4)*.035),x=column*.133;
    const y=.218-Math.abs(column)*.019-Math.abs(row-4)*.006;
    const plate=mesh(new THREE.BoxGeometry(width,.037,.118),armour,g,[x,y,z]);plate.rotation.z=-column*.046;
    if(Math.abs(column)<=1) mesh(new THREE.BoxGeometry(width*.21,.039,.1),armour,g,[x,y+.025,z]);
  }
  const mouthTarget=new THREE.Object3D();mouthTarget.position.set(0,.08,-1.13);head.add(mouthTarget);
  g.userData={head,jaw,tail,tailSegments,mouthTarget,hull:{front:2.15,rear:2.35,halfWidth:.65,bottom:-.27,top:.37}};
  return g;
}

export function makeRod(type = 'spin') {
  const asset = createAsset(rodAssetId(type));
  if (asset) { Object.assign(asset.userData,{rodType:type,tip:asset.userData.sockets.tip_socket,reel:asset.userData.bones.Crank}); return asset; }
  const g = new THREE.Group();
  cylinderBetween(g, [0, 0, 0.22], [0, 0, -0.48], 0.042, mat(0x5b4229));
  cylinderBetween(g, [0, 0, -0.4], [0, 0.18, -2.8], 0.024, mat(0x252d2a, 0.35, 0.4), 0.005);
  for (let i = 0; i < 5; i++) {
    const z = -0.58 - i * 0.46;
    const ring = mesh(new THREE.TorusGeometry(0.04 - i * 0.005, 0.006, 5, 10), mat(0xa8b1ad, 0.25, 0.8), g, [0, 0.09 + i * 0.028, z]);
    ring.rotation.x = Math.PI / 2;
  }
  const reel = mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 14), mat(0x919d94, 0.28, 0.8), g, [0, -0.12, -0.12]); reel.rotation.z = Math.PI / 2;
  cylinderBetween(g, [-0.13, -0.12, -0.12], [-0.13, -0.24, -0.12], 0.014, mat(0xd9d2b8, 0.3, 0.6));
  ellipsoid(g, 0x302f26, [-0.14, -0.24, -0.12], [0.045, 0.035, 0.045]);
  g.userData.tip = new THREE.Object3D(); g.userData.tip.position.set(0, 0.18, -2.8); g.add(g.userData.tip);
  g.userData.reel = reel;
  return g;
}

export function makeThong() {
  const asset = createAsset('thong'); if (asset) return asset;
  const g = new THREE.Group();
  ellipsoid(g, mat(0x205a51, 0.9), [0, 0, 0], [0.15, 0.035, 0.31]);
  ellipsoid(g, mat(0xddd9bb, 0.88), [0, 0.029, 0], [0.143, 0.016, 0.3]);
  cylinderBetween(g, [0, 0.1, -0.15], [-0.12, 0.04, 0.07], 0.025, 0x285d50);
  cylinderBetween(g, [0, 0.1, -0.15], [0.12, 0.04, 0.07], 0.025, 0x285d50);
  cylinderBetween(g, [0, 0.03, -0.15], [0, 0.1, -0.15], 0.025, 0x285d50);
  return g;
}

export function makeSpear({projectile=false}={}) {
  const asset = createAsset('spear');
  if(asset){if(projectile)asset.children[0].position.z=1.97;return asset;}
  const g=new THREE.Group();
  cylinderBetween(g,[0,0,.58],[0,0,-1.68],.021,mat(0x786045,.85),.014);
  for(let i=0;i<9;i++){const wrap=mesh(new THREE.TorusGeometry(.026,.004,4,8),mat(0x514f3b,.95),g,[0,0,-1.55+i*.035]);wrap.rotation.x=Math.PI/2;}
  const point=mesh(new THREE.ConeGeometry(.071,.36,4).rotateY(Math.PI/4),mat(0xa0a69a,.29,.75),g,[0,0,-1.79]);point.rotation.x=-Math.PI/2;point.scale.x=.5;
  if(projectile){const shaft=new THREE.Group();for(const child of [...g.children])shaft.add(child);shaft.position.z=1.97;g.add(shaft);}
  return g;
}

export function makePlayer(color = 0xcc753d, id = '0', tourist = false) {
  const asset = createAsset(tourist ? 'tourist' : ['angler_bush','angler_sport'][variation(id,2)], {color});
  if(asset){
    // Compatibility controls retain the existing procedural pose calculation;
    // the Blender skeleton receives those poses in blender-assets.js.
    const rod=makeRod(),spear=makeSpear(),grip=asset.userData.sockets.grip_socket;
    rod.scale.setScalar(.8);spear.visible=false;grip.add(rod,spear);
    Object.assign(asset.userData,{rod,spear,legs:[new THREE.Group(),new THREE.Group()],arms:[new THREE.Group(),new THREE.Group()],upperBody:new THREE.Group()});
    return asset;
  }
  const g = new THREE.Group(), skin = mat(0xc89469);
  block(g, mat(color), [0, 1.13, 0], [0.56, 0.63, 0.31]);
  const shorts = mat(0x3e5049); block(g, shorts, [0, 0.73, 0], [0.55, 0.27, 0.33]);
  ellipsoid(g, skin, [0, 1.66, 0], [0.21, 0.26, 0.19]);
  mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.035, 16), mat(0xad9570), g, [0, 1.83, 0]);
  mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.2, 12), mat(0xbaa079), g, [0, 1.94, 0]);
  mesh(new THREE.CylinderGeometry(0.232, 0.238, 0.04, 12), mat(0x4a3c2b), g, [0, 1.858, 0]);
  block(g, 0x172322, [0, 1.69, -0.178], [0.34, 0.064, 0.045]);
  const legs = [],arms=[];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(side * 0.17, 0.67, 0); g.add(leg);
    cylinderBetween(leg, [0, 0, 0], [0, -0.57, 0], 0.085, skin);
    const thong = makeThong(); thong.position.set(0, -0.62, -0.06); thong.scale.setScalar(0.7); leg.add(thong); legs.push(leg);
    const arm=new THREE.Group();arm.position.set(side*.31,1.38,0);g.add(arm);arms.push(arm);
    cylinderBetween(arm,[0,0,0],[side*.03,-.36,-.3],.075,skin);
    ellipsoid(arm,skin,[side*.02,-.34,-.34],[.09,.1,.09]);
  }
  const rod = makeRod(); rod.position.set(.03,-.31,-.3); rod.rotation.x = .13; rod.scale.setScalar(.8); arms[1].add(rod);
  const spear=makeSpear();spear.position.set(.03,-.3,-.3);spear.rotation.x=-.08;spear.visible=false;arms[1].add(spear);
  const upperBody=new THREE.Group();upperBody.position.y=.78;
  for(const child of [...g.children])if(!legs.includes(child)){child.position.y-=.78;upperBody.add(child);}
  g.add(upperBody);
  g.userData = { legs, arms, upperBody, rod, spear };
  return g;
}

export function makeTourist() {
  const asset=makePlayer(0xe0c69a,'tourist',true);
  if(asset.userData.blender){asset.userData.rod.visible=false;asset.userData.spear.visible=false;return asset;}
  const g=makePlayer(0xc58b56);g.userData.rod.visible=false;g.userData.spear.visible=false;
  const pack=mesh(new RoundedBoxGeometry(.47,.6,.24,2,.06),mat(0x526755,.93),g,[0,1.22,.279]);
  for(const side of [-1,1])cylinderBetween(g,[side*.22,1.51,.16],[side*.215,.99,-.19],.026,mat(0x393f34,.92));
  block(g,mat(0x29332f,.35),[.333,1.17,-.458],[.117,.197,.021]);
  block(g,mat(0x759493,.28),[.333,1.18,-.47],[.096,.155,.007]);
  g.userData.backpack=pack;return g;
}

export function makePickup(type='turbo') {
  const g=new THREE.Group(),color=type==='winch'?0xd8b066:type==='repellent'?0x7db48d:0x8cadce;
  const asset=createAsset(type==='winch'?'power_reel':type==='repellent'?'repellent':'turbo');
  if(asset){
    g.add(asset);g.userData.blender=true;
    const texture=textTexture([{text:type.toUpperCase(),size:62}],{width:512,height:105,background:'rgba(23,32,26,.78)',color:'#ece2c3',border:false});
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));label.position.y=1.04;label.scale.set(1.47,.3,1);g.add(label);g.userData.label=label;g.userData.ownedMaterials=[label.material];label.material.userData.ownedTextures=[texture];
    return g;
  }
  const paint=new THREE.MeshStandardMaterial({color,roughness:.45,metalness:.28,emissive:color,emissiveIntensity:.09}),metal=mat(0xa0a59a,.31,.65),dark=mat(0x303b33,.65);
  if(type==='winch') {
    const drum=mesh(new THREE.CylinderGeometry(.14,.14,.32,16),metal,g,[0,.33,0]);drum.rotation.z=Math.PI/2;
    for(let i=0;i<7;i++){const rope=mesh(new THREE.TorusGeometry(.135,.009,5,16),paint,g,[-.132+i*.044,.33,0]);rope.rotation.y=Math.PI/2;}
    block(g,dark,[0,.13,0],[.39,.085,.28]);
    const hook=mesh(new THREE.TorusGeometry(.069,.015,6,16,Math.PI*1.65),metal,g,[.19,.34,-.1]);hook.rotation.z=.4;
  } else {
    mesh(new THREE.CylinderGeometry(.1,.105,.35,18),paint,g,[0,.31,0]);
    mesh(new THREE.CylinderGeometry(.08,.094,.095,16),metal,g,[0,.526,0]);
    block(g,dark,[.043,.586,0],[.14,.052,.08]);
    if(type==='turbo'){const band=mesh(new THREE.TorusGeometry(.106,.011,5,20),metal,g,[0,.253,0]);band.rotation.x=Math.PI/2;}
  }
  const glow=mesh(new THREE.RingGeometry(.29,.4,36),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.38,side:THREE.DoubleSide,depthWrite:false}),g,[0,.018,0]);glow.rotation.x=-Math.PI/2;
  const labelTexture=textTexture([{text:type.toUpperCase(),size:62}],{width:512,height:105,background:'rgba(23,32,26,.78)',color:'#ece2c3',border:false});
  const label=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTexture,transparent:true,depthWrite:false}));label.position.y=1.04;label.scale.set(1.47,.3,1);g.add(label);
  g.userData.label=label;return g;
}

const VEHICLE_WHEEL_RADIUS=.54;

function makeVehicleWheel(side) {
  const wheel=new THREE.Group(),rubber=mat(0x252822,.88),sidewall=rubber,alloy=mat(0xa1a59b,.31,.72),hubDark=rubber;
  const profile=[[.282,-.17],[.39,-.17],[.482,-.14],[.512,-.095],[.514,.08],[.482,.14],[.39,.17],[.282,.17],[.282,-.17]].map(p=>new THREE.Vector2(...p));
  mesh(new THREE.LatheGeometry(profile,32),rubber,wheel).rotation.z=Math.PI/2;
  // Two staggered rows of chunky tread have gaps that make rotation readable.
  for(let row=0;row<2;row++)for(let i=0;i<26;i++) {
    const angle=(i+(row?.48:0))/26*Math.PI*2;
    const tread=block(wheel,rubber,[row?.081:-.081,Math.cos(angle)*.521,Math.sin(angle)*.521],[.151,.026,.092]);tread.rotation.x=angle;
  }
  for(const face of [-1,1]) {
    const bead=mesh(new THREE.TorusGeometry(.385,.012,5,32),sidewall,wheel,[face*.171,0,0]);bead.rotation.y=Math.PI/2;
  }
  const rim=mesh(new THREE.CylinderGeometry(.296,.296,.038,28),alloy,wheel,[side*.178,0,0]);rim.rotation.z=Math.PI/2;
  const inner=mesh(new THREE.CylinderGeometry(.249,.249,.042,24),hubDark,wheel,[side*.198,0,0]);inner.rotation.z=Math.PI/2;
  for(let i=0;i<6;i++) {
    const a=i/6*Math.PI*2;
    cylinderBetween(wheel,[side*.228,Math.cos(a)*.08,Math.sin(a)*.08],[side*.228,Math.cos(a+.12)*.244,Math.sin(a+.12)*.244],.026,alloy,.038);
    const bolt=mesh(new THREE.CylinderGeometry(.015,.015,.024,6),alloy,wheel,[side*.244,Math.cos(a)*.073,Math.sin(a)*.073]);bolt.rotation.z=Math.PI/2;
  }
  const hub=mesh(new THREE.CylinderGeometry(.062,.067,.067,16),alloy,wheel,[side*.244,0,0]);hub.rotation.z=Math.PI/2;
  // A valve stem and tiny mud stains break perfect rotational symmetry.
  cylinderBetween(wheel,[side*.224,.223,.02],[side*.24,.25,.02],.011,hubDark);
  for(let i=0;i<7;i++) {
    const a=.55+i*.085;const smear=mesh(new THREE.TorusGeometry(.429+i*.002,.005,3,8,.14),mat(0x6e654c,.96),wheel,[side*.171,0,0]);smear.rotation.set(0,Math.PI/2,a);
  }
  wheel.userData.radius=VEHICLE_WHEEL_RADIUS;return wheel;
}

export function advanceVehicleWheels(vehicle,signedDistance) {
  if(!Number.isFinite(signedDistance)||Math.abs(signedDistance)>8)return;
  for(const wheel of vehicle.userData.wheels||[]) {
    // All axles use local +X; forward is local -Z. Opposite road directions
    // rotate the whole vehicle, while actual reversing changes the spin sign.
    wheel.rotation.x=(wheel.rotation.x-signedDistance/(wheel.userData.radius*vehicle.scale.y))%(Math.PI*2);
  }
}

function addVehicleHeadlight(group,spec,side,lamp,dark,metal) {
  const x=side*.711,z=-2.272,style=spec.headlights;
  block(group,dark,[x,1.283,z+.038],[.421,.318,.048]);
  if(style==='round'||style==='roundbar') {
    const lens=mesh(new THREE.CircleGeometry(.126,24),lamp,group,[x,1.282,z]);lens.rotation.y=Math.PI;
    mesh(new THREE.TorusGeometry(.133,.011,5,24),metal,group,[x,1.282,z-.002]);
    if(style==='roundbar')block(group,lamp,[x,1.282,z-.014],[.378,.024,.013]);
  } else if(style==='clamp') {
    block(group,lamp,[x,1.405,z],[.367,.036,.016]);block(group,lamp,[x,1.165,z],[.367,.033,.016]);
    block(group,lamp,[x+side*.165,1.286,z],[.035,.26,.018]);block(group,metal,[x-side*.025,1.278,z+.004],[.19,.102,.013]);
  } else if(style==='split') {
    block(group,lamp,[x,1.414,z],[.371,.033,.017]);
    for(let i=0;i<2;i++)block(group,lamp,[x+side*.065,1.2+i*.078,z],[.16,.056,.02]);
    cylinderBetween(group,[x-side*.16,1.375,z],[x-side*.19,1.19,z],.018,metal);
  } else if(style==='vertical') {
    block(group,lamp,[x+side*.14,1.279,z],[.061,.288,.022]);
    block(group,lamp,[x-side*.044,1.325,z],[.19,.115,.024]);
  } else {
    const slim=['slim','bar'].includes(style),light=block(group,lamp,[x,slim?1.376:1.304,z],[.365,slim?.054:.131,.021]);
    if(style==='swept')light.rotation.z=side*.2;
    if(style==='squared')block(group,lamp,[x+side*.153,1.238,z],[.035,.17,.02]);
    if(style==='bar')block(group,lamp,[side*.255,1.376,z],[.53,.024,.012]);
  }
}

function addVehicleGrille(group,spec,metal,dark) {
  const wide=['wide','chrome','shield','v','hex'].includes(spec.grille),width=wide?1.1:.875,z=-2.279;
  block(group,dark,[0,1.254,z+.026],[width,.338,.036]);
  if(spec.grille==='slot')for(let i=0;i<5;i++)block(group,metal,[-.344+i*.172,1.25,z],[.052,.23,.014]);
  else if(spec.grille==='bar'||spec.grille==='wide')for(let i=0;i<3;i++)block(group,metal,[0,1.141+i*.098,z],[width-.052,spec.grille==='wide'?.044:.027,.012]);
  else if(spec.grille==='chrome'){
    for(let i=0;i<7;i++)block(group,metal,[-.447+i*.149,1.257,z],[.038,.25,.015]);
    for(const side of [-1,1])cylinderBetween(group,[side*.545,1.097,z],[side*.545,1.409,z],.022,metal);
  } else {
    for(let row=0;row<4;row++)for(let i=0;i<9;i++){const stud=block(group,metal,[-.445+i*.112+(row%2)*.025,1.144+row*.071,z],[.022,.023,.012]);stud.rotation.z=.68;}
    if(spec.grille==='v'||spec.grille==='shield'||spec.grille==='hex')for(const side of [-1,1]){
      cylinderBetween(group,[side*.537,1.402,z-.008],[side*.39,1.112,z-.008],spec.grille==='v'?.044:.024,metal);
      cylinderBetween(group,[side*.39,1.112,z-.008],[0,1.063,z-.008],.021,metal);
    }
    if(spec.grille==='fang')for(const side of [-1,1]){
      cylinderBetween(group,[side*.43,1.398,z-.011],[side*.18,1.266,z-.011],.03,metal);
      cylinderBetween(group,[side*.18,1.266,z-.011],[side*.28,1.135,z-.011],.027,metal);
    }
  }
}

function shapeModernCab(chassis,spec) {
  if(!['modern','rounded','creased'].includes(spec.bodyStyle))return;
  chassis.updateMatrixWorld(true);
  const point=new THREE.Vector3();
  chassis.traverse(part=>{
    if(!part.isMesh)return;
    const source=part.geometry,geometry=source.clone(),positions=geometry.attributes.position,inverse=part.matrixWorld.clone().invert();
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
      deformVehicleCabPoint(point,spec);
      point.applyMatrix4(inverse);positions.setXYZ(i,point.x,point.y,point.z);
    }
    geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();part.geometry=geometry;source.dispose();
  });
}

export function makeVehicle(color,variant='wagon') {
  const spec=getVehicleSpec(variant);color??=spec.color;
  if(spec.kind==='bus')return makeTourBus(color,spec);
  const isUte=spec.kind==='ute',singleCab=isUte&&spec.bodyStyle==='tray',dualCab=isUte&&!singleCab;
  const square=['block','box','shortbox','tray'].includes(spec.bodyStyle),cabRear=singleCab?.51:dualCab?1.01:2.18;
  const roofRear=isUte?cabRear:1.805,roofLength=roofRear+1.18,roofCenter=(roofRear-1.18)*.5;
  const bodyRadius=square?.033:spec.bodyStyle==='rounded'?.11:.065;
  const g=new THREE.Group(),chassis=new THREE.Group();g.add(chassis);
  const paint=mat(color,.43,.25),dark=mat(0x272e29,.72,.12),metal=mat(0x969e94,.36,.72),trim=mat(0x555b51,.61,.2);
  const rounded=(parent,material,position,size,r=.055)=>mesh(new RoundedBoxGeometry(...size,2,r),material,parent,position);
  const glass=new THREE.MeshPhysicalMaterial({color:0x455d57,roughness:.14,metalness:.15,transparent:true,opacity:.64,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:.8});
  const headlamp=new THREE.MeshStandardMaterial({color:0xe9e1c7,emissive:0xb79957,emissiveIntensity:.28,roughness:.21,metalness:.15});
  const tailLamp=new THREE.MeshStandardMaterial({color:0x8e2920,emissive:0x8a1910,emissiveIntensity:.43,roughness:.23});
  const amber=new THREE.MeshStandardMaterial({color:0xc98935,emissive:0x6b390d,emissiveIntensity:.2,roughness:.24});
  const pane=(points)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));geo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));geo.setIndex([0,2,1,0,3,2]);geo.computeVertexNormals();return mesh(geo,glass,chassis);};
  // Shared running gear, with genuinely different cab, body and fascia geometry.
  rounded(chassis,dark,[0,.73,0],[1.78,.22,4.32],.08);
  rounded(chassis,paint,[0,1.18,isUte?(cabRear-2.21)*.5:-.015],[1.9,.48,isUte?cabRear+2.21:4.4],bodyRadius);
  rounded(chassis,paint,[0,1.03,isUte?-.35:.02],[1.88,.37,1.72],bodyRadius*.7);
  const bonnet=rounded(chassis,paint,[0,1.444,-1.72],[1.88,.105,1.08],bodyRadius*.65);bonnet.rotation.x=square?.015:.065;
  rounded(chassis,paint,[0,2.257,roofCenter],[1.84,.105,roofLength],bodyRadius*.5);
  if(spec.bodyStyle==='creased')for(const side of [-1,1]){const ridge=block(chassis,paint,[side*.61,1.515,-1.77],[.026,.028,.83]);ridge.rotation.y=side*.14;}
  if(spec.id==='tasman')for(const side of [-1,1])rounded(chassis,dark,[side*.975,1.213,-1.53],[.185,.385,.9],.042);
  if(['shark','ranger','amarok'].includes(spec.id))rounded(chassis,dark,[0,1.513,-1.879],[.78,.025,.34],.018);
  rounded(chassis,dark,[0,.91,2.29],[2.06,.2,.21],.06);
  rounded(chassis,dark,[0,.91,-2.32],[2.04,.2,.25],.05);
  // Windscreen is genuinely sloped and lets the seats/driver read behind it.
  pane([[-.824,1.535,-1.255],[.824,1.535,-1.255],[.783,2.205,-1.054],[-.783,2.205,-1.054]]);
  if(isUte){
    pane([[.795,1.68,cabRear+.013],[-.795,1.68,cabRear+.013],[-.795,2.18,cabRear+.003],[.795,2.18,cabRear+.003]]);
    rounded(chassis,paint,[0,1.565,cabRear],[1.87,.22,.067],.018);
    rounded(chassis,paint,[0,2.211,cabRear-.005],[1.83,.064,.068],.014);
  } else pane([[.82,1.535,2.18],[-.82,1.535,2.18],[-.775,2.205,1.788],[.775,2.205,1.788]]);
  for(const side of [-1,1]) {
    cylinderBetween(chassis,[side*.85,1.5,-1.27],[side*.817,2.24,-1.068],.058,paint);
    cylinderBetween(chassis,[side*.85,1.5,cabRear+.01],[side*.817,2.24,roofRear-.005],.063,paint);
    for(const [start,end] of (singleCab?[[-1.19,.405]]:dualCab?[[-1.19,-.13],[-.035,.89]]:[[-1.19,-.17],[-.075,.77],[.88,1.72]])) {
      pane([[side*.947,1.56,start],[side*.947,1.56,end],[side*.889,2.19,end],[side*.889,2.19,Math.max(start,-1.02)]]);
    }
    for(const z of (singleCab?[.458]:dualCab?[-.08,.955]:[-.12,.825,1.785])) cylinderBetween(chassis,[side*.956,1.48,z],[side*.904,2.24,z],.047,paint);
    cylinderBetween(chassis,[side*.953,1.51,-1.17],[side*.953,1.51,isUte?cabRear-.02:2.09],.023,dark);
    cylinderBetween(chassis,[side*.915,2.211,-1.056],[side*.915,2.211,isUte?cabRear-.02:1.787],.025,dark);
    rounded(chassis,dark,[side*.965,.846,singleCab?-.36:.03],[.15,.095,singleCab?1.67:2.43],.025);
    rounded(chassis,trim,[side*.99,.977,isUte?(cabRear-2.21)*.5:-.01],[.027,.074,isUte?cabRear+2.15:4.16],.006);
    for(const z of (singleCab?[.45]:[-.15,.83])) block(chassis,trim,[side*.953,1.235,z],[.014,.48,.013]);
    for(const z of (singleCab?[.197]:[-.38,.57])) rounded(chassis,dark,[side*.976,1.387,z],[.033,.054,.18],.012);
    cylinderBetween(chassis,[side*.95,1.555,-.99],[side*1.135,1.577,-1.04],.025,dark);
    rounded(chassis,dark,[side*1.16,1.619,-1.041],[.233,.189,.117],.031);
    block(chassis,metal,[side*1.167,1.619,-.976],[.183,.137,.009]);
    for(const z of [-1.52,1.47]) {
      const arch=mesh(new THREE.TorusGeometry(.583,.057,6,28,Math.PI),singleCab&&z>0?metal:paint,chassis,[side*1.017,.548,z]);arch.rotation.y=Math.PI/2;
      const liner=mesh(new THREE.TorusGeometry(.558,.027,5,28,Math.PI),dark,chassis,[side*1.037,.548,z]);liner.rotation.y=Math.PI/2;
      block(chassis,dark,[side*1.02,.6,z+.5],[.31,.33,.026]);
    }
    addVehicleHeadlight(chassis,spec,side,headlamp,dark,metal);
    rounded(chassis,amber,[side*.961,1.263,-2.152],[.034,.124,.146],.012);
    if(isUte){
      rounded(chassis,tailLamp,[side*.79,.971,2.323],[.196,.131,.041],.013);
      rounded(chassis,amber,[side*.58,.971,2.323],[.126,.131,.041],.013);
    } else {
      rounded(chassis,tailLamp,[side*.806,1.271,2.215],[.175,.397,.05],.022);
      block(chassis,amber,[side*.806,1.37,2.245],[.153,.088,.015]);
      block(chassis,headlamp,[side*.806,1.188,2.245],[.153,.064,.015]);
    }
  }
  addVehicleGrille(chassis,spec,metal,dark);
  cylinderBetween(chassis,[-.79,2.22,-1.08],[.79,2.22,-1.08],.044,paint);
  for(const side of [-1,1]) {
    cylinderBetween(chassis,[side*.55,1.554,-1.283],[side*.17,1.603,-1.266],.008,dark);
    cylinderBetween(chassis,[side*.17,1.603,-1.266],[side*.43,1.689,-1.247],.012,dark);
  }
  // A cab interior gives glazing depth instead of a blue rectangular sticker.
  block(chassis,dark,[0,1.457,-.963],[1.55,.166,.32]);
  for(const side of [-1,1]) {
    rounded(chassis,mat(0x485048,.94),[side*.43,1.353,-.25],[.55,.21,.61],.06);
    const seat=rounded(chassis,mat(0x485048,.94),[side*.43,1.654,.027],[.55,.58,.146],.065);seat.rotation.x=-.08;
    rounded(chassis,dark,[side*.43,2.014,.059],[.28,.213,.106],.04);
  }
  ellipsoid(chassis,mat(0xa27b5c,.86),[.43,1.981,-.383],[.137,.182,.13]);
  rounded(chassis,mat(0x766c4b,.93),[.43,1.68,-.307],[.39,.415,.245],.085);
  cylinderBetween(chassis,[.63,1.805,-.367],[.566,1.657,-.826],.049,mat(0xa27b5c,.86));
  cylinderBetween(chassis,[.23,1.805,-.367],[.287,1.657,-.826],.049,mat(0xa27b5c,.86));
  const steering=mesh(new THREE.TorusGeometry(.165,.019,6,20),dark,chassis,[.43,1.646,-.844]);steering.rotation.x=.25;
  const passenger=new THREE.Group();passenger.position.y=-.04;chassis.add(passenger);
  ellipsoid(passenger,mat(0xbe9474,.86),[-.43,1.981,-.383],[.137,.182,.13]);
  rounded(passenger,mat(0xa6774a,.93),[-.43,1.68,-.307],[.39,.415,.245],.085);
  const brim=mesh(new THREE.CylinderGeometry(.208,.208,.027,16),mat(0xb3a17b,.93),passenger,[-.43,2.089,-.383]);
  mesh(new THREE.CylinderGeometry(.12,.154,.12,14),mat(0xb3a17b,.93),passenger,[-.43,2.163,-.383]);
  cylinderBetween(passenger,[-.62,1.805,-.367],[-.532,1.72,-.686],.05,mat(0xbe9474,.86));
  block(passenger,dark,[-.525,1.802,-.689],[.097,.176,.021]);
  // Proper bullbar, winch and driving lights.
  for(const side of [-1,1]) {
    cylinderBetween(chassis,[side*.97,.86,-2.454],[side*.97,1.522,-2.454],.05,dark);
    cylinderBetween(chassis,[side*.98,1.105,-2.49],[side*1.08,1.17,-2.272],.051,dark);
    cylinderBetween(chassis,[side*.43,.88,-2.443],[side*.43,1.537,-2.443],.043,dark);
    const lamp=mesh(new THREE.CylinderGeometry(.117,.119,.059,20),dark,chassis,[side*.291,1.534,-2.422]);lamp.rotation.x=Math.PI/2;
    const lens=mesh(new THREE.CircleGeometry(.102,20),headlamp,chassis,[side*.291,1.534,-2.456]);lens.rotation.y=Math.PI;
    const tow=mesh(new THREE.TorusGeometry(.047,.012,6,14,Math.PI*1.7),mat(0xa26338,.68,.25),chassis,[side*.66,.829,-2.468]);tow.rotation.y=Math.PI;
  }
  cylinderBetween(chassis,[-1.008,1.048,-2.472],[1.008,1.048,-2.472],.058,dark);
  cylinderBetween(chassis,[-.974,1.525,-2.457],[.974,1.525,-2.457],.041,dark);
  rounded(chassis,dark,[0,.951,-2.45],[.49,.145,.128],.025);
  rounded(chassis,metal,[0,.937,-2.518],[.235,.065,.031],.018);
  // The snorkel follows the pillar rather than hovering above the bonnet.
  cylinderBetween(chassis,[.996,1.352,-1.626],[.999,1.663,-1.327],.062,dark);
  cylinderBetween(chassis,[.999,1.663,-1.327],[.947,2.392,-1.103],.062,dark);
  rounded(chassis,dark,[.942,2.44,-1.13],[.205,.138,.241],.032);
  for(let i=0;i<4;i++)block(chassis,trim,[.869+i*.047,2.451,-1.255],[.008,.084,.009]);
  // White box wagon and red single-cab aluminium tray give distinct silhouettes.
  if(!isUte&&['prado','jimny','tank300','patrol'].includes(spec.id)){
  // Tubular roof rack, canvas roll and a secured jerry can.
  rounded(chassis,dark,[0,2.392,.311],[1.651,.057,2.465],.024);
  for(const side of [-1,1]) {
    cylinderBetween(chassis,[side*.801,2.488,-.919],[side*.801,2.488,1.543],.024,dark);
    for(const z of [-.893,.18,1.495])cylinderBetween(chassis,[side*.801,2.322,z],[side*.801,2.486,z],.022,dark);
  }
  for(const z of [-.919,1.543])cylinderBetween(chassis,[-.801,2.488,z],[.801,2.488,z],.024,dark);
  for(let i=0;i<6;i++)cylinderBetween(chassis,[-.777,2.426,-.76+i*.41],[.777,2.426,-.76+i*.41],.012,trim);
  const roll=mesh(new THREE.CylinderGeometry(.186,.196,1.22,16),mat(0x726f50,.98),chassis,[-.12,2.64,.72]);roll.rotation.z=Math.PI/2;
  for(const x of [-.53,.23]){const strap=mesh(new THREE.TorusGeometry(.194,.014,5,18),dark,chassis,[x,2.642,.72]);strap.rotation.y=Math.PI/2;}
  rounded(chassis,mat(0x4d5944,.76),[.421,2.6,-.28],[.315,.346,.219],.035);
  for(const side of [-1,1])cylinderBetween(chassis,[.421+side*.092,2.767,-.28],[.421+side*.092,2.82,-.28],.013,dark);
  cylinderBetween(chassis,[.329,2.82,-.28],[.513,2.82,-.28],.014,dark);
  cylinderBetween(chassis,[.314,2.486,-.396],[.314,2.772,-.396],.012,dark);
  cylinderBetween(chassis,[.536,2.486,-.396],[.536,2.772,-.396],.012,dark);
  } else if(!isUte) {
    for(const side of [-1,1]){
      cylinderBetween(chassis,[side*.72,2.315,-.63],[side*.72,2.398,-.4],.038,metal);
      cylinderBetween(chassis,[side*.72,2.398,-.4],[side*.72,2.398,1.485],.035,metal);
      cylinderBetween(chassis,[side*.72,2.398,1.485],[side*.72,2.315,1.63],.038,metal);
    }
    if(spec.id==='lc300'){block(chassis,dark,[0,2.321,.051],[1.057,.025,.685]);block(chassis,metal,[0,2.335,.051],[1.018,.015,.644]);}
    if(spec.id==='pajero')for(const side of [-1,1])block(chassis,tailLamp,[side*.82,1.53,2.23],[.083,.78,.024]);
  } else {
    const tray=singleCab?mat(0xa8ada4,.57,.61):paint,trayFront=cabRear+.065,trayLength=2.275-trayFront,trayCenter=(2.275+trayFront)*.5;
    rounded(chassis,tray,[0,1.163,trayCenter],[2.025,.157,trayLength],singleCab?.025:.065);
    for(const side of [-1,1]) {
      rounded(chassis,tray,[side*.99,1.44,trayCenter],[singleCab?.064:.092,.392,trayLength],singleCab?.012:.041);
      if(singleCab)for(let j=0;j<3;j++)block(chassis,metal,[side*1.03,1.3+j*.13,trayCenter],[.011,.019,trayLength-.067]);
      else block(chassis,dark,[side*.99,1.649,trayCenter],[.109,.04,trayLength]);
      if(singleCab)for(const z of [trayFront+.1,trayCenter,2.177])block(chassis,dark,[side*1.033,1.432,z],[.026,.326,.032]);
      cylinderBetween(chassis,[side*.923,1.23,trayFront],[side*.923,singleCab?2.435:2.08,trayFront],.04,singleCab?metal:dark);
    }
    rounded(chassis,tray,[0,1.44,2.258],[2.032,.392,.061],singleCab?.013:.041);
    if(singleCab){
      for(let j=0;j<3;j++)block(chassis,metal,[0,1.3+j*.13,2.297],[1.977,.019,.009]);
      cylinderBetween(chassis,[-.923,2.435,trayFront],[.923,2.435,trayFront],.04,metal);
      for(let i=0;i<9;i++)cylinderBetween(chassis,[-.8+i*.2,1.61,trayFront+.006],[-.8+i*.2,2.402,trayFront+.006],.008,dark);
      cylinderBetween(chassis,[-.89,1.64,trayFront+.006],[.89,1.64,trayFront+.006],.021,metal);
    } else {
      cylinderBetween(chassis,[-.923,2.08,trayFront],[.923,2.08,trayFront],.04,dark);
      for(const side of [-1,1])cylinderBetween(chassis,[side*.923,2.08,trayFront],[side*.923,1.65,1.73],.04,dark);
      block(chassis,dark,[0,1.573,2.296],[.267,.075,.021]);
    }
    rounded(chassis,mat(0x6d765b,.9),[.335,1.455,1.83],[.64,.41,.45],.038);
    rounded(chassis,mat(0xc5c0a6,.89),[.335,1.692,1.83],[.678,.083,.489],.022);
    if(singleCab){const roll=mesh(new THREE.CylinderGeometry(.172,.182,1.1,16),mat(0x81754f,.95),chassis,[-.24,1.43,1.02]);roll.rotation.z=Math.PI/2;
      for(const x of [-.54,.09]){const strap=mesh(new THREE.TorusGeometry(.184,.014,5,18),dark,chassis,[x,1.43,1.02]);strap.rotation.y=Math.PI/2;}}
  }
  const wheels=[];
  for(const side of [-1,1])for(const z of [-1.52,1.47]) {
    const wheel=makeVehicleWheel(side);wheel.position.set(side*1.017,.55,z);g.add(wheel);wheels.push(wheel);
  }
  if(singleCab||['jimny','tank300','prado'].includes(spec.id)){const spare=makeVehicleWheel(1);spare.scale.setScalar(.81);spare.rotation.y=-Math.PI/2;spare.position.set(isUte?-.5:0,isUte?1.735:1.555,isUte?.827:2.245);chassis.add(spare);}
  const number=textTexture([{text:`NT • ${spec.id.toUpperCase()}`,size:58}],{width:512,height:128,background:'#e9dfb7',color:'#393b2e',border:false});
  mesh(new THREE.PlaneGeometry(.56,.14),new THREE.MeshStandardMaterial({map:number,roughness:.73}),chassis,[0,1.085,-2.535]).rotation.y=Math.PI;
  // Scale the body independently so short vehicles still have circular tyres.
  // Each wheel's Y/Z scaling is uniform and its radius is in world metres.
  shapeModernCab(chassis,spec);
  chassis.scale.set(...spec.scale);
  for(const wheel of wheels){wheel.position.multiply(new THREE.Vector3(...spec.scale));wheel.scale.set(spec.scale[0],spec.scale[1],spec.scale[1]);wheel.userData.radius=VEHICLE_WHEEL_RADIUS*spec.scale[1];}
  g.userData={chassis,wheels,passenger,wheelRadius:VEHICLE_WHEEL_RADIUS*spec.scale[1],wheelbase:2.99*spec.scale[2],travel:0,variant:spec.id,spec};
  return g;
}

function makeTourBus(color,spec) {
  const g=new THREE.Group(),chassis=new THREE.Group();g.add(chassis);
  const paint=mat(color,.5,.16),dark=mat(0x293630,.68),rubber=mat(0x333b35,.84),metal=mat(0xadb3a6,.39,.63),seat=mat(0x637269,.92),skin=mat(0xb99270,.85);
  const glazing=new THREE.MeshPhysicalMaterial({color:0x38554d,roughness:.13,metalness:.12,transparent:true,opacity:.73,depthWrite:false,side:THREE.DoubleSide});
  const lamp=mat(0xe6dfbd,.25,.21),red=new THREE.MeshStandardMaterial({color:0x8a2922,roughness:.32,emissive:0x70251b,emissiveIntensity:.25});
  const box=(parent,material,position,size,r=.045)=>mesh(new RoundedBoxGeometry(...size,2,r),material,parent,position);
  box(chassis,dark,[0,.682,.02],[2.08,.22,7.08]);
  box(chassis,paint,[0,1.095,.03],[2.343,.895,7.34],.09);
  box(chassis,paint,[0,2.973,.027],[2.34,.195,7.27],.085);
  box(chassis,paint,[0,1.61,.026],[2.337,.171,7.294],.038);
  box(chassis,dark,[0,.835,-3.731],[2.38,.214,.167],.041);
  box(chassis,dark,[0,.835,3.731],[2.38,.214,.167],.041);
  const windshield=new THREE.BufferGeometry();windshield.setAttribute('position',new THREE.Float32BufferAttribute([-.988,1.763,-3.651,.988,1.763,-3.651,1.035,2.856,-3.428,-1.035,2.856,-3.428],3));windshield.setIndex([0,2,1,0,3,2]);windshield.computeVertexNormals();mesh(windshield,glazing,chassis);
  for(const side of [-1,1]) {
    cylinderBetween(chassis,[side*1.06,1.667,-3.683],[side*1.121,2.939,-3.443],.065,paint);
    cylinderBetween(chassis,[side*1.136,1.639,3.655],[side*1.136,2.924,3.578],.051,paint);
    box(chassis,dark,[side*1.188,1.773,-.01],[.034,.037,7.12],.012);
    box(chassis,dark,[side*1.153,2.877,.045],[.034,.036,7.025],.011);
    for(let i=0;i<6;i++) {
      const z=-2.665+i*1.04;
      const entry=side<0&&i===0;
      box(chassis,glazing,[side*1.174,entry?2.071:2.323,z],[.024,entry?1.574:1.024,.954],.014);
      cylinderBetween(chassis,[side*1.187,entry?.934:1.741,z+.506],[side*1.165,2.892,z+.506],.028,paint);
      if(entry){
        cylinderBetween(chassis,[side*1.19,.937,z-.485],[side*1.165,2.884,z-.485],.028,dark);
        box(chassis,dark,[side*1.199,1.669,z],[.018,1.75,.023],.004);
        box(chassis,metal,[side*1.24,.644,z],[.117,.075,.982],.015);
        cylinderBetween(chassis,[side*1.223,1.21,z+.272],[side*1.223,1.634,z+.272],.017,metal);
      } else cylinderBetween(chassis,[side*1.193,2.584,z-.45],[side*1.193,2.584,z+.45],.009,dark);
    }
    cylinderBetween(chassis,[side*1.146,2.719,-3.26],[side*1.233,2.51,-3.434],.018,dark);
    box(chassis,dark,[side*1.252,2.383,-3.446],[.083,.308,.118],.023);
    box(chassis,metal,[side*1.254,2.387,-3.378],[.062,.258,.017],.009);
    box(chassis,lamp,[side*.824,1.231,-3.657],[.414,.219,.043],.033);
    box(chassis,red,[side*.937,1.248,3.722],[.166,.446,.028],.025);
    for(const z of [-2.38,2.22]) {
      const arch=mesh(new THREE.TorusGeometry(.581,.045,6,28,Math.PI),paint,chassis,[side*1.173,.552,z]);arch.rotation.y=Math.PI/2;
      box(chassis,rubber,[side*1.058,.47,z+.501],[.329,.301,.021],.005);
    }
    for(const z of [-3.195,3.135])box(chassis,mat(0xbf8e37,.37),[side*1.178,.958,z],[.021,.087,.145],.015);
  }
  box(chassis,dark,[0,1.223,-3.665],[1.071,.278,.039],.035);
  for(let i=0;i<4;i++)box(chassis,metal,[0,1.124+i*.065,-3.693],[1.007,.018,.018],.005);
  for(const side of [-1,1])cylinderBetween(chassis,[side*.805,1.768,-3.695],[side*.176,1.889,-3.67],.012,dark);
  box(chassis,glazing,[0,2.289,3.655],[1.969,1.04,.022],.03);
  for(let i=0;i<9;i++)box(chassis,dark,[-.844+i*.211,1.615,3.702],[.137,.033,.017],.005);
  box(chassis,dark,[0,1.449,-2.989],[1.943,.131,.903],.033);
  const passenger=new THREE.Group();chassis.add(passenger);
  function occupant(parent,x,z,shirt=seat){
    box(parent,seat,[x,1.494,z+.096],[.448,.221,.49],.044);
    box(parent,seat,[x,1.795,z+.281],[.46,.585,.15],.048);
    box(parent,shirt,[x,1.833,z-.04],[.37,.44,.225],.068);
    ellipsoid(parent,skin,[x,2.181,z-.094],[.136,.179,.127]);
  }
  occupant(chassis,.567,-2.793,mat(0x9a9d83,.86));occupant(passenger,-.55,-2.635,mat(0xbb8850,.9));
  mesh(new THREE.CylinderGeometry(.2,.2,.035,16),mat(0xb4a17c,.9),passenger,[-.55,2.293,-2.729]);
  for(let row=0;row<5;row++)for(const side of [-1,1])occupant(chassis,side*.609,-1.445+row*.935,row%2?seat:mat(0xa49064,.9));
  const steering=mesh(new THREE.TorusGeometry(.165,.019,6,20),dark,chassis,[.567,1.858,-3.16]);steering.rotation.x=.36;
  // Long roof luggage rack and strapped tour bags give the bus a clear silhouette.
  box(chassis,dark,[0,3.132,.268],[1.908,.056,4.307],.022);
  for(const side of [-1,1])cylinderBetween(chassis,[side*.907,3.265,-1.847],[side*.907,3.265,2.386],.026,metal);
  for(const z of [-1.847,2.386])cylinderBetween(chassis,[-.907,3.265,z],[.907,3.265,z],.026,metal);
  for(let i=0;i<4;i++){
    const z=-1.293+i*.965;
    box(chassis,mat(i%2?0x667963:0xa88b5a,.93),[i%2?.341:-.231,3.327,z],[1.039,.335,.665],.064);
    for(const dx of [-.25,.25])box(chassis,dark,[(i%2?.341:-.231)+dx,3.502,z],[.039,.017,.642],.006);
  }
  const title=textTexture([{text:'TOP END • CROC TOURS',size:61}],{width:1024,height:128,background:'#2b6153',color:'#ece6c9',border:false});
  for(const side of [-1,1]){const sign=mesh(new THREE.PlaneGeometry(4.885,.302),new THREE.MeshStandardMaterial({map:title,roughness:.83}),chassis,[side*1.178,1.374,.246]);sign.rotation.y=side*Math.PI/2;}
  const wheels=[];for(const side of [-1,1])for(const z of [-2.38,2.22]){const wheel=makeVehicleWheel(side);wheel.position.set(side*1.017,.55,z);g.add(wheel);wheels.push(wheel);}
  g.userData={chassis,wheels,passenger,wheelRadius:VEHICLE_WHEEL_RADIUS,wheelbase:4.6,travel:0,variant:spec.id,spec};return g;
}

export function makeEsky() {
  const asset=createAsset('esky');
  if(asset){
    const texture=textTexture([{text:'FISH IN.',size:84},{text:'BEER OUT.',size:84}],{width:512,height:256,background:'#134d3e',color:'#eee1aa'});
    const face=new THREE.MeshBasicMaterial({map:texture});face.userData.ownedTextures=[texture];asset.userData.ownedMaterials.push(face);
    mesh(new THREE.PlaneGeometry(1.14,.5),face,asset,[0,.43,.537]);return asset;
  }
  const g = new THREE.Group();
  block(g, mat(0x14665d, 0.65), [0, 0.49, 0], [1.7, 0.92, 1.06]);
  block(g, mat(0xede8cd), [0, 1, 0], [1.77, 0.18, 1.12]);
  block(g, 0xdfd9bd, [0, 0.7, 0.553], [0.18, 0.21, 0.04]);
  const label = textTexture([{text:'FISH IN.',size:84},{text:'BEER OUT.',size:84}], { width: 512, height: 256, background: '#134d3e', color: '#eee1aa' });
  mesh(new THREE.PlaneGeometry(1.14, 0.58), new THREE.MeshBasicMaterial({ map: label }), g, [0, 0.48, 0.537]);
  for (const side of [-1, 1]) cylinderBetween(g, [side * 0.86, 0.67, -0.25], [side * 0.86, 0.67, 0.25], 0.055, 0xe5dbc3);
  for (let i = 0; i < 3; i++) {
    const can = mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.25, 12), mat(0x155734, 0.28, 0.5), g, [-0.45 + i * 0.24, 1.23, 0.05]);
    mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.012, 12), mat(0xb9beb3, 0.2, 0.8), can, [0, 0.13, 0]);
  }
  return g;
}

// Merge rigid parts by material while keeping animation pivots intact. A croc
// should cost a few draw calls, not a separate submission for every tooth.
export function optimiseModel(group) {
  if(group.userData.blender)return group;
  const batches = new Map();
  for (const child of [...group.children]) {
    if (child.isMesh && !child.isSkinnedMesh && !child.geometry.userData.blenderShared && !Array.isArray(child.material)) {
      child.updateMatrix();
      const geometry = child.geometry.clone().applyMatrix4(child.matrix);
      // Extruded ramps are non-indexed; primitives and animal lofts are indexed.
      // Keep those layouts separate and include the complete attribute signature
      // so batching never drops a valid mesh because another part is incompatible.
      const layout=Object.keys(geometry.attributes).sort().map(name=>{
        const a=geometry.attributes[name];return `${name}:${a.itemSize}:${a.normalized}:${a.array?.constructor.name}`;
      }).join('|');
      const key=`${child.material.uuid}:${geometry.index?'indexed':'nonindexed'}:${layout}`;
      if (!batches.has(key)) batches.set(key, { material: child.material, geometries: [] });
      batches.get(key).geometries.push(geometry);
      group.remove(child);
    } else if (child.isGroup) optimiseModel(child);
  }
  for (const batch of batches.values()) {
    const geometry = mergeGeometries(batch.geometries, false);
    if (geometry) {
      mesh(geometry,batch.material,group);
      for (const item of batch.geometries) item.dispose();
    } else {
      // Preserve the individual geometry if a future asset has an unsupported
      // merge layout. Rendering it separately is preferable to a hole in terrain.
      for(const item of batch.geometries)mesh(item,batch.material,group);
    }
  }
  return group;
}
