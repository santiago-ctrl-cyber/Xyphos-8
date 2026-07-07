// XYPHOS-7 — main game: rendering, sky, input (kb/mouse/gamepad), laser combat, HUD, survival.
import * as THREE from 'three';
import { World, raycast, CH, BIOME_NAMES, STATION, STATIONS } from './world.js';
import { BLOCKS, HOTBAR, ATMO_ID, ACID_ID } from './blocks.js';
import { Player } from './player.js';
import { Net, SKINS } from './net.js';
import { Creatures } from './creatures.js';
import { Sound } from './audio.js';
import * as moderation from './moderation.js';

const $ = (id) => document.getElementById(id);
const sound = new Sound();
document.addEventListener('pointerdown', () => sound.init());
document.addEventListener('keydown', () => sound.init());
moderation.showRulesGate(); // first-launch community rules (App Store guideline 1.2)
const DAY_LENGTH = 600;
const LASER_RANGE = 45, LASER_DMG = 34, LASER_COOLDOWN = 0.28;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; // filmic color response — richer, less flat
renderer.toneMappingExposure = 1.28;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0a0618, 30, 130);
const camera = new THREE.PerspectiveCamera(90, innerWidth / innerHeight, 0.1, 2500);
camera.rotation.order = 'YXZ';
scene.add(camera); // so the gun viewmodel (child of camera) renders

const ambient = new THREE.AmbientLight(0xcbb8ff, 0.45);
const sun = new THREE.DirectionalLight(0xf5dcff, 0.9);
sun.position.set(40, 100, 30);
const hemi = new THREE.HemisphereLight(0x8a6ae8, 0x140a26, 0.55); // violet sky / dark ground bounce
scene.add(ambient, sun, hemi);

// ---------- alien sky ----------
const skyGroup = new THREE.Group();
scene.add(skyGroup);
{
  const giant = new THREE.Mesh(
    new THREE.SphereGeometry(110, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0x9a5fd0, fog: false }));
  giant.position.set(0.45, 0.32, -0.55).normalize().multiplyScalar(900);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(140, 210, 48),
    new THREE.MeshBasicMaterial({ color: 0xc9a0f0, fog: false, transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  ring.position.copy(giant.position);
  ring.rotation.set(1.2, 0.4, 0);
  skyGroup.add(giant, ring);
}
const moonPivot = new THREE.Group();
skyGroup.add(moonPivot);
{
  const m1 = new THREE.Mesh(new THREE.SphereGeometry(26, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xd8cfee, fog: false }));
  m1.position.set(-600, 350, 380);
  const m2 = new THREE.Mesh(new THREE.SphereGeometry(15, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xa8e8d8, fog: false }));
  m2.position.set(520, 280, 600);
  moonPivot.add(m1, m2);
}
function makeStars(count, size, color) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(1200);
    if (v.y < -50) v.y = -v.y;
    pos.set([v.x, v.y, v.z], i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({
    color, size, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
  skyGroup.add(p);
  return p;
}
// the classic "comet-era" starfield look: clean procedural stars over the nebula sprites
const stars = makeStars(1600, 2.4, 0xffffff);
const starsBig = makeStars(200, 3.8, 0xcfe8ff); // a few brilliant blue-white giants

// stardust: a soft milky-way band of fine glitter across the sky
let skyDust;
{
  const g = new THREE.BufferGeometry();
  const n = 1400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y *= 0.22; // squash toward a band
    v.normalize().multiplyScalar(1150);
    const a = 0.6; // tilt the band
    const y2 = v.y * Math.cos(a) - v.z * Math.sin(a);
    const z2 = v.y * Math.sin(a) + v.z * Math.cos(a);
    v.y = Math.abs(y2) < 40 ? y2 + 300 : y2; // keep most of it above the horizon
    v.z = z2;
    pos.set([v.x, v.y, v.z], i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  skyDust = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xd8ccff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
  skyGroup.add(skyDust);
}

// tumbling asteroids drifting across the night sky
const asteroids = [];
{
  const rockMat = new THREE.MeshBasicMaterial({ color: 0x8a82a2, transparent: true, opacity: 0, fog: false });
  for (let i = 0; i < 7; i++) {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(5 + Math.random() * 9, 0), rockMat);
    skyGroup.add(rock);
    asteroids.push({
      rock,
      a: Math.random() * Math.PI * 2,
      el: 0.15 + Math.random() * 0.4,
      r: 550 + Math.random() * 300,
      speed: (0.006 + Math.random() * 0.014) * (i % 2 ? 1 : -1),
      rx: Math.random() * 2, ry: Math.random() * 2,
    });
  }
  asteroids.mat = rockMat;
}
// nebulae — soft glowing clouds for deep-space feel
const nebulae = [];
function nebulaTexture(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
{
  const specs = [
    [138, 74, 232, [-700, 500, -600], 950],
    [35, 232, 208, [800, 380, -300], 700],
    [232, 58, 157, [200, 620, 800], 820],
    [90, 120, 255, [-500, 300, 700], 600],
  ];
  for (const [r, g, b, p, s] of specs) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(r, g, b), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.position.set(...p);
    sp.scale.setScalar(s);
    skyGroup.add(sp);
    nebulae.push(sp);
  }
}
const SKY_DAY = new THREE.Color(0x6d52c0); // brighter, airier day sky
const SKY_NIGHT = new THREE.Color(0x05030f);
const skyColor = new THREE.Color();

// fluffy drifting clouds (voxel-style)
const clouds = [];
const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
for (let i = 0; i < 12; i++) {
  const g = new THREE.Group();
  const n = 3 + (Math.random() * 3 | 0);
  for (let j = 0; j < n; j++) {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(10 + Math.random() * 20, 2.5, 8 + Math.random() * 16), cloudMat);
    b.position.set((Math.random() - 0.5) * 26, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 20);
    g.add(b);
  }
  g.position.set((Math.random() - 0.5) * 560, 88 + Math.random() * 16, (Math.random() - 0.5) * 560);
  scene.add(g);
  clouds.push({ g, speed: 1.2 + Math.random() * 1.8 });
}

// shooting comets
const meteors = [];
function spawnMeteor() {
  const start = new THREE.Vector3(
    (Math.random() - 0.5) * 2, 0.55 + Math.random() * 0.4, (Math.random() - 0.5) * 2)
    .normalize().multiplyScalar(950);
  const vel = new THREE.Vector3(Math.random() - 0.5, -0.3 - Math.random() * 0.3, Math.random() - 0.5)
    .normalize().multiplyScalar(380 + Math.random() * 200);
  const len = 60 + Math.random() * 50;
  const geo = new THREE.CylinderGeometry(0.7, 3.2, len, 5, 1); // bright head, tapering tail
  geo.translate(0, len / 2, 0);
  geo.rotateX(Math.PI / 2); // tail extends along +Z
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xcfeaff, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  mesh.position.copy(start);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, 1), vel.clone().normalize().negate()); // tail behind the head
  skyGroup.add(mesh);
  meteors.push({ mesh, vel, life: 2.4 });
}

// drifting spore-dust for atmosphere
let dust;
{
  const g = new THREE.BufferGeometry();
  const n = 260, pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = (Math.random() - 0.5) * 36;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xb8a0f0, size: 0.07, transparent: true, opacity: 0.45, depthWrite: false }));
  scene.add(dust);
}

// block highlight outline
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x7ff5e8 }));
highlight.visible = false;
scene.add(highlight);

