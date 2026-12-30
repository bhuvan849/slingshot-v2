// All sound is made here, by this code, when the game starts: there are no recordings and no samples from anywhere
// else, so nothing in it belongs to anyone but the game. Three parts:
//   the bank    effects, drums and instruments, each rendered once into a buffer in the background (bank.js)
//   the voices  what sounds all the time: your engine, the wind, rails and drifts, the two nearest rivals
//   the music   a small sequencer that plays each world's own tune, thicker in a race and thicker still on the last lap
import { clamp } from './util.js';
import { makeBank, makeAmbience, makeNoise, LEVEL } from './bank.js';
import { SONGS, SCALES, DRUMS, BASS } from './songs.js';

// each ship's engine: idle pitch (Hz), whine (times the pitch), strength of the whine, throb (Hz), brightness, overtones
const ENGINES = [
  [46, 9, 0.10, 21, 1, [1, 0.6, 0.45, 0.2, 0.25, 0.1, 0.12]], [34, 7, 0.07, 14, 0.8, [1, 0.9, 0.7, 0.5, 0.3, 0.25, 0.1, 0.1]], [62, 11, 0.15, 33, 1.3, [1, 0.3, 0.5, 0.1, 0.3, 0.05, 0.2]], [41, 6, 0.17, 6, 0.9, [1, 0.1, 0.35, 0.05, 0.2]],
  [38, 5, 0.09, 11, 0.75, [1, 0.7, 0.2, 0.3, 0.1]], [55, 13, 0.16, 40, 1.45, [1, 0.5, 0.6, 0.45, 0.4, 0.3, 0.3, 0.2]], [30, 8, 0.05, 17, 0.85, [1, 1, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2]], [58, 8.02, 0.2, 9, 1.1, [1, 0.05, 0.4, 0.02, 0.25, 0.02, 0.1]],
];
const CAP = 18; // most effects sounding at once

