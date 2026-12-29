// The sound bank: every effect, drum and instrument is a small recipe of oscillators and filtered noise, rendered once
// into a buffer. A recipe can be as rich as it likes (layers, distortion, a real reverb), because playing it back later
// costs next to nothing. Rendering happens on the browser's own audio thread, one sound after another.
const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
// a repeatable random stream, so the game sounds the same every time it starts
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export function makeNoise(ac, secs, pink = true, seed = 7) { // pink noise (natural: wind, water, engines) or white; its ends are joined so it can loop
  const n = Math.floor(secs * ac.sampleRate), f = Math.floor(ac.sampleRate * 0.1), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), R = rnd(seed), x = new Float32Array(n + f); let p = 0, q = 0, r = 0;
  for (let i = 0; i < n + f; i++) { const w = R() * 2 - 1; if (!pink) { x[i] = w; continue; } p = 0.99765 * p + w * 0.099046; q = 0.963 * q + w * 0.2965164; r = 0.57 * r + w * 1.0526913; x[i] = (p + q + r + w * 0.1848) * 0.24; }
  for (let i = 0; i < n; i++) d[i] = i < f ? x[i] * Math.sqrt(i / f) + x[n + i] * Math.sqrt(1 - i / f) : x[i]; return b;
}
let roomB = null, white = null, pinkN = null;
function shared(sr) { if (white?.sampleRate === sr) return; const o = new OAC(1, 1, sr); white = makeNoise(o, 2, false, 11); pinkN = makeNoise(o, 3, true, 23); const n = Math.floor(sr * 1.5); roomB = o.createBuffer(1, n, sr); const d = roomB.getChannelData(0), R = rnd(5); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += (R() * 2 - 1 - l) * (0.75 - 0.6 * t); d[i] = l * (1 - t) ** 3.2; } }

