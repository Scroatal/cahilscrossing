import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RiverWater } from './water.js';
import { createCloudLayer } from './clouds.js';
import { mat, mesh, block, ellipsoid, cylinderBetween, textTexture, makeFish, makeCrocodile, makePlayer, makeVehicle, makeRod, makeThong, makeEsky, makeTourist, makePickup, makeSpear, advanceVehicleWheels, optimiseModel } from './models.js';
import { terrainHeight } from '../shared/movement.js';
import { createMudMaterial, createBarkMaterial, createRiverAtmosphere } from './environment.js';
import { RIVER_ROCKS } from '../shared/river-rocks.js';
import { getVehicleSpec } from '../shared/vehicles.js';
import { hasAsset, createAsset, tickAsset, animateBlenderActor, animateRod, poseBlenderAngler, releaseAsset, fishAssetId, assetStatus } from './blender-assets.js';
import { buildBlenderCrossing, buildBlenderVegetation, updateBlenderEskies } from './blender-scenery.js';

function random(seed = 731) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const UP = new THREE.Vector3(0, 1, 0), dummy = new THREE.Object3D();
const clamp = THREE.MathUtils.clamp;
const roadHeight = x => terrainHeight(x, 0);

function castingPose(charge=0,releaseAge=Infinity) {
  const idle={arm:0,body:0,twist:0,roll:0,rod:.13,handRaise:0,windup:0,follow:0};
  const back={arm:2.38,body:.23,twist:-.18,roll:-.25,rod:2.66,handRaise:.68,windup:1,follow:0};
  const follow={arm:-.24,body:-.29,twist:.2,roll:.19,rod:-.11,handRaise:.055,windup:0,follow:1};
  const blend=(a,b,t)=>Object.fromEntries(Object.keys(idle).map(k=>[k,THREE.MathUtils.lerp(a[k],b[k],t)]));
  const smooth=t=>t*t*(3-2*t);
  if(charge>.001)return blend(idle,back,smooth(Math.pow(clamp(charge,0,1),.64)));
  if(!Number.isFinite(releaseAge)||releaseAge<0||releaseAge>=.9)return idle;
  if(releaseAge<.14)return blend(back,follow,smooth(releaseAge/.14));
  if(releaseAge<.32){const p={...follow};p.rod+=Math.sin((releaseAge-.14)/.18*Math.PI*2)*.045;return p;}
  return blend(follow,idle,smooth(clamp((releaseAge-.32)/.58,0,1)));
}

function poseAngler(object,pose) {
  if(object.userData.blender){poseBlenderAngler(object,pose);return;}
  const {upperBody,arms,rod}=object.userData;
  if(!upperBody||!arms)return;
  upperBody.rotation.set(pose.body,pose.twist,pose.roll*.2);
  arms[1].rotation.set(pose.arm,pose.windup*.14,pose.roll);
  arms[0].rotation.set(pose.arm*.82,pose.windup*-.1,-pose.roll*.6);
  // Counter-rotate the grip at follow-through so the tip stays above the ground.
  rod.rotation.x=pose.rod-pose.body-pose.arm;
}

function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d'), rand = random(124);
  for (let branch = 0; branch < 15; branch++) {
    const a=rand()*Math.PI*2,r=45+rand()*73,ex=128+Math.cos(a)*r,ey=128+Math.sin(a)*r;
    ctx.strokeStyle='#4a4933';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(128,128);ctx.quadraticCurveTo(128+Math.cos(a+.22)*r*.6,128+Math.sin(a+.22)*r*.6,ex,ey);ctx.stroke();
    for(let j=1;j<10;j++) for(const side of [-1,1]) {
      const t=j/10,x=128+(ex-128)*t+Math.cos(a+Math.PI/2)*side*7,y=128+(ey-128)*t+Math.sin(a+Math.PI/2)*side*7;
      ctx.save();ctx.translate(x,y);ctx.rotate(a+side*.72);
      const variation=rand();ctx.fillStyle=`rgb(${62+variation*35},${72+variation*38},${42+variation*29})`;
      ctx.beginPath();ctx.moveTo(-9,0);ctx.quadraticCurveTo(0,-3.4,12+rand()*5,0);ctx.quadraticCurveTo(0,4,-9,0);ctx.fill();
      ctx.strokeStyle='rgba(164,161,107,.25)';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(-6,0);ctx.lineTo(10,0);ctx.stroke();ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4; return texture;
}

function groundTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d'), rand = random(81);
  ctx.fillStyle = '#ae9e80'; ctx.fillRect(0, 0, 512, 512);
  for(let i=0;i<110;i++) {
    const x=rand()*512,y=rand()*512,r=12+rand()*55,g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,rand()>.5?'rgba(69,57,34,.27)':'rgba(184,167,124,.23)');g.addColorStop(1,'rgba(100,83,54,0)');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  for (let i = 0; i < 42000; i++) {
    const shade=70+rand()*135;ctx.fillStyle=`rgba(${shade+15},${shade+7},${shade-5},${.14+rand()*.32})`;ctx.fillRect(rand()*512,rand()*512,.6+rand()*2.6,.6+rand()*2.6);
  }
  for(let i=0;i<560;i++){const x=rand()*512,y=rand()*512;ctx.strokeStyle='rgba(63,49,29,.25)';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*8-4,y+rand()*13);ctx.stroke();}
  const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(24, 72); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function barkTexture() {
  const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d'),rand=random(331);
  ctx.fillStyle='#8b8878';ctx.fillRect(0,0,256,256);
  for(let i=0;i<1800;i++){const x=rand()*256,y=rand()*256,v=70+rand()*110;ctx.strokeStyle=`rgba(${v+9},${v+6},${v},${.15+rand()*.4})`;ctx.lineWidth=.3+rand()*3;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x-2,y+8,x+rand()*8-4,y+30,x+rand()*8-4,y+55);ctx.stroke();}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,5);t.anisotropy=8;t.colorSpace=THREE.SRGBColorSpace;return t;
}

function lineGeometry(points = 24) {
  const result = new THREE.BufferGeometry(); result.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3)); return result;
}

