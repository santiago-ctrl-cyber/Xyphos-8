// First-person player: low-gravity physics + AABB voxel collision + swimming.
import * as THREE from 'three';
import { BLOCKS } from './blocks.js';

const GRAVITY = 14;     // ~60% of Earth-ish feel
const JUMP = 6.8;
const WALK = 4.5, SPRINT = 7.2;

export class Player {
  constructor(spawn) {
    this.pos = spawn.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.landImpact = 0; // set on hard landing, consumed by main.js
    this.W = 0.3;        // half-width
    this.H = 1.8;        // height
    this.EYE = 1.62;
    this.inLiquid = false;
  }

  update(dt, input, world) {
    // horizontal movement intent (camera-relative, analog: mz forward+, mx strafe-right+)
    const speed = input.sprint ? SPRINT : WALK;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let fx = -s * input.mz + c * input.mx;
    let fz = -c * input.mz - s * input.mx;
    const len = Math.hypot(fx, fz);
    if (len > 1) { fx /= len; fz /= len; }
    fx *= speed; fz *= speed;

    // liquid check (water is swimmable + safe, acid is swimmable + painful)
    const feetDef = BLOCKS[world.getBlock(this.pos.x, this.pos.y + 0.3, this.pos.z)];
    const headDef = BLOCKS[world.getBlock(this.pos.x, this.pos.y + 1.4, this.pos.z)];
    this.inLiquid = !!((feetDef && feetDef.liquid) || (headDef && headDef.liquid));

    const accel = Math.min(1, dt * (this.onGround ? 12 : 4));
    this.vel.x += (fx * (this.inLiquid ? 0.6 : 1) - this.vel.x) * accel;
    this.vel.z += (fz * (this.inLiquid ? 0.6 : 1) - this.vel.z) * accel;

    if (this.inLiquid) {
      // buoyant: sink slowly, hold jump to swim up
      this.vel.y = Math.max(-2.2, this.vel.y - 3.5 * dt);
      if (input.jump) this.vel.y = Math.min(this.vel.y + 18 * dt, 3.0);
    } else {
      if (input.jump && this.onGround) this.vel.y = JUMP;
      this.vel.y = Math.max(-40, this.vel.y - GRAVITY * dt);
    }

    const prevVy = this.vel.y;
    this.onGround = false;
    this.moveAxis('x', this.vel.x * dt, world);
    this.moveAxis('z', this.vel.z * dt, world);
    this.moveAxis('y', this.vel.y * dt, world);
    if (this.onGround && prevVy < -9 && !this.inLiquid) this.landImpact = -prevVy; // falls hurt sooner
  }

  moveAxis(axis, amount, world) {
    if (amount === 0) return;
    this.pos[axis] += amount;
    const minX = Math.floor(this.pos.x - this.W), maxX = Math.floor(this.pos.x + this.W);
    const minY = Math.floor(this.pos.y),          maxY = Math.floor(this.pos.y + this.H);
    const minZ = Math.floor(this.pos.z - this.W), maxZ = Math.floor(this.pos.z + this.W);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (!world.isSolid(x, y, z)) continue;
          if (axis === 'x') {
            this.pos.x = amount > 0 ? x - this.W - 0.001 : x + 1 + this.W + 0.001;
            this.vel.x = 0;
          } else if (axis === 'z') {
            this.pos.z = amount > 0 ? z - this.W - 0.001 : z + 1 + this.W + 0.001;
            this.vel.z = 0;
          } else {
            if (amount < 0) { this.pos.y = y + 1; this.onGround = true; }
            else { this.pos.y = y - this.H - 0.001; }
            this.vel.y = 0;
          }
          return;
        }
      }
    }
  }

  eye() {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.EYE, this.pos.z);
  }
}