// ---------- laser gun viewmodel ----------
const gun = new THREE.Group();
{
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a2444 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.42), bodyMat);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.12), bodyMat);
  grip.position.set(0, -0.14, 0.12);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), bodyMat);
  barrel.position.set(0, 0.03, -0.32);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x30f0ff }));
  tip.position.set(0, 0.03, -0.47);
  tip.name = 'tip';
  // right glove gripping the gun
  const gloveMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f7 }); // astronaut white gloves
  const sleeveMat = new THREE.MeshLambertMaterial({ color: 0xdfe4f0 });
  const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.15), gloveMat);
  rPalm.position.set(0, -0.13, 0.12);
  const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.34), sleeveMat);
  rArm.position.set(0.06, -0.2, 0.32);
  rArm.rotation.x = 0.5;
  gun.add(body, grip, barrel, tip, rPalm, rArm);
  gun.position.set(0.34, -0.3, -0.6);
  camera.add(gun);
}
// left hand (free hand — places blocks)
const leftHand = new THREE.Group();
{
  const gloveMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f7 }); // astronaut white gloves
  const sleeveMat = new THREE.MeshLambertMaterial({ color: 0xdfe4f0 });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.18), gloveMat);
  for (let i = 0; i < 3; i++) {
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.09), gloveMat);
    finger.position.set(-0.045 + i * 0.045, 0.02, -0.12);
    leftHand.add(finger);
  }
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.36), sleeveMat);
  arm.position.set(-0.07, -0.08, 0.24);
  arm.rotation.x = 0.5;
  leftHand.add(palm, arm);
  leftHand.position.set(-0.36, -0.34, -0.55);
  leftHand.rotation.set(0.2, 0.35, 0);
  camera.add(leftHand);
}
// current local 12-hour time — now lives on the radar panel (top-left), wrist watch retired
let timeStr12 = '';
function updateTimeStr() {
  const d = new Date();
  const h12 = d.getHours() % 12 || 12;
  timeStr12 = `${h12}:${('0' + d.getMinutes()).slice(-2)} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}
updateTimeStr();
setInterval(updateTimeStr, 1000);
let bobPhase = 0, placeAnim = 0;
// block held in hand while in BUILD mode
const heldBlockMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const heldBlock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), heldBlockMat);
heldBlock.position.set(0.34, -0.28, -0.55);
heldBlock.visible = false;
camera.add(heldBlock);

// rocket launcher viewmodel
const launcher = new THREE.Group();
{
  const mat = new THREE.MeshLambertMaterial({ color: 0x3a3350 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.85, 10), mat);
  tube.rotation.x = Math.PI / 2;
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 10),
    new THREE.MeshBasicMaterial({ color: 0xff5a4a }));
  mouth.rotation.x = Math.PI / 2;
  mouth.position.z = -0.46;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.17, 0.12), mat);
  grip.position.y = -0.17;
  launcher.add(tube, mouth, grip);
  launcher.position.set(0.36, -0.32, -0.62);
  launcher.visible = false;
  camera.add(launcher);
}

// pulse repeater (auto machine laser) viewmodel
const mgGun = new THREE.Group();
{
  const mat = new THREE.MeshLambertMaterial({ color: 0x2a3444 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.5), mat);
  const barrelA = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.42), mat);
  barrelA.position.set(-0.035, 0.05, -0.4);
  const barrelB = barrelA.clone(); barrelB.position.x = 0.035;
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.14), mat);
  mag.position.set(0, -0.15, 0.05);
  const cell = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xa0ff40 }));
  cell.position.set(0, 0.11, 0.1);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xa0ff40 }));
  tip.position.set(0, 0.05, -0.62);
  tip.name = 'tip';
  mgGun.add(body, barrelA, barrelB, mag, cell, tip);
  mgGun.position.set(0.34, -0.3, -0.6);
  mgGun.visible = false;
  camera.add(mgGun);
}

// Haven Station beacon: a light column visible from anywhere on the planet
const beacons = [];
for (const S of STATIONS) {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.5, 420, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x7ff5e8, transparent: true, opacity: 0.2,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  beam.position.set(S.x + 0.5, S.deckY + 210, S.z + 0.5);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
  light.position.set(S.x + 0.5, S.deckY + 24.5, S.z + 0.5); // atop the antenna
  scene.add(beam, light);
  beacons.push({ beam, light });
}

// drivable hover speeders
const speeders = [];
let driving = null;
function makeSpeeder(x, y, z) {
  // sleek modern flying space car
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xeef1f7 });   // gloss white
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x2a2f4a });   // dark trim
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 4.4), bodyMat);
  hull.position.y = 0.78;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 3.9), trimMat);
  skirt.position.y = 0.45;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.5, 4), bodyMat);
  nose.rotation.x = -Math.PI / 2;
  nose.rotation.z = Math.PI / 4;
  nose.position.set(0, 0.72, -2.85);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.5 }));
  canopy.scale.set(0.9, 0.6, 1.6);
  canopy.position.set(0, 1.28, -0.3);
  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.75, 1.2), trimMat);
  finL.position.set(-1.05, 1.05, 1.85);
  finL.rotation.z = 0.28;
  const finR = finL.clone(); finR.position.x = 1.05; finR.rotation.z = -0.28;
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x40f4ff });
  for (const tx of [-0.7, -0.25, 0.25, 0.7]) {
    const thr = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), glowMat);
    thr.position.set(tx, 0.72, 2.28);
    g.add(thr);
  }
  const underglow = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.09, 6, 22),
    new THREE.MeshBasicMaterial({ color: 0x7f5af0 }));
  underglow.rotation.x = Math.PI / 2;
  underglow.position.y = 0.32;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.1, 1.2),
    new THREE.MeshBasicMaterial({ color: 0x40f4ff }));
  stripe.position.set(0, 0.79, 1.2);
  g.add(hull, skirt, nose, canopy, finL, finR, underglow, stripe);
  g.position.set(x, y, z);
  scene.add(g);
  const phys = new Player(new THREE.Vector3(x, y, z));
  phys.W = 1.15; phys.H = 1.6;
  speeders.push({ g, phys, driverId: null });
}
// larger shuttle — fits the whole party; whoever boards first drives
function makeShuttle(x, y, z) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xbfc7d6 });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x3a2f5a });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 6.4), bodyMat);
  hull.position.y = 1.1;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 3.4),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.45 }));
  cabin.position.set(0, 1.95, -0.4);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 1.2), trimMat);
  nose.position.set(0, 0.95, -3.6);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.35, 5.6), trimMat);
  skirt.position.y = 0.5;
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7f5af0 });
  for (const tx of [-1.2, 1.2]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.0, 8), trimMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(tx, 1.0, 3.0);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), glowMat);
    gl.position.set(tx, 1.0, 3.55);
    g.add(eng, gl);
  }
  g.add(hull, cabin, nose, skirt);
  g.position.set(x, y, z);
  scene.add(g);
  const phys = new Player(new THREE.Vector3(x, y, z));
  phys.W = 1.7; phys.H = 2.2;
  speeders.push({ g, phys, shuttle: true, driverId: null });
}

// jetpack exhaust puffs
const puffs = [];
const puffGeo = new THREE.SphereGeometry(1, 6, 5);
function spawnPuff(p) {
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({
    color: 0xcfd8ff, transparent: true, opacity: 0.5, depthWrite: false }));
  m.position.set(p.x + (Math.random() - 0.5) * 0.5, p.y + 0.1, p.z + (Math.random() - 0.5) * 0.5);
  m.scale.setScalar(0.25);
  scene.add(m);
  puffs.push({ m, life: 1.0 });
}

// ambient UFOs cruising high above
const ufos = [];
for (let i = 0; i < 3; i++) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 0.7, 14),
    new THREE.MeshLambertMaterial({ color: 0x8a90b8 }));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.8 }));
  dome.scale.y = 0.6; dome.position.y = 0.55;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.18, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0x30f0ff }));
  ring.rotation.x = Math.PI / 2; ring.position.y = -0.25;
  g.add(body, dome, ring);
  // blinking underside lights + soft abduction beam
  const blinkers = [];
  for (let k = 0; k < 5; k++) {
    const ang = (k / 5) * Math.PI * 2;
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5),
      new THREE.MeshBasicMaterial({ color: k % 2 ? 0xffd34a : 0xff5a8d }));
    bl.position.set(Math.cos(ang) * 1.9, -0.42, Math.sin(ang) * 1.9);
    g.add(bl);
    blinkers.push(bl);
  }
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 10, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.07,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = -5.3;
  g.add(beam);
  scene.add(g);
  ufos.push({ g, blinkers, a: Math.random() * Math.PI * 2, r: 45 + i * 22, speed: (0.05 + Math.random() * 0.07) * (i % 2 ? 1 : -1), y: 68 + i * 5, ph: Math.random() * 9 });
}
const beams = []; // {mesh, life, max}
function spawnBeam(from, to, color = 0x40f4ff) {
  const len = Math.max(0.1, from.distanceTo(to));
  const geo = new THREE.CylinderGeometry(0.025, 0.025, len, 5, 1);
  geo.translate(0, len / 2, 0);
  geo.rotateX(Math.PI / 2); // beam extends along +Z
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from);
  mesh.lookAt(to);
  scene.add(mesh);
  beams.push({ mesh, life: 0.11, max: 0.11 });
}

// ---------- state ----------
const net = new Net(scene);
let world = null, player = null, creatures = null;
let health = 100, o2 = 100, dead = false, joined = false;
let worldTime = 0, hotbarSel = 0, chatOpen = false, debugOn = false;
let posTimer = 0, vposTimer = 0, fps = 0, frames = 0, fpsTimer = 0;
let netId = 0, skinIdx = 0;
let thirdPerson = false;
let gunship = null;
let missionBeacon = null;
let growlT = 3;
let karma = false, myTeamKills = 0, lastAttacker = 0, lastAttackerT = -99;
let laserCool = 0, mineCool = 0, placeCool = 0, gunRecoil = 0;
let kills = 0, cores = 0, killStreak = 0, strikeReady = false;
// ammo: infinite reserves, finite magazines — reload takes 3 seconds
const MAGS = { laser: 15, mg: 30, rocket: 1 };
const ammo = { laser: 15, mg: 30, rocket: 1 };
let reloading = null; // {w, t}
let reloadVoiceT = -99;
const elevators = []; // one per station
let stationVoiceT = 0;
const strikeShots = []; // scheduled orbital strike bolts {t, x, z, enemy}
let mode = 'gun';               // 'gun' | 'build'
let sens = 1;                   // mouse sensitivity (pause menu)
let jetpack = false, lastSpaceTap = 0, puffTimer = 0, padThrust = false;
let o2Warned = false, wasLiquid = false;
let padPaused = false, padPausePrev = false;
function pollPadPause() { // Start/Options button — checked every frame, even while frozen
  if (padIndex === null || !navigator.getGamepads) return;
  const gp = navigator.getGamepads()[padIndex];
  if (!gp) return;
  const p = !!(gp.buttons[9] && gp.buttons[9].pressed);
  if (p && !padPausePrev) {
    padPaused = !padPaused;
    showAlert(padPaused ? 'GAME PAUSED — START TO RESUME' : 'RESUMED');
  }
  padPausePrev = p;
}
let keys = {};
let spawnPos = new THREE.Vector3(8.5, 40, 8.5);
const clock = new THREE.Clock();

// ---------- HUD: unified hotbar (weapons + blocks, all interchangeable) ----------
const ITEMS = [
  { t: 'weapon', w: 'laser', name: 'LASER PISTOL', glyph: '⌁', color: '#40f4ff' },
  { t: 'weapon', w: 'mg', name: 'PULSE REPEATER (AUTO)', glyph: '≡', color: '#a0ff40' },
  { t: 'weapon', w: 'rocket', name: 'ROCKET LAUNCHER', glyph: '▲', color: '#ff5a4a' },
  { t: 'block', id: 1 }, { t: 'block', id: 2 }, { t: 'block', id: 3 },
  { t: 'block', id: 4 }, { t: 'block', id: 11 }, { t: 'block', id: 13 },
  { t: 'block', id: 15 }, { t: 'block', id: 16 },
];
const cur = () => ITEMS[hotbarSel];

function buildHotbar() {
  const bar = $('hotbar');
  bar.innerHTML = '';
  ITEMS.forEach((it, i) => {
    const slot = document.createElement('div');
    slot.className = 'slot' + (i === hotbarSel ? ' sel' : '');
    let inner;
    if (it.t === 'weapon') {
      inner = `<div class="wglyph" style="color:${it.color}; text-shadow: 0 0 12px ${it.color};">${it.glyph}</div>`;
    } else {
      const [r, g, b] = BLOCKS[it.id].color;
      inner = `<div class="swatch" style="background: rgb(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0});` +
        `${BLOCKS[it.id].glow ? `box-shadow: 0 0 10px rgb(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0});` : ''}"></div>`;
    }
    slot.innerHTML = `<span class="num">${i < 9 ? i + 1 : (i === 9 ? 0 : '·')}</span>` + inner;
    slot.onclick = () => selectSlot(i);
    bar.appendChild(slot);
  });
  const it = cur();
  $('slotname').textContent = it.t === 'weapon' ? it.name : BLOCKS[it.id].name.toUpperCase();
}
function selectSlot(i) {
  hotbarSel = ((i % ITEMS.length) + ITEMS.length) % ITEMS.length;
  const it = cur();
  if (it.t === 'block') {
    const [r, g, b] = BLOCKS[it.id].color;
    heldBlockMat.color.setRGB(r, g, b);
  }
  const fp = !driving && !thirdPerson;
  gun.visible = fp && it.t === 'weapon' && it.w === 'laser';
  mgGun.visible = fp && it.t === 'weapon' && it.w === 'mg';
  launcher.visible = fp && it.t === 'weapon' && it.w === 'rocket';
  heldBlock.visible = fp && it.t === 'block';
  $('mode').textContent = it.t === 'weapon'
    ? `[ ${it.name} ]  ←/→ or 1-9 to switch`
    : `[ BUILDING: ${BLOCKS[it.id].name.toUpperCase()} ]  click places · right-click mines`;
  buildHotbar();
}
function cycleWeapon() {
  let i = (hotbarSel + 1) % ITEMS.length;
  while (ITEMS[i].t !== 'weapon') i = (i + 1) % ITEMS.length;
  selectSlot(i);
}
function addChatMsg(from, msg, id) {
  const log = $('chatlog');
  const div = document.createElement('div');
  div.append(Object.assign(document.createElement('span'), { textContent: `${from}: ${msg}` }));
  if (id != null && from !== '«system»') { // real player -> allow report/block
    const b = Object.assign(document.createElement('button'), { textContent: ' ⚑' });
    b.title = 'Report & block this player';
    b.style.cssText = 'background:none;border:none;color:#ff5a7a;cursor:pointer;font-size:13px';
    b.onclick = () => {
      if (confirm(`Report and block ${from}? You won't see their chat or hear their voice.`)) {
        moderation.reportUser(net, id, from, msg);
        moderation.blockUser(id, from);
        div.remove();
      }
    };
    div.appendChild(b);
  }
  log.appendChild(div);
  while (log.children.length > 8) log.removeChild(log.firstChild);
  setTimeout(() => { if (div.parentNode) div.remove(); }, 14000);
}
function showAlert(text) {
  const el = $('alert');
  el.textContent = text;
  el.style.opacity = 1;
  setTimeout(() => { el.style.opacity = 0; }, 2600);
}
function flash(color, opacity) {
  const f = $('damageflash');
  f.style.background = color;
  f.style.opacity = opacity;
  setTimeout(() => { f.style.opacity = 0; }, 130);
}