export class Sound {
  constructor() { this.on = true; this.vol = { music: 0.7, fx: 0.8, engine: 0.7 }; this.drive = 0; this.id = 'moon'; this.buf = {}; this.ambs = new Map(); this.lastAt = {}; this.live = 0; this.song = 0; }
  // ---------------------------------------------------------------- setting up (needs a tap or a key press first: browsers insist)
  boot() {
    if (this.ac) { if (this.ac.state !== 'running' && !document.hidden) this.ac.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ac = (this.ac = new C({ latencyHint: 'interactive' })), G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const cp = ac.createDynamicsCompressor(); cp.threshold.value = -16; cp.knee.value = 12; cp.ratio.value = 5; cp.attack.value = 0.004; cp.release.value = 0.18;
    // last of all: rumble too deep for any speaker is taken out, the low end is eased, and peaks are rounded off instead of clipping
    const hp = ac.createBiquadFilter(), sh = ac.createBiquadFilter(), lim = ac.createWaveShaper(), cv = new Float32Array(1025); hp.type = 'highpass'; hp.frequency.value = 34; sh.type = 'lowshelf'; sh.frequency.value = 95; sh.gain.value = -4; for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 2, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26)); } lim.curve = cv; const pre = G(0.5, lim); cp.connect(hp).connect(sh).connect(pre); lim.connect(ac.destination);
    this.master = G(this.on ? 0.8 : 0, cp); this.fxB = G(1, this.master); this.engB = G(1, this.master); this.ambB = G(0.5, this.fxB);
    // music runs through a filter (it goes dull in a pause and at light speed) and a short echo; pads and bass dip under each kick
    this.musF = ac.createBiquadFilter(); this.musF.type = 'lowpass'; this.musF.frequency.value = 16000; this.musF.Q.value = 0.4; this.musV = G(1, this.master); this.musF.connect(this.musV); this.mus = G(0.56, this.musF); this.duck = G(1, this.mus);
    this.echo = ac.createDelay(1); const fb = G(0.34), ef = ac.createBiquadFilter(); ef.type = 'bandpass'; ef.frequency.value = 1700; ef.Q.value = 0.4; this.echo.connect(ef).connect(fb).connect(this.echo); ef.connect(G(0.5, this.mus)); this.setVol();
    this.noise = makeNoise(ac, 3); this.voices(G); this.stepN = 0; this.next = ac.currentTime + 0.1; this.timer = setInterval(() => this.seq(), 50);
    makeBank(ac.sampleRate, (k, b) => { this.buf[k] = b; }).catch((e) => console.warn('sound bank: ' + e)).then(() => { this.ready = true; });
    this.atmosphere(this.id);
  }
  setVol(o) { if (o) Object.assign(this.vol, o); if (!this.ac) return; const t = this.ac.currentTime, q = (v) => v * v * 1.6; this.musV.gain.setTargetAtTime(q(this.vol.music), t, 0.05); this.fxB.gain.setTargetAtTime(q(this.vol.fx), t, 0.05); this.engB.gain.setTargetAtTime(q(this.vol.engine), t, 0.05); }
  mute(v) { this.on = !v; if (this.ac) this.master.gain.setTargetAtTime(v ? 0 : 0.8, this.ac.currentTime, 0.05); }
  sleep(v) { if (!this.ac) return; if (v) this.ac.suspend().catch(() => {}); else this.ac.resume().catch(() => {}); } // the tab is hidden
  // ---------------------------------------------------------------- what sounds all the time
  voices(G) {
    const ac = this.ac, osc = (type, f = 60) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; }, flt = (type, f, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }, air = (off) => { const s = ac.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(0, off); return s; }, pan = () => (ac.createStereoPanner ? ac.createStereoPanner() : G(1));
    const e = (this.eng = { out: G(0, this.engB), a: osc('sawtooth'), b: osc('sawtooth'), sub: osc('sine'), w: osc('sine', 400), wg: G(0), lp: flt('lowpass', 400, 1.1), throb: osc('sine', 20), tg: G(0.1), jet: air(0.3), jf: flt('bandpass', 600, 0.6), jg: G(0), amp: G(0.5) });
    e.b.detune.value = 9; const sg = G(0.4); e.a.connect(e.lp); e.b.connect(e.lp); e.sub.connect(sg).connect(e.amp); e.lp.connect(e.amp); e.throb.connect(e.tg).connect(e.amp.gain); e.w.connect(e.wg).connect(e.amp); e.amp.connect(e.out); e.jet.connect(e.jf).connect(e.jg).connect(e.out);
    const loop = (off, ...f) => { const g = G(0, this.fxB); let n = air(off); for (const q of f) n = n.connect(q); n.connect(g); return { f, g }; };
    this.wind = loop(1.1, flt('highpass', 260), flt('lowpass', 900)); this.scrape = loop(0.7, flt('bandpass', 2900, 1.4), flt('peaking', 1450, 9)); this.scrape.f[1].gain.value = 20; this.slip = loop(1.9, flt('bandpass', 900, 5)); this.fall = loop(2.4, flt('highpass', 1700), flt('lowpass', 7600));
    const s = (this.singing = { o: osc('triangle', 300), g: G(0, this.fxB) }); s.o.connect(s.g); // a drift banking its boost: a rising hum
    this.riv = [0, 1].map((i) => { const v = { id: null, o: osc('sawtooth', 80), n: air(0.4 + i), lp: flt('lowpass', 500, 1), nf: flt('bandpass', 900, 0.7), ng: G(0.5), p: pan(), g: G(0, this.engB) }; v.o.connect(v.lp).connect(v.p); v.n.connect(v.nf).connect(v.ng).connect(v.p); v.p.connect(v.g); return v; });
    this.setShip(this.kind ?? 0);
  }
  setShip(k) { this.kind = k; if (!this.eng) return; const [, , , th, , h] = ENGINES[k] || ENGINES[0], n = h.length + 1, im = new Float32Array(n), re = new Float32Array(n); h.forEach((v, i) => { im[i + 1] = v; }); const w = this.ac.createPeriodicWave(re, im); this.eng.a.setPeriodicWave(w); this.eng.b.setPeriodicWave(w); this.eng.throb.frequency.value = th; }
  // Called every frame of a race. s: { on, t, v, boost, air, thr, drift, charge, scr, kind, draft, last, hyper, quiet, riv: [{ id, kind, q, x, dv, v }] }
  frame(s) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime; if (t - (this.ft || 0) < 0.03 && !s.force) return; this.ft = t; if (s.kind !== this.kind) this.setShip(s.kind);
    const e = this.eng, on = s.on ? 1 : 0, k = clamp(s.v / 120, 0, 1.6), [f0, wr, wk, th, br] = ENGINES[s.kind] || ENGINES[0], to = (p, v, c = 0.07) => p.setTargetAtTime(v, t, c), b = s.boost ? 1 : 0, thr = s.thr ?? 1;
    const f = f0 * (1 + k * 1.75 + b * 0.38 + (s.air ? 0.14 : 0) + thr * 0.12); to(e.a.frequency, f); to(e.b.frequency, f * 1.004); to(e.sub.frequency, f * 0.5); to(e.w.frequency, f * wr * (1 + k * 0.12)); to(e.wg.gain, wk * (0.25 + k * 0.75)); to(e.throb.frequency, th * (0.7 + k)); to(e.tg.gain, 0.16 - Math.min(0.1, k * 0.08));
    to(e.lp.frequency, (230 + k * 900 + thr * 260 + b * 1500) * br, 0.09); to(e.jf.frequency, 380 + k * 900 + b * 900); to(e.jg.gain, 0.05 + k * 0.16 + b * 0.5, b ? 0.04 : 0.25); to(e.out.gain, on * (0.13 + k * 0.1 + b * 0.05) * (0.75 + thr * 0.25), 0.09);
    to(this.wind.g.gain, on * (k * k * 0.16 + (s.air ? 0.05 : 0)) * (1 - 0.4 * (s.draft || 0)), 0.15); to(this.wind.f[1].frequency, 500 + k * 2600, 0.15);
    to(this.scrape.g.gain, on * (s.scr > 0 ? 0.1 + k * 0.1 : 0), s.scr > 0 ? 0.015 : 0.06); const d = s.drift && !s.air ? 1 : 0, c = Math.min(1, (s.charge || 0) / 1.9);
    to(this.slip.g.gain, on * d * (0.14 + c * 0.06), 0.06); to(this.slip.f[0].frequency, 700 + c * 1100 + k * 300); to(this.singing.g.gain, on * d * (0.012 + c * 0.03), 0.08); to(this.singing.o.frequency, 220 * 2 ** (c * 1.58), 0.05);
    { // a chime as each step of the drift boost is reached
      const tier = d ? (s.charge > 1.9 ? 3 : s.charge > 1.15 ? 2 : s.charge > 0.5 ? 1 : 0) : 0; if (on && tier > (this.tier || 0)) this.play('tier', tier); this.tier = tier; }
    // the two nearest rivals, placed left and right, with the pitch falling as they go by
    const near = (s.riv || []).slice(0, 2), free = this.riv.filter((v) => !near.some((r) => r.id === v.id));
    for (const r of near) { let v = this.riv.find((q) => q.id === r.id); if (!v) { v = free.shift(); v.id = r.id; v.g.gain.setTargetAtTime(0, t, 0.02); v.q = r.q; v.fresh = 1; }
      const dist = Math.hypot(r.q, r.x), close = r.q > 0 ? -r.dv : r.dv, dop = clamp(1 + (close / 170) * Math.min(1, Math.abs(r.q) / 6), 0.6, 1.6), rk = clamp(r.v / 120, 0, 1.6), rf = (ENGINES[r.kind] || ENGINES[0])[0] * (1.3 + rk * 1.75) * dop; // close: how fast the gap shrinks
      to(v.o.frequency, rf, 0.05); to(v.lp.frequency, 260 + 1500 / (1 + dist * 0.05), 0.08); to(v.nf.frequency, 900 * dop); if (v.p.pan) to(v.p.pan, clamp(r.x / (5 + Math.abs(r.q) * 0.6), -0.9, 0.9), 0.06); to(v.g.gain, (on * 0.13) / (1 + dist * dist * 0.004), v.fresh ? 0.2 : 0.07); v.fresh = 0;
      if (on && v.q * r.q < 0 && Math.abs(r.dv) > 5 && Math.abs(r.x) < 14) this.play('pass', clamp(Math.abs(r.dv) / 30, 0.3, 1), clamp(r.x / 6, -0.9, 0.9)); v.q = r.q; }
    for (const v of free) { v.id = null; to(v.g.gain, 0, 0.15); }
    // the music follows the race: held back until Go, thicker on the last lap, dull in a pause and at light speed
    const dv = s.t < 0 ? 0 : s.last ? 2 : 1; if (dv && !this.drive) { this.stepN = 0; this.next = t + 0.02; } this.drive = dv; to(this.musF.frequency, s.quiet ? 420 : s.hyper ? 650 : 16000, 0.12); to(this.ambB.gain, s.quiet ? 0.15 : 0.5, 0.2);
  }
  air(k) { if (!this.fall || Math.abs(k - (this.airK || 0)) < 0.01) return; this.airK = k; this.fall.g.gain.setTargetAtTime(k * 0.11, this.ac.currentTime, 0.4); } // rain, hail, blown dust
  rest() { if (!this.ac) return; this.drive = 0; this.frame({ force: 1, on: 0, t: -1, v: 0, thr: 0, kind: this.kind }); }
  // ---------------------------------------------------------------- the air of each world: a ten-second loop, made when it is first needed
  atmosphere(id) {
    if (id !== this.id) this.stepN = 0; this.id = id; if (!this.ac) return; const go = (b) => { if (!b || this.id !== id || this.ambOn === id) return; this.ambOn = id; const ac = this.ac, t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, t, 0.8); s.connect(g).connect(this.ambB); s.start(0, Math.random() * b.duration); const o = this.ambN; if (o) { o.g.gain.setTargetAtTime(0, t, 0.3); o.s.stop(t + 2); } this.ambN = { s, g }; };
    const have = this.ambs.get(id); if (have) return void Promise.resolve(have).then(go);
    if (this.ambs.size > 2) this.ambs.delete([...this.ambs.keys()].find((q) => q !== this.ambOn)); const p = makeAmbience(this.ac.sampleRate, id).catch(() => null); this.ambs.set(id, p); p.then(go);
  }
  // ---------------------------------------------------------------- one effect. v: strength or step, pan: -1 left to 1 right
  play(k, v = 1, pan = 0) {
    const ac = this.ac; if (!ac || !this.on || ac.state !== 'running') return; if (k === 'bump' && v < 3) return; let rate = 1, vol = 1; const name = k === 'pad' ? 'boostpad' : k; const r = Math.random() * 0.1 - 0.05;
    if (k === 'turbo') { rate = 0.86 + v * 0.14; vol = 0.65 + v * 0.14; } else if (k === 'tier') { rate = [1, 1, 1.26, 1.5][v] || 1; } else if (k === 'gate') { rate = 0.75 + v * 0.45; vol = v; } else if (k === 'ultra' || (v < 1 && ['burn', 'comet', 'hole', 'spout', 'warpin', 'wave', 'time', 'shot', 'ping', 'pop', 'hush', 'beam', 'break'].includes(k))) { vol = v; } else if (k === 'pass') { vol = v; rate = 0.8 + v * 0.35; }
    else if (k === 'wall') { const q = clamp(v / 22, 0, 1); rate = 1.2 - q * 0.35 + r; vol = 0.45 + q * 0.6; } else if (k === 'bump') { const q = clamp(v / 16, 0, 1); rate = 1.25 - q * 0.4 + r; vol = 0.4 + q * 0.6; } else if (k === 'land') { const q = clamp(v / 2, 0, 1); rate = 1.12 - q * 0.25 + r; vol = 0.55 + q * 0.45; }
    else if (['pad', 'ring', 'clean', 'roll', 'bottom', 'spin', 'crate'].includes(k)) rate = 1 + r * 0.6;
    const b = this.buf[name], t = ac.currentTime; if (!b || t - (this.lastAt[name] ?? -9) < 0.05 || (this.live >= CAP && LEVEL[name] < 0.6)) return; if (k === 'shot') rate = 1 + r; this.lastAt[name] = t;
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = (LEVEL[name] ?? 0.5) * vol; let n = s.connect(g); if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; n = n.connect(p); } n.connect(this.fxB); this.live++; s.onended = () => { this.live--; s.disconnect(); n.disconnect(); }; s.start(t);
    if (['spin', 'hyper', 'arrive', 'win', 'burn', 'ultra'].includes(k)) { const m = this.musV.gain, w = this.vol.music ** 2 * 1.6; m.setTargetAtTime(w * 0.45, t, 0.03); m.setTargetAtTime(w, t + 0.5, 0.5); } // the music makes room for the big ones
  }
  // ---------------------------------------------------------------- music
  note(k, midi, ref, vol, at, out, len, echo) { const b = this.buf[k]; if (!b) return; const ac = this.ac, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; if (ref) s.playbackRate.value = 2 ** ((midi - ref) / 12); g.gain.setValueAtTime(vol, at); if (len) { g.gain.setValueAtTime(vol, at + len); g.gain.setTargetAtTime(0, at + len, 0.04); } s.connect(g).connect(out); if (echo) g.connect(this.echo); s.onended = () => g.disconnect(); s.start(at); if (len) s.stop(at + len + 0.3); }
  seq() {
    const ac = this.ac; if (!ac || ac.state !== 'running' || !this.on || this.vol.music < 0.01) return; const S = SONGS[this.id] || SONGS.moon, sc = SCALES[S.sc], s16 = 60 / S.bpm / 4, D = this.drive; if (this.next < ac.currentTime) this.next = ac.currentTime + 0.05; this.echo.delayTime.value = s16 * 3;
    const oct = S.key > 33 ? 12 : 24, fold = (m, lo) => lo + ((((m - lo) % 12) + 12) % 12); // high keys play their tune an octave lower; bass and pads keep to the octave where they sound best
    const deg = (d) => S.key + sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7); // a step of the scale as a note number
    while (this.next < ac.currentTime + 0.22) {
      const i = this.stepN++, at = this.next + (i % 2 ? s16 * (S.swing || 0) : 0), b = i % 16, bar = Math.floor(i / 16), ch = S.ch[Math.floor(bar / 2) % S.ch.length], sec = Math.floor(bar / 8) % 4; this.next += s16; // four sections of eight bars: groove, tune, tune and answer, breather
      const drums = D > 0 && (sec !== 3 || D > 1 || bar % 8 > 3), tune = D > 1 || (D ? sec === 1 || sec === 2 : sec === 2), P = DRUMS[S.drum];
      if (drums) {
        if (P.k[b] !== '.') { this.note('kick', 0, 0, 0.55, at, this.mus); const d = this.duck.gain; d.setValueAtTime(0.45, at); d.linearRampToValueAtTime(1, at + s16 * 2.6); }
        if (P.s[b] !== '.') this.note(S.clap ? 'clap' : 'snare', 0, 0, P.s[b] === 'o' ? 0.18 : 0.52, at, this.mus); if (P.h[b] !== '.' || (D > 1 && b % 2)) this.note('hat', 0, 0, (P.h[b] === 'x' ? 0.27 : 0.15) * (b % 4 === 2 ? 1.2 : 1), at, this.mus);
        if (b === 14 && bar % 4 === 3) this.note('ohat', 0, 0, 0.18, at, this.mus); if (bar % 8 === 7 && b >= 10) this.note('tom', 60 - (b - 10) * 2, 60, 0.4, at, this.mus); if (i % 128 === 0 && i) this.note('crash', 0, 0, 0.26, at, this.mus);
      }
      const B = BASS[D ? S.bass : 'long']; if (B[b] !== '.') this.note('bass', fold(deg(ch), 28) + (B[b] === 'o' ? 12 : B[b] === '5' ? 7 : 0), 33, D ? 0.3 : 0.2, at, this.duck, s16 * (B === BASS.long ? 5 : 1.5));
      const a = S.arp[i % S.arp.length]; if (a !== null && (D || b % 2 === 0)) this.note(S.voice || 'pluck', deg(ch + a) + oct, 69, (D ? 0.3 : 0.22) * (b % 4 === 0 ? 1.15 : 0.85), at, this.duck, 0, 1);
      if (b === 0 && bar % 2 === 0) for (const q of [0, 2, 4]) this.note('pad', fold(deg(ch + q), 50), 57, D ? 0.17 : 0.2, at, this.duck, s16 * 30);
      if (tune) for (const [st, d, ln] of S.hook) if (st === i % 32) { const up = sec === 2 && bar % 4 > 1 ? 2 : 0; this.note('lead', deg(ch + d + up) + oct, 69, D > 1 ? 0.4 : 0.34, at, this.mus, s16 * ln * 0.92, 1); } // the answer: the same phrase, a third up
    }
  }
}
