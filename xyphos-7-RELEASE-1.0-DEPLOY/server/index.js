// XYPHOS-7 server — zero dependencies (plain Node http + minimal WebSocket implementation).
// Run: node server/index.js
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(__dirname, '../client');
const PORT = process.env.PORT || 3000;
const WORLD_FILE = path.join(__dirname, 'world.json');
const DAY_LENGTH = 600; // seconds per day/night cycle
const THREE_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js';

// ---- world state (seed + block edits), persisted to disk ----
let world = { seed: Math.floor(Math.random() * 1e9), edits: {} };
if (fs.existsSync(WORLD_FILE)) {
  try { world = JSON.parse(fs.readFileSync(WORLD_FILE, 'utf8')); } catch { /* fresh world */ }
}
let dirty = false;
setInterval(() => {
  if (dirty) { fs.writeFileSync(WORLD_FILE, JSON.stringify(world)); dirty = false; }
}, 15000);

// ---- static file server ----
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';

  // three.js: serve local copy if `npm install three` was run, else redirect to CDN
  if (urlPath === '/vendor/three.module.js') {
    const local = path.resolve(__dirname, '../node_modules/three/build/three.module.js');
    if (fs.existsSync(local)) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return fs.createReadStream(local).pipe(res);
    }
    res.writeHead(302, { Location: THREE_CDN });
    return res.end();
  }

  const file = path.normalize(path.join(CLIENT_DIR, urlPath));
  if (!file.startsWith(CLIENT_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache, no-store, must-revalidate', // always serve fresh game code
    });
    res.end(data);
  });
});

// ---- minimal RFC6455 WebSocket implementation ----
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class WSConn {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.frags = [];
    this.closed = false;
    this.onmessage = null;
    this.onclose = null;
    socket.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.parse(); });
    socket.on('close', () => this.emitClose());
    socket.on('error', () => this.emitClose());
  }
  emitClose() {
    if (!this.closed) { this.closed = true; this.onclose && this.onclose(); }
  }
  parse() {
    while (true) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = b0 & 0x80, op = b0 & 0x0f;
      const masked = b1 & 0x80;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2)); off = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buf.length < off + maskLen + len) return;
      let payload = this.buf.subarray(off + maskLen, off + maskLen + len);
      if (masked) {
        const mask = this.buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      this.buf = this.buf.subarray(off + maskLen + len);
      if (op === 8) { this.close(); return; }
      if (op === 9) { this.sendFrame(10, payload); continue; }   // ping -> pong
      if (op === 10) continue;                                    // pong
      if (op === 1 || op === 2 || op === 0) {
        if (op === 1 || op === 2) this.curOp = op;
        this.frags.push(payload);
        if (fin) {
          const buf = Buffer.concat(this.frags);
          this.frags = [];
          if (this.curOp === 2) this.onbinary && this.onbinary(buf); // voice packets
          else this.onmessage && this.onmessage(buf.toString('utf8'));
        }
      }
    }
  }
  sendFrame(op, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | op, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | op; header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | op; header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }
  send(str) { this.sendFrame(1, Buffer.from(str, 'utf8')); }
  sendBin(buf) { this.sendFrame(2, buf); }
  close() {
    if (!this.closed) { try { this.sendFrame(8, Buffer.alloc(0)); } catch { /* noop */ } }
    this.socket.end();
    this.emitClose();
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  handleConnection(new WSConn(socket));
});

// ---- game protocol ----
const START = Date.now();
const timeNow = () => ((Date.now() - START) / 1000) % DAY_LENGTH;

let nextId = 1;
const clients = new Map(); // WSConn -> {id, name, p, ry}

function bc(msg, except) {
  const s = JSON.stringify(msg);
  for (const [ws] of clients) if (ws !== except && !ws.closed) ws.send(s);
}

function handleConnection(ws) {
  ws.onmessage = (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const c = clients.get(ws);

    if (!c) {
      if (m.t !== 'join') return;
      const id = nextId++;
      const name = String(m.name || 'Explorer').slice(0, 16);
      clients.set(ws, { id, name, skin: (m.skin | 0) % 4, p: [8, 40, 8], ry: 0 });
      ws.send(JSON.stringify({
        t: 'init', id, seed: world.seed, time: timeNow(), edits: world.edits,
        players: [...clients.values()].filter((o) => o.id !== id),
      }));
      bc({ t: 'chat', from: '«system»', msg: `${name} landed on Xyphos-7` }, ws);
      return;
    }

    if (m.t === 'pos') {
      c.p = m.p; c.ry = m.ry;
      bc({ t: 'player', id: c.id, name: c.name, skin: c.skin, p: m.p, ry: m.ry }, ws);
    } else if (m.t === 'set') {
      const x = m.x | 0, y = m.y | 0, z = m.z | 0, id = m.id | 0;
      if (y < 0 || y > 63 || id < 0 || id > 13) return;
      world.edits[`${x},${y},${z}`] = id;
      dirty = true;
      bc({ t: 'set', x, y, z, id }, ws);
    } else if (m.t === 'chat') {
      bc({ t: 'chat', from: c.name, id: c.id, msg: String(m.msg || '').slice(0, 140) });
    } else if (m.t === 'report') {
      const r = { time: new Date().toISOString(), byId: c.id, by: c.name,
                  againstId: m.id, against: m.name, msg: String(m.msg || '').slice(0, 140) };
      fs.appendFileSync(path.join(__dirname, 'reports.log'), JSON.stringify(r) + '\n');
      console.log('REPORT', r); // optional: POST this to a Discord webhook
    } else if (m.t === 'vseat' || m.t === 'vpos' || m.t === 'hit' || m.t === 'died') {
      bc({ ...m, id: c.id }, ws); // vehicles, friendly-fire hits, team-kill reports
    }
  };

  // voice chat: relay raw audio to everyone else, tagged with the sender id
  ws.onbinary = (buf) => {
    const c = clients.get(ws);
    if (!c || buf.length > 8192) return;
    const packet = Buffer.concat([Buffer.from([c.id & 0xff, (c.id >> 8) & 0xff]), buf]);
    for (const [ows] of clients) {
      if (ows !== ws && !ows.closed) ows.sendBin(packet);
    }
  };

  ws.onclose = () => {
    const c = clients.get(ws);
    if (c) {
      clients.delete(ws);
      bc({ t: 'leave', id: c.id });
      bc({ t: 'chat', from: '«system»', msg: `${c.name} left the planet` });
    }
  };
}

setInterval(() => bc({ t: 'time', time: timeNow() }), 10000);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  !! Port ${PORT} is already in use — an older copy of the server is probably still running.`);
    console.error(`  Fix: run    pkill -f "server/index.js"    then start this again.\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, () => {
  console.log('\n  XYPHOS-7 server running — RELEASE 1.0');
  console.log(`  Local:   http://localhost:${PORT}`);
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family === 'IPv4' && !i.internal) {
        console.log(`  Network: http://${i.address}:${PORT}  <- share with friends on your wifi`);
      }
    }
  }
  console.log('');
});