// ---------- chat ----------
const chatInput = $('chatinput');
function openChat() {
  chatOpen = true;
  keys = {};
  chatInput.style.display = 'block';
  // NOTE: pointer lock stays engaged while chatting, so sending a message
  // returns you straight to the game instead of the pause menu
  setTimeout(() => chatInput.focus(), 0);
}
function closeChat() {
  chatOpen = false;
  chatInput.value = '';
  chatInput.style.display = 'none';
  chatInput.blur();
}
chatInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    if (chatInput.value.trim()) net.sendChat(moderation.filterText(chatInput.value.trim()));
    closeChat();
  } else if (e.key === 'Escape') closeChat();
});

// ---------- keyboard / mouse ----------
document.addEventListener('keydown', (e) => {
  if (chatOpen) return;
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && world) { // double-tap space toggles jetpack
      const now = performance.now();
      if (now - lastSpaceTap < 320) {
        jetpack = !jetpack;
        showAlert(jetpack ? 'JETPACK ONLINE — HOLD SPACE TO FLY' : 'JETPACK OFFLINE');
      }
      lastSpaceTap = now;
    }
  }
  if (e.code === 'F3') { e.preventDefault(); debugOn = !debugOn; $('debug').style.display = debugOn ? 'block' : 'none'; }
  if ((e.code === 'KeyT' || e.code === 'Enter') && world) { e.preventDefault(); openChat(); }
  if (e.code === 'KeyQ' && world) cycleWeapon();
  if (e.code === 'KeyF' && world && !dead) fireLaser();
  if (e.code === 'KeyE' && world && !dead) placeBlock();
  if (e.code === 'KeyR' && world && !dead) toggleDrive();
  if (e.code === 'KeyM' && world) toggleMic();
  if (e.code === 'KeyX' && world && !dead) {
    const it = cur();
    if (it.t === 'weapon') startReload(it.w);
  }
  if (e.code === 'KeyC' && world) {
    thirdPerson = !thirdPerson;
    leftHand.visible = !thirdPerson;
    selectSlot(hotbarSel); // refresh viewmodel visibility
    showAlert(thirdPerson ? 'THIRD PERSON VIEW (C to switch back)' : 'FIRST PERSON VIEW');
  }
  if (e.code === 'ArrowLeft') { e.preventDefault(); selectSlot(hotbarSel - 1); }
  if (e.code === 'ArrowRight') { e.preventDefault(); selectSlot(hotbarSel + 1); }
  if (e.code === 'ArrowDown') { e.preventDefault(); fireStrike(); }
  if (e.code.startsWith('Digit')) {
    const n = +e.code.slice(5);
    if (n >= 1 && n <= 9) selectSlot(n - 1);
    else if (n === 0 && ITEMS.length >= 10) selectSlot(9);
  }
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { keys = {}; });
document.addEventListener('wheel', (e) => { if (world) selectSlot(hotbarSel + Math.sign(e.deltaY)); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

function tryLock() {
  touchPaused = false;
  padPaused = false;
  if (chatOpen || !world || isTouch) return;
  try {
    const r = renderer.domElement.requestPointerLock();
    if (r && r.catch) r.catch(() => {});
  } catch { /* retry on next click */ }
}
renderer.domElement.addEventListener('click', tryLock);
// pause menu wiring
$('resumebtn').addEventListener('click', tryLock);
$('sensitivity').addEventListener('input', (e) => { sens = +e.target.value; });
$('fov').addEventListener('input', (e) => {
  camera.fov = +e.target.value;
  camera.updateProjectionMatrix();
});
$('soundtoggle').addEventListener('change', (e) => {
  sound.enabled = e.target.checked;
  if (!sound.enabled) sound.jetOff();
});
$('musictoggle').addEventListener('change', (e) => { sound.musicEnabled = e.target.checked; });
$('mictoggle').addEventListener('change', (e) => { if (e.target.checked !== micOn) toggleMic(); });
$('micbtn').addEventListener('click', () => toggleMic());
$('micbtn').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); toggleMic(); }, { passive: false });
$('pausemenu').addEventListener('click', (e) => { if (e.target === $('pausemenu')) tryLock(); });
document.addEventListener('pointerlockchange', () => {
  $('pausehint').style.display = document.pointerLockElement ? 'none' : (world ? 'block' : 'none');
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement || !player) return;
  player.yaw -= e.movementX * 0.0024 * sens;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - e.movementY * 0.0024 * sens));
});
let mouse0 = false;
document.addEventListener('mousedown', (e) => {
  if (e.button === 0) mouse0 = true;
  if (document.pointerLockElement !== renderer.domElement || !world || dead) return;
  if (e.button === 0) primaryAction();
  else if (e.button === 2) fireLaser(); // right-click is always the mining/defense laser
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) mouse0 = false; });

// ---------- gamepad (bluetooth controller) ----------
let padIndex = null;
const padPrev = [];
addEventListener('gamepadconnected', (e) => {
  padIndex = e.gamepad.index;
  addChatMsg('«system»', `controller linked: ${e.gamepad.id.slice(0, 34)}`);
  showAlert('CONTROLLER LINKED');
});
addEventListener('gamepaddisconnected', (e) => {
  if (padIndex === e.gamepad.index) padIndex = null;
});
// some browsers only report a pad after a button press and never fire the
// 'gamepadconnected' event — so we also actively scan every frame.
function detectPad() {
  if (padIndex !== null || !navigator.getGamepads) return;
  for (const gp of navigator.getGamepads()) {
    if (!gp) continue;
    if (gp.buttons.some((b) => b && b.pressed) || gp.axes.some((a) => Math.abs(a) > 0.35)) {
      padIndex = gp.index;
      addChatMsg('«system»', `controller linked: ${gp.id.slice(0, 34)}`);
      showAlert('CONTROLLER LINKED');
      return;
    }
  }
}
function pollPad(dt, input) {
  if (padIndex === null) return;
  const gp = navigator.getGamepads()[padIndex];
  if (!gp) return;
  const dz = (v) => (Math.abs(v) < 0.16 ? 0 : v);
  // left stick: move, right stick: look
  input.mx += dz(gp.axes[0] || 0);
  input.mz -= dz(gp.axes[1] || 0);
  if (player) {
    player.yaw -= dz(gp.axes[2] || 0) * 2.6 * dt;
    player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - dz(gp.axes[3] || 0) * 1.9 * dt));
  }
  const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
  const edge = (i) => { const now = b(i), was = padPrev[i]; padPrev[i] = now; return now && !was; };
  if (b(0)) input.jump = 1;                              // A / Cross: jump
  if (b(1) || b(10)) input.sprint = 1;                   // B / stick click: sprint
  padThrust = b(5);                                      // RB: jetpack thrust (hold)
  if (edge(4)) selectSlot(hotbarSel + 1);                // LB: cycle item
  if (edge(14)) selectSlot(hotbarSel - 1);               // dpad left: previous item
  if (edge(15)) fireStrike();                            // dpad right: ORBITAL STRIKE (13 killstreak)
  if (edge(3) && world) cycleWeapon();                   // Y/Triangle: next weapon
  if (edge(2) && world && !dead) {                       // X/Square: manual reload
    const it = cur();
    if (it.t === 'weapon') startReload(it.w);
  }
  if (edge(12) && world && !dead) toggleDrive();         // dpad up: enter/exit vehicle
  if (b(7) && world && !dead) primaryAction();           // RT: use selected item
  if (b(6) && world && !dead) fireLaser();               // LT: mining/defense laser
  if (edge(8)) { debugOn = !debugOn; $('debug').style.display = debugOn ? 'block' : 'none'; } // Select
}

// ---------- third-person avatar (your own body, visible with C) ----------
const avatar = new THREE.Group();
const avatarMats = { suit: new THREE.MeshLambertMaterial({ color: SKINS[0].color }) };
{
  const suit = avatarMats.suit;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.34), suit);
  body.position.y = 0.9;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.24), suit);
  legL.position.set(-0.15, 0.25, 0);
  const legR = legL.clone(); legR.position.x = 0.15;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46),
    new THREE.MeshLambertMaterial({ color: 0xe8e4ff }));
  head.position.y = 1.56;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x23e8d0 }));
  visor.position.set(0, 1.58, -0.24);
  avatar.add(body, legL, legR, head, visor);
  avatar.visible = false;
  scene.add(avatar);
}

// ---------- air support planes (gunship + orbital strike squadron) ----------
function buildPlaneMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x8a90b8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 3.4), mat);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.2, 4), mat);
  nose.rotation.x = -Math.PI / 2; nose.rotation.z = Math.PI / 4; nose.position.z = -2.2;
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.0), mat);
  wingL.position.set(-1.6, 0, 0.4); wingL.rotation.z = 0.15;
  const wingR = wingL.clone(); wingR.position.x = 1.6; wingR.rotation.z = -0.15;
  const eng = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0x40f4ff }));
  eng.position.set(0, 0, 1.9);
  g.add(body, nose, wingL, wingR, eng);
  return g;
}
const strikePlanes = [];
function callGunship() {
  if (gunship) return;
  const g = buildPlaneMesh();
  scene.add(g);
  gunship = { g, t: 0, fireT: 0.5 };
  showAlert('KILLSTREAK 5 — GUNSHIP INBOUND');
  sound.rocket();
}

// ---------- radar minimap: red blips when hostiles are close ----------
const radarCtx = $('radar').getContext('2d');
function drawRadar() {
  const S = 150, C = S / 2, RANGE = 45, scale = (C - 8) / RANGE;
  const ctx = radarCtx;
  ctx.clearRect(0, 0, S, 178);
  // time panel under the dish
  ctx.fillStyle = 'rgba(10,5,28,0.55)';
  ctx.fillRect(20, 153, 110, 23);
  ctx.strokeStyle = 'rgba(127,245,232,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 153, 110, 23);
  ctx.fillStyle = '#7dfaff';
  ctx.font = 'bold 16px Courier New';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(timeStr12, 75, 165);
  ctx.beginPath(); ctx.arc(C, C, C - 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,5,28,0.45)'; ctx.fill();
  ctx.strokeStyle = 'rgba(127,245,232,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(C, C, (C - 2) * 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(127,245,232,0.12)'; ctx.stroke();
  // rotate world offsets into "up = where you're facing"
  const cy = Math.cos(player.yaw), sy = Math.sin(player.yaw);
  const dot = (wx, wz, r, color, blur) => {
    const dx = wx - player.pos.x, dz = wz - player.pos.z;
    if (dx * dx + dz * dz > RANGE * RANGE) return;
    const x = C + (dx * cy - dz * sy) * scale;
    const y = C - (-dx * sy - dz * cy) * scale;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    if (blur) { ctx.shadowColor = blur; ctx.shadowBlur = 9; }
    ctx.fill();
    ctx.shadowBlur = 0;
  };
  const pulse = 0.55 + 0.45 * Math.sin(clock.elapsedTime * 5);
  // every hostile shows: in-range as full blips, distant ones clamped to the rim
  for (const e of creatures.enemies) {
    let ex = e.group.position.x - player.pos.x, ez = e.group.position.z - player.pos.z;
    const ed = Math.hypot(ex, ez);
    if (ed > RANGE) {
      ex = ex / ed * RANGE * 0.97;
      ez = ez / ed * RANGE * 0.97;
      dot(player.pos.x + ex, player.pos.z + ez, 2.2, `rgba(255,40,70,${pulse * 0.7})`);
    } else {
      dot(e.group.position.x, e.group.position.z, 4, `rgba(255,40,70,${pulse})`, '#ff2040');
    }
  }
  for (const a of creatures.allies) dot(a.x, a.z, 2.5, 'rgba(64,244,255,0.85)');
  for (const f of creatures.friendlies) dot(f.x, f.z, 3, 'rgba(255,180,60,0.9)');
  if (creatures.mission) { // white blip clamped to the rim points the way
    let mx = creatures.mission.x - player.pos.x, mz = creatures.mission.z - player.pos.z;
    const md = Math.hypot(mx, mz);
    if (md > RANGE) { mx = mx / md * RANGE * 0.96; mz = mz / md * RANGE * 0.96; }
    dot(player.pos.x + mx, player.pos.z + mz, 4, `rgba(255,255,255,${pulse})`, '#ffffff');
  }
  for (const s of speeders) dot(s.phys.pos.x, s.phys.pos.z, 2.5, 'rgba(255,211,74,0.7)');
  // you, pointing up
  ctx.beginPath();
  ctx.moveTo(C, C - 6); ctx.lineTo(C - 4.5, C + 4.5); ctx.lineTo(C + 4.5, C + 4.5);
  ctx.closePath();
  ctx.fillStyle = '#7ff5e8';
  ctx.fill();
}

