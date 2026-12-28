// All sound is synthesised: engine, effects and a small step sequencer.
import { clamp } from './util.js';
const SONG = [ // tempo, root (Hz), scale, chord walk
  [112, 55, [0, 3, 5, 7, 10], [0, 0, 5, 3]], [120, 49, [0, 1, 5, 7, 8], [0, 1, 0, -2]], [116, 58.3, [0, 2, 3, 7, 9], [0, -3, 5, 2]],
  [124, 51.9, [0, 2, 4, 7, 11], [0, 4, -3, 2]], [132, 46.2, [0, 1, 3, 6, 7], [0, 0, 1, 3]], [108, 43.6, [0, 3, 7, 8, 10], [0, -4, 3, -2]],
  [126, 51.9, [0, 3, 5, 7, 10], [0, 3, -2, 5]], [138, 55, [0, 2, 3, 7, 8], [0, -4, -2, 3]],
];
export class Sound {
  constructor() { this.on = true; this.song = 0; this.drive = 0; }
  boot() {
    if (this.ac) { this.ac.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ac = (this.ac = new C());
    this.master = ac.createGain(); this.master.gain.value = this.on ? 0.55 : 0; const cp = ac.createDynamicsCompressor(); this.master.connect(cp).connect(ac.destination);
    this.mus = ac.createGain(); this.mus.gain.value = 0.32; this.mus.connect(this.master);
    const n = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const air = (this.air = { source: ac.createBufferSource(), filter: ac.createBiquadFilter(), gain: ac.createGain() });
    air.source.buffer = n; air.source.loop = true; air.filter.type = 'bandpass'; air.filter.Q.value = 0.45; air.gain.gain.value = 0;
    air.source.connect(air.filter).connect(air.gain).connect(this.master); air.source.start(); this.atmosphere(this.atmoId || 'moon');
    const e = (this.eng = { a: ac.createOscillator(), b: ac.createOscillator(), f: ac.createBiquadFilter(), g: ac.createGain(), w: ac.createBufferSource(), wf: ac.createBiquadFilter(), wg: ac.createGain() });
    e.a.type = 'sawtooth'; e.b.type = 'square'; e.f.type = 'lowpass'; e.g.gain.value = 0; e.a.connect(e.f); e.b.connect(e.f); e.f.connect(e.g).connect(this.master); e.w.buffer = n; e.w.loop = true; e.wf.type = 'bandpass'; e.wg.gain.value = 0; e.w.connect(e.wf).connect(e.wg).connect(this.master); e.a.start(); e.b.start(); e.w.start();
    this.stepN = 0; this.next = ac.currentTime + 0.1; setInterval(() => this.seq(), 60);
  }
  mute(v) { this.on = !v; if (this.ac) this.master.gain.setTargetAtTime(v ? 0 : 0.55, this.ac.currentTime, 0.05); }
  engine(v, boost, air, on) {
    if (!this.ac) return; const e = this.eng, t = this.ac.currentTime, k = clamp(v / 120, 0, 1.5), f = 46 + k * 96 + (boost ? 34 : 0); e.a.frequency.setTargetAtTime(f, t, 0.06); e.b.frequency.setTargetAtTime(f * 1.503, t, 0.06);
    e.f.frequency.setTargetAtTime(260 + k * 1100 + (boost ? 1300 : 0), t, 0.08); e.g.gain.setTargetAtTime(on ? 0.05 + k * 0.05 : 0, t, 0.1); e.wf.frequency.setTargetAtTime(500 + k * 1500, t, 0.1); e.wg.gain.setTargetAtTime(on ? k * k * 0.05 + (boost ? 0.12 : 0) + (air ? 0.03 : 0) : 0, t, 0.1);
  }
  atmosphere(id) {
    this.atmoId = id; if (!this.air || !this.ac) return;
    const preset = ({
      moon: [0.002, 180], mars: [0.018, 520], europa: [0.009, 1500], rings: [0.004, 2100],
      janssen: [0.012, 760], horizon: [0.008, 240], hycean: [0.014, 360], nebula: [0.008, 120],
      belt: [0.003, 3000], trappist: [0.012, 980], titan: [0.014, 420], mercury: [0.003, 240], neptune: [0.022, 640], pulsar: [0.006, 160],
    })[id] || [0.004, 500];
    const t = this.ac.currentTime; this.air.filter.frequency.setTargetAtTime(preset[1], t, 0.35); this.air.gain.gain.setTargetAtTime(preset[0], t, 0.5);
  }
  tone(f0, f1, dur, type = 'sine', vol = 0.3, at = 0, out = this.master) { if (!this.ac) return; const t = this.ac.currentTime + at, o = this.ac.createOscillator(), g = this.ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05); }
  hiss(f0, f1, dur, vol = 0.3, at = 0, q = 1, out = this.master) { if (!this.ac) return; const t = this.ac.currentTime + at, s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5, dur + 0.05); }
  play(k, v = 1) {
    ({ gate: () => this.hiss(900 + 900 * v, 260, 0.16, 0.07 * v, 0, 0.8), pad: () => { this.hiss(400, 3200, 0.5, 0.3); this.tone(220, 660, 0.3, 'sawtooth', 0.1); }, turbo: () => { this.hiss(600, 4200, 0.45, 0.34); this.tone(300 + v * 90, 700 + v * 160, 0.28, 'square', 0.08); }, jump: () => this.tone(180, 520, 0.45, 'triangle', 0.25), land: () => { this.tone(120, 45, 0.25, 'sine', 0.5); this.hiss(900, 200, 0.2, 0.2); },
      wall: () => { this.hiss(2400, 500, 0.25, 0.35, 0, 2); this.tone(160, 60, 0.18, 'square', 0.14); }, bump: () => { const k = Math.min(1, (v || 4) / 16); this.tone(190 - k * 70, 70, 0.12 + k * 0.1, 'square', 0.08 + k * 0.1); if (k > 0.4) this.hiss(1800, 400, 0.16, 0.2 * k, 0, 2); }, crate: () => [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.12, 'triangle', 0.22, i * 0.06)), spin: () => { this.tone(500, 70, 0.8, 'sawtooth', 0.22); this.hiss(1800, 120, 0.8, 0.4); }, block: () => { this.tone(900, 1500, 0.25, 'triangle', 0.25); this.tone(1350, 800, 0.3, 'sine', 0.2, 0.05); },
      fall: () => this.tone(520, 60, 0.85, 'triangle', 0.3), respawn: () => this.tone(200, 800, 0.35, 'triangle', 0.2), warpin: () => { this.tone(80, 1200, 1.2, 'sawtooth', 0.14); this.tone(120, 1800, 1.2, 'sine', 0.24); this.hiss(200, 5000, 1.3, 0.3); }, warpout: () => { this.tone(1400, 180, 0.5, 'triangle', 0.3); this.hiss(5000, 400, 0.5, 0.4); }, geyser: () => this.hiss(300, 3000, 0.6, 0.4), devil: () => this.hiss(300, 900, 0.6, 0.45), comet: () => this.tone(1200, 300, 0.6, 'sawtooth', 0.14), hole: () => this.tone(240, 35, 0.9, 'sine', 0.5), shield: () => this.tone(330, 990, 0.45, 'sine', 0.3), time: () => { this.tone(900, 90, 1.1, 'triangle', 0.3); this.tone(450, 60, 1.2, 'sine', 0.3); }, burn: () => { this.hiss(300, 5000, 0.9, 0.45); },
      beep: () => this.tone(440, 440, 0.18, 'square', 0.14), go: () => this.tone(880, 880, 0.5, 'square', 0.16), lap: () => [880, 1175].forEach((f, i) => this.tone(f, f, 0.2, 'triangle', 0.25, i * 0.1)), win: () => [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.4, 'triangle', 0.25, i * 0.13)), click: () => this.tone(520, 700, 0.06, 'triangle', 0.12),
      // light speed: a rising charge, then a boom as the stars stretch; a bright ping and a rush of air on arrival
      hyper: () => { this.tone(70, 900, 0.5, 'sawtooth', 0.16); this.tone(140, 2400, 0.5, 'sine', 0.2); this.hiss(300, 7000, 0.55, 0.4); this.tone(90, 30, 1.6, 'sine', 0.6, 0.45); this.hiss(6000, 300, 1.8, 0.3, 0.45, 0.6); },
      arrive: () => { this.tone(1600, 200, 0.55, 'triangle', 0.3); this.hiss(7000, 500, 0.7, 0.45); this.tone(60, 40, 0.5, 'sine', 0.5); [784, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.5, 'sine', 0.12, 0.12 + i * 0.07)); },
      ring: () => { this.hiss(900, 5200, 0.35, 0.3); [988, 1319].forEach((f, i) => this.tone(f, f, 0.16, 'triangle', 0.2, i * 0.05)); },
      roll: () => this.hiss(1200, 4200, 0.3, 0.3, 0, 1.6), clean: () => this.tone(660, 1320, 0.14, 'triangle', 0.16), bottom: () => { this.tone(90, 38, 0.2, 'sine', 0.55); this.hiss(1400, 300, 0.16, 0.25); },
      spout: () => this.hiss(400, 2200, 0.7, 0.5), drift: () => this.hiss(2600, 1400, 0.18, 0.16, 0, 3),
      burn: () => { this.hiss(300, 3600, 0.8, 0.45); this.tone(110, 440, 0.6, 'sawtooth', 0.14); } })[k]?.();
  }
  seq() {
    const ac = this.ac; if (!ac || ac.state !== 'running') return; const [bpm, root, sc, walk] = SONG[this.song % SONG.length], s16 = 60 / bpm / 4; if (this.next < ac.currentTime) this.next = ac.currentTime + 0.05;
    while (this.next < ac.currentTime + 0.18) {
      const i = this.stepN++, b = i % 16, at = this.next - ac.currentTime, r = root * 2 ** (walk[Math.floor(i / 32) % 4] / 12), D = this.drive, m = this.mus, nt = (k) => r * 2 ** ((sc[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5)) / 12); this.next += s16;
      if (b % 4 === 2 || (D && b % 2 === 0)) this.tone(nt(0) * (b === 14 ? 1.5 : 1), nt(0), s16 * 1.7, 'sawtooth', 0.2, at, m);
      if (D) { if (b % 4 === 0) this.tone(150, 42, 0.16, 'sine', 0.75, at, m); if (b === 4 || b === 12) this.hiss(1800, 1200, 0.13, 0.4, at, 0.7, m); if (b % 2) this.hiss(8000, 7000, 0.035, 0.16, at, 1, m); }
      const a = [0, 2, 4, 7, 5, 4, 2, 9][(i * 3 + Math.floor(i / 16)) % 8]; if (D ? b % 4 !== 1 : b % 2 === 0) this.tone(nt(a) * 4, nt(a) * 4, s16 * 1.8, 'triangle', 0.13, at, m);
      if (b === 0) for (const k of [0, 2, 3]) this.tone(nt(k) * 2, nt(k) * 2, s16 * 15, 'sawtooth', 0.028, at, m);
    }
  }
}
