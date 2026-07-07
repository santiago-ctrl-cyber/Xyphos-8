// WebSocket networking + remote player avatars.
import * as THREE from 'three';

export const SKINS = [
  { name: 'VOID RANGER', color: 0x35d0c8 },
  { name: 'SOLAR FLARE', color: 0xff8c3a },
  { name: 'NEBULA GHOST', color: 0xb18aff },
  { name: 'TITAN FROST', color: 0xeef4ff },
];

function makeNameSprite(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 30px Courier New';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#23e8d0';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#c8fff5';
  ctx.fillText(name, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(2.2, 0.55, 1);
  return sprite;
}

class RemotePlayer {
  constructor(scene, name, skin) {
    this.scene = scene;
    this.group = new THREE.Group();

    const suit = new THREE.MeshLambertMaterial({ color: (SKINS[skin] || SKINS[0]).color });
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
    const tag = makeNameSprite(name);
    tag.position.y = 2.2;

    this.group.add(body, legL, legR, head, visor, tag);
    scene.add(this.group);

    this.from = new THREE.Vector3();
    this.to = new THREE.Vector3();
    this.fromRy = 0; this.toRy = 0;
    this.t = 1;
    this.initialized = false;
  }

  setTarget(p, ry) {
    if (!this.initialized) {
      this.group.position.set(p[0], p[1], p[2]);
      this.group.rotation.y = ry;
      this.initialized = true;
    }
    this.from.copy(this.group.position);
    this.to.set(p[0], p[1], p[2]);
    this.fromRy = this.group.rotation.y;
    this.toRy = ry;
    this.t = 0;
  }

  update(dt) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / 0.12);
    this.group.position.lerpVectors(this.from, this.to, this.t);
    let d = this.toRy - this.fromRy;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.group.rotation.y = this.fromRy + d * this.t;
  }

  dispose() {
    this.scene.remove(this.group);
  }
}

export class Net {
  constructor(scene) {
    this.scene = scene;
    this.players = new Map(); // id -> RemotePlayer
    this.ws = null;
  }

  connect(name, cbs, skin = 0) {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.ws = new WebSocket(`${proto}://${location.host}`);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.send({ t: 'join', name, skin });
    this.ws.onclose = () => cbs.onClose && cbs.onClose();
    this.ws.onerror = () => cbs.onClose && cbs.onClose();
    this.ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) { // voice packet
        cbs.onVoice && cbs.onVoice(e.data);
        return;
      }
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      switch (m.t) {
        case 'init':
          for (const p of m.players) this.upsert(p.id, p.name, p.p, p.ry, p.skin);
          cbs.onInit(m);
          break;
        case 'player':
          this.upsert(m.id, m.name, m.p, m.ry, m.skin);
          break;
        case 'hit': cbs.onHit && cbs.onHit(m); break;
        case 'died': cbs.onDied && cbs.onDied(m); break;
        case 'leave': {
          const rp = this.players.get(m.id);
          if (rp) { rp.dispose(); this.players.delete(m.id); }
          break;
        }
        case 'set': cbs.onSet(m); break;
        case 'chat': cbs.onChat(m.from, m.msg, m.id); break;
        case 'time': cbs.onTime(m.time); break;
        case 'vseat': cbs.onVseat && cbs.onVseat(m); break;
        case 'vpos': cbs.onVpos && cbs.onVpos(m); break;
      }
    };
  }

  upsert(id, name, p, ry, skin) {
    let rp = this.players.get(id);
    if (!rp) { rp = new RemotePlayer(this.scene, name || '???', skin || 0); this.players.set(id, rp); }
    rp.setTarget(p, ry || 0);
  }

  update(dt) {
    for (const rp of this.players.values()) rp.update(dt);
  }

  send(o) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o));
  }

  sendPos(pos, ry) {
    this.send({ t: 'pos', p: [+pos.x.toFixed(2), +pos.y.toFixed(2), +pos.z.toFixed(2)], ry: +ry.toFixed(2) });
  }

  sendSet(x, y, z, id) { this.send({ t: 'set', x, y, z, id }); }
  sendChat(msg) { this.send({ t: 'chat', msg }); }
  sendVoice(int16) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(int16);
  }
}