export class RiverWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0xbdc9bd);
    this.landFog = new THREE.FogExp2(0xb6b5a0, 0.0048); this.scene.fog = this.landFog;
    this.underwaterFog = new THREE.FogExp2(0x35281b, 0.7);this.underwater=false;this.lifeState='active';
    this.camera = new THREE.PerspectiveCamera(69, 1, 0.07, 650); this.camera.position.set(-27, 7, 19);
    this.scene.add(this.camera);
    this.time = 0; this.entities = new Map(); this.lines = new Map(); this.labels = new Map();
    this.temp = new THREE.Vector3(); this.temp2 = new THREE.Vector3();
    this.cameraReady = false; this.effectParticles = [];this.sprayParticles=[];this.lastCrocStates=new Map();this.cameraTargetQuaternion=new THREE.Quaternion();
    this.lastFishStates = new Map(); this.quality = 'high';
    this.buildSky(); this.buildTerrain(); this.buildCrossing(); this.buildRockBarrier(); this.buildVegetation(); this.buildDetails();
    this.water = new RiverWater(this.renderer, this.scene, this.sunDirection);
    this.buildFirstPerson(); this.buildAtmosphere();
    this.riverAtmosphere=createRiverAtmosphere(this.scene,{terrainHeight,quality:this.quality});
    this.resize();
  }

  buildSky() {
    const sky = new Sky(); sky.scale.setScalar(450000); this.scene.add(sky); this.sky = sky;
    const uniforms = sky.material.uniforms;
    uniforms.turbidity.value = 7; uniforms.rayleigh.value = 2.15;
    uniforms.mieCoefficient.value = 0.006; uniforms.mieDirectionalG.value = 0.84;
    // The separate shaded cloud layer replaces Sky's faint built-in noise.
    uniforms.cloudCoverage.value = 0;
    this.sunDirection = new THREE.Vector3(-0.72, 0.39, -0.58).normalize();
    uniforms.sunPosition.value.copy(this.sunDirection);
    this.clouds = createCloudLayer({ sunDirection: this.sunDirection, quality: this.quality });
    this.scene.add(this.clouds.mesh);
    const sunlight = new THREE.DirectionalLight(0xffddae, 2.1);
    sunlight.position.copy(this.sunDirection).multiplyScalar(90); sunlight.target.position.set(0, 0, 5);
    sunlight.castShadow = true; sunlight.shadow.mapSize.set(2048, 2048);
    Object.assign(sunlight.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 210 });
    sunlight.shadow.bias = -0.00025; sunlight.shadow.normalBias = 0.035; sunlight.shadow.radius = 3;
    this.scene.add(sunlight, sunlight.target); this.sun = sunlight;
    this.scene.add(new THREE.HemisphereLight(0xc4d9d4, 0x655442, 0.85));
    const bounce = new THREE.DirectionalLight(0x97bdbd, 0.3); bounce.position.set(30, 15, 50); this.scene.add(bounce);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    // Only sky, clouds and lights exist at this point. Bake their initial
    // radiance into rough vehicle/gear reflections; river reflections stay live.
    uniforms.showSunDisc.value = false;
    this.environment = pmrem.fromScene(this.scene, 0.02);
    uniforms.showSunDisc.value = true;
    this.scene.environment = this.environment.texture; this.scene.environmentIntensity = 0.23;
    pmrem.dispose();
  }

  buildTerrain() {
    if(hasAsset('terrain')){this.scene.add(createAsset('terrain'));this.groundMap=groundTexture();return;}
    const groundMap = groundTexture(); this.groundMap = groundMap;
    const groundMat = createMudMaterial({vertexColors:true,repeat:[24,72]});
    const rand = random(555);
    for (const side of [-1, 1]) {
      const geometry = new THREE.PlaneGeometry(155, 460, 75, 120); geometry.rotateX(-Math.PI / 2);
      const position = geometry.attributes.position, colors = [];
      for (let i = 0; i < position.count; i++) {
        const localX = position.getX(i) + 77.5, z = position.getZ(i);
        const x = side * (18 + localX);
        const exterior=clamp((localX-22)/20,0,1);
        // Playable bank tops match the collision plane. Scenic undulation starts
        // beyond the movement bounds so actors cannot sink into cosmetic hills.
        const elevation = 1.2 + Math.max(0, localX - 22) * 0.04 + Math.sin(z * 0.09 + localX * 0.23) * 0.35 * exterior;
        let y = elevation;
        if (Math.abs(z) < 4 && localX < 75) y = roadHeight(x) - 0.025;
        position.setXYZ(i, x, y, z);
        const mud = new THREE.Color(0xb2a17d), grass = new THREE.Color(0x7d8061);
        const blend = clamp((localX - 2.2) / 18 + Math.sin(z * 0.11) * 0.15, 0, 0.9);
        const c = mud.lerp(grass, blend).multiplyScalar(0.83 + rand() * 0.3); colors.push(c.r, c.g, c.b);
      }
      // Mirroring the west bank reverses winding; keep its top surface facing up.
      if (side < 0) {
        const index = geometry.index.array;
        for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.computeVertexNormals();
      const terrain = mesh(geometry, groundMat, this.scene); terrain.castShadow = false;
    }
    const bed = mesh(new THREE.PlaneGeometry(36, 460), mat(0x605e3e, 1), this.scene, [0, -4, 0]); bed.rotation.x = -Math.PI / 2; bed.castShadow = false;
    for(const side of [-1,1])for(const z of [-116.5,116.5]) {
      const wall=mesh(new THREE.PlaneGeometry(227,5.2),new THREE.MeshStandardMaterial({color:0x63513a,map:groundMap,bumpMap:groundMap,bumpScale:.055,roughness:1}),this.scene,[side*18,-1.4,z]);
      wall.rotation.y=side<0?Math.PI/2:-Math.PI/2;wall.castShadow=false;
    }
    const ridgeMat = mat(0x6f7960, 1);
    for (let i = 0; i < 16; i++) {
      const ridge = mesh(new THREE.IcosahedronGeometry(1, 2), ridgeMat, this.scene, [(i % 2 ? -1 : 1) * (260 + rand() * 100), -8, (rand() - 0.5) * 600], [35 + rand() * 40, 13 + rand() * 9, 45 + rand() * 55]);
      ridge.castShadow = false;
    }
  }

  buildCrossing() {
    if(hasAsset('crossing')){buildBlenderCrossing(this);return;}
    const g = new THREE.Group(); this.scene.add(g);
    const concrete = mat(0x96917b, 0.98);
    block(g, concrete, [0, 0.07, 0], [32, 0.86, 6]);
    for(const [x1,x2] of [[-20,-16],[16,20]]) {
      // Solid concrete beneath the sloped road, with no open triangular gap
      // through which the bright sky/water reflection can show at the bank.
      const shape=new THREE.Shape();shape.moveTo(x1,-.36);shape.lineTo(x2,-.36);shape.lineTo(x2,roadHeight(x2));shape.lineTo(x1,roadHeight(x1));shape.closePath();
      mesh(new THREE.ExtrudeGeometry(shape,{depth:6,steps:1,bevelEnabled:false}),concrete,g,[0,0,-3]);
    }
    const roadTex = groundTexture(); roadTex.repeat.set(30, 3);
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x77776c, map: roadTex, roughness: 0.99 });
    const roadPositions = [], roadUVs = [], roadIndices = [], xs = [-95,-20,-16,16,20,95];
    for (let i=0;i<xs.length;i++) {
      const x=xs[i],y=roadHeight(x)+0.016;
      roadPositions.push(x,y,-2.81,x,y,2.81);roadUVs.push((x+95)/190,0,(x+95)/190,1);
      if(i<xs.length-1){const n=i*2;roadIndices.push(n,n+1,n+2,n+1,n+3,n+2);}
    }
    const roadGeo=new THREE.BufferGeometry();roadGeo.setAttribute('position',new THREE.Float32BufferAttribute(roadPositions,3));roadGeo.setAttribute('uv',new THREE.Float32BufferAttribute(roadUVs,2));roadGeo.setIndex(roadIndices);roadGeo.computeVertexNormals();mesh(roadGeo,roadMat,g);
    // Slightly raised edges and regularly spaced expansion joints.
    for (const z of [-2.93, 2.93]) block(g, mat(0xb2ac93), [0, 0.525, z], [31.8, 0.055, 0.13]);
    for (let x = -24; x < 25; x += 4) block(g, mat(0x656859), [x, roadHeight(x)+0.022, 0], [0.025, 0.012, 5.8]);
    // Weathered guide markers, deliberately no bridge rails: low causeway.
    for (const z of [-3.22, 3.22]) for (let x = -23; x <= 24; x += 5.8) {
      const post = new THREE.Group(); post.position.set(x, roadHeight(x)-0.03, z); g.add(post);
      block(post, 0xd5ceb3, [0, 0.61, 0], [0.12, 1.22, 0.11]);
      block(post, 0x383c33, [0, 0.95, 0], [0.13, 0.31, 0.12]);
      block(post, z > 0 ? 0xe06a3b : 0xd7d9c5, [0, 1.02, z > 0 ? 0.071 : -0.071], [0.083, 0.1, 0.017]);
    }
    // Yellow flood-depth gauges are a defining crossing detail.
    for (const x of [-18.3, 18.3]) {
      const p = new THREE.Group(); p.position.set(x, 0.8, -3.5); g.add(p);
      block(p, mat(0xe1bd53), [0, 1.45, 0], [0.32, 2.9, 0.08]);
      for (let j = 0; j < 12; j++) block(p, mat(0x302f24), [0.06, 0.2 + j * 0.23, 0.05], [j % 4 === 0 ? 0.29 : 0.13, 0.025, 0.015]);
      const t = textTexture([{text:'2',size:90},{text:'1',size:90}], {width:128,height:512,background:'#d9b543',color:'#292c23',border:false});
      mesh(new THREE.PlaneGeometry(0.19, 2.5), new THREE.MeshBasicMaterial({map:t}), p, [-0.05,1.55,0.044]);
    }
    const crossingSign = this.makeSign([
      { text: 'CAHILLS CROSSING', size: 82 },
      { text: 'EAST ALLIGATOR RIVER', size: 44, weight: 500 },
      { text: 'KAKADU  •  NORTHERN TERRITORY', size: 28, weight: 500 },
    ], 4.8, 2.0);
    crossingSign.position.set(-24.5, 1.2, -7.4); crossingSign.rotation.y = 0.38; g.add(crossingSign);
    const warning = this.makeSign([{text:'!  CROCODILES',size:80},{text:'THEY WERE HERE FIRST.',size:43},{text:'KEEP YOUR MATES CLOSER.',size:36}], 2.6, 1.6, '#b99645', '#282d23');
    warning.position.set(23.6, 1.2, 6.7); warning.rotation.y = -1.2; g.add(warning);
    const west = optimiseModel(makeEsky()); west.position.set(-25, 1.2, 10); west.rotation.y = 0.8; g.add(west);
    const east = optimiseModel(makeEsky()); east.position.set(25, 1.2, -10); east.rotation.y = -2.2; g.add(east);
    for (const [x,z] of [[-25,10],[25,-10]]) {
      const trade = this.makeSign([{text:'THE BARRA BAR',size:68},{text:'TRADE YOUR CATCH',size:40},{text:'NO FISH. NO FROTHIES.',size:34}], 2.7, 1.23, '#21483b','#e8dcb3');
      trade.position.set(x, 1.2, z - 1.1); trade.rotation.y = x < 0 ? 0.8 : -2.2; g.add(trade);
    }
    // Scenic lookout, separated from the play bank without obstructing casts.
    block(g, mat(0x716953), [-30, 2, -16], [5.5, 0.25, 5.5]);
    for (const z of [-18.5, -13.5]) {
      for (const x of [-32.5, -30, -27.5]) cylinderBetween(g, [x, 1, z], [x, 3.15, z], 0.06, mat(0x898b7d, 0.5, 0.45));
      cylinderBetween(g, [-32.5, 3.15, z], [-27.5, 3.15, z], 0.05, mat(0x898b7d, 0.5, 0.45));
    }
    this.crossing = optimiseModel(g);
  }

  makeSign(lines, width, height, bg = '#264b3c', fg = '#e8e4c6') {
    const g = new THREE.Group(), texture = textTexture(lines, { background: bg, color: fg });
    const face = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.87 });
    block(g, mat(0x4c5547), [0, 2.5, 0], [width + 0.06, height + 0.06, 0.08]);
    mesh(new THREE.PlaneGeometry(width, height), face, g, [0, 2.5, 0.044]);
    for (const side of [-1, 1]) cylinderBetween(g, [side * width * 0.35, 0, 0], [side * width * 0.35, 2.6 + height / 2, 0], 0.063, mat(0x626558, 0.65, 0.2));
    return g;
  }

  buildRockBarrier() {
    const group=new THREE.Group();group.name='Cahills ragged rock causeway edge';this.scene.add(group);
    const material=createMudMaterial({size:256,repeat:[1.8,1.8],vertexColors:true,color:0x8e9691,normalScale:new THREE.Vector2(.9,.9)});
    for(const rock of hasAsset('crossing')?[]:RIVER_ROCKS) {
      const points=[];for(let i=0;i<rock.vertices.length;i+=3)points.push(new THREE.Vector3(...rock.vertices.slice(i,i+3)));
      const geometry=new ConvexGeometry(points),position=geometry.attributes.position,normal=geometry.attributes.normal,uv=[],colors=[];
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
        uv.push(x*.7+z*.35,z*.6+y*.65);
        const exposed=clamp((y+rock.halfExtents.y)/(rock.halfExtents.y*2),0,1),face=normal.getY(i)*.06;
        const shade=new THREE.Color().setRGB(.22+exposed*.19+face,.235+exposed*.19+face,.216+exposed*.175+face);
        colors.push(shade.r,shade.g,shade.b);
      }
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      mesh(geometry,material,group,[rock.x,rock.y,rock.z]);
    }
    this.rockBarrier=optimiseModel(group);
    // Broken, advected foam follows the gaps along just this edge. The shader
    // has no solid rectangle; opaque rocks naturally cut holes in the whitewater.
    const foamMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,fog:true,uniforms:{...THREE.UniformsLib.fog,time:{value:0}},
      vertexShader:`varying vec2 vUv;\n#include <fog_pars_vertex>\nvoid main(){vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader:`uniform float time;varying vec2 vUv;\n#include <fog_pars_fragment>\nfloat hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}void main(){vec2 p=vec2(vUv.x*75.,vUv.y*8.+time*2.1);float n=noise(p)+.5*noise(p*2.7);float fingers=sin(vUv.x*165.+noise(p*.42)*3.+vUv.y*5.);float breakup=smoothstep(.51,1.03,n+fingers*.16);float edge=smoothstep(0.,.09,vUv.y)*(1.-smoothstep(.42,1.,vUv.y));float side=smoothstep(0.,.035,vUv.x)*(1.-smoothstep(.965,1.,vUv.x));float alpha=breakup*edge*side*.57;if(alpha<.025)discard;gl_FragColor=vec4(vec3(.54,.52,.43),alpha);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}`});
    this.rockFoam=new THREE.Mesh(new THREE.PlaneGeometry(35.2,3.3),foamMaterial);this.rockFoam.rotation.x=-Math.PI/2;this.rockFoam.position.set(0,.4,-5.2);this.rockFoam.renderOrder=2;this.scene.add(this.rockFoam);
  }

  buildVegetation() {
    if(hasAsset('tree_paperbark')){buildBlenderVegetation(this);return;}
    const rand = random(2111), trunks = [], leaves = [], fronds = [];
    const addCylinder = (a, b, r, shade) => {
      dummy.position.copy(a).add(b).multiplyScalar(0.5); const d = b.clone().sub(a);
      dummy.quaternion.setFromUnitVectors(UP, d.clone().normalize()); dummy.scale.set(r, d.length(), r); dummy.updateMatrix();
      trunks.push({ matrix: dummy.matrix.clone(), color: shade });
    };
    const addLeaves = (x, y, z, s, shade) => {
      dummy.position.set(x, y, z); dummy.rotation.set((rand() - 0.5) * 1.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      dummy.scale.set(s * (1 + rand() * 0.6), s, s); dummy.updateMatrix(); leaves.push({ matrix: dummy.matrix.clone(), color: shade });
    };
    for (let i = 0; i < 260; i++) {
      const side = i % 2 ? 1 : -1;
      const distance = 6 + Math.pow(rand(), 1.6) * 87;
      const x = side * (18 + distance), z = (rand() - 0.5) * 345;
      if (Math.abs(z) < 7 || (x > -34 && x < -18 && z > 3 && z < 19) || (Math.abs(x) < 31 && Math.abs(z) < 12)) continue;
      const baseY = 1.2 + Math.max(0, distance - 22) * 0.04 + Math.sin(z*.09+distance*.23)*.35*clamp((distance-22)/20,0,1);
      const h = 5.8 + rand() * 10, leanX = (rand() - 0.5) * 2.5, leanZ = (rand() - 0.5) * 2;
      const base = new THREE.Vector3(x, baseY, z), fork = new THREE.Vector3(x + leanX * 0.5, baseY + h * 0.55, z + leanZ * 0.5), tip = new THREE.Vector3(x + leanX, baseY + h, z + leanZ);
      const bark = new THREE.Color().setHSL(0.105, 0.13 + rand() * 0.13, 0.37 + rand() * 0.2);
      addCylinder(base, fork, 0.19 + h * 0.011, bark); addCylinder(fork, tip, 0.14 + h * 0.006, bark);
      if (rand() < 0.19 && distance < 40) {
        for (let j = 0; j < 23; j++) {
          const angle = j * 2.399 + rand() * 0.3;
          dummy.position.copy(tip); dummy.rotation.set(-0.25 + rand() * 0.8, angle, 0); dummy.scale.set(0.7 + rand() * 0.5, 0.8 + rand() * 0.6, 0.8 + rand() * 0.3); dummy.updateMatrix();
          fronds.push({matrix:dummy.matrix.clone(),color:new THREE.Color().setHSL(0.19+rand()*0.03,0.3,0.22+rand()*0.15)});
        }
      } else {
        for (let j = 0; j < 5; j++) {
          const angle = rand() * Math.PI * 2, r = 1.6 + rand() * 3;
          const branchTip = new THREE.Vector3(tip.x + Math.cos(angle) * r, tip.y - 2 + rand() * 3, tip.z + Math.sin(angle) * r);
          addCylinder(fork, branchTip, 0.058 + rand() * 0.05, bark);
          for (let k = 0; k < 7; k++) {
            const leafColor = new THREE.Color().setHSL(0.16 + rand() * 0.055, 0.08 + rand() * 0.09, 0.64 + rand() * 0.22);
            addLeaves(branchTip.x + (rand() - 0.5) * 3.2, branchTip.y + (rand() - 0.5) * 2.8, branchTip.z + (rand() - 0.5) * 3.2, 2.1 + rand() * 1.15, leafColor);
          }
        }
      }
    }
    // Riparian undergrowth and small reeds break up the straight gameplay bank.
    for (let i = 0; i < 520; i++) {
      const side = i % 2 ? 1 : -1, x = side * (19 + rand() * 49), z = (rand() - 0.5) * 330;
      if (Math.abs(z) < 6 || (x > -30 && x < -18 && z > 4 && z < 19)) continue;
      const bankDistance=Math.abs(x)-18;
      const baseY=1.2+Math.max(0,bankDistance-22)*.04+Math.sin(z*.09+bankDistance*.23)*.35*clamp((bankDistance-22)/20,0,1);
      addLeaves(x, baseY + 0.6 + rand(), z, 1 + rand() * 1.7, new THREE.Color().setHSL(0.17 + rand() * 0.07, 0.12, 0.55 + rand() * 0.25));
    }
    const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.68, 1, 1, 9), createBarkMaterial({repeat:[2,5]}), trunks.length);
    trunks.forEach((t, i) => { trunkMesh.setMatrixAt(i, t.matrix); trunkMesh.setColorAt(i, t.color); });
    trunkMesh.castShadow = true; trunkMesh.receiveShadow = true; this.scene.add(trunkMesh);
    const texture = leafTexture(); this.foliageTexture = texture;
    const foliageMat = new THREE.MeshStandardMaterial({ map:texture,side:THREE.DoubleSide,alphaTest:.42,alphaToCoverage:true,forceSinglePass:true,roughness:.94,color:0xffffff });
    const leafGeometry=new THREE.PlaneGeometry(1,1,3,3),leafPositions=leafGeometry.attributes.position;
    for(let i=0;i<leafPositions.count;i++)leafPositions.setZ(i,Math.sin(leafPositions.getX(i)*Math.PI)*.12+leafPositions.getY(i)*leafPositions.getY(i)*.16);
    leafGeometry.computeVertexNormals();
    const leafMesh = new THREE.InstancedMesh(leafGeometry, foliageMat, leaves.length);
    leaves.forEach((t, i) => { leafMesh.setMatrixAt(i, t.matrix); leafMesh.setColorAt(i, t.color); });
    leafMesh.castShadow = true; leafMesh.receiveShadow = true; this.scene.add(leafMesh); this.foliage = leafMesh;
    const frondGeometry = new THREE.BufferGeometry();
    const positions = [], indices = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, z = t * 3.8, y = Math.sin(t * Math.PI) * 0.45 - t * t * 0.7, width = Math.sin(t * Math.PI) * 0.23;
      positions.push(-width, y, z, width, y, z);
      if (i < 10) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
    }
    frondGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); frondGeometry.setIndex(indices); frondGeometry.computeVertexNormals();
    const palm = new THREE.InstancedMesh(frondGeometry, new THREE.MeshStandardMaterial({ color: 0xdce3ac, roughness: 0.9, side: THREE.DoubleSide }), fronds.length);
    fronds.forEach((t, i) => { palm.setMatrixAt(i, t.matrix); palm.setColorAt(i, t.color); }); palm.castShadow = true; this.scene.add(palm);
  }

  buildDetails() {
    if(hasAsset('camp_details')){
      this.lobbyCrocs=[];
      for(let i=0;i<3;i++){const croc=makeCrocodile(String(i));this.scene.add(croc);this.lobbyCrocs.push(croc);}
      this.lobbyVehicle=optimiseModel(makeVehicle());this.scene.add(this.lobbyVehicle);return;
    }
    const rand = random(864);
    const stoneGeo = new THREE.IcosahedronGeometry(1, 2),stones = new THREE.InstancedMesh(stoneGeo,new THREE.MeshStandardMaterial({color:0x807964,map:this.groundMap,bumpMap:this.groundMap,bumpScale:.06,roughness:1}),260);
    for (let i = 0; i < 260; i++) {
      const side = i % 2 ? 1 : -1, z = (rand() - 0.5) * 250, x = side * (20 + rand() * 9);
      dummy.position.set(x, 1.12, Math.abs(z) < 5 ? z + 12 : z); dummy.rotation.set(rand(), rand() * 6, rand());
      const s = 0.16 + Math.pow(rand(), 3) * 1.4; dummy.scale.set(s * 1.4, s * 0.68, s); dummy.updateMatrix(); stones.setMatrixAt(i, dummy.matrix);
      stones.setColorAt(i, new THREE.Color().setHSL(0.1, 0.09, 0.43 + rand() * 0.2));
    }
    stones.castShadow = true; stones.receiveShadow = true; this.scene.add(stones);
    const detail = new THREE.Group(); this.scene.add(detail);
    for (const [x, z, angle] of [[-20, 21, 0.6], [20, -26, 1.4], [-19, -37, 0.2]]) {
      const log = new THREE.Group(); log.position.set(x, 0.9, z); log.rotation.y = angle; detail.add(log);
      cylinderBetween(log, [0, 0, -3.3], [0.1, 0.4, 2.8], 0.28, mat(0x5b5440, 1), 0.17);
      cylinderBetween(log, [0.04, 0.2, 0.4], [1.5, 1.1, 1.2], 0.12, mat(0x5b5440, 1), 0.02);
    }
    // A folded camp chair, tackle box and a bucket beside the trading esky.
    for (const x of [-27.3, -23.5]) {
      const z = 12;
      cylinderBetween(detail, [x - 0.4, 1.2, z - 0.3], [x + 0.4, 1.8, z - 0.3], 0.028, mat(0x899389, 0.4, 0.7));
      cylinderBetween(detail, [x + 0.4, 1.2, z - 0.3], [x - 0.4, 1.8, z - 0.3], 0.028, mat(0x899389, 0.4, 0.7));
      block(detail, mat(0x48594a), [x, 1.76, z], [0.82, 0.06, 0.62]);
      const back = block(detail, mat(0x48594a), [x, 2.07, z + 0.29], [0.82, 0.66, 0.045]); back.rotation.x = -0.17;
    }
    mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.48, 14, 1, true), new THREE.MeshStandardMaterial({color:0xc8c7ab,side:THREE.DoubleSide,roughness:0.8}), detail, [-23.4,1.46,9.3]);
    block(detail, mat(0x84623c), [-26.5, 1.39, 9.5], [0.6, 0.38, 0.4]);
    optimiseModel(detail);
    this.lobbyCrocs = [];
    for (let i = 0; i < 4; i++) {
      const croc = optimiseModel(makeCrocodile()); croc.position.set(-8 + i * 5, 0.22, 10 + i * 7); croc.rotation.y = i * 1.2; this.scene.add(croc); this.lobbyCrocs.push(croc);
    }
    this.lobbyVehicle = optimiseModel(makeVehicle()); this.scene.add(this.lobbyVehicle);
  }

  buildFirstPerson() {
    this.hands = new THREE.Group(); this.camera.add(this.hands);
    const skin = mat(0xbc8a61, 0.8);
    this.rod = makeRod(); this.rod.position.set(0.37, -0.39, -0.69); this.rod.rotation.x = 0.13; this.hands.add(this.rod);
    this.firstSpear=makeSpear();this.firstSpear.position.set(.37,-.39,-.69);this.firstSpear.visible=false;this.hands.add(this.firstSpear);
    this.rightArm = new THREE.Group(); this.hands.add(this.rightArm);
    cylinderBetween(this.rightArm, [0.62, -0.78, -0.2], [0.37, -0.43, -0.62], 0.075, skin);
    ellipsoid(this.rightArm, skin, [0.37, -0.42, -0.66], [0.086, 0.093, 0.13]);
    const sleeve = cylinderBetween(this.rightArm, [0.64, -0.81, -0.14], [0.55, -0.65, -0.36], 0.108, mat(0x68755c));
    sleeve.castShadow = false;
    if(hasAsset('hand_right')){this.rightArm.clear();this.rightArm.add(createAsset('hand_right'));}
    this.castRig=new THREE.Group();this.castRig.position.set(.48,-.53,-.35);
    for(const object of [this.rod,this.rightArm]){object.position.sub(this.castRig.position);this.castRig.add(object);}
    this.hands.add(this.castRig);
    this.leftHand = new THREE.Group(); this.leftHand.position.set(-0.38, -0.61, -0.54); this.hands.add(this.leftHand);
    cylinderBetween(this.leftHand, [-0.19, -0.24, 0.28], [0, 0, 0], 0.079, skin);
    ellipsoid(this.leftHand, skin, [0, 0, 0], [0.085, 0.11, 0.08]);
    if(hasAsset('hand_left')){this.leftHand.clear();this.leftHand.add(createAsset('hand_left'));}
    this.thong = makeThong(); this.thong.rotation.set(-0.85, 0.15, -0.3); this.thong.position.set(0, 0.11, -0.06); this.thong.scale.setScalar(1.25); this.leftHand.add(this.thong);
    this.hands.traverse(object => { object.castShadow = false; object.receiveShadow = false; });
    this.heldFish = makeFish(); this.heldFish.scale.setScalar(0.64); this.heldFish.rotation.set(0, Math.PI / 2, -0.3); this.heldFish.position.set(-0.1, -0.53, -0.9); this.hands.add(this.heldFish); this.heldFish.visible = false;
    const line = new THREE.Line(lineGeometry(24), new THREE.LineBasicMaterial({ color: 0xe4e9d2, transparent: true, opacity: 0.85 }));
    line.frustumCulled = false; this.scene.add(line); this.localLine = line;
  }

  buildAtmosphere() {
    const rand = random(445), points = [];
    for (let i = 0; i < 120; i++) points.push((rand() - 0.5) * 90, 1 + rand() * 6, (rand() - 0.5) * 130);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.motes = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xe9dba5, size: 0.028, transparent: true, opacity: 0.55, depthWrite: false })); this.scene.add(this.motes);
    this.birds = new THREE.Group(); this.scene.add(this.birds);
    for (let i = 0; i < 7; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.6, 0.1, 0.2), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6, 0.1, 0.2)]);
      const bird = new THREE.Line(geo, new THREE.LineBasicMaterial({color:0x343e35})); bird.userData.phase = i * 2.3; this.birds.add(bird);
    }
    this.splashMaterial = new THREE.MeshBasicMaterial({ color: 0xdfdfbc, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false });
    this.splashGeometry = new THREE.RingGeometry(0.75, 1, 32);
    const n=32,rgba=new Uint8Array(n*n*4);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4,d=Math.hypot((x+.5)/n-.5,(y+.5)/n-.5)*2;rgba[i]=rgba[i+1]=rgba[i+2]=255;rgba[i+3]=Math.max(0,1-d*d)*255;}
    this.dropletTexture=new THREE.DataTexture(rgba,n,n);this.dropletTexture.needsUpdate=true;
  }

  addSplash(x, z, size = 1) {
    const ring = new THREE.Mesh(this.splashGeometry, this.splashMaterial.clone()); ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, this.water.mesh.position.y + 0.05, z); ring.scale.setScalar(size * 0.2); this.scene.add(ring);
    this.effectParticles.push({mesh:ring,age:0,size}); this.water.splash(x,z);
  }

  addBurst(x,z,strength=1) {
    const count=this.quality==='low'?46:92,positions=new Float32Array(count*3),velocities=new Float32Array(count*3);
    for(let i=0;i<count;i++) {
      const a=Math.random()*Math.PI*2,r=Math.random()*.62,speed=(1.4+Math.random()*4)*strength;
      positions[i*3]=x+Math.sin(a)*r;positions[i*3+1]=this.water.mesh.position.y+.025;positions[i*3+2]=z+Math.cos(a)*r;
      velocities[i*3]=Math.sin(a)*speed;velocities[i*3+1]=(2.4+Math.random()*5.3)*strength;velocities[i*3+2]=Math.cos(a)*speed;
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    const material=new THREE.PointsMaterial({color:0xc8b69a,map:this.dropletTexture,size:.065*strength,transparent:true,opacity:.78,depthWrite:false,alphaTest:.04});
    const particles=new THREE.Points(geo,material);particles.frustumCulled=false;this.scene.add(particles);this.sprayParticles.push({particles,velocities,age:0});
    this.addSplash(x,z,1.8*strength);this.water.splash(x,z,.38*strength,1.65*strength);
  }

  interpolateEntity(object,state,snapshotTime,y) {
    const pose={x:state.x||0,y,z:state.z||0,yaw:state.yaw||0};
    let m=object.userData.motion;
    if(!m){m={from:pose,to:pose,stamp:snapshotTime,at:this.time,duration:1/15};object.userData.motion=m;}
    if(m.stamp!==snapshotTime) {
      const gap=Math.hypot(pose.x-m.to.x,pose.y-m.to.y,pose.z-m.to.z);
      m.from=gap>12?pose:m.to;m.to=pose;m.duration=clamp(snapshotTime-m.stamp,1/40,.15);m.stamp=snapshotTime;m.at=this.time;
    }
    // One bounded snapshot interval, no extrapolation through banks or causeway.
    const t=clamp((this.time-m.at)/m.duration,0,1);
    object.position.set(THREE.MathUtils.lerp(m.from.x,m.to.x,t),THREE.MathUtils.lerp(m.from.y,m.to.y,t),THREE.MathUtils.lerp(m.from.z,m.to.z,t));
    const delta=Math.atan2(Math.sin(m.to.yaw-m.from.yaw),Math.cos(m.to.yaw-m.from.yaw));object.rotation.y=-(m.from.yaw+delta*t);
  }

  animateVehicle(object,dt,touristMissing=false) {
    const data=object.userData,last=data.previousRoadPosition;
    let signedDistance=0;
    if(last) {
      const dx=object.position.x-last.x,dz=object.position.z-last.z;
      if(Math.hypot(dx,dz)<8) {
        const forwardTravel=dx*-Math.sin(object.rotation.y)+dz*-Math.cos(object.rotation.y);
        signedDistance=Math.sign(forwardTravel)*Math.hypot(dx,dz,roadHeight(object.position.x)-roadHeight(last.x));
      }
    }
    data.previousRoadPosition=object.position.clone();
    advanceVehicleWheels(object,signedDistance);data.travel+=signedDistance;
    object.position.y=roadHeight(object.position.x);
    const axleHeights={front:[],rear:[]},cos=Math.cos(object.rotation.y),sin=Math.sin(object.rotation.y);
    for(const wheel of data.wheels||[]) {
      const ground=roadHeight(object.position.x+wheel.position.x*object.scale.x*cos+wheel.position.z*object.scale.z*sin);
      wheel.position.y=wheel.userData.radius+(.01+ground-object.position.y)/object.scale.y;
      axleHeights[wheel.position.z<0?'front':'rear'].push(ground);
    }
    const front=axleHeights.front.reduce((a,b)=>a+b,0)/2,rear=axleHeights.rear.reduce((a,b)=>a+b,0)/2;
    const speed=dt>0?Math.abs(signedDistance)/dt:0,bob=Math.min(.012,speed*.002);
    if(data.chassis) {
      data.chassis.position.y=((front+rear)*.5-object.position.y+Math.sin(data.travel*5.3)*bob)/object.scale.y;
      data.chassis.rotation.x=Math.atan2((front-rear)/object.scale.y,data.wheelbase||2.99);
      data.chassis.rotation.z=Math.sin(data.travel*2.9)*bob*.3;
    }
    if(data.passenger)data.passenger.visible=!touristMissing;
  }

  setThirdPersonCamera(position,view,captured=false,me=null) {
    const yaw=view.yaw||0,pitch=clamp(view.pitch||0,-1.2,1.2),cp=Math.cos(pitch);
    const anchor=new THREE.Vector3(position.x,position.y+1.42,position.z);
    if(captured)anchor.y=Math.max(anchor.y,this.water.mesh.position.y+.65);
    const forward=new THREE.Vector3(Math.sin(yaw)*cp,Math.sin(pitch),-Math.cos(yaw)*cp);
    const right=new THREE.Vector3(Math.cos(yaw),0,Math.sin(yaw));
    const target=anchor.clone().addScaledVector(forward,captured?1:7);
    if(captured)target.y=position.y+1.15;
    if(captured&&me?.grabbedBy) {
      const mouth=this.entities.get(`croc:${me.grabbedBy}`)?.userData.mouthTarget;
      if(mouth)target.lerp(mouth.getWorldPosition(new THREE.Vector3()),.45);
    }
    const desired=anchor.clone().addScaledVector(forward,captured?-5.2:-4.2).addScaledVector(right,captured?1.8:.45);
    desired.y+=captured?1.8:1.0;
    const minimumY=p=>{
      let floor=terrainHeight(p.x,p.z);
      for(const rock of RIVER_ROCKS)if(Math.abs(p.x-rock.x)<rock.halfExtents.x+.26&&Math.abs(p.z-rock.z)<rock.halfExtents.z+.26)floor=Math.max(floor,rock.y+rock.halfExtents.y);
      return Math.max(floor+.4,this.water.mesh.position.y+.3);
    };
    desired.y=Math.max(desired.y,minimumY(desired));
    // Terrain segment clearance shortens the boom at a bank/causeway edge.
    // This does not filter input or move the avatar; prediction remains immediate.
    for(let i=1;i<=20;i++) {
      const t=i/20,probe=anchor.clone().lerp(desired,t);
      if(probe.y<minimumY(probe)) {desired.copy(anchor.clone().lerp(desired,Math.max(0,(i-1)/20)));break;}
    }
    desired.y=Math.max(desired.y,minimumY(desired));
    this.camera.position.copy(desired);this.camera.lookAt(target);
  }

  entity(kind, state) {
    const key = `${kind}:${state.id}`;
    const previous=this.entities.get(key);
    if(kind==='vehicle'&&previous&&previous.userData.variant!==getVehicleSpec(state.variant||'wagon').id){
      this.scene.remove(previous);previous.traverse(child=>child.geometry?.dispose());this.entities.delete(key);
    }
    if (!this.entities.has(key)) {
      let object;
      if (kind === 'fish') object = makeFish(state.species);
      else if (kind === 'croc') object = makeCrocodile(state.id);
      else if (kind === 'vehicle') object = makeVehicle(state.color,state.variant||'wagon');
      else if (kind === 'tourist') object=makeTourist();
      else if (kind === 'pickup') object=makePickup(state.type);
      else if (kind === 'spear') object=makeSpear({projectile:true});
      else object = makePlayer(state.isBot?new THREE.Color(0xb4bf8e):new THREE.Color().setHSL(((state.id || 'a').charCodeAt(0) % 10) / 10, 0.4, 0.68),state.id);
      optimiseModel(object); object.position.set(state.x || 0, state.y || 0, state.z || 0); object.rotation.y = -(state.yaw || 0); this.scene.add(object);
      this.entities.set(key, object);
    }
    return this.entities.get(key);
  }

  updateEntities(snapshot, localId, dt) {
    const live = new Set(), time = this.time;
    for (const [kind, states] of [['player',snapshot.players || []], ['fish',snapshot.fish || []], ['croc',snapshot.crocs || []], ['vehicle',snapshot.vehicles || []],['tourist',snapshot.tourists||[]],['pickup',snapshot.pickups||[]],['spear',snapshot.spears||[]]]) {
      for (const state of states) {
        const key = `${kind}:${state.id}`; live.add(key); const object = this.entity(kind,state); object.visible = true;
        let y = state.y || 0;
        if (kind === 'vehicle') y = roadHeight(state.x);
        const previous = object.position.clone();this.interpolateEntity(object,state,snapshot.time,y);
        const moving = previous.distanceTo(object.position) > 0.009;
        if(kind==='player'&&object.userData.blender&&object.userData.rod.userData.rodType!==(state.rodType||'spin')){
          const old=object.userData.rod,rod=makeRod(state.rodType||'spin');rod.scale.copy(old.scale);rod.position.copy(old.position);rod.rotation.copy(old.rotation);old.parent.add(rod);releaseAsset(old);object.userData.rod=rod;
        }
        if (!Number.isFinite(state.yaw) && moving && kind === 'fish') object.rotation.y = Math.atan2(-(object.position.x-previous.x),-(object.position.z-previous.z));
        if(kind==='vehicle')this.animateVehicle(object,dt,state.touristMissing===true);
        if(kind==='tourist') {
          animateBlenderActor(object,state,dt,moving,snapshot.time);
          object.userData.legs?.forEach((leg,i)=>{leg.rotation.x=state.state==='grabbed'?Math.sin(time*12+i*Math.PI)*.4:.13;});
          object.userData.rod.visible=false;object.userData.spear.visible=false;
        }
        if(kind==='pickup'){object.position.y+=.12+Math.sin(time*2+state.x)*.045;object.rotation.y=time*.65;}
        if(kind==='spear') {
          const velocity=new THREE.Vector3(state.vx||0,state.vy||0,state.vz||0);
          if(!object.userData.flightQuaternion)object.userData.flightQuaternion=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,-1),new THREE.Vector3(0,-1,0));
          if(velocity.lengthSq()>.001)object.userData.flightQuaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),velocity.normalize());
          object.quaternion.copy(object.userData.flightQuaternion);
        }
        if (kind === 'player') {
          object.rotation.z = state.lifeState === 'active' && state.stunUntil > snapshot.time ? Math.sin(time * 24) * .16 : 0;
          object.visible = state.id !== localId||this.thirdPerson;
          const hasSpear=state.equipped==='spear';object.userData.rod.visible=!hasSpear;object.userData.spear.visible=hasSpear;
          const releaseAge=Number.isFinite(state.lastCastAt)&&state.lastCastAt>0?snapshot.time-state.lastCastAt+(this.time-(object.userData.motion?.at||this.time)):Infinity;
          poseAngler(object,hasSpear?castingPose():castingPose(state.castCharge||0,releaseAge));
          object.userData.legs?.forEach((leg,i) => {leg.rotation.x = moving ? Math.sin(time*10+i*Math.PI)*0.44 : 0;});
          if(!object.userData.blender&&state.isBot&&['jogging','panicking','scrambling','celebrating'].includes(state.activity)&&(!state.lifeState||state.lifeState==='active')){
            const panic=['panicking','scrambling'].includes(state.activity),celebrating=state.activity==='celebrating',pace=panic?16:celebrating?8:11;
            const {upperBody,arms,rod}=object.userData;
            upperBody.rotation.set(celebrating?-.1:-.13,Math.sin(time*pace*.45)*.09,Math.sin(time*pace*.5)*(panic?.14:.045));
            arms.forEach((arm,i)=>{arm.rotation.x=celebrating?2.3+Math.sin(time*pace+i)*.24:panic?1.65+Math.sin(time*pace+i*Math.PI)*.47:Math.sin(time*pace+i*Math.PI)*.52;arm.rotation.z=(i===0?1:-1)*(panic?.5:celebrating?.65:.12);});
            rod.rotation.x=(panic?1.04:celebrating?2.16:.72)-upperBody.rotation.x-arms[1].rotation.x;
            object.userData.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(time*pace+i*Math.PI)*(panic?.7:celebrating?.22:.55);});
          }
          animateBlenderActor(object,state,dt,moving,snapshot.time);
          if (state.fishId&&(state.id!==localId||this.thirdPerson)) this.updateFishingLine(state,snapshot.fish?.find(f=>f.id===state.fishId),object.userData.rod?.userData.tip,false);
          else this.lines.get(state.id)?.setVisible?.(false);
          this.updateNameplate(state,object,localId);
        }
        if (kind === 'fish') {
          animateBlenderActor(object,state,dt,moving);
          object.userData.tail.rotation.y = Math.sin(time*15+state.id.length)*0.25;
          object.rotation.z = state.state === 'held' ? Math.sin(time*12)*0.25 : Math.sin(time*8)*0.08;
          // Waiting fish represent a lure; show a small bright float at the surface.
          const waiting = ['casting','waiting'].includes(state.state);
          object.scale.setScalar(waiting ? object.userData.float?1:.32 : object.userData.blender ? (state.size||1.25)/1.25 : state.species?.toLowerCase().includes('mullet') ? 0.8 : 1);
          if(object.userData.float){object.userData.model.visible=!waiting;object.userData.float.visible=waiting;object.userData.lure.visible=waiting;}
          object.visible = !(state.state === 'held' && state.ownerId === localId && !this.thirdPerson);
          if (waiting) object.position.y = Math.max(object.position.y,this.water.mesh.position.y+0.08);
          const last = this.lastFishStates.get(state.id);
          if (last !== state.state && ['hooked','chum','thrown'].includes(state.state)) this.addSplash(state.x,state.z,1.1);
          this.lastFishStates.set(state.id,state.state);
        }
        if (kind === 'croc') {
          if(object.userData.blender)tickAsset(object,dt,['submerge','touristSubmerge'].includes(state.state)?'death_roll':['lunge','touristLunge'].includes(state.state)?'lunge':['grab','touristGrab'].includes(state.state)?'bite':['retreat','stunned'].includes(state.state)?'retreat':object.position.y>1?'crawl':'swim');
          const last=this.lastCrocStates.get(state.id);
          if(last!==state.state&&['lunge','touristLunge'].includes(state.state))this.addBurst(state.x,state.z,1.2);
          if(last!==state.state&&['submerge','touristSubmerge'].includes(state.state))this.addBurst(state.x,state.z,.75);
          this.lastCrocStates.set(state.id,state.state);
          const biting=['lunge','grab','drag','touristLunge','touristGrab','touristDrag'].includes(state.state),open=['lunge','touristLunge'].includes(state.state)?.94:biting?.25:.006;
          object.userData.head.rotation.x=open*.18;
          const yaw=-object.rotation.y,frontX=object.position.x+Math.sin(yaw)*2.15,frontZ=object.position.z-Math.cos(yaw)*2.15;
          const clearance=object.position.y-terrainHeight(frontX,frontZ)+.005;
          const safeJawAngle=Math.asin(clamp(clearance/1.45,0,1));
          object.userData.jaw.rotation.x=-Math.min(open*.79,safeJawAngle);
          object.userData.tail.rotation.y=Math.sin(time*2+state.x)*.04;
          object.userData.tailSegments?.forEach((part,i)=>{part.rotation.y=Math.sin(time*2.7-i*.72+state.x)*.065;});
          // Server y and hull paths are authoritative. No cosmetic lift/clamping
          // that exposes the animal or pushes it through solid shore geometry.
          object.rotation.x=0;object.rotation.z=0;object.scale.setScalar(1);
        }
      }
    }
    for (const [key,object] of this.entities) if (!live.has(key)) { releaseAsset(object); this.entities.delete(key); }
    for (const id of this.lastFishStates.keys()) if (!snapshot.fish?.some(f=>f.id===id)) this.lastFishStates.delete(id);
    for (const id of this.lastCrocStates.keys()) if (!snapshot.crocs?.some(c=>c.id===id)) this.lastCrocStates.delete(id);
    for (const [id,label] of this.labels) if (!snapshot.players?.some(p=>p.id===id && p.id!==localId)) { this.scene.remove(label); label.material.map?.dispose(); label.material.dispose(); this.labels.delete(id); }
    for (const [id,line] of this.lines) if (!snapshot.players?.some(p=>p.id===id&&p.fishId)) line.visible = false;
  }

  updateNameplate(state, object, localId) {
    if (state.id === localId) return;
    const emote=state.isBot?String(state.emote||'').slice(0,64):'';
    if (!this.labels.has(state.id)) {
      const texture = textTexture([{text:`${state.isBot?'LOCAL · ':''}${state.name||'A MATE'}`,size:state.isBot?53:64}],{width:512,height:100,background:'rgba(23,37,31,0.8)',color:'#f5e7bd',border:false});
      const label = new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false})); label.scale.set(2.2,0.43,1); this.labels.set(state.id,label); this.scene.add(label);
    }
    const label = this.labels.get(state.id);
    if((label.userData.emote||'')!==emote){
      label.material.map.dispose();
      const lines=[{text:`${state.isBot?'LOCAL · ':''}${state.name||'A MATE'}`,size:emote?43:53}];if(emote)lines.push({text:emote,size:32,weight:500});
      label.material.map=textTexture(lines,{width:768,height:emote?175:125,background:'rgba(23,37,31,.84)',color:'#f5e7bd',border:false});label.material.needsUpdate=true;
      label.scale.set(emote?3.2:2.2,emote?.73:.43,1);label.userData.emote=emote;
    }
    label.position.copy(object.position).add(new THREE.Vector3(0,emote?2.63:2.43,0));
    const labelScale=Math.min(1,this.camera.position.distanceTo(label.position)/8);
    label.scale.set((emote?3.2:2.2)*labelScale,(emote?.73:.43)*labelScale,1);
    label.visible = this.camera.position.distanceTo(object.position) < 55;
  }

  updateFishingLine(player, fish, tip, local) {
    let line = local ? this.localLine : this.lines.get(player.id);
    if (!line) { line = new THREE.Line(lineGeometry(24),new THREE.LineBasicMaterial({color:0xece7ca,transparent:true,opacity:0.68})); line.frustumCulled=false; this.lines.set(player.id,line); this.scene.add(line); }
    line.visible = !!fish && !!tip;
    if (!fish || !tip) return;
    tip.updateWorldMatrix(true,false); const from = tip.getWorldPosition(new THREE.Vector3());
    const fishObject = this.entities.get(`fish:${fish.id}`), to = fishObject ? fishObject.position : this.temp.set(fish.x,fish.y,fish.z);
    const attr = line.geometry.attributes.position, distance = from.distanceTo(to), sag = Math.min(2,distance*0.13)*(1-clamp(player.tension || 0,0,1));
    for(let i=0;i<24;i++){const t=i/23; attr.setXYZ(i,THREE.MathUtils.lerp(from.x,to.x,t),THREE.MathUtils.lerp(from.y,to.y,t)-Math.sin(t*Math.PI)*sag,THREE.MathUtils.lerp(from.z,to.z,t));}
    attr.needsUpdate=true;
    line.material.color.set((player.tension || 0)>0.8?0xf39b57:0xece7ca);
  }

  update(snapshot, localId, view = {}, dt = 1 / 60) {
    dt = clamp(Number.isFinite(dt) ? dt : 1/60,0,0.06); this.time += dt;
    const playing = !!view.playing && !!snapshot;
    const cameraModeChanged=this.thirdPerson!==!!view.thirdPerson;
    this.thirdPerson=!!view.thirdPerson;
    const me = snapshot?.players?.find(p=>p.id===localId);
    this.water.update(dt,this.time,snapshot?.tide ?? 0.25,snapshot);
    this.rockFoam.position.y=this.water.mesh.position.y+.025;this.rockFoam.material.uniforms.time.value=this.time;
    for (const croc of this.lobbyCrocs) croc.visible = !playing;
    this.lobbyVehicle.visible = !playing;
    if (playing && me) {
      this.updateEntities(snapshot,localId,dt);
      const life=me.lifeState||'active',active=life==='active',recovered=active&&this.lifeState!=='active';
      const remoteBody=this.entities.get(`player:${me.id}`);
      const predicted=active?(view.predictedPosition||me):(remoteBody?.position||me);
      if(active&&remoteBody){remoteBody.position.set(predicted.x,predicted.y,predicted.z);remoteBody.rotation.y=-(view.yaw||0);}
      const target=this.temp.set(predicted.x,predicted.y+1.65,predicted.z);
      const snap=!this.cameraReady||recovered||cameraModeChanged||this.camera.position.distanceTo(target)>12;
      // Input prediction owns local X/Z. Applying a second follow filter here
      // would reintroduce input lag; only a small vertical stair smoothing remains.
      const cameraY=snap||!active?target.y:THREE.MathUtils.lerp(this.camera.position.y,target.y,1-Math.exp(-dt*18));
      this.camera.position.set(target.x,cameraY,target.z);this.cameraReady=true;
      if(this.thirdPerson)this.setThirdPersonCamera(predicted,view,!active,me);
      else if(active||life==='respawning')this.camera.rotation.set(view.pitch||0,-(view.yaw||0),0,'YXZ');
      else {
        const croc=this.entities.get(`croc:${me.grabbedBy}`);
        if(croc?.userData.mouthTarget) {
          const mouth=croc.userData.mouthTarget.getWorldPosition(new THREE.Vector3()),rotation=new THREE.Matrix4().lookAt(this.camera.position,mouth,UP);
          this.cameraTargetQuaternion.setFromRotationMatrix(rotation);this.camera.quaternion.slerp(this.cameraTargetQuaternion,1-Math.exp(-dt*12));
        }
      }
      this.lifeState=life;this.hands.visible=active&&!this.thirdPerson;this.heldFish.visible=active&&!!me.heldFishId;
      const charge=view.castCharge || 0, slap=view.slap || 0;
      if(this.rod.userData.blender&&this.rod.userData.rodType!==(me.rodType||'spin')){
        const old=this.rod;this.rod=makeRod(me.rodType||'spin');this.rod.position.copy(old.position);this.rod.rotation.copy(old.rotation);old.parent.add(this.rod);releaseAsset(old);
      }
      const heldState=snapshot.fish?.find(f=>f.id===me.heldFishId);
      if(heldState&&this.heldFish.userData.assetId!==fishAssetId(heldState.species)){
        const old=this.heldFish;this.heldFish=makeFish(heldState.species);this.heldFish.position.copy(old.position);this.heldFish.rotation.copy(old.rotation);this.heldFish.scale.copy(old.scale);this.hands.add(this.heldFish);releaseAsset(old);
      }
      if(heldState){this.heldFish.scale.setScalar(.64*(heldState.size||1.25)/1.25);animateBlenderActor(this.heldFish,heldState,dt);}
      animateRod(this.rod,dt,view.reeling,me.tension||0);
      const hasSpear=(view.weapon||me.equipped)==='spear';this.rod.visible=!hasSpear;this.firstSpear.visible=hasSpear;
      const cast=hasSpear?castingPose():castingPose(charge,view.castReleaseAge??Infinity);
      if(remoteBody){remoteBody.userData.rod.visible=!hasSpear;remoteBody.userData.spear.visible=hasSpear;}
      const throwPulse=Math.sin((view.throwPulse||0)*Math.PI);
      this.firstSpear.position.set(.37,-.39+charge*.035,-.69+charge*.29-throwPulse*.61);this.firstSpear.rotation.x=.085+charge*.36-throwPulse*.28;
      if(remoteBody){poseAngler(remoteBody,cast);remoteBody.userData.spear.rotation.x=-.08+charge*.36-throwPulse*.25;}
      this.castRig.position.set(.48-cast.windup*.12-cast.follow*.2,-.53+cast.handRaise,-.35+cast.windup*.14-cast.follow*.31);
      this.castRig.rotation.set(cast.arm,cast.twist*.6,cast.roll);
      this.rod.rotation.x=cast.rod-cast.arm+Math.sin(this.time*3)*.007;
      this.rod.rotation.z=0;
      this.rod.position.y=.14+Math.sin(this.time*(view.reeling?16:2.3))*(view.reeling?.012:.003);
      this.leftHand.position.set(-0.38+Math.sin(slap*Math.PI)*0.59,-0.61+Math.sin(slap*Math.PI)*0.48,-0.54-Math.sin(slap*Math.PI)*0.72);
      this.leftHand.rotation.set(-Math.sin(slap*Math.PI)*1.8,0,-Math.sin(slap*Math.PI)*0.6);
      const casting=cast.windup>.01||cast.follow>.01;
      if(casting&&!hasSpear) {
        this.leftHand.position.set(-.38+cast.windup*.42-cast.follow*.09,-.61+cast.handRaise*.95+cast.windup*.25,-.54+cast.windup*.32-cast.follow*.46);
        this.leftHand.rotation.set(cast.arm*.82,0,-cast.roll*.6);
      }
      this.thong.visible=!me.heldFishId&&!casting;
      if(this.thirdPerson&&remoteBody&&me.fishId)this.updateFishingLine(me,snapshot.fish?.find(f=>f.id===me.fishId),remoteBody.userData.rod.userData.tip,false);
      this.updateFishingLine(me,snapshot.fish?.find(f=>f.id===me.fishId),this.rod.userData.tip,true);
      if(!active||this.thirdPerson||hasSpear)this.localLine.visible=false;
      if(!this.thirdPerson)this.lines.get(me.id)&&(this.lines.get(me.id).visible=false);
    } else {
      this.cameraReady=false;
      this.camera.position.set(-26+Math.sin(this.time*0.037)*2,5.2+Math.sin(this.time*0.09)*0.35,19.5);
      this.camera.lookAt(1,1.0,-3); this.hands.visible=false; this.localLine.visible=false;
      this.lobbyCrocs.forEach((c,i)=>{tickAsset(c,dt,'swim');c.position.set(-9+i*5+Math.sin(this.time*0.13+i)*2,this.water.mesh.position.y-.36-Math.sin(this.time*.27+i)*.025,10+i*6+Math.sin(this.time*0.2+i)*2); c.rotation.y=-0.5+i*0.8; c.userData.tail.rotation.y=Math.sin(this.time*2+i)*.04;});
      const lobbyUteX=((this.time*2+28)%105)-52;
      this.lobbyVehicle.position.set(lobbyUteX,roadHeight(lobbyUteX),0); this.lobbyVehicle.rotation.y=-Math.PI/2;
      this.animateVehicle(this.lobbyVehicle,dt,false);
      for (const object of this.entities.values()) object.visible=false;
      for (const label of this.labels.values()) label.visible=false;
      for (const line of this.lines.values()) line.visible=false;
    }
    updateBlenderEskies(this,snapshot,dt);
    this.blenderVegetation?.update(this.time);
    this.motes.position.x=Math.sin(this.time*0.03)*3; this.motes.position.y=Math.sin(this.time*0.4)*0.3;
    this.birds.children.forEach((bird,i)=>{const a=this.time*0.035+i*0.63;bird.position.set(Math.sin(a)*60,24+Math.sin(a*2+i)*3,Math.cos(a)*60-40);bird.rotation.y=-a;bird.scale.y=0.5+Math.sin(this.time*5+i)*0.7;});
    for(let i=this.effectParticles.length-1;i>=0;i--){const p=this.effectParticles[i];p.age+=dt;p.mesh.scale.setScalar((0.2+p.age*2.1)*p.size);p.mesh.material.opacity=Math.max(0,0.43-p.age*0.45);p.mesh.position.y=this.water.mesh.position.y+0.04;if(p.age>1){this.scene.remove(p.mesh);p.mesh.material.dispose();this.effectParticles.splice(i,1);}}
    for(let i=this.sprayParticles.length-1;i>=0;i--) {
      const p=this.sprayParticles[i];p.age+=dt;const a=p.particles.geometry.attributes.position;
      for(let j=0;j<a.count;j++){p.velocities[j*3+1]-=9.81*dt;a.setXYZ(j,a.getX(j)+p.velocities[j*3]*dt,a.getY(j)+p.velocities[j*3+1]*dt,a.getZ(j)+p.velocities[j*3+2]*dt);}
      a.needsUpdate=true;p.particles.material.opacity=Math.max(0,.78-p.age*.38);
      if(p.age>2){this.scene.remove(p.particles);p.particles.geometry.dispose();p.particles.material.dispose();this.sprayParticles.splice(i,1);}
    }
    if(playing&&view.impact){this.camera.position.x+=Math.sin(this.time*71)*view.impact*.065;this.camera.position.y+=Math.cos(this.time*59)*view.impact*.045;}
    this.underwater=playing&&this.camera.position.y<this.water.mesh.position.y-.04;
    // Water skips its reflection callback from below; keep the shader's eye
    // current so submersion cannot display the previous above-water sky image.
    this.water.mesh.material.uniforms.eye.value.copy(this.camera.position);
    this.scene.fog=this.underwater?this.underwaterFog:this.landFog;this.sky.visible=!this.underwater;
    this.scene.background.set(this.underwater?0x35281b:0xbdc9bd);this.scene.environmentIntensity=this.underwater?.045:.23;
    this.renderer.toneMappingExposure=this.underwater?.56:.9;
    this.clouds.update(this.time,this.camera);
    this.clouds.mesh.visible=!this.underwater;
    this.riverAtmosphere?.update(dt,this.time,this.camera);
    if(this.riverAtmosphere)this.riverAtmosphere.group.visible=!this.underwater;
    // First-person equipment should never appear in the reflected world.
    const before=this.water.mesh.onBeforeRender;
    this.water.mesh.onBeforeRender=(renderer,scene,camera,...args)=>this.renderWaterReflection(before,renderer,scene,camera,args);
    try{this.renderer.render(this.scene,this.camera);}
    finally{this.water.mesh.onBeforeRender=before;}
  }

  renderWaterReflection(before,renderer,scene,camera,args) {
    const hidden=[];
    const hide=object=>{if(object?.visible){hidden.push(object);object.visible=false;}};
    hide(this.hands);
    // A tiny distant angler in sediment-darkened water does not need another
    // complete character draw. The main view and close reflections retain every
    // animated part; large crocodiles and traffic stay reflected at all ranges.
    for(const [key,object] of this.entities){
      const limit=key.startsWith('player:')||key.startsWith('tourist:')?18:key.startsWith('fish:')||key.startsWith('pickup:')||key.startsWith('spear:')?12:Infinity;
      if(Number.isFinite(limit)&&object.position.distanceToSquared(camera.position)>limit*limit)hide(object);
    }
    for(const label of this.labels.values())hide(label);
    try{return before.call(this.water.mesh,renderer,scene,camera,...args);}
    finally{for(const object of hidden)object.visible=true;}
  }

  setQuality(quality='high') {
    this.quality=quality;const cap=quality==='low'?1:quality==='medium'?1.25:1.6;
    this.riverAtmosphere?.setQuality(quality);
    this.blenderVegetation?.setQuality(quality);
    this.clouds?.setQuality(quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,cap));this.sun.castShadow=quality!=='low';this.renderer.shadowMap.enabled=quality!=='low';this.resize();
  }
  resize() {
    const width=this.canvas.clientWidth||window.innerWidth,height=this.canvas.clientHeight||window.innerHeight;
    this.renderer.setSize(width,height,false);this.camera.aspect=width/Math.max(1,height);this.camera.updateProjectionMatrix();
  }
  dispose() {
    this.water.dispose();this.environment?.dispose();this.riverAtmosphere?.dispose();this.clouds?.dispose();
    const geometries=new Set(),materials=new Set();
    this.scene.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material){for(const m of Array.isArray(object.material)?object.material:[object.material])materials.add(m);}});
    for(const geometry of geometries)geometry.dispose();for(const material of materials){for(const texture of material.userData.ownedTextures||[])texture.dispose();material.dispose();}
    this.foliageTexture?.dispose();this.groundMap?.dispose();this.barkMap?.dispose();this.dropletTexture?.dispose();this.renderer.dispose();
  }
}
