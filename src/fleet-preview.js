import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeVehicle, optimiseModel, advanceVehicleWheels } from './models.js';
import { TRAFFIC_VEHICLES } from '../shared/vehicles.js';

const canvas = document.querySelector('#canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x95a7a0); scene.fog = new THREE.Fog(0x95a7a0, 26, 70);
const camera = new THREE.PerspectiveCamera(40, 1, .1, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .48; controls.minDistance = 4; controls.maxDistance = 25;
scene.add(new THREE.HemisphereLight(0xc4d9e0, 0x5b5542, 2.2));
const sun = new THREE.DirectionalLight(0xffecc9, 3); sun.position.set(-6, 12, -8); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); sun.shadow.bias = -.0006; scene.add(sun);
const fill = new THREE.DirectionalLight(0xc3dce0, 1.4); fill.position.set(6, 5, 5); scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({color: 0x7a7961, roughness: .93}));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const turntable = new THREE.Group(); scene.add(turntable);
const models = new Map(); let current, selected, previousTime;
const list = document.querySelector('#fleet-list');
for (const spec of TRAFFIC_VEHICLES) {
  const button = document.createElement('button'); button.type = 'button'; button.dataset.variant = spec.id;
  const number = document.createElement('span'); number.textContent = spec.rank ? String(spec.rank).padStart(2, '0') : 'BUS';
  button.append(number, document.createTextNode(spec.name)); button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => select(spec)); list.append(button);
}
function select(spec) {
  if (current) current.visible = false;
  current = models.get(spec.id);
  if (!current) { current = optimiseModel(makeVehicle(undefined, spec.id)); models.set(spec.id, current); turntable.add(current); }
  current.visible = true; selected = spec;
  current.position.y = spec.rideHeight; current.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(current), size = bounds.getSize(new THREE.Vector3());
  current.position.y -= bounds.min.y;
  const distance = Math.max(size.z, size.x, size.y) * 1.8;
  turntable.rotation.y = -.4; controls.target.set(0, size.y * .43, 0); camera.position.set(distance * .6, size.y * 1.1, -distance * .82);
  controls.update();
  document.querySelector('#vehicle-name').textContent = spec.name;
  document.querySelector('#category').textContent = spec.kind === 'bus' ? 'THE TOUR GROUP HAS ARRIVED' : `${spec.kind === 'ute' ? 'UTE' : '4WD WAGON'} · FLEET ${spec.rank} / 20`;
  document.querySelector('#sales').textContent = spec.sales2025 ? `${spec.sales2025.toLocaleString('en-AU')} Australian sales in 2025 · model-family total` : 'Coaster-inspired tourist bus · bonus vehicle';
  for (const button of list.children) button.setAttribute('aria-pressed', String(button.dataset.variant === spec.id));
  history.replaceState(null, '', `#${spec.id}`);
}
controls.addEventListener('start', () => { document.querySelector('#spin').checked = false; });
function resize() { const width = canvas.clientWidth, height = canvas.clientHeight; renderer.setSize(width, height, false); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(canvas);
select(TRAFFIC_VEHICLES.find(spec => spec.id === location.hash.slice(1)) || TRAFFIC_VEHICLES[0]); resize();
window.addEventListener('hashchange', () => {
  const spec = TRAFFIC_VEHICLES.find(spec => spec.id === location.hash.slice(1));
  if (spec && spec.id !== selected.id) select(spec);
});
renderer.setAnimationLoop(time => {
  const dt = Math.min(.05, previousTime === undefined ? 0 : (time - previousTime) / 1000); previousTime = time;
  if (!document.hidden) { if (document.querySelector('#spin').checked) turntable.rotation.y += dt * .15;
    if (document.querySelector('#wheels').checked) advanceVehicleWheels(current, dt * 1.7);
    controls.update(); renderer.render(scene, camera); }
});
Object.defineProperty(window, '__FLEET__', { get: () => ({ id: selected.id, count: TRAFFIC_VEHICLES.length, draws: renderer.info.render.calls, wheels: current.userData.wheels?.map(wheel => wheel.rotation.x) }) });
