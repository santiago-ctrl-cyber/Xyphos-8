// Procedural sound effects via WebAudio — no audio files needed.
export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicEnabled = true;
    this.jet = null;
    this._noise = null;
    this.lastGrunt = 0;
    this._music = null;
  }
  init() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  on() { return this.enabled && this.ctx; }
  get t() { return this.ctx.currentTime; }
  out(gainVal, dur) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, this.t);
    g.gain.exponentialRampToValueAtTime(0.0008, this.t + dur);
    g.connect(this.ctx.destination);
    return g;
  }
  osc(type, f0, f1, dur, gain) {
    if (!this.on()) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, this.t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), this.t + dur);
    o.connect(this.out(gain, dur));
    o.start();
    o.stop(this.t + dur + 0.02);
  }
  noiseBuf() {
    if (!this._noise) {
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this._noise = b;
    }
    return this._noise;
  }
  noise(dur, gain, f0, f1) {
    if (!this.on()) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, this.t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), this.t + dur);
    s.connect(f);
    f.connect(this.out(gain, dur));
    s.start();
    s.stop(this.t + dur + 0.02);
  }
  // --- effects ---
  laser()  { this.osc('sawtooth', 1600, 180, 0.13, 0.12); this.osc('square', 2400, 300, 0.08, 0.05); }
  mg()     { this.osc('sawtooth', 1300, 420, 0.055, 0.06); } // rapid light zap
  mine()   { this.noise(0.12, 0.14, 1200, 200); }
  place()  { this.osc('triangle', 260, 180, 0.07, 0.15); }
  grunt()  { // player takes a hit
    const now = performance.now();
    if (now - this.lastGrunt < 250) return;
    this.lastGrunt = now;
    this.osc('sawtooth', 145, 65, 0.22, 0.25);
    this.noise(0.16, 0.12, 500, 120);
  }
  kill()   { this.noise(0.45, 0.3, 900, 60); this.osc('sine', 220, 40, 0.4, 0.18); }
  pickup() { this.osc('sine', 620, 1240, 0.12, 0.15); }
  rocket() { // proper launch blast: crack + thump + whoosh tail
    this.noise(0.1, 0.5, 5000, 1500);         // ignition crack
    this.osc('sine', 140, 28, 0.55, 0.55);    // launch thump
    this.noise(0.8, 0.4, 2800, 100);          // exhaust whoosh
    this.osc('sawtooth', 320, 45, 0.4, 0.14);
  }
  explosion() { // deep cinematic boom with long rumble tail
    this.noise(0.12, 0.6, 5200, 900);         // initial crack
    this.osc('sine', 72, 16, 1.3, 0.6);       // sub-bass boom
    this.noise(1.6, 0.55, 2000, 35);          // rolling rumble
    this.osc('square', 130, 22, 0.5, 0.1);
  }
  splash() { this.noise(0.35, 0.3, 2400, 300); this.osc('sine', 300, 80, 0.25, 0.1); }
  growl() { // something monstrous is close
    this.osc('sawtooth', 85, 45, 0.7, 0.16);
    this.osc('sawtooth', 63, 38, 0.7, 0.12);
    this.noise(0.6, 0.08, 300, 90);
  }
  squeal() { // layered alien death shriek
    const p = 0.85 + Math.random() * 0.35; // every death sounds a little different
    this.osc('sawtooth', 950 * p, 240 * p, 0.4, 0.16);
    this.osc('square', 1500 * p, 480 * p, 0.26, 0.07);
    this.osc('sawtooth', 620 * p, 90, 0.45, 0.1); // guttural tail
    this.noise(0.3, 0.1, 3200, 500);
  }
  countBeep() { this.osc('square', 940, 940, 0.1, 0.16); } // wave countdown tick
  coin() { // xeno core collected — cha-ching
    this.osc('sine', 990, 990, 0.07, 0.14);
    setTimeout(() => this.osc('sine', 1320, 1320, 0.18, 0.14), 70);
  }
  alert()  {
    this.osc('square', 330, 330, 0.12, 0.08);
    setTimeout(() => this.osc('square', 262, 262, 0.16, 0.08), 140);
  }
  jetOn() { // smooth modern ion-thruster hum instead of static
    if (!this.on() || this.jet) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf();
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.t);
    g.gain.linearRampToValueAtTime(0.24, this.t + 0.15); // soft spool-up, properly audible now
    s.connect(f); f.connect(g); g.connect(this.ctx.destination);
    s.start();
    // layered harmonic hum
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 78;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.0001, this.t);
    og.gain.linearRampToValueAtTime(0.15, this.t + 0.15);
    const o2 = this.ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 156;
    const og2 = this.ctx.createGain();
    og2.gain.setValueAtTime(0.0001, this.t);
    og2.gain.linearRampToValueAtTime(0.08, this.t + 0.15);
    o.connect(og); og.connect(this.ctx.destination);
    o2.connect(og2); og2.connect(this.ctx.destination);
    o.start(); o2.start();
    this.jet = { s, g, o, og, o2, og2 };
  }
  jetOff() {
    if (!this.jet) return;
    try {
      const j = this.jet;
      for (const gn of [j.g, j.og, j.og2]) gn.gain.setTargetAtTime(0.0001, this.t, 0.06);
      j.s.stop(this.t + 0.3); j.o.stop(this.t + 0.3); j.o2.stop(this.t + 0.3);
    } catch { /* already stopped */ }
    this.jet = null;
  }

  // ---------- generative ambient soundtrack ----------
  // Slow detuned pad chords drifting through a moody progression, with
  // occasional echoing pentatonic sparkles. Endless, never repeats exactly.
  startMusic() {
    if (!this.ctx || this._music) return;
    const ctx = this.ctx;

    const master = ctx.createGain();
    master.gain.value = 0.4; // was far too quiet before
    // gentle echo bus for the sparkles
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    delay.connect(fb); fb.connect(delay);
    delay.connect(master);
    master.connect(ctx.destination);

    // D minor-ish alien progression: Dm(add9), Bb maj7, F maj9, C add9
    const chords = [
      [73.42, 146.83, 174.61, 220.00, 329.63],
      [58.27, 116.54, 174.61, 220.00, 293.66],
      [43.65, 174.61, 220.00, 261.63, 349.23],
      [65.41, 130.81, 196.00, 261.63, 293.66],
    ];
    const sparkleNotes = [587.33, 659.25, 783.99, 880.00, 1046.5, 1174.66];
    let step = 0;

    const playPad = (freqs, at, dur) => {
      for (const f of freqs) {
        for (const [type, det, g] of [['sine', 1, 0.16], ['triangle', 1.006, 0.07]]) {
          const o = ctx.createOscillator();
          o.type = type;
          o.frequency.value = f * det;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 900;
          const env = ctx.createGain();
          const peak = g / 2.5;
          env.gain.setValueAtTime(0.0001, at);
          env.gain.linearRampToValueAtTime(peak, at + dur * 0.35);
          env.gain.setValueAtTime(peak, at + dur * 0.7);
          env.gain.linearRampToValueAtTime(0.0001, at + dur);
          o.connect(lp); lp.connect(env); env.connect(master);
          o.start(at); o.stop(at + dur + 0.1);
        }
      }
    };
    const playSparkle = (at) => {
      const f = sparkleNotes[(Math.random() * sparkleNotes.length) | 0];
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.05, at);
      env.gain.exponentialRampToValueAtTime(0.0005, at + 1.4);
      o.connect(env); env.connect(delay); env.connect(master);
      o.start(at); o.stop(at + 1.5);
    };

    // ---- techno layer: kick, hats, and a pulsing arp bassline (kept quiet under voices) ----
    master.gain.value = 0.3;
    const kick = (at) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      o.connect(g); g.connect(master);
      o.start(at); o.stop(at + 0.18);
    };
    const hat = (at, open) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf();
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 6500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + (open ? 0.18 : 0.05));
      s.connect(f); f.connect(g); g.connect(master);
      s.start(at); s.stop(at + 0.2);
    };
    const bassNote = (f, at, dur) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, at);
      lp.frequency.exponentialRampToValueAtTime(250, at + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(lp); lp.connect(g); g.connect(master);
      o.start(at); o.stop(at + dur + 0.02);
    };

    const BPM = 118, BEAT = 60 / BPM;
    const BAR = BEAT * 16; // 4 measures per chord
    const tick = () => {
      if (!this.musicEnabled || !this.enabled) return; // silent this cycle, keep ticking
      const at = ctx.currentTime + 0.1;
      const chord = chords[step % chords.length];
      playPad(chord, at, BAR + 3);
      const n = 1 + (Math.random() * 2 | 0);
      for (let i = 0; i < n; i++) playSparkle(at + 1 + Math.random() * (BAR - 2));
      // 16 beats of drums + arp
      for (let b = 0; b < 16; b++) {
        const t = at + b * BEAT;
        kick(t);
        hat(t + BEAT / 2, b % 4 === 3);
        // arp: root/fifth/octave pattern in 8ths
        const seq = [chord[0] * 2, chord[2], chord[0] * 2, chord[3], chord[1] * 2, chord[2], chord[0] * 4, chord[3]];
        bassNote(seq[b % 8], t, BEAT * 0.45);
        if (Math.random() < 0.4) bassNote(seq[(b + 3) % 8] * 2, t + BEAT / 2, BEAT * 0.22);
      }
      step++;
    };
    tick();
    this._music = setInterval(tick, BAR * 1000);
  }
  stopMusic() {
    if (this._music) { clearInterval(this._music); this._music = null; }
  }
}
