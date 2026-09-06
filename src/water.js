import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { waterHeight } from '../shared/constants.js';

// GPU height/velocity ping-pong solver adapted from jeantimex/threejs-water.
// Original work (c) 2011 Evan Wallace; modified work (c) 2026 Yong Su.
// MIT licence and exact source/adaptation boundaries: THIRD-PARTY-NOTICES.md.
const fullscreenVertex = `varying vec2 coord;
void main() { coord = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const simulationFragment = `precision highp float;
uniform sampler2D tInput;
uniform vec2 delta;
uniform vec2 cellSize;
uniform vec2 dropCenter;
uniform float dropRadius;
uniform float dropStrength;
uniform float addingDrop;
varying vec2 coord;
void main() {
  vec4 info = texture2D(tInput, coord);
  if (addingDrop > 0.5) {
    vec2 physicalDiff = (coord - dropCenter) * vec2(36.0, 128.0);
    float drop = max(0.0, 1.0 - length(physicalDiff) / dropRadius);
    drop = 0.5 - cos(drop * 3.14159265359) * 0.5;
    info.r += drop * dropStrength;
  } else {
    vec2 dx = vec2(delta.x, 0.0), dz = vec2(0.0, delta.y);
    float ddx = texture2D(tInput, coord+dx).r + texture2D(tInput,coord-dx).r - 2.0*info.r;
    float ddz = texture2D(tInput, coord+dz).r + texture2D(tInput,coord-dz).r - 2.0*info.r;
    float stabilityScale = min(cellSize.x*cellSize.x, cellSize.y*cellSize.y);
    info.g += 0.43 * stabilityScale * (ddx/(cellSize.x*cellSize.x) + ddz/(cellSize.y*cellSize.y));
    info.g *= 0.982;
    info.r = clamp(info.r + info.g, -0.5, 0.5);
    // Absorb waves near the map edges instead of enclosing the river in a pool.
    float edge = smoothstep(0.0,0.035,min(min(coord.x,1.0-coord.x),min(coord.y,1.0-coord.y)));
    info.rg *= mix(0.72,1.0,edge);
  }
  gl_FragColor = info;
}`;

class RippleSimulation {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = renderer.extensions.has('EXT_color_buffer_float');
    this.steps = 0;
    this.queue = [];
    this.width = 256; this.height = 512;
    this.fallback = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.fallback.needsUpdate = true;
    if (!this.enabled) return;
    const options = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false };
    this.front = new THREE.WebGLRenderTarget(this.width, this.height, options);
    this.back = this.front.clone();
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({ vertexShader: fullscreenVertex, fragmentShader: simulationFragment,
      depthWrite: false, depthTest: false,
      uniforms: {
        tInput: { value: null }, delta: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        cellSize: { value: new THREE.Vector2(36 / this.width, 128 / this.height) },
        dropCenter: { value: new THREE.Vector2() }, dropRadius: { value: 1 }, dropStrength: { value: 0 }, addingDrop: { value: 0 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const target = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    for (const item of [this.front, this.back]) { renderer.setRenderTarget(item); renderer.clear(); }
    renderer.setRenderTarget(target); renderer.setClearColor(clear, alpha);
  }
  drop(x, z, radius = 0.8, strength = 0.1) {
    if (Math.abs(x) > 18 || Math.abs(z) > 63 || this.queue.length > 12) return;
    this.queue.push({ x, z, radius, strength });
  }
  pass() {
    this.material.uniforms.tInput.value = this.front.texture;
    this.renderer.setRenderTarget(this.back); this.renderer.render(this.scene, this.camera);
    [this.front, this.back] = [this.back, this.front];
  }
  update(dt) {
    if (!this.enabled) { this.queue.length = 0; return; }
    const target = this.renderer.getRenderTarget();
    const uniforms = this.material.uniforms;
    for (const drop of this.queue.splice(0, 4)) {
      uniforms.addingDrop.value = 1; uniforms.dropCenter.value.set(drop.x / 36 + 0.5, drop.z / 128 + 0.5);
      uniforms.dropRadius.value = drop.radius; uniforms.dropStrength.value = drop.strength; this.pass();
    }
    uniforms.addingDrop.value = 0;
    this.steps = Math.min(this.steps + dt, 0.1);
    while (this.steps >= 1 / 60) { this.steps -= 1 / 60; this.pass(); }
    this.renderer.setRenderTarget(target);
  }
  get texture() { return this.enabled ? this.front.texture : this.fallback; }
  dispose() { this.front?.dispose(); this.back?.dispose(); this.material?.dispose(); this.quad?.geometry.dispose(); this.fallback.dispose(); }
}

// A seamless procedural normal texture keeps the prototype entirely local.
function riverNormals() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const frequencies = [[5, 3, 0.42], [13, -7, 0.18], [23, 17, 0.085], [-37, 29, 0.045], [61, -47, 0.02]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let nx = 0, ny = 0;
    for (const [fx, fy, amp] of frequencies) {
      const a = Math.sin((x * fx + y * fy) / size * Math.PI * 2);
      nx += a * amp; ny += Math.cos((x * fy - y * fx) / size * Math.PI * 2) * amp;
    }
    const normal = new THREE.Vector3(nx * 0.48, ny * 0.48, 1).normalize(), i = (y * size + x) * 4;
    data[i] = (normal.x * 0.5 + 0.5) * 255; data[i + 1] = (normal.y * 0.5 + 0.5) * 255; data[i + 2] = (normal.z * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const result = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  result.wrapS = result.wrapT = THREE.RepeatWrapping; result.magFilter = THREE.LinearFilter; result.minFilter = THREE.LinearMipmapLinearFilter;
  result.generateMipmaps = true; result.needsUpdate = true; return result;
}

export class RiverWater {
  constructor(renderer, scene, sunDirection) {
    this.ripples = new RippleSimulation(renderer);
    this.normalTexture = riverNormals();
    this.mesh = new Water(new THREE.PlaneGeometry(36, 440, 96, 256), {
      textureWidth: 768, textureHeight: 768, waterNormals: this.normalTexture,
      sunDirection, sunColor: 0xffdfae, waterColor: 0x5a4026, distortionScale: 1.1,
      fog: true, clipBias: 0.003, side: THREE.DoubleSide,
    });
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = 0.34; this.mesh.receiveShadow = true;
    this.mesh.material.uniforms.size.value = 10;
    const material = this.mesh.material;
    // Reflections are surface light, never transparency into the riverbed.
    material.transparent = false; material.depthWrite = true;
    material.uniforms.rippleMap = { value: this.ripples.texture };
    material.uniforms.rippleTexel = { value: new THREE.Vector2(1 / 256, 1 / 512) };
    material.fragmentShader = material.fragmentShader
      .replace('uniform sampler2D normalSampler;', 'uniform sampler2D normalSampler;\n uniform sampler2D rippleMap;\n uniform vec2 rippleTexel;')
      .replace('vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );', `
        vec2 reflectionUV = mirrorCoord.xy / mirrorCoord.w + distortion;
        // A small roughness filter keeps distant clouds/trees from looking like
        // a perfect mirror. The current and solved wakes still distort them.
        vec2 blur = vec2(1.15 / 768.0) * (0.6 + 0.4 * smoothstep(2.0,45.0,distance));
        vec3 reflectionSample = texture2D(mirrorSampler,reflectionUV).rgb * 0.4;
        reflectionSample += texture2D(mirrorSampler,reflectionUV + vec2(blur.x,blur.y)).rgb * 0.15;
        reflectionSample += texture2D(mirrorSampler,reflectionUV + vec2(-blur.x,blur.y)).rgb * 0.15;
        reflectionSample += texture2D(mirrorSampler,reflectionUV + vec2(blur.x,-blur.y)).rgb * 0.15;
        reflectionSample += texture2D(mirrorSampler,reflectionUV - blur).rgb * 0.15;
      `)
      .replace('vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );', `
        vec2 rippleUV = worldPosition.xz / vec2(36.0,128.0) + 0.5;
        float inside = step(0.0,rippleUV.x)*step(rippleUV.x,1.0)*step(0.0,rippleUV.y)*step(rippleUV.y,1.0);
        float rx = (texture2D(rippleMap,rippleUV+vec2(rippleTexel.x,0.0)).r-texture2D(rippleMap,rippleUV-vec2(rippleTexel.x,0.0)).r) * 3.5;
        float rz = (texture2D(rippleMap,rippleUV+vec2(0.0,rippleTexel.y)).r-texture2D(rippleMap,rippleUV-vec2(0.0,rippleTexel.y)).r) * 2.0;
        vec3 surfaceNormal = normalize(noise.xzy*vec3(0.32,1.0,0.32)+vec3(-rx,0.0,-rz)*inside);
      `)
      .replace('vec3 outgoingLight = albedo;', `
        float stream = sin(worldPosition.x*9.0 + sin(worldPosition.z*0.6-time*2.0)*3.0);
        float foamEdge = exp(-pow((worldPosition.z-3.3)*1.1,2.0));
        float foam = foamEdge * smoothstep(0.18,0.86,stream*0.5+noise.r*0.5) * 0.28;
        // Suspended sediment absorbs light. This is an opaque depth-writing
        // surface: submerged animals are genuinely occluded, never alpha-faded.
        float grazing = pow(1.0-clamp(theta,0.0,1.0),5.0);
        float sediment = 0.94 + noise.g*0.095 + sin(worldPosition.x*.14+worldPosition.z*.09)*0.04;
        vec3 muddyDiffuse = vec3(0.158,0.105,0.057)*sediment*(0.82+max(dot(surfaceNormal,sunDirection),0.0)*0.32);
        // Sediment colours the diffuse body, not the reflected sky. Looking
        // down stays brown; looking along the river reveals clouds and banks.
        float aboveSurface = step(worldPosition.y-0.02,eye.y);
        vec3 skyReflection = reflectionSample * vec3(0.95,0.97,0.94);
        vec3 riverLight = mix(muddyDiffuse,skyReflection,(0.028+grazing*0.76)*aboveSurface);
        riverLight += min(specularLight,vec3(0.75))*0.13*aboveSurface;
        riverLight *= mix(0.78,1.0,getShadowMask());
        vec3 outgoingLight = mix(riverLight,vec3(0.28,0.225,0.14),foam);
      `);
    // Slight surface displacement complements the solved ripple normals. World
    // mapping remains continuous when the tide translates the water plane.
    material.vertexShader = material.vertexShader
      .replace('void main() {', `void main() {
        vec3 riverPosition = position;
        riverPosition.z += sin(position.x*0.73+time*1.3)*sin(position.y*0.48-time*1.8)*0.012;
      `)
      .replaceAll('vec4( position, 1.0 )', 'vec4( riverPosition, 1.0 )');
    scene.add(this.mesh);
    this.lastWake = 0;
  }
  update(dt, time, tide = 0, snapshot) {
    this.mesh.material.uniforms.time.value = time * 0.55;
    // Tide is normalised 0..1 in the network simulation.
    this.mesh.position.y = waterHeight(Math.max(0, Math.min(1, tide || 0)));
    this.lastWake += dt;
    if (this.lastWake > 0.18) {
      this.lastWake = 0;
      for (const c of (snapshot?.crocs || []).slice(0, 8)) {
        // An occasional narrow wake is the only warning from cruising animals.
        const emerging=['lunge','grab','drag','submerge'].includes(c.state);
        if(emerging || Math.sin(time*.6+c.z*.23)>.58) this.ripples.drop(c.x,c.z,emerging?1.1:.5,emerging?.085:.007);
      }
      for (const f of (snapshot?.fish || []).filter(f => ['hooked', 'casting', 'thrown', 'chum'].includes(f.state)).slice(0, 4)) this.ripples.drop(f.x, f.z, 0.65, 0.095);
      if (!snapshot) this.ripples.drop(Math.sin(time * 0.2) * 12, Math.cos(time * 0.16) * 22, 1, 0.08);
    }
    this.ripples.update(dt);
    this.mesh.material.uniforms.rippleMap.value = this.ripples.texture;
  }
  splash(x, z, strength = 0.18, radius = 1.1) { this.ripples.drop(x, z, radius, strength); }
  dispose() { this.ripples.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.normalTexture.dispose(); }
}