// the tools a recipe is written with. t: seconds from the start of the sound
function bench(o, room = 0, drive = 0) {
  const sum = o.createGain(); let out = sum; if (drive) { const w = o.createWaveShaper(), c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; c[i] = Math.tanh(x * drive); } w.curve = c; w.oversample = '2x'; sum.connect(w); out = w; }
  out.connect(o.destination); if (room) { const c = o.createConvolver(), g = o.createGain(); c.buffer = roomB; g.gain.value = room; out.connect(c).connect(g).connect(o.destination); }
  const env = (g, t, a, dur, v) => { g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + a); g.setTargetAtTime(0, t + a, Math.max(0.004, (dur - a) / 4.6)); };
  const T = { o, sum,
    osc(type, f0, f1, dur, v, t = 0, { a = 0.004, to = sum, det = 0, vib = 0, vr = 6, sw = dur } = {}) { const s = o.createOscillator(), g = o.createGain(); s.type = type; s.detune.value = det; s.frequency.setValueAtTime(f0, t); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(Math.max(12, f1), t + sw); env(g.gain, t, a, dur, v); if (vib) { const l = o.createOscillator(), lg = o.createGain(); l.frequency.value = vr; lg.gain.value = vib; l.connect(lg).connect(s.detune); l.start(t); l.stop(t + dur * 1.4); } s.connect(g).connect(to); s.start(t); s.stop(t + dur * 1.4); return s; },
    noi(type, f0, f1, q, dur, v, t = 0, { a = 0.003, to = sum, pink = false, sw = dur } = {}) { const s = o.createBufferSource(), f = o.createBiquadFilter(), g = o.createGain(); s.buffer = pink ? pinkN : white; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + sw); env(g.gain, t, a, dur, v); s.connect(f).connect(g).connect(to); s.start(t, (t * 0.37 + f0 * 0.0013) % 1.5); s.stop(t + dur * 1.4); },
    fm(f, ratio, index, dur, v, t = 0, { a = 0.002, to = sum } = {}) { const c = o.createOscillator(), m = o.createOscillator(), mg = o.createGain(), g = o.createGain(); c.frequency.value = f; m.frequency.value = f * ratio; mg.gain.setValueAtTime(f * index, t); mg.gain.setTargetAtTime(0, t, dur / 6); m.connect(mg).connect(c.frequency); env(g.gain, t, a, dur, v); c.connect(g).connect(to); c.start(t); m.start(t); c.stop(t + dur * 1.4); m.stop(t + dur * 1.4); }, // a struck bell or glass
    metal(f, dur, v, t = 0, parts = [1, 1.48, 2.09, 2.76, 3.42, 4.91, 6.3]) { parts.forEach((p, i) => f * p < o.sampleRate * 0.45 && T.osc(i % 2 ? 'square' : 'sine', f * p, f * p * 0.985, dur / (1 + i * 0.35), (v / (1 + i * 0.5)) * (i % 2 ? 0.3 : 1), t, { a: 0.001 })); }, // sheet steel: overtones that do not fit together
    low(f) { const b = o.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.connect(sum); return b; },
    pan(p) { if (!o.createStereoPanner) return sum; const s = o.createStereoPanner(); s.pan.value = p; s.connect(sum); return s; },
  }; return T;
}
// name: [seconds, reverb, distortion, recipe]
const R1 = rnd(99), many = (n, f) => { for (let i = 0; i < n; i++) f(i, R1); };
const chord = (T, fs, dur, v, t = 0, type = 'sawtooth', to) => fs.forEach((f, i) => { T.osc(type, f, f, dur, v, t, { a: 0.02, det: i % 2 ? 6 : -6, to }); });
const crowd = (T, dur, v, rise) => { for (const [f, q] of [[430, 3], [720, 4], [1150, 5], [2500, 4]]) for (let i = 0; i < 3; i++) T.noi('bandpass', f * (0.9 + i * 0.09), f * (1.05 + i * 0.05), q, dur, v / (1 + f / 900), i * 0.07, { a: rise, pink: true }); many(26, (i, r) => { const f = 380 + r() * 520, t = r() * dur * 0.55; T.osc('sawtooth', f, f * (1.1 + r() * 0.35), 0.3 + r() * 0.4, 0.012 * v, t, { a: 0.08, to: T.vow ||= T.low(1700) }); }); };
const BANK = {
  // ---- drums and instruments
  kick: [0.4, 0, 1.6, (T) => { T.osc('sine', 165, 44, 0.32, 0.9, 0, { a: 0.001, sw: 0.09 }); T.noi('highpass', 2500, 2500, 0.7, 0.012, 0.3); }],
  snare: [0.35, 0.12, 1.3, (T) => { T.osc('triangle', 240, 170, 0.12, 0.5, 0, { a: 0.001 }); T.noi('bandpass', 2100, 1700, 0.6, 0.2, 0.7); T.noi('highpass', 5200, 5200, 0.7, 0.12, 0.3); }],
  clap: [0.4, 0.2, 0, (T) => { for (const t of [0, 0.011, 0.023]) T.noi('bandpass', 1500, 1300, 1.3, 0.02, 0.8, t); T.noi('bandpass', 1400, 1100, 0.9, 0.2, 0.6, 0.032); }],
  hat: [0.09, 0, 0, (T) => { T.noi('highpass', 8200, 8200, 1, 0.05, 0.7, 0, { a: 0.001 }); T.metal(4100, 0.03, 0.06); }], ohat: [0.4, 0, 0, (T) => { T.noi('highpass', 7600, 7600, 1, 0.32, 0.6, 0, { a: 0.001 }); T.metal(3900, 0.2, 0.05); }],
  crash: [2.2, 0.2, 0, (T) => { T.noi('highpass', 3800, 5200, 0.6, 2, 0.6, 0, { a: 0.001 }); T.metal(2300, 1.4, 0.05); }], tom: [0.4, 0.1, 1.3, (T) => { T.osc('sine', 190, 110, 0.3, 0.8, 0, { a: 0.001, sw: 0.1 }); T.noi('lowpass', 900, 300, 0.7, 0.05, 0.3); }],
  bass: [0.9, 0, 1.8, (T) => { const f = T.o.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(1100, 0); f.frequency.setTargetAtTime(230, 0, 0.09); f.connect(T.sum); T.osc('sawtooth', 55, 55, 1.3, 0.4, 0, { to: f }); T.osc('square', 55, 55, 1.3, 0.2, 0, { to: f, det: 7 }); T.osc('sine', 55, 55, 1.4, 0.32); }], // A1
  pluck: [0.8, 0.18, 0, (T) => { const f = T.o.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(4200, 0); f.frequency.setTargetAtTime(700, 0, 0.06); f.connect(T.sum); T.osc('sawtooth', 440, 440, 0.45, 0.4, 0, { to: f, det: -6 }); T.osc('square', 440, 440, 0.4, 0.2, 0, { to: f, det: 6 }); }], // A4
  bell: [1.4, 0.25, 0, (T) => { T.fm(440, 3.01, 1.6, 1.1, 0.5); T.fm(880, 2, 0.6, 0.6, 0.15); T.osc('sine', 440, 440, 1, 0.3); }],
  lead: [3.4, 0.16, 1.4, (T) => { const f = T.low(2600); for (const d of [-9, 0, 8]) T.osc('sawtooth', 440, 440, 9, 0.18, 0, { a: 0.02, det: d, to: f, vib: 9, vr: 5.2 }); T.osc('square', 220, 220, 9, 0.08, 0, { a: 0.02, to: f }); }],
  pad: [7.5, 0.3, 0, (T) => { const f = T.low(900); for (const d of [-12, -4, 5, 11]) T.osc('sawtooth', 220, 220, 24, 0.12, 0, { a: 0.9, det: d, to: f }); T.osc('sine', 220, 220, 24, 0.12, 0, { a: 0.7 }); }], // A3
  // ---- the ship
  boostpad: [1.3, 0.22, 1.2, (T) => { T.osc('sine', 90, 42, 0.5, 0.7, 0, { a: 0.002 }); T.noi('bandpass', 350, 4200, 0.9, 0.75, 0.6, 0, { a: 0.05, sw: 0.4 }); const l = T.low(2600); for (const [i, f] of [220, 330, 440].entries()) T.osc('sawtooth', f, f * 2, 0.6, 0.14, i * 0.02, { to: l, sw: 0.28 }); }],
  turbo: [1.2, 0.2, 1.3, (T) => { T.osc('sine', 120, 48, 0.4, 0.6, 0, { a: 0.002 }); T.noi('bandpass', 700, 5200, 1.1, 0.6, 0.7, 0, { a: 0.02, sw: 0.3 }); T.osc('sawtooth', 330, 990, 0.45, 0.16, 0, { to: T.low(3000), sw: 0.22 }); many(9, (i, r) => T.noi('highpass', 3000, 3000, 1, 0.012, 0.4, 0.02 + r() * 0.2)); }],
  tier: [0.5, 0.25, 0, (T) => { T.fm(880, 2.76, 1.1, 0.4, 0.5); T.osc('triangle', 880, 880, 0.2, 0.3); }],
  burn: [2.4, 0.25, 2, (T) => { T.osc('sine', 110, 30, 1, 0.9, 0, { a: 0.002 }); T.noi('lowpass', 500, 2600, 0.8, 2, 0.7, 0, { a: 0.09, pink: true, sw: 0.5 }); T.noi('bandpass', 900, 3400, 0.7, 1.1, 0.4, 0.04, { a: 0.05, sw: 0.4 }); T.osc('sawtooth', 70, 210, 1.2, 0.2, 0, { to: T.low(1200), a: 0.05 }); }],
  roll: [0.7, 0.12, 0, (T) => { T.noi('bandpass', 600, 2800, 1.6, 0.28, 0.7, 0, { a: 0.07 }); T.noi('bandpass', 2600, 500, 1.6, 0.3, 0.6, 0.2, { a: 0.06 }); }],
  drift: [0.4, 0.1, 0, (T) => { T.noi('bandpass', 3200, 1300, 3, 0.25, 0.7, 0, { a: 0.01 }); T.osc('sawtooth', 210, 120, 0.2, 0.12); }],
  jump: [1, 0.2, 0, (T) => { T.noi('bandpass', 400, 1700, 0.8, 0.8, 0.6, 0, { a: 0.1 }); T.osc('triangle', 130, 390, 0.5, 0.3, 0, { a: 0.03 }); T.osc('sine', 90, 50, 0.25, 0.4); }],
  land: [0.9, 0.16, 1.5, (T) => { T.osc('sine', 130, 38, 0.35, 1, 0, { a: 0.001, sw: 0.12 }); T.noi('lowpass', 1300, 220, 0.8, 0.3, 0.6, 0, { pink: true }); T.metal(210, 0.3, 0.12, 0.012); T.noi('bandpass', 2600, 900, 1, 0.4, 0.16, 0.05); }],
  bottom: [0.6, 0.12, 2, (T) => { T.osc('sine', 100, 36, 0.25, 0.9, 0, { a: 0.001 }); T.metal(165, 0.35, 0.22); T.noi('bandpass', 1900, 700, 1.4, 0.3, 0.4); }],
  clean: [0.6, 0.25, 0, (T) => { T.fm(659, 2, 0.8, 0.3, 0.4); T.fm(988, 2, 0.8, 0.45, 0.45, 0.07); }],
  wall: [1, 0.18, 2.4, (T) => { T.osc('sine', 150, 50, 0.2, 0.8, 0, { a: 0.001 }); T.noi('bandpass', 3400, 1100, 0.9, 0.3, 0.8); T.metal(287, 0.6, 0.3); T.metal(463, 0.4, 0.16, 0.03); many(7, (i, r) => T.fm(1800 + r() * 2600, 1.4, 1, 0.08, 0.12, 0.05 + r() * 0.35)); }],
  bump: [0.55, 0.12, 1.8, (T) => { T.osc('sine', 170, 62, 0.16, 0.9, 0, { a: 0.001 }); T.metal(236, 0.28, 0.3); T.noi('bandpass', 1700, 700, 1, 0.1, 0.5); }],
  gate: [0.5, 0.05, 0, (T) => { T.noi('bandpass', 1500, 420, 0.9, 0.2, 0.8, 0, { a: 0.06, pink: true }); T.osc('sine', 140, 60, 0.2, 0.3, 0.03, { a: 0.03 }); }],
  pass: [1, 0.08, 0, (T) => { T.noi('bandpass', 1900, 420, 0.8, 0.5, 0.8, 0, { a: 0.16, pink: true }); T.osc('sawtooth', 230, 120, 0.5, 0.2, 0, { a: 0.15, to: T.low(1100), sw: 0.45 }); }],
  fall: [1.5, 0.35, 0, (T) => { T.osc('triangle', 620, 70, 1.1, 0.5, 0, { a: 0.02, vib: 30, vr: 9 }); T.noi('bandpass', 1500, 250, 0.7, 1.1, 0.5, 0, { a: 0.1, pink: true }); }],
  respawn: [1, 0.35, 0, (T) => { T.osc('sine', 180, 720, 0.5, 0.4, 0, { a: 0.05 }); T.fm(720, 1.5, 0.8, 0.6, 0.3, 0.3); T.noi('bandpass', 500, 3000, 1, 0.5, 0.25, 0, { a: 0.2 }); }],
  // ---- things that happen to it
  spin: [2.2, 0.3, 2.6, (T) => { T.osc('sine', 120, 26, 1.1, 1, 0, { a: 0.001, sw: 0.7 }); T.noi('lowpass', 5200, 180, 0.7, 1.5, 0.9, 0, { a: 0.001, pink: true }); T.noi('bandpass', 2400, 600, 0.6, 0.3, 0.6); T.metal(190, 0.7, 0.2, 0.02); many(16, (i, r) => T.fm(900 + r() * 3200, 1.41, 1.2, 0.09, 0.1 * (1 - i / 20), 0.15 + r() * 1.1)); }],
  block: [1.2, 0.35, 0, (T) => { T.fm(1318, 1.41, 2, 0.7, 0.4); T.fm(880, 2.76, 1.4, 0.8, 0.35, 0.02); T.noi('highpass', 4200, 2600, 0.8, 0.25, 0.35); T.osc('sine', 200, 70, 0.25, 0.5); }],
  shield: [1.6, 0.35, 0, (T) => { for (const f of [220, 330, 440, 660]) T.osc('sine', f, f * 1.5, 1.1, 0.2, 0, { a: 0.25, vib: 14, vr: 7, sw: 0.4 }); T.noi('bandpass', 900, 5200, 2, 0.7, 0.2, 0, { a: 0.3 }); }],
  crate: [1.1, 0.3, 0, (T) => { [1047, 1319, 1568, 2093].forEach((f, i) => T.fm(f, 3.5, 0.7, 0.5, 0.35, i * 0.055)); many(8, (i, r) => T.fm(2600 + r() * 3000, 1.4, 0.6, 0.12, 0.08, r() * 0.35)); }],
  comet: [1.5, 0.3, 1.6, (T) => { T.osc('sawtooth', 1500, 160, 0.7, 0.3, 0, { to: T.low(3600) }); T.noi('bandpass', 4200, 500, 0.8, 1.1, 0.7, 0, { a: 0.02 }); T.osc('sine', 160, 45, 0.4, 0.6); }],
  alert: [0.75, 0.1, 0, (T) => { for (const t of [0, 0.16, 0.32]) { T.osc('square', 988, 988, 0.1, 0.25, t, { to: T.low(2600) }); T.osc('sine', 1480, 1480, 0.1, 0.2, t); } }],
  hole: [1.8, 0.35, 1.4, (T) => { T.osc('sine', 260, 28, 1.4, 0.9, 0, { a: 0.02 }); T.noi('lowpass', 1400, 90, 1.5, 1.4, 0.4, 0, { a: 0.1, pink: true }); }],
  time: [1.8, 0.4, 0, (T) => { T.osc('triangle', 990, 110, 1.3, 0.4, 0, { vib: 40, vr: 5 }); T.osc('sine', 495, 55, 1.4, 0.4); }],
  warpin: [2, 0.4, 0, (T) => { T.osc('sawtooth', 60, 1100, 1.2, 0.18, 0, { a: 0.2, to: T.low(2400) }); T.osc('sine', 120, 1900, 1.2, 0.3, 0, { a: 0.15, vib: 50, vr: 11 }); T.noi('bandpass', 250, 5200, 1.4, 1.3, 0.5, 0, { a: 0.4 }); }],
  warpout: [1.5, 0.4, 1.3, (T) => { T.osc('sine', 140, 38, 0.6, 0.8, 0, { a: 0.002 }); T.osc('triangle', 1700, 190, 0.6, 0.35); T.noi('bandpass', 5600, 420, 0.9, 0.8, 0.6); T.fm(1318, 2, 1, 0.7, 0.2, 0.08); }],
  ring: [1.1, 0.35, 0, (T) => { T.noi('bandpass', 800, 5600, 1.2, 0.4, 0.4, 0, { a: 0.05 }); T.fm(988, 2, 1, 0.6, 0.35); T.fm(1319, 2, 1, 0.8, 0.35, 0.06); T.osc('sine', 110, 60, 0.3, 0.4); }],
  geyser: [1.6, 0.2, 0, (T) => { T.noi('bandpass', 260, 2600, 0.6, 1.1, 0.8, 0, { a: 0.06, sw: 0.4 }); T.noi('highpass', 3400, 5200, 0.6, 1, 0.25, 0.1, { a: 0.1 }); T.osc('sine', 70, 40, 0.5, 0.6); }],
  devil: [1.4, 0.2, 0, (T) => { T.noi('bandpass', 300, 1100, 1.6, 0.6, 0.7, 0, { a: 0.15, pink: true }); T.noi('bandpass', 1100, 260, 1.6, 0.7, 0.6, 0.4, { a: 0.1, pink: true }); }],
  spout: [1.5, 0.2, 0, (T) => { T.noi('lowpass', 700, 3200, 0.8, 1, 0.8, 0, { a: 0.05 }); many(16, (i, r) => { const f = 400 + r() * 900; T.osc('sine', f, f * 1.8, 0.06, 0.15, r() * 0.8); }); }],
  hyper: [3.6, 0.45, 1.4, (T) => { T.osc('sawtooth', 55, 880, 0.55, 0.2, 0, { a: 0.1, to: T.low(3600) }); T.osc('sine', 110, 2200, 0.55, 0.28, 0, { a: 0.1 }); T.noi('bandpass', 300, 7000, 1, 0.55, 0.45, 0, { a: 0.3 }); T.osc('sine', 95, 24, 1.9, 1, 0.5, { a: 0.003 }); T.noi('lowpass', 6000, 260, 0.7, 2.2, 0.6, 0.5, { pink: true }); chord(T, [220, 330, 440, 660], 2.2, 0.05, 0.5, 'sawtooth', T.low(1500)); }],
  arrive: [2.4, 0.45, 1.2, (T) => { T.osc('sine', 80, 32, 0.8, 0.9, 0, { a: 0.002 }); T.noi('bandpass', 7000, 420, 0.7, 1, 0.7); T.osc('triangle', 1900, 220, 0.5, 0.25); [784, 988, 1175, 1568].forEach((f, i) => T.fm(f, 2, 0.8, 1.3, 0.2, 0.12 + i * 0.07)); }],
  // ---- the race
  beep: [0.5, 0.18, 0, (T) => { T.osc('square', 440, 440, 0.26, 0.22, 0, { to: T.low(1800) }); T.osc('sine', 440, 440, 0.3, 0.5); T.osc('sine', 110, 80, 0.2, 0.5); }],
  go: [1.4, 0.28, 1.2, (T) => { chord(T, [440, 660, 880, 1320], 0.9, 0.16, 0, 'sawtooth', T.low(3400)); T.osc('sine', 880, 880, 0.7, 0.35); T.osc('sine', 130, 40, 0.6, 0.8, 0, { a: 0.002 }); }],
  lap: [1.1, 0.3, 0, (T) => { [880, 1175, 1760].forEach((f, i) => T.fm(f, 2, 0.8, 0.6, 0.4, i * 0.09)); }],
  final: [1.8, 0.3, 1.2, (T) => { [0, 0.13, 0.26].forEach((t) => chord(T, [440, 554, 659], 0.12, 0.2, t, 'sawtooth', T.low(3000))); chord(T, [587, 740, 880, 1175], 0.9, 0.17, 0.42, 'sawtooth', T.low(3600)); T.osc('sine', 110, 45, 0.6, 0.6, 0.42); }],
  win: [3.4, 0.35, 1.2, (T) => { [[523, 659, 784], [523, 659, 784], [587, 740, 880], [698, 880, 1047], [784, 988, 1175, 1568]].forEach((c, i) => { const t = [0, 0.16, 0.32, 0.48, 0.72][i]; chord(T, c, i < 4 ? 0.15 : 1.9, 0.15, t, 'sawtooth', T.low(3800)); T.osc('sine', c[0] / 4, c[0] / 4, i < 4 ? 0.15 : 1.4, 0.4, t); }); many(14, (i, r) => T.fm(1568 * [1, 1.25, 1.5, 2][i % 4], 2, 0.6, 0.5, 0.06, 0.75 + i * 0.09)); }],
  done: [2, 0.35, 0, (T) => { [[392, 494, 587], [440, 554, 659], [523, 659, 784]].forEach((c, i) => c.forEach((f) => T.fm(f, 1, 0.7, i < 2 ? 0.4 : 1.4, 0.22, i * 0.2))); }],
  cheer: [4.2, 0.25, 0, (T) => crowd(T, 3.8, 0.5, 0.35)],
  click: [0.12, 0, 0, (T) => { T.osc('triangle', 720, 980, 0.05, 0.5, 0, { a: 0.001 }); T.noi('highpass', 4000, 4000, 1, 0.008, 0.2); }],
  shutter: [0.3, 0.05, 0, (T) => { T.noi('bandpass', 3800, 2600, 1.4, 0.03, 0.8); T.noi('bandpass', 2600, 1800, 1.4, 0.04, 0.8, 0.09); T.metal(900, 0.05, 0.1); }],
};
// how loud each effect is in the mix (every buffer is levelled first, so these are comparable)
export const LEVEL = { boostpad: 0.42, turbo: 0.42, tier: 0.2, burn: 0.75, roll: 0.32, drift: 0.2, jump: 0.34, land: 0.55, bottom: 0.5, clean: 0.26, wall: 0.62, bump: 0.5, gate: 0.17, pass: 0.4, fall: 0.45, respawn: 0.35, spin: 0.9, block: 0.5, shield: 0.42, crate: 0.36, comet: 0.5, alert: 0.4, hole: 0.55, time: 0.45, warpin: 0.5, warpout: 0.6, ring: 0.4, geyser: 0.5, devil: 0.5, spout: 0.5, hyper: 0.85, arrive: 0.75, beep: 0.4, go: 0.6, lap: 0.36, final: 0.5, win: 0.65, done: 0.5, cheer: 0.42, click: 0.16, shutter: 0.4 };

