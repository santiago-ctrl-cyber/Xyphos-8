// Hostiles arrive in WAVES: 12-14 at a time, five varieties, next wave 10 minutes
// after the last one is cleared. Two astronaut guards fight beside you — they can
// fall in battle and respawn 20 seconds later.
// Ambient glowbeetles still wander the planet.
import * as THREE from 'three';
import { STATIONS } from './world.js';

const BEETLE_COUNT = 8;
const WAVE_SIZE_MIN = 122;     // relentless assaults (+100)
const ALIVE_CAP = 45;          // hostiles on the field at once (keeps FPS healthy)
const WAVE_REST = 30;          // 30 seconds between waves
const FIRST_WAVE_DELAY = 30;   // the fight starts fast

function limb(w, h, d, mat) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, -h / 2, 0);
  return new THREE.Mesh(g, mat);
}

// ---------- enemy model builders (5 distinct looks) ----------

function buildLurker(gray) {
  // stalker: tall dark predator / gray: pale big-eyed classic alien
  const dark = new THREE.MeshLambertMaterial({ color: gray ? 0x9aa0ab : 0x161028 });
  const dark2 = new THREE.MeshLambertMaterial({ color: gray ? 0x777d88 : 0x2a1a4c });
  const eyeMat = new THREE.MeshBasicMaterial({ color: gray ? 0x40ff88 : 0xff2038 });
  const spineMat = new THREE.MeshBasicMaterial({ color: gray ? 0x555c66 : 0x8a2de8 });
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.26), dark);
  torso.position.y = 1.3;
  torso.rotation.x = 0.12;
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.22), dark2);
  pelvis.position.y = 0.88;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.3), dark2);
  head.position.set(0, 1.86, 0.04);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.02), eyeMat);
  eyeL.position.set(-0.08, 1.88, 0.2);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.08;
  const eyeL2 = eyeL.clone(); eyeL2.position.set(-0.05, 1.96, 0.19); eyeL2.scale.setScalar(0.7);
  const eyeR2 = eyeL2.clone(); eyeR2.position.x = 0.05;
  const mandL = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 4), dark2);
  mandL.position.set(-0.08, 1.7, 0.18); mandL.rotation.x = 2.6;
  const mandR = mandL.clone(); mandR.position.x = 0.08;
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), spineMat);
    sp.position.set(0, 1.62 - i * 0.22, -0.18);
    sp.rotation.x = -0.7;
    g.add(sp);
  }
  const la = limb(0.11, 1.05, 0.11, dark); la.position.set(-0.33, 1.6, 0);
  const ra = limb(0.11, 1.05, 0.11, dark); ra.position.set(0.33, 1.6, 0);
  const ll = limb(0.13, 0.9, 0.13, dark2); ll.position.set(-0.12, 0.9, 0);
  const rl = limb(0.13, 0.9, 0.13, dark2); rl.position.set(0.12, 0.9, 0);
  for (const arm of [la, ra]) {
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), eyeMat);
    claw.position.y = -1.12;
    claw.rotation.x = Math.PI;
    arm.add(claw);
  }
  g.add(torso, pelvis, head, eyeL, eyeR, eyeL2, eyeR2, mandL, mandR, la, ra, ll, rl);
  g.scale.setScalar(1.4);
  return { group: g, limbs: { la, ra, ll, rl }, animSpeed: 9.5, swing: 0.75, hitY: 1.85, hitR: 1.35, reach: 2.8 };
}

function buildSpitter() {
  // hunched acid-lobber with a glowing throat sac
  const skin = new THREE.MeshLambertMaterial({ color: 0x7a2860 });
  const skin2 = new THREE.MeshLambertMaterial({ color: 0x9a3a78 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x8aff30 });
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.55, 0.32), skin);
  torso.position.y = 1.0;
  torso.rotation.x = 0.3;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.4), skin2);
  head.position.set(0, 1.36, 0.2);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), skin);
  jaw.position.set(0, 1.18, 0.26);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), eyeMat);
  eyeL.position.set(-0.11, 1.42, 0.41);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.11;
  const sac = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), eyeMat);
  sac.position.set(0, 1.1, 0.3);
  const la = limb(0.1, 0.62, 0.1, skin2); la.position.set(-0.34, 1.18, 0.08);
  const ra = limb(0.1, 0.62, 0.1, skin2); ra.position.set(0.34, 1.18, 0.08);
  const ll = limb(0.13, 0.72, 0.13, skin); ll.position.set(-0.14, 0.72, 0);
  const rl = limb(0.13, 0.72, 0.13, skin); rl.position.set(0.14, 0.72, 0);
  g.add(torso, head, jaw, eyeL, eyeR, sac, la, ra, ll, rl);
  g.scale.setScalar(1.2);
  return { group: g, limbs: { la, ra, ll, rl }, animSpeed: 6, swing: 0.5, hitY: 1.3, hitR: 1.05, reach: 2.0 };
}

