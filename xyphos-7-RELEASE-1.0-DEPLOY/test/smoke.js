// Multiplayer smoke test: two raw-socket WebSocket clients join, move, edit blocks, chat.
// Run with the server up: node test/smoke.js
import net from 'net';
import crypto from 'crypto';

const PORT = process.env.PORT || 3000;

function wsClient(name) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(PORT, '127.0.0.1');
    const key = crypto.randomBytes(16).toString('base64');
    const messages = [];
    const waiters = [];
    let buf = Buffer.alloc(0);
    let handshaken = false;

    sock.on('connect', () => {
      sock.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    sock.on('error', reject);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!handshaken) {
        const i = buf.indexOf('\r\n\r\n');
        if (i === -1) return;
        const head = buf.subarray(0, i).toString();
        if (!/101/.test(head)) return reject(new Error('handshake failed: ' + head.split('\r\n')[0]));
        buf = buf.subarray(i + 4);
        handshaken = true;
        resolve(api);
      }
      // parse server frames (unmasked)
      while (buf.length >= 2) {
        const op = buf[0] & 0x0f;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (op === 1) {
          const m = JSON.parse(payload.toString());
          messages.push(m);
          for (let w = waiters.length - 1; w >= 0; w--) {
            if (waiters[w].pred(m)) { clearTimeout(waiters[w].to); waiters[w].res(m); waiters.splice(w, 1); }
          }
        }
      }
    });

    const api = {
      name, messages,
      send(o) {
        const payload = Buffer.from(JSON.stringify(o));
        const mask = crypto.randomBytes(4);
        const masked = Buffer.from(payload);
        for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
        let header;
        if (payload.length < 126) header = Buffer.from([0x81, 0x80 | payload.length]);
        else { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 0x80 | 126; header.writeUInt16BE(payload.length, 2); }
        sock.write(Buffer.concat([header, mask, masked]));
      },
      wait(pred, label, ms = 3000) {
        const hit = messages.find(pred);
        if (hit) return Promise.resolve(hit);
        return new Promise((res, rej) => {
          const to = setTimeout(() => rej(new Error(`timeout waiting for: ${label} (${name})`)), ms);
          waiters.push({ pred, res, to });
        });
      },
      end() { sock.destroy(); },
    };
  });
}

const ok = (label) => console.log('  ✓', label);

try {
  const a = await wsClient('Alpha');
  const b = await wsClient('Beta');
  ok('websocket handshake (x2)');

  a.send({ t: 'join', name: 'Alpha' });
  const initA = await a.wait((m) => m.t === 'init', 'init for Alpha');
  if (typeof initA.seed !== 'number' || typeof initA.time !== 'number') throw new Error('bad init payload');
  ok(`Alpha joined (seed=${initA.seed})`);

  b.send({ t: 'join', name: 'Beta' });
  const initB = await b.wait((m) => m.t === 'init', 'init for Beta');
  if (initB.seed !== initA.seed) throw new Error('seed mismatch between clients');
  if (!initB.players.some((p) => p.name === 'Alpha')) throw new Error('Beta init missing Alpha in player list');
  ok('Beta joined, sees Alpha in player list, same world seed');
  await a.wait((m) => m.t === 'chat' && /Beta landed/.test(m.msg), 'join announcement');
  ok('join announcement broadcast');

  a.send({ t: 'pos', p: [1.5, 30, 2.5], ry: 0.7 });
  const pm = await b.wait((m) => m.t === 'player' && m.p && m.p[0] === 1.5, 'position relay');
  if (pm.name !== 'Alpha') throw new Error('wrong player name in pos relay');
  ok('position relayed Alpha -> Beta');

  a.send({ t: 'set', x: 5, y: 20, z: 5, id: 3 });
  await b.wait((m) => m.t === 'set' && m.x === 5 && m.y === 20 && m.z === 5 && m.id === 3, 'block edit relay');
  ok('block edit relayed Alpha -> Beta');

  b.send({ t: 'chat', msg: 'hello from orbit' });
  await a.wait((m) => m.t === 'chat' && m.msg === 'hello from orbit' && m.from === 'Beta', 'chat relay');
  ok('chat relayed Beta -> Alpha');

  // reconnect: new client must receive the stored edit
  const c = await wsClient('Gamma');
  c.send({ t: 'join', name: 'Gamma' });
  const initC = await c.wait((m) => m.t === 'init', 'init for Gamma');
  if (initC.edits['5,20,5'] !== 3) throw new Error('edit not persisted in world state');
  ok('world edits persist for late joiners');

  a.end();
  await b.wait((m) => m.t === 'leave', 'leave broadcast');
  ok('disconnect broadcast');

  b.end(); c.end();
  console.log('\nALL SMOKE TESTS PASSED');
  process.exit(0);
} catch (e) {
  console.error('\nSMOKE TEST FAILED:', e.message);
  process.exit(1);
}
