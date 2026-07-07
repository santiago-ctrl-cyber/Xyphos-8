// Chunked voxel world: procedural terrain, biomes, meshing, block edits.
import * as THREE from 'three';
import { BLOCKS, ATMO_ID } from './blocks.js';
import { SimplexNoise, hash2, hash3 } from './noise.js';

export const CS = 16;   // chunk size (x, z)
export const CH = 64;   // world height
export const ACID_LEVEL = 17;
export const WATER_LEVEL = 19; // safe lakes in low ground (crystal + fungal biomes)
const COLONY_CELL = 96; // one possible alien colony per 96x96 cell
// Haven Station — a safe sanctuary that generates near spawn
export const STATION = { x: 80, z: 80, deckY: 40, safeRadius: 48 };
export const STATIONS = [
  STATION,
  { x: -130, z: 110, deckY: 40, safeRadius: 48 }, // Haven Station II
];
export const BIOME_NAMES = ['Crystal Wastes', 'Fungal Jungle', 'Acid Flats', 'Floating Isles'];

// Face definitions: dir, 4 corners (two triangles as [0,1,2, 2,1,3]), shade factor
const FACES = [
  { dir: [-1, 0, 0], shade: 0.72, corners: [[0,1,0],[0,0,0],[0,1,1],[0,0,1]] },
  { dir: [ 1, 0, 0], shade: 0.72, corners: [[1,1,1],[1,0,1],[1,1,0],[1,0,0]] },
  { dir: [ 0,-1, 0], shade: 0.45, corners: [[1,0,1],[0,0,1],[1,0,0],[0,0,0]] },
  { dir: [ 0, 1, 0], shade: 1.00, corners: [[0,1,1],[1,1,1],[0,1,0],[1,1,0]] },
  { dir: [ 0, 0,-1], shade: 0.62, corners: [[1,0,0],[0,0,0],[1,1,0],[0,1,0]] },
  { dir: [ 0, 0, 1], shade: 0.62, corners: [[0,0,1],[1,0,1],[0,1,1],[1,1,1]] },
];
// tangent axes for ambient-occlusion sampling (the two axes where dir is 0)
for (const f of FACES) {
  f.u = f.dir[0] !== 0 ? 1 : 0;
  f.v = f.dir[2] !== 0 ? 1 : 2;
}