// ---------- companion voices + radio contact warnings (Higgsfield TTS) ----------
// voice lines: try the bundled local file first, fall back to the Higgsfield CDN
const VOICE_SRC = {
  hey: ['assets/voices/hey.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260703_213859_ac585f6c-d5a1-4451-92d2-db133d7acb9e.wav'],
  what: ['assets/voices/what.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260704_195552_38c50cb8-724f-4741-baa0-c37eeea58dc6.wav'],
  enemies: ['assets/voices/enemies.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260703_213909_d02425fe-eaad-47a7-8a51-c5b0f7fc5e18.wav'],
  reload: ['assets/voices/reload.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260704_195553_4af37cb9-6558-41ce-bf50-078da123f5a8.wav'],
  station: ['assets/voices/station.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260704_200043_32c999ec-5662-4e05-bd16-cddc47122a76.wav'],
  streak: ['assets/voices/streak.wav',
    'https://d8j0ntlcm91z4.cloudfront.net/user_3G0KCoxzKvOyRFRDuDSMbtygH2M/hf_20260705_002702_13c38349-1b77-434f-b57a-44b2b06ba4a5.wav'],
};
const voiceEls = {};
let voiceWarned = false;
function makeVoice(key) {
  const [local, cdn] = VOICE_SRC[key];
  const a = new Audio(local);
  a.onerror = () => {
    const b = new Audio(cdn);
    b.onerror = () => {
      voiceEls[key] = 'dead';
      if (!voiceWarned) {
        voiceWarned = true;
        addChatMsg('«system»', 'voice pack unavailable — ask Claude for the voice download command');
      }
    };
    b.load();
    voiceEls[key] = b;
  };
  a.load();
  voiceEls[key] = a;
  return a;
}
function preloadVoices() {
  for (const k of Object.keys(VOICE_SRC)) if (!voiceEls[k]) makeVoice(k);
}
function playVoice(key, vol = 0.9) {
  if (!sound.enabled || !VOICE_SRC[key]) {
    if (key === 'enemies') sound.alert();
    return;
  }
  const a = voiceEls[key] || makeVoice(key);
  if (a === 'dead') { if (key === 'enemies') sound.alert(); return; }
  a.volume = vol;
  try { a.currentTime = 0; a.play().catch(() => {}); } catch { /* not ready */ }
}
let chatterTimer = 24, lastRadio = -99, hadEnemies = false, lastCount = 99;

// ---------- multiplayer voice chat ----------
let micOn = false, micStream = null;
const voiceRx = new Map(); // senderId -> scheduled playback cursor
async function enableMic() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    showAlert('MIC PERMISSION DENIED — check browser settings');
    return false;
  }
  sound.init();
  const ctx = sound.ctx;
  const src = ctx.createMediaStreamSource(micStream);
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  const ratio = ctx.sampleRate / 16000;
  proc.onaudioprocess = (ev) => {
    if (!micOn) return;
    const inp = ev.inputBuffer.getChannelData(0);
    const out = new Int16Array(Math.floor(inp.length / ratio));
    for (let i = 0; i < out.length; i++) {
      const v = Math.max(-1, Math.min(1, inp[Math.floor(i * ratio)]));
      out[i] = v * 32767;
    }
    net.sendVoice(out);
  };
  const mute = ctx.createGain();
  mute.gain.value = 0; // process without hearing yourself
  src.connect(proc);
  proc.connect(mute);
  mute.connect(ctx.destination);
  return true;
}
async function toggleMic() {
  if (!micOn && !micStream) {
    const ok = await enableMic();
    if (!ok) return;
  }
  micOn = !micOn;
  $('micbtn').className = micOn ? 'on' : '';
  $('micstate').textContent = micOn ? 'LIVE' : 'OFF';
  $('mictoggle').checked = micOn;
  showAlert(micOn ? 'MIC LIVE — squad can hear you' : 'MIC MUTED');
}
function playIncomingVoice(ab) {
  if (!sound.ctx || !sound.enabled) return;
  const dv = new DataView(ab);
  const sender = dv.getUint16(0, true);
  if (moderation.isBlocked(sender)) return; // blocked -> don't play their voice
  const pcm = new Int16Array(ab, 2);
  if (!pcm.length) return;
  const buf = sound.ctx.createBuffer(1, pcm.length, 16000);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
  const src = sound.ctx.createBufferSource();
  src.buffer = buf;
  const g = sound.ctx.createGain();
  g.gain.value = 1.6;
  src.connect(g);
  g.connect(sound.ctx.destination);
  const t0 = Math.max(sound.ctx.currentTime + 0.06, voiceRx.get(sender) || 0);
  src.start(t0);
  voiceRx.set(sender, t0 + buf.duration);
}

// ---------- touch controls (iPhone / iPad / Capacitor app) ----------
const isTouch = 'ontouchstart' in window;
const touch = { mx: 0, mz: 0, jump: false, jet: false, fire: false, mine: false };
let touchPaused = false;
if (isTouch) {
  $('touch').style.display = 'block';
  let joyId = null, lookId = null, jx0 = 0, jy0 = 0, lx = 0, ly = 0;
  const joy = $('joy'), knob = $('joyknob');

  joy.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    joyId = t.identifier;
    const r = joy.getBoundingClientRect();
    jx0 = r.left + r.width / 2;
    jy0 = r.top + r.height / 2;
    e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (lookId === null && t.clientX > innerWidth * 0.45 &&
          !e.target.closest('.tbtn, #joy, .overlay, #chatinput, #hotbar')) {
        lookId = t.identifier; lx = t.clientX; ly = t.clientY;
      }
    }
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        let dx = (t.clientX - jx0) / 46, dy = (t.clientY - jy0) / 46;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        touch.mx = dx; touch.mz = -dy;
        knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
      } else if (t.identifier === lookId && player) {
        player.yaw -= (t.clientX - lx) * 0.005 * sens;
        player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - (t.clientY - ly) * 0.005 * sens));
        lx = t.clientX; ly = t.clientY;
      }
    }
    if (joyId !== null || lookId !== null) e.preventDefault();
  }, { passive: false });

  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        joyId = null; touch.mx = 0; touch.mz = 0;
        knob.style.transform = 'translate(0,0)';
      }
      if (t.identifier === lookId) lookId = null;
    }
  };
  document.addEventListener('touchend', endTouch);
  document.addEventListener('touchcancel', endTouch);

  const hold = (id, key) => {
    const el = $(id);
    el.addEventListener('touchstart', (e) => { touch[key] = true; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    el.addEventListener('touchend', (e) => { touch[key] = false; e.preventDefault(); }, { passive: false });
  };
  hold('t-fire', 'fire');
  hold('t-mine', 'mine');
  hold('t-jump', 'jump');
  hold('t-jet', 'jet');
  $('t-use').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (world && !dead) toggleDrive(); }, { passive: false });
  $('t-pause').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); touchPaused = !touchPaused; }, { passive: false });
}

// ---------- actions ----------
function doSet(x, y, z, id) {
  world.setBlock(x, y, z, id);
  net.sendSet(x, y, z, id);
}
function aim() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  return dir;
}
// friendly fire: your shots can hit teammates (careful out there)
function raycastTeammate(origin, dir, maxDist) {
  let best = null;
  for (const [id, rp] of net.players) {
    const c = rp.group.position;
    const ox = c.x - origin.x, oy = c.y + 0.95 - origin.y, oz = c.z - origin.z;
    const tca = ox * dir.x + oy * dir.y + oz * dir.z;
    if (tca < 0 || tca > maxDist) continue;
    const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
    if (d2 > 0.6) continue;
    const dist = tca - Math.sqrt(Math.max(0, 0.6 - d2));
    if (!best || dist < best.dist) {
      best = { id, dist, point: new THREE.Vector3(origin.x + dir.x * dist, origin.y + dir.y * dist, origin.z + dir.z * dist) };
    }
  }
  return best;
}
function blockHitDist(hit) {
  const dx = hit.x + 0.5 - camera.position.x;
  const dy = hit.y + 0.5 - camera.position.y;
  const dz = hit.z + 0.5 - camera.position.z;
  return Math.max(0, Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.6);
}
function placeBlock() {
  if (placeCool > 0 || driving) return;
  const dir = aim();
  const hit = raycast(world, camera.position, dir, 6);
  if (!hit) return;
  // doors open and close when you use them (works with any item selected)
  const targetId = world.getBlock(hit.x, hit.y, hit.z);
  if (targetId === 16 || targetId === 17) {
    const nid = targetId === 16 ? 17 : 16;
    doSet(hit.x, hit.y, hit.z, nid);
    if (world.getBlock(hit.x, hit.y + 1, hit.z) === targetId) doSet(hit.x, hit.y + 1, hit.z, nid);
    if (world.getBlock(hit.x, hit.y - 1, hit.z) === targetId) doSet(hit.x, hit.y - 1, hit.z, nid);
    sound.place();
    placeCool = 0.3;
    return;
  }
  const it = cur();
  if (it.t !== 'block') return;
  const tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
  if (ty < 0 || ty >= CH) return;
  if (BLOCKS[world.getBlock(tx, ty, tz)].solid) return;
  const p = player.pos;
  if (p.x + 0.3 > tx && p.x - 0.3 < tx + 1 && p.y + 1.8 > ty && p.y < ty + 1 && p.z + 0.3 > tz && p.z - 0.3 < tz + 1) return;
  placeCool = 0.2;
  placeAnim = 1; // left hand push animation
  sound.place();
  doSet(tx, ty, tz, it.id);
}
function primaryAction() {
  const it = cur();
  if (it.t === 'block') placeBlock();
  else if (it.w === 'rocket') fireRocket();
  else if (it.w === 'mg') fireMG();
  else fireLaser();
}