async function render(sr, ch, secs, fn) { const o = new OAC(ch, Math.ceil(secs * sr), sr); fn(o); return new Promise((ok, no) => { o.oncomplete = (e) => ok(e.renderedBuffer); const p = o.startRendering(); p?.then?.(ok, no); }); }
function level(b, fade = 0.02) { let m = 1e-6; const n = b.length, f = Math.min(n, Math.floor(b.sampleRate * fade)); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } } for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= (0.9 / m) * (i > n - f ? (n - i) / f : 1); } return b; }
export async function makeBank(sr, got) { shared(sr); for (const [k, [secs, room, drive, fn]] of Object.entries(BANK)) got(k, level(await render(sr, 1, secs, (o) => fn(bench(o, room, drive))))); }
export const NAMES = Object.keys(BANK);

// ---------------------------------------------------------------- the air of each world
// how loud each world's air is: next to nothing where there is none
const AIRY = { moon: 0.3, belt: 0.32, mercury: 0.4, rings: 0.4, nebula: 0.5, europa: 0.55, horizon: 0.65, pulsar: 0.6, trappist: 0.75, titan: 0.8, mars: 0.85, hycean: 0.9, janssen: 0.95, neptune: 1, sun: 0.9, venus: 1, earth: 0.7, jupiter: 1, uranus: 0.6, pluto: 0.35 };
const LOOP = 10, LAP = 1.5; // seconds, and seconds of overlap to hide the join
const AIR = {
  // bed(filter, Hz, Q, volume, swell speed in whole cycles a loop, swell depth, pan)
  moon(k) { k.bed('lowpass', 120, 0.7, 0.3, 1, 0.3); k.hum([55, 110.4], 0.05); k.scatter(4, (T, t, r) => { for (let i = 0; i < 3 + r() * 4; i++) T.osc('sine', r() > 0.5 ? 1040 : 1390, r() > 0.5 ? 1040 : 1390, 0.05, 0.02, t + i * 0.09); }); },
  mars(k) { k.bed('bandpass', 420, 0.7, 0.9, 2, 0.6, -0.4); k.bed('bandpass', 900, 0.9, 0.4, 3, 0.8, 0.5); k.bed('bandpass', 1500, 14, 0.12, 2, 0.9, 0.2); k.scatter(3, (T, t) => T.noi('highpass', 4200, 3000, 0.7, 1.2, 0.05, t, { a: 0.4 })); },
  europa(k) { k.bed('bandpass', 1700, 0.6, 0.18, 1, 0.5); k.bed('lowpass', 90, 0.7, 0.5, 1, 0.4); k.scatter(5, (T, t, r) => { const f = 180 + r() * 300; T.osc('sine', f, f * (0.4 + r() * 0.3), 0.9, 0.12, t, { a: 0.01, vib: 60, vr: 17 }); T.fm(f * 6, 1.4, 1.5, 0.25, 0.03, t); }); k.scatter(2, (T, t) => T.osc('sine', 70, 28, 1.6, 0.3, t)); },
  rings(k) { k.bed('highpass', 5200, 0.7, 0.05, 2, 0.6); k.scatter(16, (T, t, r) => T.fm(900 * [1, 1.125, 1.25, 1.5, 1.875, 2][Math.floor(r() * 6)], 2.01, 0.4, 1.6, 0.025, t, { a: 0.3 })); k.scatter(30, (T, t, r) => T.fm(3000 + r() * 4000, 1.4, 1, 0.05, 0.012, t)); k.hum([73.4, 110], 0.05); },
  janssen(k) { k.bed('lowpass', 110, 0.8, 1.4, 2, 0.4); k.bed('bandpass', 520, 0.7, 0.25, 3, 0.7, 0.3); k.scatter(60, (T, t, r) => T.noi('bandpass', 900 + r() * 3200, 500, 2, 0.02 + r() * 0.05, 0.12 * r(), t)); k.scatter(3, (T, t) => { T.osc('sine', 64, 24, 1.8, 0.5, t, { a: 0.03 }); T.noi('lowpass', 500, 90, 0.8, 1.4, 0.25, t, { pink: true, a: 0.03 }); }); },
  horizon(k) { k.hum([36.7, 37.0, 55.1, 73.6], 0.22); k.bed('bandpass', 150, 0.9, 0.7, 1, 0.8); k.scatter(3, (T, t) => T.osc('sine', 420, 60, 3, 0.05, t, { a: 1, vib: 35, vr: 3 })); },
  hycean(k) { k.bed('bandpass', 480, 0.5, 0.8, 2, 0.85, -0.5); k.bed('bandpass', 1500, 0.5, 0.35, 3, 0.9, 0.5); k.bed('highpass', 4200, 0.5, 0.05, 2, 0.8); k.scatter(3, (T, t, r) => { const f = 260 + r() * 160; T.osc('sine', f, f * 1.7, 1, 0.07, t, { a: 0.2, vib: 30, vr: 5 }); T.osc('sine', f * 1.7, f * 0.9, 1.2, 0.06, t + 0.8, { a: 0.1, vib: 30, vr: 5 }); }); },
  trappist(k) { k.bed('bandpass', 1100, 0.5, 0.18, 2, 0.6); k.scatter(7, (T, t, r) => { const f = 3400 + r() * 1500; for (let i = 0; i < 12; i++) T.osc('sine', f, f * 0.99, 0.02, 0.035, t + i * 0.034); }); k.scatter(8, (T, t, r) => { const f = 1100 + r() * 1300; for (let i = 0; i < 2 + r() * 3; i++) T.osc('sine', f, f * (r() > 0.5 ? 1.5 : 0.7), 0.09, 0.05, t + i * 0.14); }); k.scatter(3, (T, t) => T.osc('triangle', 210, 160, 0.25, 0.08, t, { vib: 80, vr: 22 })); },
  titan(k) { k.bed('highpass', 2400, 0.5, 0.2, 1, 0.25, -0.3); k.bed('bandpass', 700, 0.5, 0.25, 2, 0.4, 0.4); k.hum([98, 196.3], 0.05); k.scatter(50, (T, t, r) => { const f = 900 + r() * 2200; T.osc('sine', f, f * 1.6, 0.025, 0.05 * r(), t); }); k.scatter(2, (T, t) => { T.osc('sawtooth', 233, 233, 0.9, 0.05, t, { a: 0.15, to: T.low(520) }); T.osc('sawtooth', 277, 277, 0.9, 0.05, t, { a: 0.15, to: T.low(520) }); }); },
  mercury(k) { k.bed('lowpass', 160, 0.7, 0.4, 1, 0.5); k.bed('highpass', 6000, 0.7, 0.05, 3, 0.9); k.scatter(70, (T, t, r) => T.noi('bandpass', 2500 + r() * 4000, 2000, 3, 0.012, 0.16 * r(), t)); k.scatter(2, (T, t) => T.noi('bandpass', 700, 3800, 1, 1.6, 0.06, t, { a: 0.8 })); },
  neptune(k) { k.bed('bandpass', 300, 0.5, 1.2, 2, 0.6, -0.4); k.bed('bandpass', 820, 0.8, 0.5, 3, 0.8, 0.5); k.bed('bandpass', 1250, 10, 0.12, 2, 0.9); k.scatter(3, (T, t, r) => { T.noi('lowpass', 1400, 80, 0.7, 2.6, 0.7, t, { pink: true, a: 0.02 }); T.noi('lowpass', 300, 60, 0.7, 2.2, 0.6, t + 0.3 + r() * 0.3, { pink: true, a: 0.1 }); }); },
  pulsar(k) { k.hum([50, 100.2, 150.1], 0.07); k.bed('bandpass', 140, 1, 0.3, 1, 0.5); k.every(0.625, (T, t) => { T.osc('sine', 90, 45, 0.25, 0.3, t, { a: 0.002 }); T.noi('bandpass', 2200, 1200, 2, 0.05, 0.14, t); }); },
  sun(k) { k.bed('lowpass', 130, 0.8, 1.5, 2, 0.5); k.bed('bandpass', 620, 0.6, 0.4, 3, 0.7, 0.4); k.hum([41.2, 82.8], 0.1); k.scatter(40, (T, t, r) => T.noi('bandpass', 700 + r() * 2600, 400, 1.6, 0.03 + r() * 0.08, 0.1 * r(), t)); k.scatter(3, (T, t) => T.noi('lowpass', 900, 120, 0.7, 2.4, 0.5, t, { pink: true, a: 0.7 })); },
  venus(k) { k.bed('bandpass', 210, 0.6, 1.3, 2, 0.6, -0.3); k.bed('bandpass', 560, 0.8, 0.5, 3, 0.8, 0.4); k.bed('highpass', 5200, 0.5, 0.06, 1, 0.4); k.scatter(3, (T, t, r) => { T.noi('lowpass', 700, 60, 0.7, 2.8, 0.7, t, { pink: true, a: 0.03 }); T.noi('lowpass', 240, 50, 0.7, 2.4, 0.5, t + 0.4 + r() * 0.3, { pink: true, a: 0.1 }); }); k.scatter(24, (T, t, r) => T.noi('bandpass', 1500 + r() * 2200, 900, 3, 0.03, 0.08 * r(), t)); },
  earth(k) { k.bed('bandpass', 700, 0.5, 0.35, 2, 0.7, -0.4); k.bed('highpass', 3200, 0.5, 0.05, 3, 0.8, 0.4); k.scatter(12, (T, t, r) => { const f = 2300 + r() * 1700, n = 2 + Math.floor(r() * 4); for (let i = 0; i < n; i++) T.osc('sine', f * (1 + 0.12 * (i % 2)), f * (r() > 0.5 ? 1.25 : 0.82), 0.07, 0.04, t + i * 0.12, { a: 0.008 }); }); k.scatter(2, (T, t) => { T.osc('sine', 740, 740, 0.22, 0.03, t, { a: 0.03 }); T.osc('sine', 590, 590, 0.34, 0.03, t + 0.3, { a: 0.03 }); }); k.scatter(5, (T, t, r) => T.fm(620 + r() * 90, 2.76, 1.6, 0.7, 0.02, t)); }, // birds, a cuckoo, bells on the pasture
  jupiter(k) { k.bed('bandpass', 180, 0.5, 1.4, 2, 0.7, -0.4); k.bed('bandpass', 480, 0.7, 0.7, 3, 0.8, 0.5); k.bed('lowpass', 80, 0.8, 1, 1, 0.5); k.scatter(3, (T, t, r) => { T.noi('lowpass', 1100, 60, 0.7, 3, 0.8, t, { pink: true, a: 0.02 }); T.noi('lowpass', 260, 50, 0.7, 2.6, 0.6, t + 0.3 + r() * 0.4, { pink: true, a: 0.1 }); }); k.scatter(4, (T, t, r) => { const f = 90 + r() * 70; T.osc('sine', f, f * 1.5, 1.8, 0.1, t, { a: 0.4, vib: 12, vr: 4 }); T.osc('triangle', f * 2, f * 2.9, 1.8, 0.03, t, { a: 0.4 }); }); }, // thunder, and the grazers calling to each other
  uranus(k) { k.bed('bandpass', 900, 0.6, 0.2, 1, 0.7); k.bed('lowpass', 120, 0.7, 0.5, 2, 0.4); k.hum([98, 146.8, 220.3], 0.05); k.scatter(18, (T, t, r) => T.fm(1200 * [1, 1.122, 1.335, 1.498, 1.782, 2][Math.floor(r() * 6)], 3.01, 0.5, 1.2, 0.022, t, { a: 0.02 })); k.scatter(3, (T, t) => T.osc('sine', 330, 110, 2.6, 0.05, t, { a: 0.8, vib: 9, vr: 3 })); },
  pluto(k) { k.bed('lowpass', 100, 0.7, 0.45, 1, 0.4); k.bed('highpass', 5600, 0.7, 0.035, 2, 0.8); k.hum([65.4, 98.2], 0.05); k.scatter(4, (T, t, r) => { const f = 140 + r() * 220; T.osc('sine', f, f * (0.45 + r() * 0.3), 1.3, 0.11, t, { a: 0.01, vib: 40, vr: 13 }); }); k.scatter(2, (T, t) => { for (let i = 0; i < 3; i++) T.osc('sine', 980, 980, 0.07, 0.02, t + i * 0.22); }); }, // ice settling; a far-off beacon
  belt(k) { k.bed('lowpass', 140, 0.7, 0.35, 1, 0.5); k.scatter(12, (T, t, r) => { const f = 240 + r() * 700; T.fm(f, 1.48, 1.2, 0.35, 0.06 * r(), t); T.osc('sine', f * 0.3, f * 0.2, 0.2, 0.1 * r(), t); }); k.scatter(3, (T, t, r) => { for (let i = 0; i < 4; i++) T.osc('sine', 1200 + (i % 2) * 260, 1200 + (i % 2) * 260, 0.05, 0.02, t + i * 0.08); }); },
  nebula(k) { k.bed('bandpass', 260, 0.6, 0.3, 1, 0.7); k.hum([110, 165.2, 220.5, 277.3], 0.045); k.scatter(9, (T, t, r) => T.osc('sine', 440 * [1, 1.125, 1.25, 1.5, 1.875][Math.floor(r() * 5)], 440 * [1, 1.125, 1.25, 1.5][Math.floor(r() * 4)], 3, 0.03, t, { a: 1.2, vib: 10, vr: 3 })); },
};
export async function makeAmbience(sr, id) {
  shared(sr); const all = LOOP + LAP, b = await render(sr, 2, all, (o) => {
    const T0 = bench(o, 0.22), r = rnd(id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646 || 3);
    const lfo = (g, v, n, depth) => { const c = 64, a = new Float32Array(c); for (let i = 0; i < c; i++) { const u = (i / (c - 1)) * all / LOOP; a[i] = v * (1 - depth * (0.5 + 0.5 * Math.sin(6.2832 * n * u + n))); } g.gain.setValueCurveAtTime(a, 0, all); };
    AIR[id]?.({
      bed(type, f, q, v, n = 1, depth = 0.5, pan = 0) { const s = o.createBufferSource(), b1 = o.createBiquadFilter(), g = o.createGain(); s.buffer = pinkN; s.loop = true; b1.type = type; b1.frequency.value = f; b1.Q.value = q; lfo(g, v, n, depth); s.connect(b1).connect(g).connect(T0.pan(pan)); s.start(0, r() * 2); },
      hum(fs, v) { fs.forEach((f, i) => { const s = o.createOscillator(), g = o.createGain(); s.frequency.value = Math.round(f * LOOP) / LOOP; lfo(g, v, 1 + (i % 3), 0.5); s.connect(g).connect(T0.pan(i % 2 ? 0.4 : -0.4)); s.start(); }); }, // (whole cycles a loop, so the join is silent)
      scatter(n, fn) { for (let i = 0; i < n; i++) { const t = ((i + r() * 0.8) / n) * LOOP, p = T0.pan(r() * 1.6 - 0.8), T = { ...T0 }; for (const [m, at] of [['osc', 6], ['noi', 7], ['fm', 6]]) T[m] = (...a) => { a[at] = { to: p, ...a[at] }; return T0[m](...a); }; fn(T, t, r); } },
      every(gap, fn) { for (let t = 0.01; t < all; t += gap) fn(T0, t); },
    });
  });
  // fold the overlap back onto the start, so the loop has no join
  const n = Math.floor(LOOP * sr), f = b.length - n, out = new OAC(2, 1, sr).createBuffer(2, n, sr); let m = 1e-6; for (let c = 0; c < 2; c++) { const s = b.getChannelData(c), d = out.getChannelData(c); for (let i = 0; i < n; i++) { d[i] = i < f ? s[i] * Math.sqrt(i / f) + s[n + i] * Math.sqrt(1 - i / f) : s[i]; m = Math.max(m, Math.abs(d[i])); } }
  let e = 0; for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i += 7) e += d[i] * d[i]; } const k = Math.min(0.9 / m, 0.1 / Math.sqrt(e / ((2 * n) / 7) + 1e-12)) * (AIRY[id] ?? 0.6); for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= k; } return out;
}