export class World {
  constructor(scene, seed, edits) {
    this.scene = scene;
    this.seed = seed | 0;
    this.n = new SimplexNoise(this.seed);
    this.chunks = new Map();  // "cx,cz" -> Uint8Array
    this.meshes = new Map();  // "cx,cz" -> [THREE.Mesh...]
    this.dirty = new Set();   // chunk keys needing remesh
    this.edits = new Map();   // "x,y,z" -> block id (player modifications)
    this.atmo = [];           // positions of atmo-generators [[x,y,z],...]
    this.renderDist = 4;

    this.atmoKeys = new Set();
    for (const [k, id] of Object.entries(edits || {})) {
      this.edits.set(k, id);
      if (id === ATMO_ID) this.registerAtmo(...k.split(',').map(Number));
    }

    this.colonyCache = new Map();
    this.matOpaque = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.matTrans = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
    });
  }

  // ---------- terrain functions (deterministic from seed) ----------

  biomeAt(x, z) {
    const b = this.n.noise2D(x * 0.004 + 500, z * 0.004 + 500);
    if (b > 0.42) return 3;             // Floating Isles
    if (b < -0.42) return 2;            // Acid Flats
    const m = this.n.noise2D(x * 0.004 - 500, z * 0.004 - 500);
    return m > 0 ? 1 : 0;               // Fungal Jungle : Crystal Wastes
  }

  heightAt(x, z) {
    const e = (this.n.noise2D(x * 0.008, z * 0.008) + 1) / 2;
    const r = this.n.noise2D(x * 0.03 + 100, z * 0.03 + 100);
    switch (this.biomeAt(x, z)) {
      case 2: return (14 + e * 4 + r * 2) | 0;      // low flats, acid pools where < ACID_LEVEL
      case 3: return (12 + e * 5) | 0;              // low ground beneath floating isles
      case 1: return (21 + e * 13 + r * 4) | 0;
      default: return (20 + e * 14 + r * 4) | 0;
    }
  }

  surfaceBlockFor(biome, x, z) {
    if (biome === 2) return 10; // obsidian
    if (biome === 1) return 9;  // bio-moss
    if (biome === 0 && this.n.noise2D(x * 0.05 - 900, z * 0.05 - 900) > 0.55) return 12; // ice-9 patches
    return 1; // alien soil
  }

  // ---------- alien colonies (deterministic structures: domes, spires, hives) ----------

  colonyCellInfo(cellX, cellZ) {
    const key = `${cellX},${cellZ}`;
    if (this.colonyCache.has(key)) return this.colonyCache.get(key);
    let info = null;
    if (hash2(cellX * 7 + 3, cellZ * 7 - 4, this.seed ^ 0xC0107) < 0.4) {
      const cx = cellX * COLONY_CELL + 26 + Math.floor(hash2(cellX, cellZ, this.seed ^ 11) * (COLONY_CELL - 52));
      const cz = cellZ * COLONY_CELL + 26 + Math.floor(hash2(cellX, cellZ, this.seed ^ 22) * (COLONY_CELL - 52));
      const biome = this.biomeAt(cx, cz);
      if (biome !== 2 && biome !== 3) { // no colonies in acid flats / floating isles
        const baseFor = (x, z) => Math.min(this.heightAt(x, z), CH - 18);
        const parts = [{ kind: 'spire', x: cx, z: cz, base: baseFor(cx, cz) + 1 }];
        const n = 2 + (hash2(cx, cz, this.seed ^ 33) * 2 | 0);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + hash2(cx + i, cz, this.seed ^ 44) * 1.5;
          const dd = 10 + hash2(cx, cz + i, this.seed ^ 55) * 6;
          const dx = Math.round(cx + Math.cos(a) * dd), dz = Math.round(cz + Math.sin(a) * dd);
          parts.push({ kind: 'dome', x: dx, z: dz, r: 4.2 + hash2(dx, dz, this.seed ^ 66) * 2.4, base: baseFor(dx, dz) + 1 });
        }
        const ha = hash2(cx, cz, this.seed ^ 77) * Math.PI * 2;
        const hx = Math.round(cx + Math.cos(ha) * 22), hz = Math.round(cz + Math.sin(ha) * 22);
        parts.push({ kind: 'hive', x: hx, z: hz, r: 5.2, h: 9, base: baseFor(hx, hz) });
        // grand pillar ring around the spire
        for (let i = 0; i < 6; i++) {
          const pa = (i / 6) * Math.PI * 2;
          const px = Math.round(cx + Math.cos(pa) * 5), pz = Math.round(cz + Math.sin(pa) * 5);
          parts.push({ kind: 'pillar', x: px, z: pz, base: baseFor(px, pz) + 1 });
        }
        // ancient ruin arches scattered around
        for (let i = 0; i < 2; i++) {
          const aa = hash2(cx + 9 * i, cz - 7, this.seed ^ 88) * Math.PI * 2;
          const ax = Math.round(cx + Math.cos(aa) * (15 + i * 7));
          const az = Math.round(cz + Math.sin(aa) * (15 + i * 7));
          parts.push({
            kind: 'arch', x: ax, z: az, base: baseFor(ax, az) + 1,
            dir: hash2(ax, az, this.seed ^ 99) < 0.5 ? 0 : 1,
          });
        }
        info = { cx, cz, parts, hive: { x: hx, z: hz } };
      }
    }
    this.colonyCache.set(key, info);
    return info;
  }

  // small outpost cabins with working doors, scattered across the safe biomes
  hutCellInfo(cellX, cellZ) {
    const key = `h${cellX},${cellZ}`;
    if (this.colonyCache.has(key)) return this.colonyCache.get(key);
    let info = null;
    if (hash2(cellX * 13 + 5, cellZ * 13 - 9, this.seed ^ 4919) < 0.3) {
      const hx = cellX * 56 + 14 + Math.floor(hash2(cellX, cellZ, this.seed ^ 91) * 28);
      const hz = cellZ * 56 + 14 + Math.floor(hash2(cellX, cellZ, this.seed ^ 92) * 28);
      const biome = this.biomeAt(hx, hz);
      if (biome === 0 || biome === 1) {
        info = { x: hx, z: hz, base: Math.min(this.heightAt(hx, hz), CH - 8) };
      }
    }
    this.colonyCache.set(key, info);
    return info;
  }

  hutsNear(x, z) {
    const list = [];
    const cX = Math.floor(x / 56), cZ = Math.floor(z / 56);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const h = this.hutCellInfo(cX + dx, cZ + dz);
        if (h) list.push(h);
      }
    }
    return list;
  }

  coloniesNear(x, z) {
    const list = [];
    const cX = Math.floor(x / COLONY_CELL), cZ = Math.floor(z / COLONY_CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = this.colonyCellInfo(cX + dx, cZ + dz);
        if (c) list.push(c);
      }
    }
    return list;
  }

  nearestHive(x, z, maxDist) {
    let best = null, bd = maxDist;
    for (const c of this.coloniesNear(x, z)) {
      const d = Math.hypot(c.hive.x - x, c.hive.z - z);
      if (d < bd) { bd = d; best = c.hive; }
    }
    return best;
  }

  // ---------- chunk generation ----------

  getChunk(cx, cz) {
    const key = `${cx},${cz}`;
    let data = this.chunks.get(key);
    if (!data) { data = this.genChunk(cx, cz); this.chunks.set(key, data); }
    return data;
  }

  genChunk(cx, cz) {
    const data = new Uint8Array(CS * CH * CS);
    const ox = cx * CS, oz = cz * CS;
    const idx = (x, y, z) => (y * CS + z) * CS + x;

    for (let lz = 0; lz < CS; lz++) {
      for (let lx = 0; lx < CS; lx++) {
        const x = ox + lx, z = oz + lz;
        const biome = this.biomeAt(x, z);
        const h = Math.min(this.heightAt(x, z), CH - 2);

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === h) id = this.surfaceBlockFor(biome, x, z);
          else if (y > h - 4) id = biome === 2 ? 10 : 1;
          else {
            id = 2;
            const o = hash3(x, y, z, this.seed);
            if (o < 0.008) id = 3;        // glowcrystal vein
            else if (o < 0.028) id = 8;   // xenite ore
          }
          // caves
          if (y >= 4 && y < h - 2 && this.n.noise3D(x * 0.06, y * 0.1, z * 0.06) > 0.58) id = 0;
          data[idx(lx, y, lz)] = id;
        }

        // acid pools
        if (biome === 2 && h < ACID_LEVEL) {
          for (let y = h + 1; y <= ACID_LEVEL; y++) data[idx(lx, y, lz)] = 6;
        }
        // safe water lakes in low terrain
        if ((biome === 0 || biome === 1) && h < WATER_LEVEL) {
          for (let y = h + 1; y <= WATER_LEVEL; y++) data[idx(lx, y, lz)] = 14;
        }

        // floating isles (3D noise, per-column so no chunk seams)
        if (biome === 3) {
          for (let y = 34; y <= 56; y++) {
            const v = this.n.noise3D(x * 0.035, y * 0.06, z * 0.035);
            if (v > 0.45) {
              const above = this.n.noise3D(x * 0.035, (y + 1) * 0.06, z * 0.035);
              data[idx(lx, y, lz)] = v > 0.63 ? 7 : (above <= 0.45 ? 9 : 2);
            }
          }
        }
      }
    }

    // features (spires, fungal trees) — scan a border margin so features can cross chunk edges
    const stamp = (x, y, z, id) => {
      const lx = x - ox, lz = z - oz;
      if (lx >= 0 && lx < CS && lz >= 0 && lz < CS && y >= 0 && y < CH && data[idx(lx, y, lz)] === 0) {
        data[idx(lx, y, lz)] = id;
      }
    };
    for (let z = oz - 3; z < oz + CS + 3; z++) {
      for (let x = ox - 3; x < ox + CS + 3; x++) {
        const biome = this.biomeAt(x, z);
        const r = hash2(x, z, this.seed);
        if (biome === 0 && r < 0.004) {
          // glowcrystal spire
          const h = this.heightAt(x, z);
          const sh = 5 + ((r * 10000) % 9 | 0);
          for (let y = h + 1; y <= h + sh; y++) stamp(x, y, z, 3);
          if (r < 0.002) {
            for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
              for (let y = h + 1; y <= h + (sh >> 1); y++) stamp(x + dx, y, z + dz, 3);
            }
          }
        } else if ((biome === 1 && r > 0.965) || (biome === 0 && r > 0.995)) {
          // giant fungal tree
          const h = this.heightAt(x, z);
          const th = 5 + ((r * 10000) % 4 | 0);
          for (let y = h + 1; y <= h + th; y++) stamp(x, y, z, 4);
          for (let dx = -2; dx <= 2; dx++) {
            for (let dz = -2; dz <= 2; dz++) {
              if (Math.abs(dx) + Math.abs(dz) <= 3) stamp(x + dx, h + th + 1, z + dz, 5);
              if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) stamp(x + dx, h + th + 2, z + dz, 5);
            }
          }
        }
      }
    }

    // Haven Stations — twin 3-story headquarters: wider decks, roomier interiors
    for (const S of STATIONS) {
      if (ox <= S.x + 41 && ox + CS > S.x - 22 && oz <= S.z + 22 && oz + CS > S.z - 22) {
        for (let lz2 = 0; lz2 < CS; lz2++) {
          for (let lx2 = 0; lx2 < CS; lx2++) {
            const x = ox + lx2, z = oz + lz2;
            const dxp = x - S.x, dzp = z - S.z;
            const d = Math.hypot(dxp, dzp);
            const walkway = dxp >= 20 && dxp <= 27 && Math.abs(dzp) <= 2;
            const apron = dxp >= 22 && dxp <= 40 && dzp >= -18 && dzp <= 14;
            if (d > 21 && !walkway && !apron) continue;
            // ground-level landing apron: flat, dry, SOLID — no acid under the elevator
            if (apron) {
              for (let y = 21; y < CH; y++) data[idx(lx2, y, lz2)] = 0; // clear sky column (hills AND floating isles)
              data[idx(lx2, 20, lz2)] = 19; // pad surface
              for (let y = 19; y >= 4; y--) {
                const cur = data[idx(lx2, y, lz2)];
                if (cur === 0 || cur === 6 || cur === 14) data[idx(lx2, y, lz2)] = 19; // fill liquid/void
              }
            }
            // support pylons
            if (d < 2.5 || (Math.abs(Math.abs(dxp) - 15) < 1 && Math.abs(Math.abs(dzp) - 15) < 1)) {
              for (let y = 4; y < S.deckY - 1; y++) {
                if (data[idx(lx2, y, lz2)] === 0) data[idx(lx2, y, lz2)] = 19;
              }
            }
            if (walkway) { // bridge from the deck out to the elevator pad
              data[idx(lx2, S.deckY - 1, lz2)] = 19;
              data[idx(lx2, S.deckY, lz2)] = 18;
            }
            if (d <= 20) {
              data[idx(lx2, S.deckY - 1, lz2)] = 19;
              data[idx(lx2, S.deckY, lz2)] = d < 4 ? 9 : 18;
              if (d > 18.8 && ((x + z) & 2) === 0 && !(Math.abs(dzp) <= 2 && dxp > 12)) {
                data[idx(lx2, S.deckY + 1, lz2)] = 3; // rim lights (kept clear of the walkway)
              }
            }
            // tower: radius 13, three floors of open rooms
            if (d <= 13.2) {
              for (let y = S.deckY + 1; y <= S.deckY + 17 && y < CH; y++) {
                const fy = y - S.deckY;
                // BIG double entrances: wide + tall archways on both east and west faces
                const door = Math.abs(dxp) > 11.5 && Math.abs(dzp) < 3 && fy <= 4;
                // interior stairways (3 wide, glowing rails): east = deck->floor2, west = floor2->floor3
                const stairLane1 = dxp >= 6 && dxp <= 8 && dzp >= -8 && dzp <= -3;
                const stairLane2 = dxp >= -8 && dxp <= -6 && dzp >= -8 && dzp <= -3;
                const rail1 = dxp === 9 && dzp >= -8 && dzp <= -3;
                const rail2 = dxp === -9 && dzp >= -8 && dzp <= -3;
                const inStairLane = stairLane1 || stairLane2 || rail1 || rail2;
                // keep the whole stair approach clear of furniture
                const stairZone = ((dxp >= 5 && dxp <= 10) || (dxp <= -5 && dxp >= -10)) &&
                  dzp >= -11 && dzp <= -2;
                let id = 0;
                if (!door && d > 12) { // outer hull
                  if (fy % 6 === 0) id = 19;
                  else if ((fy === 3 || fy === 9 || fy === 15) && hash3(x, y, z, this.seed ^ 0xF7) < 0.45) id = 11;
                  else id = 18;
                } else if (d <= 12) {
                  const wallFy = fy % 6;
                  if (stairLane1 && fy === -dzp - 2) id = 19;       // steps rise from room center: fy 1..6
                  else if (stairLane2 && fy === -dzp + 4) id = 19;  // upper flight: fy 7..12
                  else if (rail1 && fy === -dzp - 1) id = 3;        // glowcrystal handrails light the way
                  else if (rail2 && fy === -dzp + 5) id = 3;
                  else if ((fy === 6 || fy === 12) &&
                      !(Math.abs(dxp) < 2 && Math.abs(dzp) < 2) &&
                      !(fy === 6 && stairLane1 && dzp <= -4) &&
                      !(fy === 12 && stairLane2 && dzp <= -4)) {
                    id = 19; // floor slabs: center shaft + stairwell openings
                  } else if (wallFy >= 1 && wallFy <= 4 && !stairZone) {
                    const inWall = dzp === 0 && Math.abs(dxp) > 2 && Math.abs(dxp) < 12 &&
                      Math.abs(dxp) !== 5 && Math.abs(dxp) !== 6;
                    if (inWall) id = 18;
                    else if (wallFy === 1 && d > 10.4 && d <= 11.6 && hash2(x, z, this.seed ^ 0xD5) < 0.35) id = 19;
                    else if (wallFy === 2 && d > 10.4 && d <= 11.6 && hash2(x, z, this.seed ^ 0xD5) < 0.35 &&
                             hash2(x, z, this.seed ^ 0xD6) < 0.6) id = 20;
                  }
                }
                data[idx(lx2, y, lz2)] = id;
              }
              if (S.deckY + 18 < CH) data[idx(lx2, S.deckY + 18, lz2)] = 19; // roof
            }
            // antenna mast up to the beacon
            if (dxp === 0 && dzp === 0) {
              for (let y = S.deckY + 18; y <= Math.min(S.deckY + 23, CH - 1); y++) data[idx(lx2, y, lz2)] = 8;
            }
            // oxygen cores at the heart of every floor
            if (d < 1.3) {
              for (const fy of [1, 7, 13]) {
                const y = S.deckY + fy;
                if (y < CH) {
                  data[idx(lx2, y, lz2)] = 13;
                  this.registerAtmo(x, y, z);
                }
              }
            }
          }
        }
      }
    }

    // outpost cabins with doors
    for (const hut of this.hutsNear(ox + 8, oz + 8)) {
      if (hut.x + 4 < ox || hut.x - 4 >= ox + CS || hut.z + 4 < oz || hut.z - 4 >= oz + CS) continue;
      for (let lz2 = 0; lz2 < CS; lz2++) {
        for (let lx2 = 0; lx2 < CS; lx2++) {
          const x = ox + lx2, z = oz + lz2;
          const dxp = x - hut.x, dzp = z - hut.z;
          if (Math.abs(dxp) > 3 || Math.abs(dzp) > 3) continue;
          const b = hut.base;
          data[idx(lx2, b, lz2)] = 9; // moss floor
          const perim = Math.abs(dxp) === 3 || Math.abs(dzp) === 3;
          for (let y = b + 1; y <= b + 3 && y < CH; y++) {
            if (dzp === 3 && dxp === 0 && y <= b + 2) { data[idx(lx2, y, lz2)] = 16; continue; } // the door
            if (perim) {
              data[idx(lx2, y, lz2)] = (y === b + 2 && hash3(x, y, z, this.seed ^ 0xE1) < 0.3) ? 11 : 2;
            } else {
              data[idx(lx2, y, lz2)] = 0; // hollow interior
            }
          }
          if (b + 4 < CH) data[idx(lx2, b + 4, lz2)] = 10; // roof
          if (dxp === 0 && dzp === 0 && b + 3 < CH) data[idx(lx2, b + 3, lz2)] = 15; // ceiling lamp
        }
      }
    }

    // alien colonies (analytic per-column so structures cross chunk borders seamlessly)
    for (const col of this.coloniesNear(ox + 8, oz + 8)) {
      for (const part of col.parts) {
        const R = part.kind === 'spire' ? 3
          : part.kind === 'pillar' ? 1
          : part.kind === 'arch' ? 3
          : Math.ceil(part.r) + 2;
        if (part.x + R < ox || part.x - R >= ox + CS || part.z + R < oz || part.z - R >= oz + CS) continue;
        for (let lz2 = 0; lz2 < CS; lz2++) {
          for (let lx2 = 0; lx2 < CS; lx2++) {
            const x = ox + lx2, z = oz + lz2;
            const dxp = x - part.x, dzp = z - part.z;
            const d = Math.hypot(dxp, dzp);
            if (part.kind === 'spire') {
              if (d < 1.3) {
                for (let y = part.base; y < Math.min(part.base + 14, CH); y++) data[idx(lx2, y, lz2)] = 3;
              } else if (d < 2.4) {
                for (let y = part.base; y < Math.min(part.base + 2, CH); y++) data[idx(lx2, y, lz2)] = 8;
              }
            } else if (part.kind === 'pillar') {
              if (x === part.x && z === part.z) {
                for (let y = part.base; y < Math.min(part.base + 6, CH); y++) data[idx(lx2, y, lz2)] = 2;
                if (part.base + 6 < CH) data[idx(lx2, part.base + 6, lz2)] = 3; // glowing capital
              }
            } else if (part.kind === 'arch') {
              const u = part.dir === 0 ? dxp : dzp;
              const v = part.dir === 0 ? dzp : dxp;
              if (v === 0 && Math.abs(u) <= 2) {
                if (Math.abs(u) === 2) { // columns, weathered with moss
                  for (let y = part.base; y < Math.min(part.base + 5, CH); y++) {
                    data[idx(lx2, y, lz2)] = hash3(x, y, z, this.seed ^ 0xA7) < 0.25 ? 9 : 2;
                  }
                }
                if (Math.abs(u) === 1 && part.base + 5 < CH) data[idx(lx2, part.base + 5, lz2)] = 2; // arch shoulder
                if (u === 0 && part.base + 6 < CH) data[idx(lx2, part.base + 6, lz2)] = 2;           // keystone
              }
            } else if (part.kind === 'dome') {
              if (d > part.r) continue;
              for (let y = part.base; y <= part.base + part.r && y < CH; y++) {
                const dy = y - part.base;
                const rr = d * d + dy * dy;
                if (rr >= part.r * part.r) continue;
                let id = 0; // hollow interior
                const door = dzp > part.r - 2.8 && Math.abs(dxp) < 1.4 && dy < 3;
                if (!door && rr > (part.r - 1.6) * (part.r - 1.6)) {
                  id = hash3(x, y, z, this.seed ^ 0xD0) < 0.22 ? 11 : 10; // glass windows in obsidian
                }
                if (d < 0.9 && dy < 3) id = 3; // interior glow lamp
                data[idx(lx2, y, lz2)] = id;
              }
            } else { // hive — hollow cone the hostiles crawl out of
              for (let y = part.base; y <= part.base + part.h && y < CH; y++) {
                const rr = part.r * (1 - (y - part.base) / part.h);
                if (d >= rr + 0.8) continue;
                const door = dzp > 0 && Math.abs(dxp) < 1.4 && y < part.base + 3;
                let id = 0;
                if (!door && d >= rr - 1.7) id = 10;
                data[idx(lx2, y, lz2)] = id;
              }
              if (d < part.r + 1.4 && d > part.r + 0.2 && part.base + 1 < CH) {
                data[idx(lx2, part.base + 1, lz2)] = 5; // glowing warning ring
              }
            }
          }
        }
      }
    }

    // apply player edits belonging to this chunk
    for (const [k, id] of this.edits) {
      const [x, y, z] = k.split(',').map(Number);
      if (x >= ox && x < ox + CS && z >= oz && z < oz + CS && y >= 0 && y < CH) {
        data[idx(x - ox, y, z - oz)] = id;
      }
    }
    return data;
  }

  // ---------- block access ----------

  getBlock(x, y, z) {
    if (y < 0) return 2;
    if (y >= CH) return 0;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const data = this.getChunk(cx, cz);
    return data[(y * CS + (z - cz * CS)) * CS + (x - cx * CS)];
  }

  isSolid(x, y, z) {
    const def = BLOCKS[this.getBlock(x, y, z)];
    return !!(def && def.solid);
  }

  occl(p) {
    const def = BLOCKS[this.getBlock(p[0], p[1], p[2])];
    return def && def.solid && !def.trans ? 1 : 0;
  }

  registerAtmo(x, y, z) {
    const k = `${x},${y},${z}`;
    if (this.atmoKeys.has(k)) return;
    this.atmoKeys.add(k);
    this.atmo.push([x, y, z]);
  }

  setBlock(x, y, z, id) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0 || y >= CH) return;
    const key = `${x},${y},${z}`;
    const prev = this.getBlock(x, y, z);
    this.edits.set(key, id);
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const data = this.chunks.get(`${cx},${cz}`);
    if (data) data[(y * CS + (z - cz * CS)) * CS + (x - cx * CS)] = id;

    if (prev === ATMO_ID) this.atmo = this.atmo.filter(p => p[0] !== x || p[1] !== y || p[2] !== z);
    if (id === ATMO_ID) this.atmo.push([x, y, z]);

    this.markDirty(cx, cz);
    const lx = x - cx * CS, lz = z - cz * CS;
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CS - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CS - 1) this.markDirty(cx, cz + 1);
  }

  markDirty(cx, cz) {
    if (this.meshes.has(`${cx},${cz}`)) this.dirty.add(`${cx},${cz}`);
  }

  surfaceHeight(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    for (let y = CH - 1; y >= 0; y--) {
      const def = BLOCKS[this.getBlock(x, y, z)];
      if (def && def.solid) return y;
    }
    return 0;
  }

  nearAtmo(pos, radius) {
    const r2 = radius * radius;
    for (const [x, y, z] of this.atmo) {
      const dx = pos.x - (x + 0.5), dy = pos.y - y, dz = pos.z - (z + 0.5);
      if (dx * dx + dy * dy + dz * dz < r2) return true;
    }
    return false;
  }

  // ---------- streaming + meshing ----------

  update(playerPos, budget = 2) {
    const pcx = Math.floor(playerPos.x / CS), pcz = Math.floor(playerPos.z / CS);
    // remesh dirty chunks first
    let built = 0;
    for (const key of this.dirty) {
      if (built >= budget) break;
      this.dirty.delete(key);
      const [cx, cz] = key.split(',').map(Number);
      this.buildMesh(cx, cz);
      built++;
    }
    // load new chunks nearest-first
    if (built < budget) {
      const wanted = [];
      for (let dz = -this.renderDist; dz <= this.renderDist; dz++) {
        for (let dx = -this.renderDist; dx <= this.renderDist; dx++) {
          const cx = pcx + dx, cz = pcz + dz;
          if (!this.meshes.has(`${cx},${cz}`)) wanted.push([dx * dx + dz * dz, cx, cz]);
        }
      }
      wanted.sort((a, b) => a[0] - b[0]);
      for (const [, cx, cz] of wanted) {
        if (built >= budget) break;
        this.buildMesh(cx, cz);
        built++;
      }
    }
    // unload distant chunks
    for (const [key, meshes] of this.meshes) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > this.renderDist + 2) {
        for (const m of meshes) { this.scene.remove(m); m.geometry.dispose(); }
        this.meshes.delete(key);
        this.chunks.delete(key); // regenerated deterministically; edits survive in this.edits
      }
    }
  }

  buildMesh(cx, cz) {
    const key = `${cx},${cz}`;
    const old = this.meshes.get(key);
    if (old) for (const m of old) { this.scene.remove(m); m.geometry.dispose(); }

    this.getChunk(cx, cz);
    const ox = cx * CS, oz = cz * CS;
    const buckets = {
      opaque: { pos: [], nrm: [], col: [], idx: [] },
      glow:   { pos: [], nrm: [], col: [], idx: [] },
      trans:  { pos: [], nrm: [], col: [], idx: [] },
    };

    for (let y = 0; y < CH; y++) {
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const id = this.getBlock(ox + lx, y, oz + lz);
          if (id === 0) continue;
          const def = BLOCKS[id];
          const bucket = def.trans ? buckets.trans : (def.glow ? buckets.glow : buckets.opaque);
          const vary = 1 + (hash3(ox + lx, y, oz + lz, this.seed ^ 0x5f5f) - 0.5) * 0.14;

          for (const face of FACES) {
            const nid = this.getBlock(ox + lx + face.dir[0], y + face.dir[1], oz + lz + face.dir[2]);
            const ndef = BLOCKS[nid];
            const visible = nid === 0 || (!ndef.solid && nid !== id) || (ndef.trans && nid !== id);
            if (!visible) continue;

            const base = bucket.pos.length / 3;
            const fullBright = def.glow || def.trans;
            const shade = fullBright ? 1 : face.shade;

            // per-corner ambient occlusion — soft shadows in corners for a real 3D look
            const np = [ox + lx + face.dir[0], y + face.dir[1], oz + lz + face.dir[2]];
            const aos = [];
            for (const c of face.corners) {
              if (fullBright) { aos.push(3); continue; }
              const su = c[face.u] ? 1 : -1, sv = c[face.v] ? 1 : -1;
              const p1 = [...np]; p1[face.u] += su;
              const p2 = [...np]; p2[face.v] += sv;
              const p3 = [...np]; p3[face.u] += su; p3[face.v] += sv;
              const s1 = this.occl(p1), s2 = this.occl(p2);
              aos.push(s1 && s2 ? 0 : 3 - (s1 + s2 + this.occl(p3)));
            }
            for (let ci = 0; ci < 4; ci++) {
              const c = face.corners[ci];
              const ao = 0.55 + 0.15 * aos[ci];
              bucket.pos.push(lx + c[0], y + c[1], lz + c[2]);
              bucket.nrm.push(...face.dir);
              bucket.col.push(
                Math.min(1, def.color[0] * shade * vary * ao),
                Math.min(1, def.color[1] * shade * vary * ao),
                Math.min(1, def.color[2] * shade * vary * ao),
              );
            }
            // pick the quad diagonal that follows the AO gradient (avoids banding)
            if (aos[0] + aos[3] > aos[1] + aos[2]) {
              bucket.idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
            } else {
              bucket.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
            }
          }
        }
      }
    }

    const meshes = [];
    const make = (b, material) => {
      if (b.idx.length === 0) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setIndex(b.idx);
      const mesh = new THREE.Mesh(g, material);
      mesh.position.set(ox, 0, oz);
      this.scene.add(mesh);
      meshes.push(mesh);
    };
    make(buckets.opaque, this.matOpaque);
    make(buckets.glow, this.matGlow);
    make(buckets.trans, this.matTrans);
    this.meshes.set(key, meshes);
  }
}

// Voxel raycast (Amanatides & Woo DDA). Returns {x,y,z,nx,ny,nz} or null.
export function raycast(world, origin, dir, maxDist) {
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = Math.sign(dir.x), stepY = Math.sign(dir.y), stepZ = Math.sign(dir.z);
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;
  let tMaxX = stepX > 0 ? (x + 1 - origin.x) * tDeltaX : stepX < 0 ? (origin.x - x) * tDeltaX : Infinity;
  let tMaxY = stepY > 0 ? (y + 1 - origin.y) * tDeltaY : stepY < 0 ? (origin.y - y) * tDeltaY : Infinity;
  let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) * tDeltaZ : stepZ < 0 ? (origin.z - z) * tDeltaZ : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;

  while (t <= maxDist) {
    const def = BLOCKS[world.getBlock(x, y, z)];
    if (def && def.solid) return { x, y, z, nx, ny, nz };
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
    }
  }
  return null;
}