// pulse repeater: hold to spray — fast, light bolts with slight spread (no mining)
let mgCool = 0;
function fireMG() {
  if (mgCool > 0 || !world || !creatures || dead || driving) return;
  if (!consumeAmmo('mg')) return;
  mgCool = 0.09;
  gunRecoil = Math.min(1, gunRecoil + 0.35);
  sound.mg();
  const dir = aim();
  dir.x += (Math.random() - 0.5) * 0.03;
  dir.y += (Math.random() - 0.5) * 0.03;
  dir.z += (Math.random() - 0.5) * 0.03;
  dir.normalize();
  const wallHit = raycast(world, camera.position, dir, 41);
  const wallDist = wallHit ? blockHitDist(wallHit) : Infinity;
  const enemyHit = creatures.raycastEnemy(camera.position, dir, 40);
  const mateHit = raycastTeammate(camera.position, dir, 40);
  let end;
  if (mateHit && mateHit.dist < wallDist && (!enemyHit || mateHit.dist < enemyHit.dist)) {
    end = mateHit.point;
    net.send({ t: 'hit', target: mateHit.id, dmg: 12 });
  } else if (enemyHit && enemyHit.dist < wallDist) {
    end = enemyHit.point;
    creatures.damageEnemy(enemyHit.enemy, 12, end, creatureCbs);
  } else if (wallHit && wallDist < 40) {
    end = new THREE.Vector3().copy(camera.position).addScaledVector(dir, wallDist);
    if (wallDist <= 6) { doSet(wallHit.x, wallHit.y, wallHit.z, 0); if (Math.random() < 0.3) sound.mine(); } // it digs too
  } else {
    end = new THREE.Vector3().copy(camera.position).addScaledVector(dir, 40);
  }
  const from = new THREE.Vector3();
  mgGun.getObjectByName('tip').getWorldPosition(from);
  spawnBeam(from, end, 0xa0ff40);
}

// ---------- reload / magazines ----------
function startReload(wKey) {
  if (reloading || ammo[wKey] === MAGS[wKey]) return;
  reloading = { w: wKey, t: 3 };
  sound.place(); // mag out
  if (clock.elapsedTime - reloadVoiceT > 6) {
    reloadVoiceT = clock.elapsedTime;
    playVoice('reload', 0.6); // "reloading, cover me!"
  }
}
function consumeAmmo(wKey) {
  if (reloading) return false;
  if (ammo[wKey] <= 0) { startReload(wKey); return false; }
  ammo[wKey]--;
  if (ammo[wKey] <= 0) startReload(wKey);
  return true;
}

// ---------- killstreak reward: orbital flash strike ----------
function fireStrike() {
  if (!strikeReady || !world || !creatures || dead) return;
  strikeReady = false;
  killStreak = 0;
  $('kills').textContent = `XENO KILLS: ${kills}  ·  streak 0/13`;
  flash('#ffffff', 0.85); // the flashbang
  sound.explosion();
  showAlert('ORBITAL STRIKE — SQUADRON INBOUND');
  // every hostile in range gets three bolts from the sky over ~5 seconds
  for (const e of creatures.enemies) {
    const d = Math.hypot(e.group.position.x - player.pos.x, e.group.position.z - player.pos.z);
    if (d > 60) continue;
    for (let k = 0; k < 3; k++) strikeShots.push({ t: 0.25 + Math.random() * 4.5, enemy: e });
  }
  // spectacle bolts crashing all around
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2, d = 5 + Math.random() * 26;
    strikeShots.push({ t: 0.2 + Math.random() * 4.8, x: player.pos.x + Math.cos(a) * d, z: player.pos.z + Math.sin(a) * d });
  }
  // FOUR strike planes sweep across the battlefield, guns blazing
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  for (let i = 0; i < 4; i++) {
    const g = buildPlaneMesh();
    g.position.copy(player.pos)
      .addScaledVector(fwd, -75)
      .addScaledVector(right, (i - 1.5) * 15);
    g.position.y = player.pos.y + 22 + (i % 2) * 5;
    g.lookAt(g.position.clone().add(fwd));
    scene.add(g);
    strikePlanes.push({ g, vel: fwd.clone().multiplyScalar(30), t: 0, fireT: 0.4 + i * 0.12 });
  }
}
// ONE trigger, one weapon: the laser hits aliens at range AND mines blocks up close.
function fireLaser() {
  if (laserCool > 0 || !world || !creatures || dead) return;
  if (!consumeAmmo('laser')) return;
  laserCool = LASER_COOLDOWN;
  gunRecoil = 1;
  sound.laser();
  const dir = aim();
  const wallHit = raycast(world, camera.position, dir, LASER_RANGE + 1);
  const wallDist = wallHit ? blockHitDist(wallHit) : Infinity;
  const enemyHit = creatures.raycastEnemy(camera.position, dir, LASER_RANGE);
  const mateHit = raycastTeammate(camera.position, dir, LASER_RANGE);

  let end;
  if (mateHit && mateHit.dist < wallDist && (!enemyHit || mateHit.dist < enemyHit.dist)) {
    end = mateHit.point;
    net.send({ t: 'hit', target: mateHit.id, dmg: LASER_DMG });
    creatures.burst(end, 0xff4040, 0.4);
  } else if (enemyHit && enemyHit.dist < wallDist) {
    end = enemyHit.point;
    creatures.damageEnemy(enemyHit.enemy, LASER_DMG, enemyHit.point, creatureCbs);
  } else if (wallHit && wallDist < LASER_RANGE) {
    end = new THREE.Vector3().copy(camera.position).addScaledVector(dir, wallDist);
    creatures.burst(end, 0x40f4ff, 0.3);
    if (wallDist <= 6) { doSet(wallHit.x, wallHit.y, wallHit.z, 0); sound.mine(); } // mining laser
  } else {
    end = new THREE.Vector3().copy(camera.position).addScaledVector(dir, LASER_RANGE);
  }
  const from = new THREE.Vector3();
  gun.getObjectByName('tip').getWorldPosition(from);
  creatures.burst(from, 0x80f8ff, 0.15); // muzzle flash
  spawnBeam(from, end);
}

// ---------- rocket launcher ----------
const rockets = [];
let rocketCool = 0;
function fireRocket() {
  if (rocketCool > 0 || !world || dead || driving) return;
  if (!consumeAmmo('rocket')) return; // one round per mag — reload after every shot
  rocketCool = 1.3;
  gunRecoil = 1;
  sound.rocket();
  const dir = aim();
  const from = new THREE.Vector3().copy(camera.position).addScaledVector(dir, 0.7);
  from.y -= 0.15;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8),
    new THREE.MeshLambertMaterial({ color: 0x8a90b8 }));
  body.rotation.x = Math.PI / 2;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xffa040 }));
  flame.position.z = 0.32;
  g.add(body, flame);
  g.position.copy(from);
  g.lookAt(from.clone().add(dir));
  scene.add(g);
  rockets.push({ g, vel: dir.clone().multiplyScalar(26), life: 4 });
}
function explode(p) {
  sound.explosion();
  creatures.burst(p, 0xffa040, 1.8);
  creatures.burst(p, 0xff5a4a, 1.0);
  flash('#ffa040', 0.15);
  const cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx * dx + dy * dy + dz * dz > 5.4) continue;
        const x = cx + dx, y = cy + dy, z = cz + dz;
        if (y < 1 || y >= CH) continue;
        if (BLOCKS[world.getBlock(x, y, z)].solid) doSet(x, y, z, 0);
      }
    }
  }
  for (const e of [...creatures.enemies]) {
    const d = Math.hypot(e.group.position.x - p.x, e.group.position.y + 1 - p.y, e.group.position.z - p.z);
    if (d < 5.5) creatures.damageEnemy(e, Math.max(20, 95 - d * 14), e.group.position.clone(), creatureCbs);
  }
  const pd = camera.position.distanceTo(p);
  if (pd < 4 && !dead) damage(30 * (1 - pd / 4), 'caught in your own rocket blast');
  // teammates in the blast radius take damage too
  for (const [id, rp] of net.players) {
    const d = rp.group.position.distanceTo(p);
    if (d < 4.5) net.send({ t: 'hit', target: id, dmg: Math.round(50 * (1 - d / 5)) });
  }
}

// ---------- hover speeder driving ----------
function toggleDrive() {
  if (driving) {
    if (driving.myRole === 'drive') {
      driving.driverId = null;
      net.send({ t: 'vseat', v: speeders.indexOf(driving), on: false });
    }
    player.pos.set(driving.phys.pos.x + 2.6, driving.phys.pos.y + 0.5, driving.phys.pos.z);
    player.vel.set(0, 0, 0);
    driving = null;
    sound.jetOff();
    selectSlot(hotbarSel); // restore viewmodels
    return;
  }
  for (const s of speeders) {
    if (s.phys.pos.distanceTo(player.pos) < 5.5) {
      driving = s;
      gun.visible = mgGun.visible = launcher.visible = heldBlock.visible = false;
      if (s.driverId && s.driverId !== netId) {
        s.myRole = 'pass'; // someone got in first — ride along
        showAlert('RIDING ALONG — R TO HOP OUT');
      } else {
        s.myRole = 'drive';
        s.driverId = netId;
        net.send({ t: 'vseat', v: speeders.indexOf(s), on: true });
        showAlert('VEHICLE ONLINE — WASD DRIVE · SPACE CLIMB · R EXIT');
      }
      return;
    }
  }
}