function buildCrawler() {
  // small fast six-legged biter — comes in packs
  const shell = new THREE.MeshLambertMaterial({ color: 0x4a3418 });
  const shell2 = new THREE.MeshLambertMaterial({ color: 0x2e2010 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), shell);
  body.position.y = 0.5;
  body.scale.set(1.2, 0.6, 1.5);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), shell2);
  head.position.set(0, 0.52, 0.62);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), eyeMat);
  eyeL.position.set(-0.1, 0.6, 0.8);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.1;
  const legs = [];
  for (let i = 0; i < 6; i++) {
    const lg = limb(0.06, 0.5, 0.06, shell2);
    lg.position.set(i % 2 ? 0.42 : -0.42, 0.55, -0.35 + Math.floor(i / 2) * 0.35);
    lg.rotation.z = i % 2 ? -0.35 : 0.35;
    legs.push(lg);
    g.add(lg);
  }
  g.add(body, head, eyeL, eyeR);
  return { group: g, limbs: { la: legs[0], ra: legs[1], ll: legs[2], rl: legs[3] }, animSpeed: 15, swing: 0.7, hitY: 0.5, hitR: 0.75, reach: 1.6 };
}

function buildBrute() {
  // huge slow armored tank with tusks
  const hide = new THREE.MeshLambertMaterial({ color: 0x4a1620 });
  const armor = new THREE.MeshLambertMaterial({ color: 0x1a1424 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.52), hide);
  torso.position.y = 1.3;
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 0.55), armor);
  shoulders.position.y = 1.72;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), armor);
  head.position.set(0, 1.98, 0.08);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.02), eyeMat);
  eyeL.position.set(-0.1, 2.0, 0.3);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.1;
  const tuskL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), eyeMat);
  tuskL.position.set(-0.16, 1.86, 0.28); tuskL.rotation.x = -0.4;
  const tuskR = tuskL.clone(); tuskR.position.x = 0.16;
  const la = limb(0.24, 1.05, 0.24, hide); la.position.set(-0.78, 1.68, 0);
  const ra = limb(0.24, 1.05, 0.24, hide); ra.position.set(0.78, 1.68, 0);
  const ll = limb(0.28, 0.85, 0.28, armor); ll.position.set(-0.26, 0.85, 0);
  const rl = limb(0.28, 0.85, 0.28, armor); rl.position.set(0.26, 0.85, 0);
  g.add(torso, shoulders, head, eyeL, eyeR, tuskL, tuskR, la, ra, ll, rl);
  g.scale.setScalar(1.5);
  return { group: g, limbs: { la, ra, ll, rl }, animSpeed: 4.5, swing: 0.4, hitY: 2.1, hitR: 1.7, reach: 3.1 };
}

// unknown astronauts (yellow/orange suits) — could be friend or foe
function buildAstronautNPC(color) {
  const suit = new THREE.MeshLambertMaterial({ color });
  const trim = new THREE.MeshLambertMaterial({ color: 0x2a2f4a });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.34), suit);
  body.position.y = 0.95;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), trim);
  pack.position.set(0, 1.05, 0.26);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), suit);
  head.position.y = 1.6;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x1a1424 })); // dark visor: you can't read their intent
  visor.position.set(0, 1.62, -0.24);
  const la = limb(0.14, 0.6, 0.16, suit); la.position.set(-0.36, 1.28, 0);
  const ra = limb(0.14, 0.6, 0.16, suit); ra.position.set(0.36, 1.28, 0);
  const ll = limb(0.18, 0.55, 0.22, suit); ll.position.set(-0.15, 0.55, 0);
  const rl = limb(0.18, 0.55, 0.22, suit); rl.position.set(0.15, 0.55, 0);
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.5), trim);
  rifle.position.set(0.36, 1.0, -0.22);
  g.add(body, pack, head, visor, la, ra, ll, rl, rifle);
  return { group: g, limbs: { la, ra, ll, rl }, animSpeed: 8, swing: 0.5, hitY: 1.2, hitR: 0.95, reach: 2.0 };
}

const KINDS = { // hits land harder now
  stalker: { build: () => buildLurker(false), hp: 60, speed: 4.6, dmg: 16, ranged: false, reason: 'torn apart by a stalker' },
  gray:    { build: () => buildLurker(true), hp: 85, speed: 3.4, dmg: 22, ranged: false, reason: 'taken by the grays' },
  spitter: { build: buildSpitter, hp: 40, speed: 2.6, dmg: 0, ranged: true, reason: 'melted by spitter acid' },
  crawler: { build: buildCrawler, hp: 30, speed: 6.0, dmg: 9, ranged: false, reason: 'swarmed by crawlers' },
  brute:   { build: buildBrute, hp: 200, speed: 1.9, dmg: 34, ranged: false, reason: 'crushed by a brute' },
};

export class Creatures {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.beetles = [];
    this.enemies = [];
    this.projectiles = [];
    this.fx = [];
    this.elapsed = 0;
    this.kills = 0;
    // wave director
    this.wave = 0;
    this.waveActive = false;
    this.waveRest = FIRST_WAVE_DELAY;
    this.toSpawn = 0;
    this.spawnTimer = 0;