// ---------- survival ----------
let lastHurt = -99;
function damage(amount, reason, doFlash = true) {
  if (dead) return;
  health -= amount * 1.25; // suits are fragile: ~4-6 solid hits will end you
  lastHurt = clock.elapsedTime;
  sound.grunt(); // oof
  const hb = $('healthbar');
  hb.classList.add('hurt'); // bar visibly kicks on every hit
  setTimeout(() => hb.classList.remove('hurt'), 180);
  if (doFlash) flash('#ff2050', 0.35);
  if (health <= 0) die(reason);
}
const creatureCbs = {
  onDamage: damage,
  onAmbush() {
    showAlert('⚠ MOVEMENT DETECTED — SOMETHING HUNTS YOU');
    flash('#8a2de8', 0.3);
    sound.alert();
  },
  onAllyFire() { sound.laser(); },
  onWaveStart(n) {
    showAlert(`⚠ WAVE ${n} INCOMING`);
    flash('#8a2de8', 0.3);
    sound.alert();
    setTimeout(() => playVoice('enemies', 0.55), 400);
  },
  onWaveClear(n) {
    showAlert(`WAVE ${n} CLEARED — WELL FOUGHT`);
    sound.pickup();
    // reinforcements: FOUR astronaut helpers after every wave (squad cap 12)
    if (creatures && player && creatures.allies.length < 12) {
      const n = Math.min(4, 12 - creatures.allies.length);
      creatures.spawnAllies(n, player);
      addChatMsg('«system»', `${n} reinforcement guards deployed`);
    }
    // every 2nd wave, a distress signal comes in during the rest
    if (n % 2 === 0 && creatures && !creatures.mission) {
      setTimeout(() => { if (creatures && player && !dead) creatures.startMission(player, creatureCbs); }, 6000);
    }
  },
  onAllyDown(left) {
    showAlert(`GUARD DOWN — RESPAWNING IN 20s (${left} respawns left)`);
    addChatMsg('«system»', `a guard has fallen — ${left} respawns remaining`);
  },
  onBuildWall(list) {
    // guards only fortify out in the wild, never inside a sanctuary
    if (STATIONS.some((S) => Math.hypot(player.pos.x - S.x, player.pos.z - S.z) < S.safeRadius + 10)) return;
    let built = 0;
    for (const [x, y, z] of list) {
      if (y > 0 && y < CH - 1 && !BLOCKS[world.getBlock(x, y, z)].solid) {
        doSet(x, y, z, 2);
        built++;
      }
    }
    if (built) addChatMsg('«system»', 'guard deployed cover');
  },
  onAllyLost() {
    showAlert('GUARD KIA — OUT OF RESPAWNS');
    addChatMsg('«system»', 'a guard is gone for good... win waves to earn reinforcements');
    sound.grunt();
  },
  onAllyBack() {
    addChatMsg('«system»', 'guard redeployed');
    playVoice('hey', 0.45);
  },
  onMissionStart(mx, mz) {
    showAlert('MISSION: RESCUE THE TRAPPED ASTRONAUT — FOLLOW THE WHITE BEACON');
    sound.alert();
    missionBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 300, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    missionBeacon.position.set(mx, 150, mz);
    scene.add(missionBeacon);
  },
  onMissionComplete() {
    showAlert('MISSION COMPLETE — SURVIVOR JOINED YOUR TEAM');
    sound.coin();
    playVoice('hey', 0.5);
    if (missionBeacon) { scene.remove(missionBeacon); missionBeacon = null; }
  },
  onKill(total) {
    kills = total;
    killStreak++;
    sound.kill();
    sound.squeal(); // alien death cry
    if (killStreak > 0 && killStreak % 5 === 0) callGunship();
    if (killStreak >= 13 && !strikeReady) {
      strikeReady = true;
      showAlert('KILLSTREAK 13 — ORBITAL FLASH STRIKE READY · press ↓ (D-PAD RIGHT)');
      sound.pickup();
      setTimeout(() => playVoice('streak', 0.65), 250); // "killstreak available"
    }
    $('kills').textContent = `XENO KILLS: ${kills}${strikeReady ? '  ·  STRIKE READY ▼' : `  ·  streak ${killStreak}/13`}`;
    $('kills').style.display = 'block';
  },
  onPickup() {
    cores++;
    health = Math.min(100, health + 10);
    o2 = Math.min(100, o2 + 20);
    sound.coin(); // cha-ching
    $('cores').textContent = `XENO CORES: ${cores}  (+10 hull +20 O2)`;
    $('cores').style.display = 'block';
  },
};
function die(reason) {
  dead = true;
  health = 0;
  killStreak = 0; // streak dies with you (a ready strike is kept)
  if (clock.elapsedTime - lastAttackerT < 6 && lastAttacker) {
    net.send({ t: 'died', by: lastAttacker }); // report the team-killer
    lastAttacker = 0;
  }
  if (karma) { karma = false; myTeamKills = 0; } // debt paid
  creatures && creatures.resetWave(); // the wave retreats and re-forms in 2 min
  $('deathreason').textContent = reason || 'you died on Xyphos-7';
  $('deathoverlay').style.display = 'flex';
  setTimeout(() => {
    player.pos.copy(spawnPos);
    player.vel.set(0, 0, 0);
    health = 100; o2 = 100; dead = false;
    $('deathoverlay').style.display = 'none';
  }, 2400);
}

// ---------- join flow ----------
$('nameinput').value = 'Explorer-' + (Math.random() * 99 + 1 | 0);
// skin picker on the main menu
SKINS.forEach((s, i) => {
  const b = document.createElement('button');
  b.className = 'skinbtn' + (i === 0 ? ' sel' : '');
  b.innerHTML = `<div class="sw" style="background:#${s.color.toString(16).padStart(6, '0')}"></div>${s.name}`;
  b.onclick = () => {
    skinIdx = i;
    avatarMats.suit.color.setHex(s.color);
    [...$('skinrow').children].forEach((c, j) => c.classList.toggle('sel', j === i));
  };
  $('skinrow').appendChild(b);
});
$('joinbtn').addEventListener('click', start);
$('nameinput').addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });

function start() {
  if (joined) return;
  joined = true;
  const name = $('nameinput').value.trim() || 'Explorer';
  $('startstatus').textContent = 'establishing uplink...';
  $('joinbtn').disabled = true;
  net.connect(name, {
    onInit(m) {
      netId = m.id;
      worldTime = m.time;
      world = new World(scene, m.seed, m.edits);
      const h = world.surfaceHeight(8, 8);
      spawnPos = new THREE.Vector3(8.5, Math.max(h + 1, 18) + 1, 8.5);
      player = new Player(spawnPos);
      creatures = new Creatures(scene, world);
      if (!world.nearAtmo(spawnPos, 14)) {
        const bx = 10, bz = 8;
        doSet(bx, world.surfaceHeight(bx, bz) + 1, bz, ATMO_ID);
      }
      $('startoverlay').style.display = 'none';
      world.renderDist = 5; // longer draw distance
      makeSpeeder(spawnPos.x + 5, world.surfaceHeight(spawnPos.x + 5, spawnPos.z + 5) + 2, spawnPos.z + 5);
      makeSpeeder(spawnPos.x - 8, world.surfaceHeight(spawnPos.x - 8, spawnPos.z + 3) + 2, spawnPos.z + 3);
      makeSpeeder(spawnPos.x + 2, world.surfaceHeight(spawnPos.x + 2, spawnPos.z - 12) + 2, spawnPos.z - 12);
      makeShuttle(spawnPos.x + 14, world.surfaceHeight(spawnPos.x + 14, spawnPos.z - 4) + 2, spawnPos.z - 4);
      // each station gets outdoor PARKING near the elevator base + a synced elevator
      for (const S of STATIONS) {
        const px = S.x + 32, pz = S.z + 9;
        makeSpeeder(px, world.surfaceHeight(px, pz) + 2, pz);
        makeSpeeder(px + 4, world.surfaceHeight(px + 4, pz + 4) + 2, pz + 4);
        makeShuttle(px + 2, world.surfaceHeight(px + 2, pz - 16) + 2, pz - 16);
        const g = new THREE.Group();
        const plate = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.35, 3.8),
          new THREE.MeshLambertMaterial({ color: 0x8a8fa0 }));
        const glow = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.08, 3.95),
          new THREE.MeshBasicMaterial({ color: 0x40f4ff }));
        glow.position.y = -0.2;
        for (const [cx2, cz2] of [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12),
            new THREE.MeshLambertMaterial({ color: 0x52555f }));
          post.position.set(cx2, 0.65, cz2);
          g.add(post);
        }
        g.add(plate, glow);
        scene.add(g);
        const ground = 21; // the landing apron is always at pad level, dry and solid
        elevators.push({ g, ground, S });
        const railMat = new THREE.MeshLambertMaterial({ color: 0x52555f });
        const railH = S.deckY + 2 - ground;
        for (const rz of [-2.15, 2.15]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, railH, 0.18), railMat);
          rail.position.set(S.x + 29.5, ground + railH / 2, S.z + 0.5 + rz);
          scene.add(rail);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5),
            new THREE.MeshBasicMaterial({ color: 0x40f4ff }));
          lamp.position.set(S.x + 29.5, ground + railH, S.z + 0.5 + rz);
          scene.add(lamp);
        }
      }
      creatures.spawnAllies(2, player); // your astronaut guards
      selectSlot(0);
      sound.init();
      sound.startMusic();
      preloadVoices();
      // hear your squad early so you know the radio works
      setTimeout(() => {
        if (!dead) {
          playVoice('what', 0.5);
          addChatMsg('GUARD', 'we have to make it back');
        }
      }, 8000);
      addChatMsg('«system»', 'welcome to Xyphos-7 — Q switches laser/build, double-tap SPACE for jetpack');
    },
    onSet(m) { if (world) world.setBlock(m.x, m.y, m.z, m.id); },
    onVseat(m) {
      const s = speeders[m.v];
      if (!s) return;
      if (m.on) s.driverId = m.id;
      else if (s.driverId === m.id) s.driverId = null;
    },
    onVpos(m) {
      const s = speeders[m.v];
      if (!s || s.driverId === netId) return;
      s.phys.pos.set(m.p[0], m.p[1], m.p[2]);
      s.g.position.copy(s.phys.pos);
      s.g.rotation.y = m.ry + Math.PI;
    },
    onVoice: playIncomingVoice,
    onHit(m) {
      if (m.target !== netId || dead) return;
      lastAttacker = m.id;
      lastAttackerT = clock.elapsedTime;
      damage(m.dmg, 'shot by a teammate');
    },
    onDied(m) {
      if (m.by !== netId) return;
      myTeamKills++;
      addChatMsg('«system»', `you killed a teammate (${myTeamKills}/2 before traitor protocol)`);
      if (myTeamKills >= 2 && !karma) {
        karma = true;
        showAlert('⚠ TRAITOR PROTOCOL ENGAGED — YOUR SUIT IS TERMINATING YOU');
        sound.alert();
      }
    },
    onChat: (from, msg, id) => {
      if (moderation.isBlocked(id)) return;             // blocked -> mute chat
      addChatMsg(from, moderation.filterText(msg), id); // filtered
    },
    onTime(t) { worldTime = t; },
    onClose() {
      joined = false;
      $('startoverlay').style.display = 'flex';
      $('joinbtn').disabled = false;
      $('startstatus').textContent = 'uplink lost — is the server running? refresh to retry.';
    },
  }, skinIdx);
}