    this.beetleGeo = new THREE.SphereGeometry(0.22, 8, 6);
    this.beetleMat = new THREE.MeshBasicMaterial({ color: 0x7fffd0 });
    this.projGeo = new THREE.SphereGeometry(0.13, 6, 5);
    this.projMat = new THREE.MeshBasicMaterial({ color: 0xa8ff30 });
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xc060ff }); // alien energy bolts
    this.fxGeo = new THREE.SphereGeometry(1, 8, 6);
    this.drops = [];
    this.dropGeo = new THREE.OctahedronGeometry(0.2);
    this.dropMat = new THREE.MeshBasicMaterial({ color: 0xffd34a });
    this.allies = [];
    this.friendlies = []; // wandering astronauts who chose to help
    this.beams = [];
    this.mission = null;  // active rescue mission
  }

  // ---------- rescue mission: an astronaut pinned down by hostiles ----------
  startMission(player, cbs) {
    if (this.mission) return;
    const a = Math.random() * Math.PI * 2, d = 65 + Math.random() * 25;
    const mx = player.pos.x + Math.cos(a) * d, mz = player.pos.z + Math.sin(a) * d;
    const built = buildAstronautNPC(0xffffff); // white suit — one of ours
    built.group.position.set(mx, this.world.surfaceHeight(mx, mz) + 1, mz);
    this.scene.add(built.group);
    const kinds = ['stalker', 'crawler', 'spitter', 'gray', 'crawler', 'stalker'];
    for (let i = 0; i < 6; i++) {
      this.spawnEnemy(kinds[i], player);
      const e = this.enemies[this.enemies.length - 1];
      const ga = (i / 6) * Math.PI * 2;
      e.x = mx + Math.cos(ga) * 6;
      e.z = mz + Math.sin(ga) * 6;
      e.anchor = { x: mx, z: mz }; // they guard the captive
      e.missionGuard = true;
    }
    this.mission = { x: mx, z: mz, npc: built, total: 6 };
    cbs && cbs.onMissionStart && cbs.onMissionStart(mx, mz);
  }

  missionRemaining() {
    return this.enemies.filter((e) => e.missionGuard).length;
  }

  checkMission(player, cbs) {
    if (!this.mission) return;
    if (this.missionRemaining() <= 1) {
      // freed! the survivor joins your team as a permanent guard
      for (const e of this.enemies) { if (e.missionGuard) { e.anchor = null; e.missionGuard = false; } }
      const npc = this.mission.npc;
      const a0 = Math.random() * Math.PI * 2;
      this.allies.push({
        group: npc.group, limbs: { ll: npc.limbs.ll, rl: npc.limbs.rl }, phase: Math.random() * 9,
        x: this.mission.x, z: this.mission.z,
        ox: Math.cos(a0) * 3.6, oz: Math.sin(a0) * 3.6, cool: 1,
        hp: 70, dead: false, respawnT: 0, respawnsLeft: 5,
      });
      this.mission = null;
      cbs && cbs.onMissionComplete && cbs.onMissionComplete();
    }
  }

  // an unknown astronaut arrives: 50/50 friend or rogue, tougher every wave
  spawnWanderer(player) {
    const color = Math.random() < 0.5 ? 0xffd34a : 0xff8c3a; // yellow or orange
    const friendly = Math.random() < 0.5;
    const toughness = Math.min(3, 1 + 0.22 * Math.max(0, this.wave - 1));
    const built = buildAstronautNPC(color);
    const a = Math.random() * Math.PI * 2, d = 24 + Math.random() * 12;
    const sx = player.pos.x + Math.cos(a) * d, sz = player.pos.z + Math.sin(a) * d;
    this.scene.add(built.group);
    if (friendly) {
      this.friendlies.push({
        ...built, isFriendly: true, x: sx, z: sz, hx: sx, hz: sz,
        hp: Math.round(100 * toughness), cool: 1, wanderT: 0, phase: Math.random() * 9,
      });
    } else {
      this.enemies.push({
        type: 'rogue', ...built, laser: true, ranged: false,
        hp: Math.round(70 * toughness), speed: 3.0, dmg: 8,
        reason: 'gunned down by a rogue astronaut',
        phase: Math.random() * 10, cool: 1.2, alerted: true, x: sx, z: sz,
      });
    }
  }

  hurtFriendly(f, dmg) {
    f.hp -= dmg;
    this.burst(f.group.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb060, 0.3);
    if (f.hp <= 0) {
      this.burst(f.group.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 1.0);
      this.scene.remove(f.group);
      const i = this.friendlies.indexOf(f);
      if (i !== -1) this.friendlies.splice(i, 1);
    }
  }

  // ---------- allied astronaut guards ----------

  spawnAllies(n, player) {
    for (let i = 0; i < n; i++) {
      const suit = new THREE.MeshLambertMaterial({ color: 0xf2f2f7 });
      const trim = new THREE.MeshLambertMaterial({ color: 0xc84a3a });
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.34), suit);
      body.position.y = 0.95;
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), trim);
      pack.position.set(0, 1.05, 0.26);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), suit);
      head.position.y = 1.6;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.06),
        new THREE.MeshBasicMaterial({ color: 0x23e8d0 }));
      visor.position.set(0, 1.62, -0.24);
      const ll = limb(0.18, 0.55, 0.22, suit); ll.position.set(-0.15, 0.55, 0);
      const rl = limb(0.18, 0.55, 0.22, suit); rl.position.set(0.15, 0.55, 0);
      const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.5), trim);
      rifle.position.set(0.35, 1.05, -0.2);
      g.add(body, pack, head, visor, ll, rl, rifle);
      this.scene.add(g);
      const a0 = (i / n) * Math.PI * 2 + 0.8;
      this.allies.push({
        group: g, limbs: { ll, rl }, phase: Math.random() * 9,
        x: player.pos.x + Math.cos(a0) * 3, z: player.pos.z + Math.sin(a0) * 3,
        ox: Math.cos(a0) * 3.2, oz: Math.sin(a0) * 3.2, cool: 1,
        hp: 70, dead: false, respawnT: 0, respawnsLeft: 5,
      });
    }
  }

  hurtAlly(a, dmg, cbs) {
    if (a.dead) return;
    a.hp -= dmg;
    this.burst(a.group.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xff8060, 0.3);
    if (a.hp <= 0) {
      this.burst(a.group.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffffff, 1.0);
      if (a.respawnsLeft > 0) {
        a.respawnsLeft--;
        a.dead = true;
        a.respawnT = 20;
        a.group.visible = false;
        cbs && cbs.onAllyDown && cbs.onAllyDown(a.respawnsLeft);
      } else {
        // out of respawns — gone for good
        this.scene.remove(a.group);
        const i = this.allies.indexOf(a);
        if (i !== -1) this.allies.splice(i, 1);
        cbs && cbs.onAllyLost && cbs.onAllyLost();
      }
    }
  }

  allyBeam(from, to, color = 0x40f4ff) {
    const len = Math.max(0.1, from.distanceTo(to));
    const geo = new THREE.CylinderGeometry(0.03, 0.03, len, 5, 1);
    geo.translate(0, len / 2, 0);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.scene.add(mesh);
    this.beams.push({ mesh, life: 0.12, max: 0.12 });
  }

  // ---------- spawning ----------

  spawnBeetle(near) {
    const a = Math.random() * Math.PI * 2, d = 10 + Math.random() * 30;
    const mesh = new THREE.Mesh(this.beetleGeo, this.beetleMat);
    mesh.scale.set(1, 0.55, 1.4);
    this.scene.add(mesh);
    this.beetles.push({
      mesh,
      x: near.x + Math.cos(a) * d,
      z: near.z + Math.sin(a) * d,
      dir: Math.random() * Math.PI * 2,
      t: 0,
      phase: Math.random() * 10,
    });
  }

  pickKind(wave) {
    const r = Math.random();
    if (wave >= 2 && r < 0.1) return 'brute';
    if (r < 0.38) return 'crawler';
    if (r < 0.62) return 'stalker';
    if (r < 0.8) return 'spitter';
    return 'gray';
  }

  spawnEnemy(kind, player) {
    const def = KINDS[kind];
    const built = def.build();
    let sx, sz;
    const hive = this.world.nearestHive ? this.world.nearestHive(player.pos.x, player.pos.z, 90) : null;
    if (hive && Math.hypot(hive.x - player.pos.x, hive.z - player.pos.z) > 15) {
      sx = hive.x + (Math.random() - 0.5) * 5;
      sz = hive.z + 3 + Math.random() * 2;
    } else {
      const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 12;
      sx = player.pos.x + Math.cos(a) * d;
      sz = player.pos.z + Math.sin(a) * d;
    }
    this.scene.add(built.group);
    // every wave they get tougher (+22% HP, cap 3x) AND meaner (+6% damage, cap 2x)
    const toughness = Math.min(3, 1 + 0.22 * Math.max(0, this.wave - 1));
    const ferocity = Math.min(2, 1 + 0.06 * Math.max(0, this.wave - 1));
    this.enemies.push({
      type: kind, ...built,
      hp: Math.round(def.hp * toughness),
      speed: def.speed, dmg: Math.round(def.dmg * ferocity), ranged: def.ranged, reason: def.reason,
      canShoot: kind === 'gray' || kind === 'stalker', shootCool: 2 + Math.random() * 2,
      phase: Math.random() * 10, cool: 0.6, alerted: def.ranged, x: sx, z: sz,
    });
  }

  // kept for compatibility / manual spawns
  spawnLurker(player) { this.spawnEnemy(Math.random() < 0.35 ? 'gray' : 'stalker', player); }
  spawnSpitter(player) { this.spawnEnemy('spitter', player); }

  removeEnemy(e) {
    this.scene.remove(e.group);
    const i = this.enemies.indexOf(e);
    if (i !== -1) this.enemies.splice(i, 1);
  }

  // ---------- combat ----------

  burst(pos, color, size) {
    const mesh = new THREE.Mesh(this.fxGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(size * 0.3);
    this.scene.add(mesh);
    this.fx.push({ mesh, life: 0.28, max: 0.28, grow: size * 3 });
  }

  damageEnemy(e, dmg, hitPoint, cbs) {
    e.hp -= dmg;
    this.burst(hitPoint, 0x66f8ff, 0.35);
    if (e.hp <= 0) {
      const at = e.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
      this.burst(at, 0xb050ff, 1.2);
      const n = 2 + (Math.random() * 2 | 0);
      for (let i = 0; i < n; i++) {
        const mesh = new THREE.Mesh(this.dropGeo, this.dropMat);
        mesh.position.copy(at);
        this.scene.add(mesh);
        this.drops.push({
          mesh,
          vx: (Math.random() - 0.5) * 3, vy: 3 + Math.random() * 2, vz: (Math.random() - 0.5) * 3,
          settled: false, life: 60,
        });
      }
      this.removeEnemy(e);
      this.kills++;
      cbs && cbs.onKill && cbs.onKill(this.kills, e.type);
    }
  }

  raycastEnemy(origin, dir, maxDist) {
    let best = null;
    for (const e of this.enemies) {
      const cx = e.group.position.x, cy = e.group.position.y + (e.hitY || 1.15), cz = e.group.position.z;
      const ox = cx - origin.x, oy = cy - origin.y, oz = cz - origin.z;
      const tca = ox * dir.x + oy * dir.y + oz * dir.z;
      if (tca < 0 || tca > maxDist) continue;
      const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
      const R = e.hitR || 1.0;
      if (d2 > R * R) continue;
      const dist = tca - Math.sqrt(R * R - d2);
      if (!best || dist < best.dist) {
        best = {
          enemy: e, dist,
          point: new THREE.Vector3(origin.x + dir.x * dist, origin.y + dir.y * dist, origin.z + dir.z * dist),
        };
      }
    }
    return best;
  }

  despawnAllEnemies() {
    for (const e of [...this.enemies]) {
      this.burst(e.group.position.clone().add(new THREE.Vector3(0, 1.1, 0)), 0x8a2de8, 0.7);
      this.removeEnemy(e);
    }
  }

  // called when the player dies: the current wave retreats and re-forms
  resetWave() {
    this.despawnAllEnemies();
    if (this.waveActive) {
      this.wave--;            // this wave will replay
      this.waveActive = false;
      this.toSpawn = 0;
      this.waveRest = 120;    // it returns in 2 minutes
    }
  }

  // ---------- per-frame ----------

  update(dt, player, isNight, cbs) {
    this.elapsed += dt;
    const w = this.world;

    // --- glowbeetles (ambience) ---
    while (this.beetles.length < BEETLE_COUNT) this.spawnBeetle(player.pos);
    for (const b of this.beetles) {
      b.t -= dt;
      if (b.t < 0) { b.dir = Math.random() * Math.PI * 2; b.t = 2 + Math.random() * 4; }
      b.x += Math.cos(b.dir) * 0.8 * dt;
      b.z += Math.sin(b.dir) * 0.8 * dt;
      const dx = b.x - player.pos.x, dz = b.z - player.pos.z;
      if (dx * dx + dz * dz > 3600) {
        const a = Math.random() * Math.PI * 2, d = 15 + Math.random() * 25;
        b.x = player.pos.x + Math.cos(a) * d;
        b.z = player.pos.z + Math.sin(a) * d;
      }
      const surf = w.surfaceHeight(b.x, b.z);
      b.mesh.position.set(b.x, surf + 1.25 + Math.sin(this.elapsed * 3 + b.phase) * 0.12, b.z);
      b.mesh.rotation.y = -b.dir + Math.PI / 2;
    }

    // --- wave director ---
    const inSanctuary = STATIONS.some((S) =>
      Math.hypot(player.pos.x - S.x, player.pos.z - S.z) < S.safeRadius);
    if (!this.waveActive) {
      this.waveRest -= dt;
      if (this.waveRest <= 0) {
        this.wave++;
        this.waveActive = true;
        this.toSpawn = WAVE_SIZE_MIN + (Math.random() * 3 | 0); // 12-14
        this.spawnTimer = 0;
        // 1-2 unknown astronauts arrive with each wave (friend or foe — you'll find out)
        const nW = 1 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < nW && this.friendlies.length < 4; i++) this.spawnWanderer(player);
        cbs && cbs.onWaveStart && cbs.onWaveStart(this.wave, this.toSpawn);
      }
    } else if (this.toSpawn > 0) {
      this.spawnTimer -= dt;
      // constant pressure: keep the field full until the wave quota is spent
      if (this.spawnTimer <= 0 && !inSanctuary && this.enemies.length < ALIVE_CAP) {
        this.spawnTimer = 0.25;
        this.spawnEnemy(this.pickKind(this.wave), player);
        this.toSpawn--;
      }
    } else if (this.enemies.length === 0) {
      this.waveActive = false;
      this.waveRest = WAVE_REST;
      cbs && cbs.onWaveClear && cbs.onWaveClear(this.wave);
    }

    // --- enemy AI: chase nearest target (you or a living guard) ---
    for (const e of [...this.enemies]) {
      const pdx = player.pos.x - e.x, pdz = player.pos.z - e.z;
      const pDist = Math.hypot(pdx, pdz);
      let tx = player.pos.x, tz = player.pos.z, tDist = pDist, targetBuddy = null;
      for (const al of [...this.allies, ...this.friendlies]) {
        if (al.dead) continue;
        const d2 = Math.hypot(al.x - e.x, al.z - e.z);
        if (d2 < tDist) { tDist = d2; targetBuddy = al; tx = al.x; tz = al.z; }
      }
      const ddx = tx - e.x, ddz = tz - e.z;
      const dd = Math.hypot(ddx, ddz) || 1;
      e.cool -= dt;
      let moving = false;

      if (e.anchor && pDist > 26) {
        // mission guard: holds position around the captive until you get close
        const ax = e.anchor.x - e.x, az = e.anchor.z - e.z;
        const ad = Math.hypot(ax, az);
        if (ad > 4) { e.x += (ax / ad) * e.speed * dt; e.z += (az / ad) * e.speed * dt; moving = true; }
      } else if (e.laser) {
        // rogue astronaut: keeps rifle range, snipes with red bolts
        if (dd > 16) { e.x += (ddx / dd) * e.speed * dt; e.z += (ddz / dd) * e.speed * dt; moving = true; }
        else if (dd < 9) { e.x -= (ddx / dd) * e.speed * dt; e.z -= (ddz / dd) * e.speed * dt; moving = true; }
        if (dd < 30 && e.cool <= 0) {
          e.cool = 1.6;
          const from = e.group.position.clone().add(new THREE.Vector3(0, 1.5, 0));
          if (targetBuddy) {
            this.allyBeam(from, targetBuddy.group.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xff4040);
            if (targetBuddy.isFriendly) this.hurtFriendly(targetBuddy, e.dmg);
            else this.hurtAlly(targetBuddy, e.dmg, cbs);
          } else if (Math.abs(player.pos.y - e.group.position.y) < 6) {
            if (Math.random() < 0.55) { // hit
              this.allyBeam(from, new THREE.Vector3(player.pos.x, player.pos.y + 1.2, player.pos.z), 0xff4040);
              cbs.onDamage(e.dmg, e.reason);
            } else { // miss — the shot streaks past you
              this.allyBeam(from, new THREE.Vector3(
                player.pos.x + (Math.random() - 0.5) * 6,
                player.pos.y + 1.2 + (Math.random() - 0.5) * 2.5,
                player.pos.z + (Math.random() - 0.5) * 6), 0xff4040);
            }
          }
        }
      } else if (!e.ranged) {
        e.x += (ddx / dd) * e.speed * dt;
        e.z += (ddz / dd) * e.speed * dt;
        moving = true;
        if (!e.alerted && pDist < 12) { e.alerted = true; cbs && cbs.onAmbush && cbs.onAmbush(); }
        if (dd < (e.reach || 2.2) && e.cool <= 0) {
          if (targetBuddy) {
            e.cool = 1.3;
            if (targetBuddy.isFriendly) this.hurtFriendly(targetBuddy, e.dmg);
            else this.hurtAlly(targetBuddy, e.dmg, cbs);
          } else {
            const dyP = Math.abs((player.pos.y + 0.9) - (e.group.position.y + 1.0));
            if (dyP < 2.6) { // no hitting through floors/roofs
              e.cool = 1.3;
              cbs.onDamage(e.dmg, e.reason);
              player.vel.x += (pdx / (pDist || 1)) * (e.type === 'brute' ? 11 : 7);
              player.vel.z += (pdz / (pDist || 1)) * (e.type === 'brute' ? 11 : 7);
              player.vel.y += e.type === 'brute' ? 5 : 3.5;
            }
          }
        }
      } else { // spitter: keeps distance, lobs acid at you
        if (dd > 5) {
          e.x += (ddx / dd) * e.speed * dt;
          e.z += (ddz / dd) * e.speed * dt;
          moving = true;
        }
        if (pDist < 16 && Math.abs(player.pos.y - e.group.position.y) < 8 && e.cool <= 0) {
          e.cool = 2.2;
          const from = e.group.position.clone().add(new THREE.Vector3(0, 1.35, 0));
          const to = new THREE.Vector3(
            player.pos.x + (Math.random() - 0.5) * 3.4,
            player.pos.y + 1.3 + (Math.random() - 0.5) * 1.4,
            player.pos.z + (Math.random() - 0.5) * 3.4);
          const vel = to.sub(from).normalize().multiplyScalar(11);
          const mesh = new THREE.Mesh(this.projGeo, this.projMat);
          mesh.position.copy(from);
          this.scene.add(mesh);
          this.projectiles.push({ mesh, vel, life: 2.5 });
        }
      }

      // grays and stalkers also fire energy bolts at range
      if (e.canShoot && !targetBuddy) {
        e.shootCool -= dt;
        if (e.shootCool <= 0 && pDist > 7 && pDist < 26 &&
            Math.abs(player.pos.y - e.group.position.y) < 8) {
          e.shootCool = 2.5 + Math.random() * 1.5;
          const from = e.group.position.clone().add(new THREE.Vector3(0, e.hitY || 1.4, 0));
          // aliens aren't sharpshooters — bolts scatter and often miss
          const to = new THREE.Vector3(
            player.pos.x + (Math.random() - 0.5) * 3.4,
            player.pos.y + 1.2 + (Math.random() - 0.5) * 1.4,
            player.pos.z + (Math.random() - 0.5) * 3.4);
          const vel = to.sub(from).normalize().multiplyScalar(13);
          const mesh = new THREE.Mesh(this.projGeo, this.boltMat);
          mesh.position.copy(from);
          this.scene.add(mesh);
          this.projectiles.push({ mesh, vel, life: 2.2, dmg: 9, reason: 'shot down by alien fire' });
        }
      }

      const sw = moving ? Math.sin(this.elapsed * e.animSpeed + e.phase) * e.swing : 0;
      e.limbs.la.rotation.x = sw;
      e.limbs.ra.rotation.x = -sw;
      e.limbs.ll.rotation.x = -sw;
      e.limbs.rl.rotation.x = sw;

      const surf = w.surfaceHeight(e.x, e.z);
      e.group.position.set(e.x, surf + 1, e.z);
      e.group.rotation.y = Math.atan2(ddx, ddz);
      if (pDist > 90 && !e.anchor) {
        // they NEVER give up the chase — a straggler warps back into the hunt
        const a = Math.random() * Math.PI * 2;
        e.x = player.pos.x + Math.cos(a) * 38;
        e.z = player.pos.z + Math.sin(a) * 38;
      }
    }
    this.checkMission(player, cbs);

    // --- allied astronaut guards ---
    for (const a of this.allies) {
      if (a.dead) {
        a.respawnT -= dt;
        if (a.respawnT <= 0) {
          a.dead = false;
          a.hp = 70;
          a.x = player.pos.x + a.ox;
          a.z = player.pos.z + a.oz;
          a.group.visible = true;
          this.burst(new THREE.Vector3(a.x, w.surfaceHeight(a.x, a.z) + 2, a.z), 0x23e8d0, 0.9);
          cbs && cbs.onAllyBack && cbs.onAllyBack();
        }
        continue;
      }
      const tx = player.pos.x + a.ox, tz = player.pos.z + a.oz;
      const dx = tx - a.x, dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      let moving = false;
      if (dist > 1.2) {
        const sp = Math.min(6, 2 + dist * 0.5);
        a.x += (dx / dist) * sp * dt;
        a.z += (dz / dist) * sp * dt;
        moving = true;
      }
      if (dist > 45) { a.x = tx; a.z = tz; }
      const surf = w.surfaceHeight(a.x, a.z);
      a.group.position.set(a.x, surf + 1, a.z);
      const sw = moving ? Math.sin(this.elapsed * 8 + a.phase) * 0.5 : 0;
      a.limbs.ll.rotation.x = sw;
      a.limbs.rl.rotation.x = -sw;
      a.cool -= dt;
      if (a.cool <= 0) {
        let best = null, bd = 26;
        for (const e of this.enemies) {
          const d = Math.hypot(e.group.position.x - a.x, e.group.position.z - a.z);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          a.cool = 1.4;
          const from = new THREE.Vector3(a.x, surf + 2.1, a.z);
          const to = best.group.position.clone().add(new THREE.Vector3(0, best.hitY || 1.2, 0));
          a.group.rotation.y = Math.atan2(to.x - a.x, to.z - a.z);
          this.allyBeam(from, to);
          this.damageEnemy(best, 20, to, cbs);
          cbs && cbs.onAllyFire && cbs.onAllyFire();
        } else {
          a.cool = 0.4;
          if (moving) a.group.rotation.y = Math.atan2(dx, dz);
        }
      }
      // combat engineering: throw up a small stone wall for cover when hostiles press in
      a.wallCool = (a.wallCool || 8) - dt;
      if (a.wallCool <= 0 && cbs && cbs.onBuildWall) {
        let bestE = null, bdE = 24;
        for (const e of this.enemies) {
          const d = Math.hypot(e.group.position.x - a.x, e.group.position.z - a.z);
          if (d < bdE) { bdE = d; bestE = e; }
        }
        if (bestE && bdE > 6) {
          a.wallCool = 30;
          const dxE = (bestE.x - a.x) / bdE, dzE = (bestE.z - a.z) / bdE;
          const list = [];
          for (const off of [-1, 0, 1]) {
            const wx = Math.round(a.x + dxE * 2.5 - dzE * off);
            const wz = Math.round(a.z + dzE * 2.5 + dxE * off);
            const gy = w.surfaceHeight(wx, wz);
            list.push([wx, gy + 1, wz], [wx, gy + 2, wz]);
          }
          cbs.onBuildWall(list);
        } else {
          a.wallCool = 4;
        }
      }
    }

    // --- friendly wanderers: hold their ground, snipe hostiles ---
    for (const f of [...this.friendlies]) {
      f.wanderT -= dt;
      if (f.wanderT <= 0) {
        f.wanderT = 3 + Math.random() * 4;
        f.tx = f.hx + (Math.random() - 0.5) * 10;
        f.tz = f.hz + (Math.random() - 0.5) * 10;
      }
      const dx = (f.tx || f.hx) - f.x, dz = (f.tz || f.hz) - f.z;
      const dist = Math.hypot(dx, dz);
      let moving = false;
      if (dist > 1) { f.x += (dx / dist) * 2.2 * dt; f.z += (dz / dist) * 2.2 * dt; moving = true; }
      const surf = w.surfaceHeight(f.x, f.z);
      f.group.position.set(f.x, surf + 1, f.z);
      const sw = moving ? Math.sin(this.elapsed * f.animSpeed + f.phase) * f.swing : 0;
      f.limbs.la.rotation.x = sw; f.limbs.ra.rotation.x = -sw;
      f.limbs.ll.rotation.x = -sw; f.limbs.rl.rotation.x = sw;
      f.cool -= dt;
      if (f.cool <= 0) {
        let best = null, bd = 28;
        for (const e of this.enemies) {
          const d = Math.hypot(e.group.position.x - f.x, e.group.position.z - f.z);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          f.cool = 1.5;
          const from = new THREE.Vector3(f.x, surf + 2.1, f.z);
          const to = best.group.position.clone().add(new THREE.Vector3(0, best.hitY || 1.2, 0));
          f.group.rotation.y = Math.atan2(to.x - f.x, to.z - f.z);
          this.allyBeam(from, to, 0xffd34a);
          this.damageEnemy(best, 16, to, cbs);
        } else {
          f.cool = 0.5;
        }
      }
    }

    // --- ally beams fade ---
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      b.mesh.material.opacity = Math.max(0, b.life / b.max) * 0.9;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        this.beams.splice(i, 1);
      }
    }

    // --- acid projectiles (hurt you AND your guards) ---
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const mp = p.mesh.position;
      const hitWorld = w.isSolid(Math.floor(mp.x), Math.floor(mp.y), Math.floor(mp.z));
      const dx = mp.x - player.pos.x, dy = mp.y - (player.pos.y + 0.9), dz = mp.z - player.pos.z;
      let hit = dx * dx + dy * dy + dz * dz < 0.85;
      if (hit) cbs.onDamage(p.dmg || 8, p.reason || 'melted by spitter acid');
      if (!hit) {
        for (const al of this.allies) {
          if (al.dead) continue;
          const ax = mp.x - al.x, ay = mp.y - (al.group.position.y + 1), az = mp.z - al.z;
          if (ax * ax + ay * ay + az * az < 0.85) { this.hurtAlly(al, 10, cbs); hit = true; break; }
        }
      }
      if (p.life <= 0 || hitWorld || hit) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // --- xeno core drops ---
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      const mp = d.mesh.position;
      if (!d.settled) {
        d.vy -= 12 * dt;
        mp.x += d.vx * dt; mp.y += d.vy * dt; mp.z += d.vz * dt;
        const ground = w.surfaceHeight(mp.x, mp.z) + 1.35;
        if (mp.y <= ground) { mp.y = ground; d.settled = true; }
      } else {
        mp.y = w.surfaceHeight(mp.x, mp.z) + 1.35 + Math.sin(this.elapsed * 3 + i) * 0.1;
      }
      d.mesh.rotation.y += dt * 3;
      const dx = player.pos.x - mp.x, dy = (player.pos.y + 0.9) - mp.y, dz = player.pos.z - mp.z;
      const pd = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (pd < 4 && pd > 0.01) {
        mp.x += (dx / pd) * 6 * dt; mp.y += (dy / pd) * 6 * dt; mp.z += (dz / pd) * 6 * dt;
      }
      if (pd < 1.2) {
        this.burst(mp.clone(), 0xffd34a, 0.3);
        cbs && cbs.onPickup && cbs.onPickup();
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
      } else if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
      }
    }

    // --- fx ---
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      const t = 1 - f.life / f.max;
      f.mesh.scale.setScalar(0.1 + t * f.grow);
      f.mesh.material.opacity = 0.85 * (1 - t);
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        this.fx.splice(i, 1);
      }
    }
  }
}