// ---------- main loop ----------
function loop() {
  requestAnimationFrame(loop);
  let dt = Math.min(clock.getDelta(), 0.05);
  pollPadPause();
  const lockedNow = document.pointerLockElement === renderer.domElement;
  const pausedNow = !!world && ((isTouch ? touchPaused : (!lockedNow && !chatOpen)) || padPaused);
  if (pausedNow && net.players.size === 0) dt = 0; // solo game: hard freeze while paused
  laserCool -= dt; mineCool -= dt; placeCool -= dt; rocketCool -= dt; mgCool -= dt;
  // auto-fire: hold left mouse with the pulse repeater
  if (mouse0 && world && !dead && !chatOpen && !pausedNow &&
      document.pointerLockElement === renderer.domElement &&
      cur().t === 'weapon' && cur().w === 'mg') fireMG();

  detectPad();
  if (world && player) {
    const locked = document.pointerLockElement === renderer.domElement;

    // movement works with or without pointer lock (mouse-look needs lock; controller never does)
    const input = { mx: 0, mz: 0, jump: 0, sprint: 0 };
    padThrust = false; // re-set each frame by pollPad while RB is held
    if (!chatOpen && !dead && !pausedNow) {
      input.mz = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0) + touch.mz;
      input.mx = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) + touch.mx;
      input.jump = keys['Space'] || touch.jump ? 1 : 0;
      input.sprint = keys['ShiftLeft'] || keys['ShiftRight'] ? 1 : 0;
      pollPad(dt, input);
      if (touch.fire) primaryAction();  // cooldowns limit the rate
      if (touch.mine) fireLaser();
    }
    // jetpack: hold SPACE (when enabled by double-tap) or RB on controller
    const thrusting = !driving && !dead && !chatOpen && ((jetpack && keys['Space']) || padThrust || touch.jet);
    if (thrusting) {
      player.vel.y = Math.min(player.vel.y + 26 * dt, 6.5);
      sound.jetOn();
      puffTimer -= dt;
      if (puffTimer <= 0) { puffTimer = 0.06; spawnPuff(player.pos); } // cloud trail
    } else if (!driving) {
      sound.jetOff();
    }

    if (driving && driving.myRole === 'pass') {
      // ---- riding along: the driver moves us ----
      const ph = driving.phys;
      player.pos.copy(ph.pos);
      camera.position.set(ph.pos.x, ph.pos.y + (driving.shuttle ? 2.3 : 1.95), ph.pos.z);
    } else if (driving) {
      // ---- speeder physics (you are the driver) ----
      const ph = driving.phys;
      ph.yaw = player.yaw;
      ph.update(dt, { ...input, jump: 0 }, world);
      // extra ground speed
      ph.moveAxis('x', ph.vel.x * dt * 1.4, world);
      ph.moveAxis('z', ph.vel.z * dt * 1.4, world);
      const wantsMove = input.mx !== 0 || input.mz !== 0;
      if (input.jump) ph.vel.y = Math.min(ph.vel.y + 30 * dt, 9);      // climb
      if (wantsMove && Math.hypot(ph.vel.x, ph.vel.z) < 1.5) {
        ph.vel.y = Math.max(ph.vel.y, 5);                              // auto-lift over obstacles
      }
      if (!input.jump && ph.vel.y < 0 && ph.pos.y - world.surfaceHeight(ph.pos.x, ph.pos.z) < 2.2) {
        ph.vel.y = Math.max(ph.vel.y, -0.6);                           // hover cushion
      }
      ph.landImpact = 0;
      driving.g.position.copy(ph.pos);
      driving.g.rotation.y = player.yaw + Math.PI;
      player.pos.copy(ph.pos);
      camera.position.set(ph.pos.x, ph.pos.y + (driving.shuttle ? 2.3 : 1.95), ph.pos.z);
      sound.jetOn();
      if ((input.jump || wantsMove) && Math.random() < 0.35) spawnPuff(ph.pos);
      vposTimer += dt;
      if (vposTimer > 0.1) {
        vposTimer = 0;
        net.send({ t: 'vpos', v: speeders.indexOf(driving),
          p: [+ph.pos.x.toFixed(2), +ph.pos.y.toFixed(2), +ph.pos.z.toFixed(2)], ry: +player.yaw.toFixed(2) });
      }
    } else {
      player.update(dt, input, world);
      // splash on entering liquid
      if (player.inLiquid && !wasLiquid && Math.abs(player.vel.y) > 2) {
        sound.splash();
        creatures && creatures.burst(
          new THREE.Vector3(player.pos.x, player.pos.y + 0.6, player.pos.z), 0x66aaff, 0.7);
      }
      wasLiquid = player.inLiquid;
      camera.position.set(player.pos.x, player.pos.y + player.EYE, player.pos.z);
    }
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;

    // third person: pull the camera back and show your own astronaut
    avatar.visible = thirdPerson && !driving;
    if (thirdPerson && !driving) {
      avatar.position.copy(player.pos);
      avatar.rotation.y = player.yaw;
      const eye = new THREE.Vector3(player.pos.x, player.pos.y + player.EYE, player.pos.z);
      const back = aim().negate();
      let dist = 4.2;
      const hitB = raycast(world, eye, back, 4.2);
      if (hitB) dist = Math.max(0.8, blockHitDist(hitB) - 0.4);
      camera.position.copy(eye).addScaledVector(back, dist);
      camera.position.y += 0.35;
    }

    // underwater tint
    const headBlk = world.getBlock(camera.position.x, camera.position.y, camera.position.z);
    const uw = $('underwater');
    uw.style.opacity = headBlk === 14 ? 0.35 : (headBlk === 6 ? 0.35 : 0);
    uw.style.background = headBlk === 6 ? '#4a9a10' : '#1a50b8';

    // pause menu: mouse-capture based on desktop, pause button on touch, START on controller
    const showPause = pausedNow;
    $('pausemenu').style.display = showPause ? 'flex' : 'none';
    if (showPause && padIndex !== null) {
      const gp = navigator.getGamepads()[padIndex];
      $('padstatus').textContent = gp ? `linked: ${gp.id.slice(0, 44)}` : 'controller lost — press a button to relink';
    }

    // cloud trail fade
    for (let i = puffs.length - 1; i >= 0; i--) {
      const pf = puffs[i];
      pf.life -= dt;
      pf.m.scale.setScalar(0.25 + (1 - pf.life) * 1.3);
      pf.m.material.opacity = Math.max(0, pf.life) * 0.5;
      if (pf.life <= 0) { scene.remove(pf.m); pf.m.material.dispose(); puffs.splice(i, 1); }
    }

    // UFOs cruise overhead
    for (const u of ufos) {
      u.a += u.speed * dt;
      u.g.position.set(
        player.pos.x + Math.cos(u.a) * u.r,
        u.y + Math.sin(clock.elapsedTime * 0.5 + u.ph) * 2,
        player.pos.z + Math.sin(u.a) * u.r);
      u.g.rotation.y += dt * 1.4;
      u.blinkers.forEach((b, k) => {
        b.visible = Math.sin(clock.elapsedTime * 5 + k * 1.26 + u.ph) > 0;
      });
    }

    // orbital strike bolts raining down
    for (let i = strikeShots.length - 1; i >= 0; i--) {
      const s = strikeShots[i];
      s.t -= dt;
      if (s.t > 0) continue;
      strikeShots.splice(i, 1);
      let tx, ty, tz;
      if (s.enemy && creatures.enemies.includes(s.enemy)) {
        tx = s.enemy.group.position.x;
        ty = s.enemy.group.position.y + (s.enemy.hitY || 1.2);
        tz = s.enemy.group.position.z;
        creatures.damageEnemy(s.enemy, 150, new THREE.Vector3(tx, ty, tz), creatureCbs);
      } else if (s.x !== undefined) {
        tx = s.x; tz = s.z;
        ty = world.surfaceHeight(tx, tz) + 1;
      } else continue;
      const from = new THREE.Vector3(tx + (Math.random() - 0.5) * 3, ty + 38, tz + (Math.random() - 0.5) * 3);
      spawnBeam(from, new THREE.Vector3(tx, ty, tz), 0xffffff);
      creatures.burst(new THREE.Vector3(tx, ty, tz), 0xfff0c0, 0.8);
      sound.laser();
    }

    // rockets in flight
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.life -= dt;
      r.vel.y -= 2.5 * dt;
      r.g.position.addScaledVector(r.vel, dt);
      if (Math.random() < 0.6) spawnPuff(r.g.position); // smoke trail
      const bp = r.g.position;
      const hitBlock = world.isSolid(Math.floor(bp.x), Math.floor(bp.y), Math.floor(bp.z));
      let hitEnemy = false;
      for (const e of creatures.enemies) {
        const d = Math.hypot(e.group.position.x - bp.x, e.group.position.y + 1.2 - bp.y, e.group.position.z - bp.z);
        if (d < 1.5) { hitEnemy = true; break; }
      }
      if (hitBlock || hitEnemy || r.life <= 0) {
        explode(bp.clone());
        scene.remove(r.g);
        rockets.splice(i, 1);
      }
    }

    // reload progress + ammo HUD
    if (reloading) {
      reloading.t -= dt;
      if (reloading.t <= 0) {
        ammo[reloading.w] = MAGS[reloading.w];
        reloading = null;
        sound.place(); // mag in
      }
    }
    {
      const it = cur();
      const ammoEl = $('ammo');
      if (it.t === 'weapon') {
        if (reloading && reloading.w === it.w) {
          ammoEl.textContent = `RELOADING ${reloading.t.toFixed(1)}s — X to reload early next time`;
          ammoEl.className = 'reloading';
        } else {
          ammoEl.textContent = `AMMO ${ammo[it.w]} / ${MAGS[it.w]}`;
          ammoEl.className = ammo[it.w] <= MAGS[it.w] * 0.25 ? 'low' : '';
        }
      } else {
        ammoEl.textContent = '';
      }
    }

    // elevator rides (period synced to shared world time)
    for (const el of elevators) {
      const period = 26;
      const ph2 = (worldTime % period) / period;
      const tri = ph2 < 0.5 ? ph2 * 2 : 2 - ph2 * 2;
      const k = Math.min(1, Math.max(0, (tri - 0.08) / 0.84)); // dwell at top and bottom
      const s2 = k * k * (3 - 2 * k);
      const ey = el.ground + (el.S.deckY + 1 - el.ground) * s2;
      el.g.position.set(el.S.x + 29.5, ey - 0.18, el.S.z + 0.5);
      if (!driving) {
        const dxE = player.pos.x - (el.S.x + 29.5), dzE = player.pos.z - (el.S.z + 0.5);
        if (Math.abs(dxE) < 2 && Math.abs(dzE) < 2 &&
            player.pos.y > ey - 1.8 && player.pos.y < ey + 1.1 && player.vel.y <= 0.1) {
          player.pos.y = ey;
          player.vel.y = 0;
          player.onGround = true;
        }
      }
    }

    // navigator reminds you where sanctuary is (rarely, only when far away)
    if (!dead && clock.elapsedTime - stationVoiceT > 240 &&
        STATIONS.every((S) => Math.hypot(player.pos.x - S.x, player.pos.z - S.z) > 130)) {
      stationVoiceT = clock.elapsedTime;
      playVoice('station', 0.55);
      addChatMsg('NAVIGATOR', 'the light in the sky shows where the space station is');
    }

    // station beacon pulse + idle speeder bob
    for (const b of beacons) {
      b.light.scale.setScalar(0.8 + 0.35 * Math.sin(clock.elapsedTime * 3));
      b.beam.material.opacity = 0.16 + 0.07 * Math.sin(clock.elapsedTime * 1.5);
    }
    for (const s of speeders) {
      if (s !== driving || s.myRole === 'pass') {
        if (s !== driving) s.g.position.copy(s.phys.pos);
        if (!s.driverId) s.g.position.y += Math.sin(clock.elapsedTime * 2 + s.phys.pos.x) * 0.06;
        // driver disconnected? free the seat
        if (s.driverId && s.driverId !== netId && !net.players.has(s.driverId)) s.driverId = null;
      }
    }
    // "press R" hint when near a speeder on foot
    if (!driving) {
      const near = speeders.find((s) => s.phys.pos.distanceTo(player.pos) < 5.5);
      if (near) {
        $('mode').textContent = near.driverId && near.driverId !== netId
          ? '[ PRESS R TO RIDE ALONG ]'
          : `[ PRESS R TO ${near.shuttle ? 'BOARD SHUTTLE' : 'ENTER SPEEDER'} ]`;
      }
    }

    // hands: walk bob + recoil + place-push animations
    const hSpeed = Math.hypot(player.vel.x, player.vel.z);
    bobPhase += hSpeed * dt * 1.7;
    const bob = Math.sin(bobPhase) * Math.min(1, hSpeed / 5) * 0.02;
    const sway = Math.cos(bobPhase * 0.5) * Math.min(1, hSpeed / 5) * 0.012;
    gunRecoil = Math.max(0, gunRecoil - dt * 8);
    placeAnim = Math.max(0, placeAnim - dt * 5);
    gun.position.set(0.34 + sway, -0.3 + bob, -0.6 + gunRecoil * 0.13);
    gun.rotation.x = gunRecoil * 0.18;
    launcher.position.set(0.36 + sway, -0.32 + bob, -0.62 + gunRecoil * 0.2);
    launcher.rotation.x = gunRecoil * 0.22;
    mgGun.position.set(0.34 + sway, -0.3 + bob, -0.6 + gunRecoil * 0.08);
    mgGun.rotation.x = gunRecoil * 0.1;
    leftHand.position.set(-0.36 - sway, -0.34 - bob, -0.55 - placeAnim * 0.18);
    leftHand.rotation.x = 0.2 - placeAnim * 0.5;

    // world streaming
    world.update(player.pos, 2);

    // block highlight
    const dir = aim();
    const hit = raycast(world, camera.position, dir, 6);
    highlight.visible = !!hit && (locked || padIndex !== null || isTouch);
    if (hit) highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);

    // day/night
    worldTime += dt;
    const daylight = THREE.MathUtils.clamp(Math.sin((worldTime % DAY_LENGTH) / DAY_LENGTH * Math.PI * 2) * 1.4, 0, 1);
    const isNight = daylight < 0.15;
    skyColor.copy(SKY_NIGHT).lerp(SKY_DAY, daylight);
    scene.background = skyColor;
    scene.fog.color.copy(skyColor);
    scene.fog.near = isNight ? 16 : 26;   // hazier atmosphere; night closes in
    scene.fog.far = isNight ? 90 : 148;
    ambient.intensity = 0.22 + 0.68 * daylight;
    sun.intensity = 0.12 + 1.1 * daylight;
    hemi.intensity = 0.25 + 0.5 * daylight;
    // clouds drift and dim at night
    cloudMat.opacity = 0.2 + daylight * 0.58;
    for (const c of clouds) {
      c.g.position.x += c.speed * dt;
      if (c.g.position.x - player.pos.x > 300) c.g.position.x -= 600;
      if (c.g.position.x - player.pos.x < -300) c.g.position.x += 600;
      if (c.g.position.z - player.pos.z > 300) c.g.position.z -= 600;
      if (c.g.position.z - player.pos.z < -300) c.g.position.z += 600;
    }
    const night = 1 - daylight;
    stars.material.opacity = night * 0.95;
    starsBig.material.opacity = night * 0.85;
    skyDust.material.opacity = night * 0.65;
    asteroids.mat.opacity = 0.05 + night * 0.6;
    for (const ast of asteroids) {
      ast.a += ast.speed * dt;
      ast.rock.position.set(
        Math.cos(ast.a) * ast.r * Math.cos(ast.el),
        Math.sin(ast.el) * ast.r,
        Math.sin(ast.a) * ast.r * Math.cos(ast.el));
      ast.rock.rotation.x += dt * ast.rx * 0.3;
      ast.rock.rotation.y += dt * ast.ry * 0.3;
    }
    for (const n of nebulae) n.material.opacity = 0.12 + night * 0.5;
    skyGroup.position.copy(camera.position);
    moonPivot.rotation.y += dt * 0.008;

    // shooting comets streak across the night sky
    if (isNight && Math.random() < dt * 0.14) spawnMeteor();
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.life -= dt;
      m.mesh.position.addScaledVector(m.vel, dt);
      m.mesh.material.opacity = Math.min(1, m.life) * 0.9;
      if (m.life <= 0 || m.mesh.position.y < 30) {
        skyGroup.remove(m.mesh);
        m.mesh.geometry.dispose();
        m.mesh.material.dispose();
        meteors.splice(i, 1);
      }
    }

    // dust field tiles with the player
    dust.position.set(
      Math.round(player.pos.x / 36) * 36,
      Math.round(player.pos.y / 36) * 36,
      Math.round(player.pos.z / 36) * 36);

    // beams fade
    for (let i = beams.length - 1; i >= 0; i--) {
      const bm = beams[i];
      bm.life -= dt;
      bm.mesh.material.opacity = Math.max(0, bm.life / bm.max) * 0.95;
      if (bm.life <= 0) {
        scene.remove(bm.mesh);
        bm.mesh.geometry.dispose();
        bm.mesh.material.dispose();
        beams.splice(i, 1);
      }
    }

    // survival — a full O2 tank now lasts ~6 minutes, with a clear warning
    if (!dead) {
      if (world.nearAtmo(camera.position, 12)) o2 = Math.min(100, o2 + 35 * dt);
      else o2 = Math.max(0, o2 - dt * (100 / 360));
      if (o2 < 25 && !o2Warned) {
        o2Warned = true;
        showAlert('⚠ OXYGEN LOW — RETURN TO AN ATMO-GENERATOR');
        sound.alert();
      }
      if (o2 > 40) o2Warned = false;
      // no more silent health drain — empty O2 dims your visor instead of killing you
      $('hypoxia').style.opacity = o2 < 20 ? (1 - o2 / 20) * 0.55 : 0;
      const feet = world.getBlock(player.pos.x, player.pos.y + 0.2, player.pos.z);
      const head = world.getBlock(player.pos.x, player.pos.y + 1.5, player.pos.z);
      if (feet === ACID_ID || head === ACID_ID) damage(12 * dt, 'dissolved in an acid pool', false);
      if (player.landImpact) {
        damage((player.landImpact - 9) * 4, 'hit the ground too hard');
        player.landImpact = 0;
      }
      if (player.pos.y < -10) die('fell out of the world');
      // suit auto-repair: 4s of peace, then fast regeneration
      if (health < 100 && clock.elapsedTime - lastHurt > 4) {
        health = Math.min(100, health + 16 * dt);
      }
      if (karma) damage(8 * dt, 'executed by traitor protocol', false);
    }
    $('healthfill').style.width = Math.max(0, health) + '%';
    $('o2fill').style.width = Math.max(0, o2) + '%';

    // companion small talk (occasional, not spammy)
    if (!dead && creatures.allies.length) {
      chatterTimer -= dt;
      if (chatterTimer <= 0) {
        chatterTimer = 35 + Math.random() * 45;
        const line = Math.random() < 0.5 ? 'hey' : 'what';
        playVoice(line, 0.45); // quieter companion chatter
        addChatMsg('GUARD', line === 'hey' ? 'hey' : 'we have to make it back');
      }
    }
    // radio contact warning — rate-limited so it doesn't get annoying
    const hasEnemies = creatures.enemies.length > 0;
    if (hasEnemies && !hadEnemies && clock.elapsedTime - lastRadio > 50) {
      lastRadio = clock.elapsedTime;
      sound.mine(); // brief static crackle, then the voice
      setTimeout(() => playVoice('enemies', 0.55), 180);
    }
    hadEnemies = hasEnemies;
    drawRadar();

    // monstrous growls when hostiles are close
    growlT -= dt;
    if (growlT <= 0) {
      growlT = 2.5 + Math.random() * 3;
      const close = creatures.enemies.some((e) =>
        Math.hypot(e.group.position.x - player.pos.x, e.group.position.z - player.pos.z) < 15);
      if (close) sound.growl();
    }

    // gunship air support flyby
    if (gunship) {
      gunship.t += dt;
      const ang = gunship.t * 1.1;
      gunship.g.position.set(
        player.pos.x + Math.cos(ang) * 24,
        player.pos.y + 20 + Math.sin(gunship.t * 2) * 2,
        player.pos.z + Math.sin(ang) * 24);
      gunship.g.rotation.y = -ang;
      gunship.fireT -= dt;
      if (gunship.fireT <= 0) {
        gunship.fireT = 0.28;
        let best = null, bd = 60;
        for (const e of creatures.enemies) {
          const d = Math.hypot(e.group.position.x - player.pos.x, e.group.position.z - player.pos.z);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          const to = best.group.position.clone().add(new THREE.Vector3(0, best.hitY || 1.2, 0));
          spawnBeam(gunship.g.position.clone(), to, 0xffb020);
          creatures.damageEnemy(best, 25, to, creatureCbs);
          sound.mg();
        }
      }
      if (gunship.t > 7) {
        scene.remove(gunship.g);
        gunship = null;
        addChatMsg('«system»', 'gunship returning to base');
      }
    }

    // orbital strike squadron strafing run
    for (let i = strikePlanes.length - 1; i >= 0; i--) {
      const sp = strikePlanes[i];
      sp.t += dt;
      sp.g.position.addScaledVector(sp.vel, dt);
      sp.fireT -= dt;
      if (sp.fireT <= 0) {
        sp.fireT = 0.2;
        const targets = creatures.enemies;
        if (targets.length) {
          const e = targets[(Math.random() * targets.length) | 0];
          const to = e.group.position.clone().add(new THREE.Vector3(0, e.hitY || 1.2, 0));
          if (to.distanceTo(sp.g.position) < 95) {
            spawnBeam(sp.g.position.clone(), to, 0xffffff);
            creatures.damageEnemy(e, 30, to, creatureCbs);
            sound.mg();
          }
        } else if (Math.random() < 0.4) {
          // no targets left — victory tracers
          const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * 20;
          const gx = player.pos.x + Math.cos(a) * d, gz = player.pos.z + Math.sin(a) * d;
          spawnBeam(sp.g.position.clone(), new THREE.Vector3(gx, world.surfaceHeight(gx, gz) + 1, gz), 0xffffff);
        }
      }
      if (sp.t > 6.5) {
        scene.remove(sp.g);
        strikePlanes.splice(i, 1);
      }
    }

    // wave status banner
    const waveEl = $('wave');
    if (creatures.waveActive) {
      lastCount = 99;
      waveEl.className = 'active';
      waveEl.textContent = `WAVE ${creatures.wave} · HOSTILES ${creatures.enemies.length + creatures.toSpawn}` +
        (creatures.mission ? `  |  RESCUE: ${creatures.missionRemaining()}/${creatures.mission.total} captors left` : '');
    } else {
      waveEl.className = '';
      const t = Math.max(0, creatures.waveRest);
      // final 5 seconds: countdown beeps
      if (t <= 5.2 && t > 0) {
        const ci = Math.ceil(t);
        if (ci !== lastCount) { lastCount = ci; sound.countBeep(); }
      }
      const mm = t / 60 | 0, ss = ('0' + (t % 60 | 0)).slice(-2);
      waveEl.textContent = (creatures.wave > 0
        ? `WAVES CLEARED ${creatures.wave} · NEXT IN ${mm}:${ss}`
        : `FIRST WAVE IN ${mm}:${ss}`) +
        (creatures.mission ? `  |  RESCUE: ${creatures.missionRemaining()}/${creatures.mission.total} captors left` : '');
    }

    // creatures + remote players + net
    creatures.update(dt, player, isNight, creatureCbs);
    net.update(dt);
    posTimer += dt;
    if (posTimer > 0.1) { posTimer = 0; net.sendPos(player.pos, player.yaw); }

    // debug
    frames++; fpsTimer += dt;
    if (fpsTimer > 0.5) { fps = Math.round(frames / fpsTimer); frames = 0; fpsTimer = 0; }
    if (debugOn) {
      const b = world.biomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
      $('debug').textContent =
        `XYPHOS-7 // ${fps} fps\n` +
        `xyz ${player.pos.x.toFixed(1)} ${player.pos.y.toFixed(1)} ${player.pos.z.toFixed(1)}\n` +
        `biome ${BIOME_NAMES[b]}\n` +
        `chunks ${world.meshes.size}  edits ${world.edits.size}\n` +
        `explorers online ${net.players.size + 1}  hostiles ${creatures.enemies.length}\n` +
        `kills ${kills}  pad ${padIndex !== null ? 'yes' : 'no'}\n` +
        `time ${(worldTime % DAY_LENGTH).toFixed(0)}s/${DAY_LENGTH}s ${isNight ? '(NIGHT)' : '(day)'}`;
    }
  }

  renderer.render(scene, camera);
}
loop();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
