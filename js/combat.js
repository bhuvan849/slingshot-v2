// The lamp (what Marlow calls the gun), and the Hush: dark machines that drink light. Everything here lives in the track's
// own terms like the ships do: d metres along, x across, h above. main.js makes one of these for a race with weapons and
// tells it who is firing; it moves bolts and foes, decides what is hit, and draws it all in a handful of draw calls.
//   Lamp: hold to fire. It aims itself at what is in front of you, and warms up: too hot, and it must cool.
//   Armour: six points. A hit takes one and a little speed; the last one spins you round, and it all comes back.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';
import { hit, gain, addBoost } from './physics.js';
import { NOISE } from './world/kit.js';

const V = THREE.Vector3, P = new V(), S = new V(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), E = new THREE.Euler(), C1 = new THREE.Color(), fr = { R: new V(), T: new V(), U: new V() }, B = new V();
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const ARMOUR = 6, RATE = 0.115, REACH = 210;
const BOLTS = 72, FOES = 40;
// hp, points of charge a kill gives, half width and length for being hit
export const KIND = { moth: { hp: 2, r: 3, size: 2.5 }, thorn: { hp: 1, r: 2.2, size: 1.7 }, beetle: { hp: 6, r: 3.6, size: 3.2 }, eye: { hp: 13, r: 4.2, size: 2.3 }, heart: { hp: 26, r: 5, size: 3.4 } };

// ---- shapes: black glass with a cold edge
const tri = (...p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
const join = (l) => { const p = [], n = []; for (let g of l) { g = g.index ? g.toNonIndexed() : g; p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; };
const wing = (s, a, b, c, d) => tri(0, 0, a, s * b, c, a + d, 0, 0.12, a + 1.1, 0, 0, a, 0, -0.12, a + 1.1, s * b, c, a + d);
const flat = (g) => (g.index ? g.toNonIndexed() : g), spike = (r, h) => flat(new THREE.ConeGeometry(r, h, 4));
const GEO = {
  moth: () => join([new THREE.OctahedronGeometry(0.42).scale(1, 0.8, 2.1), ...[-1, 1].flatMap((s) => [wing(s, -0.5, 2.2, 0.7, 0.9), wing(s, 0.25, 1.5, 0.25, 1.1)])]),
  thorn: () => join([new THREE.OctahedronGeometry(0.62), ...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0]].map(([x, y, z]) => { const g = spike(0.2, 1.5).translate(0, 1, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), new V(x, y, z).normalize())); return g; })]),
  beetle: () => join([new THREE.IcosahedronGeometry(0.85, 0).scale(1.25, 0.6, 1.35), new THREE.IcosahedronGeometry(0.42, 0).translate(0, 0.1, -1.2), ...[-1, 1].flatMap((s) => [wing(s, -0.4, 1.9, -0.25, -0.6), wing(s, 0.3, 1.8, -0.35, 0.8), spike(0.12, 1.1).rotateX(-1.4).translate(s * 0.3, 0.12, -1.8)])]),
  eye: () => new THREE.SphereGeometry(0.8, 18, 12).toNonIndexed(), heart: () => new THREE.IcosahedronGeometry(1, 1),
};
const hushMat = () => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uSun: { value: new V(0, 1, 0) }, uSky: { value: new THREE.Color() } },
  vertexShader: 'attribute vec4 aS;varying vec3 vN,vV,vO;varying vec4 vS;uniform float uT;void main(){vO=position;vS=aS;vec3 p=position;if(aS.w<.5){float w=abs(p.x);p.y+=sin(uT*(aS.w<.5?17.:9.)+aS.x*40.)*w*.38;}vec4 q=modelViewMatrix*instanceMatrix*vec4(p,1.);vN=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal);vV=-q.xyz;gl_Position=projectionMatrix*q;}',
  fragmentShader: `uniform float uT;uniform vec3 uSky;varying vec3 vN,vV,vO;varying vec4 vS;${NOISE}
    void main(){vec3 n=normalize(vN),v=normalize(vV);if(!gl_FrontFacing)n=-n;float f=1.-abs(dot(n,v));vec3 cold=mix(vec3(.55,.25,1.6),vec3(.9,.95,2.2),vS.x);vec3 c=vec3(.006,.005,.012)+uSky*.05*f;
      float vein=smoothstep(.055,.0,abs(ns(vO*(vS.w>.5&&vS.w<1.5?mix(2.6,.62,vS.z):2.6)+vS.x*9.)-.5));c+=cold*(pow(f,5.)*.85+vein*.6*(.6+.4*sin(uT*3.+vS.x*20.-length(vO)*.5)));
      if(vS.w<1.5&&vS.z<.5)c+=vec3(3.4,2.1,.8)*smoothstep(vS.w<.5?.5:.8,.05,length(vO.xy))*smoothstep(.1,.6,vO.z)*(.8+.2*sin(uT*9.+vS.x*30.));
      if(vS.w>1.5){float iris=length(vO.xy)/.8;float slit=smoothstep(.16,.05,abs(vO.x)*(1.+1.5*abs(vO.y)));vec3 e=mix(vec3(3.4,1.5,.35),vec3(5.,3.6,1.6),smoothstep(.7,.1,iris))*(1.-.92*slit);c=mix(c,e*vS.z,step(0.,vO.z)*smoothstep(1.,.86,iris)*step(.02,vS.z));}
      c=mix(c,vec3(3.,2.4,1.7),vS.y);gl_FragColor=vec4(c,1.);${OUT}}`, side: THREE.DoubleSide });

export class Combat {
  // o: { mode: 'battle' | 'story', foes: what comes (story.js), T, sec }. h: what main.js lends it (sounds, sparks, cues)
  constructor(o, h) {
    this.o = o; this.h = h; this.bolts = []; this.foes = []; this.t = 0; this.kills = 0; this.taken = 0; this.wave = 0; this.next = o.first ?? 3; this.lock = null; this.boss = null; this.ally = null; this.lanes = []; this.g = new THREE.Group(); this.id = 1; this.seed = 7;
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.add(m); return m; };
    const bg = new THREE.OctahedronGeometry(1).scale(0.13, 0.13, 2.6); this.bm = inst(bg, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), BOLTS); this.bm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BOLTS * 3), 3); this.bm.renderOrder = 6;
    this.hm = hushMat(); this.fm = {}; if (o.mode === 'story') { for (const k in GEO) { const g = GEO[k]().clone(), a = new THREE.InstancedBufferAttribute(new Float32Array(FOES * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aS', a); this.fm[k] = inst(g, this.hm, k === 'eye' ? 6 : k === 'heart' ? 1 : FOES); } }
    if (o.foes?.boss || o.warm) this.makeBoss(o.foes?.boss || { eyes: 3 }); if (o.foes?.ally || o.warm) this.makeAlly();
    if (o.mode === 'story') { this.laneM = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float aK;varying vec2 vUv;varying float vK;void main(){vUv=uv;vK=aK;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float uT;varying vec2 vUv;varying float vK;void main(){float e=abs(vUv.x*2.-1.),hot=step(1.,vK);float ar=step(.5,fract(vUv.y*14.-uT*3.+e*.6));vec3 warn=vec3(2.2,.5,.12)*(smoothstep(.86,.98,e)*1.4+ar*.45*(1.-e))*smoothstep(0.,.15,vK);float beam=smoothstep(1.,.1,e);vec3 c=mix(warn,mix(vec3(.4,.1,1.6),vec3(2.4,2.,4.),pow(beam,3.))*(.8+.2*sin(uT*60.+vUv.y*80.)),hot);float a=mix(.75*max(smoothstep(.8,.98,e),ar*.35),beam,hot)*smoothstep(2.,1.75,vK);gl_FragColor=vec4(c,a);${OUT}}` });
      const g = new THREE.BufferGeometry(), n = 26; this.laneN = n; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n * 2 * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(3 * n * 2 * 2), 2)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(3 * n * 2), 1)); const ix = []; for (let l = 0; l < 3; l++) for (let i = 0; i < n - 1; i++) { const a = (l * n + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); this.laneG = g; this.lm = new THREE.Mesh(g, this.laneM); this.lm.frustumCulled = false; this.lm.renderOrder = 4; this.lm.visible = !!o.warm; this.g.add(this.lm); }
  }
  // what was only made so that its shaders are ready goes away again
  settle() { if (!this.o.foes?.boss && this.boss) { this.boss.g.removeFromParent(); this.boss.g.children[0].geometry.dispose(); this.boss = null; } if (!this.o.foes?.ally && this.ally) { this.ally.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.ally.g.removeFromParent(); this.ally = null; } }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  // ---------------------------------------------------------------- the lamp
  // What a ship would hit: the nearest thing to its line of fire, near things first.
  aim(e) {
    const p = e.p; let best = null, bs = 1e9; const look = (o, d, x, h, r) => { const q = d - p.d; if (q < 7 || q > REACH) return; const off = Math.abs(x - p.x - Math.tan(p.psi) * q * 0.25) - r * 0.5, w = 3.2 + q * 0.075; if (off > w) return; const s = q * 0.5 + Math.max(0, off) * 9 + Math.abs(h - p.h) * 1.2; if (s < bs) { bs = s; best = o; } };
    if (this.o.mode === 'battle') for (const q of this.h.ents()) { if (q !== e && !q.gone && !q.fin && q.p.sec === p.sec && q.p.warp <= 0 && q.p.fall <= 0 && q.p.hyp <= 0) look(q, q.p.d, q.p.x, q.p.h, 3); }
    else for (const f of this.foes) if (!f.shut && f.sec === p.sec) look(f, f.d, f.x, f.h, KIND[f.k].r); return best;
  }
  trigger(e, dt) {
    const g = (e.gun ||= { heat: 0, cd: 0, jam: false, side: 1, idle: 9, hp: ARMOUR, hurt: 9 }); if (g.cd > 0 || g.jam || e.p.warp > 0 || e.p.fall > 0 || e.p.spin > 0 || e.p.hyp > 0) return false;
    const t = this.aim(e); g.cd = RATE; g.idle = 0; g.side = -g.side; g.heat += 0.062; if (g.heat >= 1) { g.jam = true; g.heat = 1; if (e === this.h.me()) this.h.sound('jam'); }
    this.h.fire(e, e.p.d + 4, e.p.x + g.side * 1.5, t ? String(t.id) : ''); return true;
  }
  // a bolt leaves a ship (this one, or one that another player flies)
  bolt(o, d, x, target) {
    if (this.bolts.length >= BOLTS) this.bolts.shift(); const p = o.p, foe = this.foes.find((f) => String(f.id) === target) || null; this.bolts.push({ o, sec: p.sec, d, x, h: Math.max(0.4, p.h), v: p.vs + 235, t: 0, tgt: foe || [...this.h.ents()].find((e) => String(e.id) === target) || null, foe: !!foe, vx: p.vx * 0.3, vh: 0, c: o.boltC ||= this.h.colour(o) });
    if (o === this.h.focus()) this.h.sound('shot', 0.8); else if (Math.abs(p.d - this.h.focus().p.d) < 90) this.h.sound('shot', 0.3); if (o.pos && p.sec === this.h.sec()) this.h.spark(o.pos, o.fwd, '#fff2c8');
  }
  spit(f, e) { const q = e.p; this.bolts.push({ dark: 1, sec: f.sec, d: f.d - 2, x: f.x, h: f.h, v: q.vs - 62, t: 0, tgt: e, vx: 0, vh: 0, c: '#b06bff' }); if (this.bolts.length > BOLTS) this.bolts.shift(); }
  // one point of armour off ship e
  wound(e, by, n = 1) {
    const g = (e.gun ||= { heat: 0, cd: 0, jam: false, side: 1, idle: 9, hp: ARMOUR, hurt: 9 }), p = e.p; if (p.inv > 0 || p.spin > 0 || g.hurt < 0.3 || (g.safe || 0) > this.t) return; g.hurt = 0; if (p.shield > 0) { p.shield = Math.max(0, p.shield - 1.5); this.h.cue(e, 'block'); return; }
    g.hp -= n; p.vs *= 0.975; p.rolV += (Math.random() - 0.5) * 2.4; if (e === this.h.me()) this.taken++; if (g.hp <= 0) { g.hp = ARMOUR; g.safe = this.t + 6; hit(p, (k, v) => this.h.cue(e, k, v)); if (by && this.h.mine(by)) { gain(by.p, 0.12, (k, v) => this.h.cue(by, k, v)); addBoost(by.p, 0.6); } } this.h.cue(e, 'zap', g.hp);
  }
  // ---------------------------------------------------------------- one step of the world, dt seconds
  update(dt, G) {
    this.t += dt; const T = this.o.T, me = this.h.me(), foc = this.h.focus(), t = this.t;
    for (const e of this.h.ents()) { const g = e.gun; if (!g) continue; g.cd = Math.max(0, g.cd - dt); g.hold = Math.max(0, (g.hold || 0) - dt); g.idle += dt; g.hurt += dt; if (g.idle > 0.3) g.heat = Math.max(0, g.heat - dt * (g.jam ? 0.62 : 0.85)); if (g.jam && g.heat < 0.12) g.jam = false; if (g.hurt > 4 && g.hp < ARMOUR && (g.hurt - 4) % 1.2 < dt) g.hp++; }
    this.lock = me && !me.fin ? this.aim(me) : null;
    // bolts: they bend towards what they were aimed at
    for (const b of this.bolts) {
      const o = b.tgt, q = o ? (b.foe ? o : o.p) : null, d0 = b.d; b.t += dt; b.d += b.v * dt;
      if (q && !(b.foe && o.dead)) { const left = Math.max(0.02, Math.abs(q.d - b.d) / Math.max(30, b.dark ? q.vs - b.v : b.v - (q.vs || 0))), k = b.dark ? (b.t < 1 ? 2 : 0) : b.foe ? 14 : 4.5; b.vx += ((q.x - b.x) / left - b.vx) * Math.min(1, dt * k); b.vh += (((b.dark ? Math.max(0.8, q.h) : q.h) - b.h) / left - b.vh) * Math.min(1, dt * (b.dark ? 2.5 : 14)); b.vx = clamp(b.vx, -90, 90); }
      b.x += b.vx * dt; b.h = Math.max(0.3, b.h + clamp(b.vh, -60, 60) * dt); if (b.t > (b.dark ? 3.6 : 1.15)) b.dead = 1;
      if (b.dark) { const e = o; if (e && e.p.sec === b.sec && !e.fin && Math.abs(e.p.d - b.d) < 3.5 && Math.abs(e.p.x - b.x) < 2.3 && Math.abs(e.p.h - b.h) < 3) { b.dead = 1; if (this.h.mine(e)) this.wound(e); } continue; }
      for (const f of this.foes) { if (b.dead || f.dead || f.shut || f.sec !== b.sec) continue; const r = KIND[f.k].r; if (f.d > d0 - r && f.d < b.d + r && Math.abs(f.x - b.x) < r && Math.abs(f.h - b.h) < r + 0.8) { b.dead = 1; this.strike(f, b.o); } }
      if (this.o.mode === 'battle' && !b.dead) for (const e of this.h.ents()) { const p = e.p; if (e === b.o || e.gone || e.fin || p.sec !== b.sec || p.warp > 0 || p.fall > 0) continue; if (p.d > d0 - 3 && p.d < b.d + 3 && Math.abs(p.x - b.x) < 2.7 && Math.abs(p.h - b.h) < 2.6) { b.dead = 1; if (e.pos) this.h.burst(e.pos, b.c, 7, e.fwd, p.vs); if (this.h.mine(e)) this.wound(e, b.o); if (b.o === foc) this.h.sound('ping', 0.8); break; } }
    }
    this.bolts = this.bolts.filter((b) => !b.dead);
    this.pd = foc.p.d; if (this.o.mode !== 'story' || !me) return; const p = me.p; this.vs = lerp(this.vs ?? p.vs, Math.max(p.vs, 45), Math.min(1, dt * 1.6)); // the Hush keep pace with you, not with every twitch
    if (!me.fin && !this.over) this.direct(dt, me);
    for (const f of this.foes) { f.t += dt; f.flash = Math.max(0, (f.flash || 0) - dt * 7); const k = this.MOVE[f.k]; if (k) k.call(this, f, dt, me); if (f.k !== 'thorn' && f.sec === p.sec && !me.fin && Math.abs(f.d - p.d) < 4.5 && Math.abs(f.x - p.x) < (f.pass ? 2.7 : 3.4) && Math.abs(f.h - p.h) < 2.2 && !f.shut && f.k !== 'eye' && f.k !== 'heart') { this.kill(f, null); this.wound(me); } }
    this.foes = this.foes.filter((f) => !f.dead); if (this.ally) this.fly(dt, me); if (this.boss) this.bossStep(dt, me); this.laneStep(dt, me);
  }
  strike(f, by) {
    f.hp--; f.flash = 1; const at = this.at(f); if (at) this.h.burst(at, '#ffe9b0', f.k === 'eye' || f.k === 'heart' ? 8 : 4, by?.fwd, this.vs || 90); if (by === this.h.focus()) this.h.sound('ping', 0.7); if (f.hp <= 0) this.kill(f, by);
  }
  // the light it drank comes out again
  kill(f, by) {
    if (f.dead) return; f.dead = 1; const at = this.at(f), big = f.k === 'eye' ? 2.2 : f.k === 'heart' ? 5 : 1; if (at) { this.h.burst(at, '#ffd98a', 16 * big, null, this.vs * 0.92, 20 + 6 * big); this.h.burst(at, '#c58bff', 9 * big, null, this.vs * 0.92, 12); this.h.flash(at, '#ffd98a', 1.7 * Math.min(2, big), 22 + 8 * big, 0.45); this.h.ring(at, '#ffe6b0', 1, 6 * big + 3); }
    this.h.sound(big > 1 ? 'break' : 'pop', 1); if (!by) return; if (f.k !== 'thorn') { this.kills++; this.h.note('kill', f.k); if (this.h.mine(by)) { gain(by.p, big > 1 ? 0.25 : 0.075, (k, v) => this.h.cue(by, k, v)); addBoost(by.p, big > 1 ? 1 : 0.22); } }
  }
  at(f) { if (f.sec !== this.h.sec()) return null; this.o.T.pos(f.d, f.sec, f.x, f.h, P, fr); return P.clone(); }
  add(k, o) { if (this.foes.length >= FOES) return null; const f = { id: 'f' + this.id++, k, sec: this.h.focus().p.sec, d: 0, x: 0, h: 3, vx: 0, t: 0, hp: KIND[k].hp, s: this.rnd(), ...o }; this.foes.push(f); return f; }
  // ---------------------------------------------------------------- what comes, and when
  direct(dt, me) {
    const w = this.o.foes; if (!w) return; const live = this.foes.filter((f) => f.k === 'moth' || f.k === 'beetle').length; this.next -= dt; if (this.next > 0 || live > (w.crowd ?? 6)) return; this.wave++; this.next = (w.every ?? 5.5) * (0.85 + this.rnd() * 0.3); const p = me.p, R = () => this.rnd(), lp = this.o.T.loops[p.sec]; if (p.gate - p.d < 700 || p.hyp > 0) { this.next = 1; return; }
    const kinds = w.waves || ['vee', 'line', 'ring'], deck = lp.sample(this.o.T.local(p.d + 330, p.sec), {}).surf, k0 = kinds[(this.wave - 1) % kinds.length], k = k0 === 'thorns' && !deck ? 'vee' : k0, n = w.n ?? 3 + Math.min(2, this.wave >> 1), c = (R() - 0.5) * 10, from = R() < 0.5 ? -1 : 1, base = { gap: 42 + R() * 20, stay: 11 + R() * 4, from, meek: w.meek };
    if (k === 'vee') for (let i = 0; i < n; i++) { const j = i - (n - 1) / 2; this.add('moth', { ...base, slot: [c + j * 4.2, 3 + Math.abs(j) * 0.8, Math.abs(j) * 6] }); }
    if (k === 'line') for (let i = 0; i < n; i++) this.add('moth', { ...base, slot: [c, 2.4, i * 9], snake: 1, ph: i * 0.55 });
    if (k === 'ring') for (let i = 0; i < n + 1; i++) this.add('moth', { ...base, slot: [c, 5, 0], spin: 1, ph: (i / (n + 1)) * 6.283 });
    if (k === 'shoal') { const hole = Math.floor(R() * 4); for (let r = 0; r < 1; r++) for (let i = 0; i < 5; i++) if (i !== hole && i !== hole + 1) this.add('moth', { meek: 1, pass: 1, gap: 0, stay: 99, from: 0, lane: ((i + 0.5) / 5 - 0.5) * 2, slot: [0, 1.7, 0], row: r }); }
    if (k === 'beetle') { this.add('beetle', { ...base, gap: 44, slot: [c, 2.2, 0], stay: 16 }); for (const s of [-1, 1]) this.add('moth', { ...base, gap: 50, slot: [c + s * 6, 4, 6] }); }
    if (k === 'thorns') { const lp0 = this.o.T.loops[p.sec]; for (let r = 0; r < 3; r++) { const d = p.d + 330 + r * 95, q = lp0.sample(this.o.T.local(d, p.sec), {}), gap = Math.floor(R() * 5), wd = q.w - 3; if (!q.surf) continue; for (let i = 0; i < 5; i++) if (i !== gap && i !== (gap + 1) % 5) this.add('thorn', { d, x: (i / 4 - 0.5) * 2 * wd, h: 1.3, sec: p.sec }); } }
  }
  MOVE = {
    moth(f, dt, me) {
      if (f.pass) { const p = me.p, w = this.o.T.loops[p.sec].sample(this.o.T.local(p.d + 20, p.sec), (this.smp ||= {})).w - 3; f.sec = p.sec; f.d0 ??= p.d + 230 + f.row * 34; f.d0 += Math.min(p.vs * 0.62, 74) * dt; f.d = f.d0; f.x = f.lane * w + Math.sin(f.t * 1.3 + f.row) * 0.5; f.h = f.slot[1] + Math.sin(f.t * 2 + f.s * 6) * 0.4; f.vx = 0; f.vs = p.vs * 0.62; if (f.d < p.d - 12) f.dead = 1; return; } // a shoal drifting along the road, slower than you: go between them
      const p = me.p, inn = smooth(0, 1.1, f.t), out = smooth(f.stay, f.stay + 1.6, f.t), [sx, sh, sd] = f.slot; let x = sx + Math.sin(f.t * 1.1 + f.s) * 2.5, h = sh + Math.sin(f.t * 2.1 + f.s * 6) * 0.6; const w = Math.max(5, this.o.T.loops[p.sec].sample(this.o.T.local(p.d + f.gap, p.sec), (this.smp ||= {})).w - 3);
      if (f.snake) x = sx * 0.4 + Math.sin(f.t * 1.5 - f.ph) * w * 0.8; if (f.spin) { const a = f.t * 1.7 + f.ph; x = sx * 0.6 + Math.cos(a) * 5.5; h = sh + 0.6 + Math.sin(a) * 3; }
      if (f.dive) { const a = this.ally; x = a ? a.x + Math.sin(f.t * 5 + f.s * 9) * 2.5 : x; h = 4 + Math.sin(f.t * 4) * 1.5; }
      x = clamp(x, -w, w); f.sec = p.sec; const gap = lerp(260, f.gap + sd, inn) + out * 260, d = p.d + gap + (f.lag ||= 0); f.lag += (p.vs - this.vs) * -dt; f.lag *= 1 - Math.min(1, dt * 0.8); f.vx = (x - f.x) / Math.max(dt, 1e-3); f.x = f.t < 0.05 ? x + f.from * 24 : f.x + (x - f.x) * Math.min(1, dt * 5); f.h = lerp(16, h, inn) + out * 22; f.d = f.dive && this.ally ? lerp(d, this.ally.d + 3, smooth(0.8, 2, f.t)) : d; f.vs = p.vs; if (f.t > f.stay + 1.6) f.dead = 1;
      if (!f.meek && !f.dive && f.t > 1.8 && f.t < f.stay && (f.shot = (f.shot ?? 1 + this.rnd() * 3) - dt) < 0) { f.shot = (this.o.foes.calm ?? 3.6) + this.rnd() * 3; this.spit(f, me); }
    },
    beetle(f, dt, me) { this.MOVE.moth.call(this, f, dt, me); if (f.t > 2 && f.t < f.stay && !f.meek && (f.lay = (f.lay ?? 1.4) - dt) < 0) { f.lay = 2.3; this.add('thorn', { d: f.d - 3, x: f.x, h: 1.3, sec: f.sec, laid: 1 }); } },
    thorn(f, dt, me) { const p = me.p; if (f.d < p.d - 40 || f.t > 14) f.dead = 1; if (f.sec === p.sec && Math.abs(f.d - p.d) < 3.6 && Math.abs(f.x - p.x) < 2.7 && p.h < 4.2 && p.warp <= 0) { this.kill(f, null); if (p.ul > 0) return; this.wound(me, null, 2); } },
  };
  // ---------------------------------------------------------------- somebody to look after
  makeAlly() {
    const g = new THREE.Group(), hull = new THREE.MeshStandardMaterial({ color: '#c9792f', roughness: 0.5, metalness: 0.45 }), dark = new THREE.MeshStandardMaterial({ color: '#2a2d35', roughness: 0.6, metalness: 0.5 }), lit = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(2.4) }), add = (geo, m) => g.add(new THREE.Mesh(geo, m)), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    add(join([box(4.4, 2.4, 5, 0, 0.4, -7.5), box(3, 1, 2, 0, 1.9, -7.2), box(1.2, 1, 17, 0, -0.2, 2), box(8, 0.4, 2.4, 0, 0.2, 9.5)]), hull); add(join([...[0, 1, 2].flatMap((i) => [-1, 1].map((s) => box(3, 3, 4.6, s * 1.75, 0.6, -2 + i * 5))), box(4.6, 0.5, 5.2, 0, -0.9, -7.5)]), dark); add(join([box(3.2, 0.5, 0.1, 0, 0.9, -10.05), ...[-3, -1, 1, 3].map((x) => new THREE.CylinderGeometry(0.62, 0.62, 0.2, 12).rotateX(Math.PI / 2).translate(x, 0.2, 10.8))]), lit);
    this.ally = { g, d: 0, x: 0, h: 3.2, v: 0, hp: 1, bite: 0, t: 0 }; g.scale.setScalar(0.9); this.g.add(g);
  }
  fly(dt, me) {
    const a = this.ally, p = me.p; if (!a.t) { a.d = p.d + 58; a.x = 0; a.v = p.vs; } a.t += dt; const want = p.d + 46 + Math.sin(a.t * 0.5) * 9; a.v += (Math.max(40, p.vs + (want - a.d) * 0.9) - a.v) * Math.min(1, dt * 3); a.d += a.v * dt; const s = this.o.T.loops[p.sec].sample(this.o.T.local(a.d, p.sec), (this.smp2 ||= {})); a.x += (clamp(Math.sin(a.t * 0.37) * 5, -s.w + 5, s.w - 5) - a.x) * Math.min(1, dt); a.sec = p.sec;
    if (me.fin) return; const near = this.foes.filter((f) => f.k === 'moth' && !f.dead); if (!near.some((f) => f.dive) && near.length) { const f = near.find((q) => q.t > 2.2 && q.t < q.stay - 3); if (f) { f.dive = 1; f.stay += 5; } } for (const f of near) if (f.dive && f.t > 3) { a.hp = Math.max(0, a.hp - dt * (this.o.foes.bite ?? 0.036)); if (Math.random() < dt * 9 && a.g.visible) { P.copy(a.g.position); this.h.burst(P, '#b06bff', 2, null, a.v); } } this.h.note('ally', a.hp);
  }
  // ---------------------------------------------------------------- the great ones: eyes that open one after another, then the heart
  makeBoss(o) {
    const g = new THREE.Group(), body = [], K = o.eyes ?? 3, big = o.size ?? 1; // a manta the width of the road, all ribs and long feathers
    const ribs = [], rib = (a, b, r) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r * 0.3, r, d.length(), 4, 1).translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize())); ribs.push(g.translate(a.x, a.y, a.z)); };
    body.push(new THREE.OctahedronGeometry(1, 1).scale(3.6, 1.9, 9), new THREE.OctahedronGeometry(1).scale(2.1, 1.6, 4.2).translate(0, 1.5, -4.5));
    for (const s of [-1, 1]) { const at = (x, y, z) => new V(s * x, y, z), root = at(1.4, 0.7, -6.5), hip = at(1.6, 0.1, 7), elbow = at(9.5, 3.6, -5), tips = [at(20, 1.4, 1.5), at(17.2, 1.7, 7.5), at(13.2, 1.5, 11.5), at(9, 1, 14), at(5, 0.4, 15.5)], face = (...q) => body.push(tri(...q.flatMap((v) => [v.x, v.y, v.z])));
      face(root, elbow, hip); face(at(1.4, 0.2, -5), hip, at(9, 2.6, -3)); let was = null; tips.forEach((t, k) => { const v = k < 4 ? t.clone().lerp(tips[k + 1], 0.5).lerp(elbow, 0.3) : hip; if (was) face(elbow, was, t); face(elbow, t, v); was = v; rib(elbow, t, 0.34); }); face(elbow, was, hip); rib(root, elbow, 0.55); for (let k = 0; k < 3; k++) body.push(spike(0.4, 3.4 - k * 0.7).rotateX(-1.1).rotateZ(-s * 0.35).translate(s * (4.2 + k * 2.6), 2 + k * 0.7, -4.6)); }
    for (let i = 0; i < 6; i++) body.push(spike(0.75 - i * 0.08, 3.8 - i * 0.35).rotateX(-0.7).translate(0, 2.2 - i * 0.24, -5 + i * 2.7)); for (const x of [-1.6, 0, 1.6]) rib(new V(x * 0.5, -0.1, 7), new V(x * 2.4, -0.6, 24 - Math.abs(x) * 2), 0.4);
    const nb = join(body).attributes.position.count; body.push(...ribs); const geo = join(body), n = geo.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([0.4, i < nb ? 0 : 0.3, 1, 1], i * 4); geo.setAttribute('aS', new THREE.BufferAttribute(a, 4)); const m = this.hm.clone(); m.vertexShader = m.vertexShader.replace('*instanceMatrix*', '*').replace('*mat3(instanceMatrix)', '').replace('p.y+=sin(uT*(aS.w<.5?17.:9.)+aS.x*40.)*w*.38;', '').replace('if(aS.w<.5){', '{p.y+=sin(uT*1.9-abs(p.x)*.15)*abs(p.x)*.13;'); m.uniforms = { ...this.hm.uniforms, }; const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; g.add(mesh); g.scale.setScalar(big); this.g.add(g);
    this.boss = { o, g, m, d: 0, x: 0, h: 9, t: 0, eyes: [], stage: -1, atk: 4, K, big, share: 1 };
  }
  bossStep(dt, me) {
    const b = this.boss, p = me.p; b.t += dt; if (b.dying) { b.dying += dt; b.h += dt * 3; if (Math.random() < dt * 14) { this.o.T.pos(b.d + (this.rnd() - 0.5) * 16, p.sec, b.x + (this.rnd() - 0.5) * 26, b.h + this.rnd() * 4, P, fr); const q = P.clone(); this.h.burst(q, '#ffd98a', 14, null, this.vs, 26); this.h.flash(q, '#ffd98a', 1.6, 34, 0.4); this.h.sound('pop', 0.8); } if (b.dying > 2.6 && !b.gone) { b.gone = 1; b.g.visible = false; this.o.T.pos(b.d, p.sec, b.x, b.h, P, fr); this.h.burst(P.clone(), '#fff0c8', 60, null, this.vs, 60); this.h.flash(P.clone(), '#ffe2a8', 3, 90, 1); this.h.sound('ultra', 0.9); this.h.note('boss', 0); } b.d += this.vs * dt; return; }
    const inn = smooth(0, 3, b.t), gap = lerp(320, 66 + Math.sin(b.t * 0.31) * 12, inn), w = this.o.T.loops[p.sec].sample(this.o.T.local(p.d + 84, p.sec), (this.smp ||= {})).w; b.lag = ((b.lag || 0) + (this.vs - p.vs) * dt) * (1 - Math.min(1, dt * 0.8)); b.d = p.d + gap + b.lag; b.sec = p.sec; b.x += (Math.sin(b.t * 0.43) * Math.min(7, w * 0.4) - b.x) * Math.min(1, dt * 0.9); b.h = lerp(46, 8.4 + (b.big - 1) * 5 + Math.sin(b.t * 0.8) * 1.2, inn);
    if (b.t > 0.8 && !b.seen) { b.seen = 1; this.h.arrive(); } if (b.t < 3.4) return; const all = b.K * Math.round(KIND.eye.hp * (b.o.hp || 1)) + Math.round(KIND.heart.hp * (b.o.hp || 1));
    if (b.stage < 0) { b.stage = 0; for (let i = 0; i < b.K; i++) { const u = b.K === 1 ? 0 : (i / (b.K - 1)) * 2 - 1; b.eyes.push(this.add('eye', { hp: Math.round(KIND.eye.hp * (b.o.hp || 1)), off: [u * 7.2 * Math.sqrt(b.big), 2.2 + Math.abs(u) * 0.6, -2 + Math.abs(u)], shut: 1, open: 0 })); } b.heart = this.add('heart', { hp: Math.round(KIND.heart.hp * (b.o.hp || 1)), off: [0, -2.4, 3], shut: 1, open: 0 }); }
    const alive = b.eyes.filter((f) => !f.dead); // two eyes at most look at you at once; the heart only when all are out
    if ((b.blink = (b.blink ?? 0) - dt) < 0) { b.blink = 4.2; const pick = alive.sort((a, c) => (a.last || 0) - (c.last || 0)).slice(0, alive.length > 2 ? 2 : 1); for (const f of alive) f.want = pick.includes(f) ? 1 : 0; for (const f of pick) f.last = b.t; if (!alive.length) b.heart.want = 1; }
    let left = 0; for (const f of [...b.eyes, b.heart]) { if (f.dead) continue; left += f.hp; f.open = clamp(f.open + ((f.want ? 1 : 0) - f.open) * Math.min(1, dt * 7), 0, 1); f.shut = f.open < 0.5; f.sec = p.sec; f.d = b.d + f.off[2] * b.big; f.x = b.x + f.off[0]; f.h = b.h + f.off[1]; f.vs = p.vs; } b.share = left / all; this.h.note('boss', b.share);
    if (b.heart.dead) { b.dying = 0.01; this.over = true; this.lanes = []; for (const f of this.foes) if (f.k === 'moth' || f.k === 'thorn' || f.k === 'beetle') this.kill(f, null); this.bolts = []; return; }
    if ((b.atk -= dt) < 0 && !me.fin) { const rage = 1 - b.share, k = ((b.n = (b.n || 0) + 1) + (b.o.tilt || 0)) % 3; b.atk = lerp(5.6, 3.8, rage) + (p.spin > 0 || p.inv > 0 ? 2 : 0); this.h.sound('hush', 0.8);
      if (k === 0) { const c = clamp(p.x, -w + 5, w - 5), a = [c]; if (rage > 0.35) a.push(c > 0 ? c - 11 : c + 11); a.forEach((x) => this.lanes.push({ x, t: 0, r: 3.3, sec: p.sec })); } else if (k === 1) { const f = alive[0] || b.heart; for (let i = 0; i < (rage > 0.5 ? 5 : 3); i++) { this.spit({ ...f, x: f.x + (i - 1) * 5 }, me); const q = this.bolts[this.bolts.length - 1]; q.t = -i * 0.18; } } else { const n = 4, free = Math.floor(this.rnd() * n); for (let i = 0; i < n; i++) if (i !== free) this.add('thorn', { d: b.d + 30, x: ((i + 0.5) / n - 0.5) * 2 * (w - 2), h: 1.3, sec: p.sec, laid: 1 }); } }
  }
  laneStep(dt, me) { for (const l of this.lanes) { l.t += dt; const p = me.p; if (l.t > 1.35 && l.t < 1.95 && !l.hit && p.sec === l.sec && Math.abs(p.x - l.x) < l.r + 0.8 && p.h < 7 && !me.fin) { l.hit = 1; this.wound(me, null, 2); p.vs *= 0.92; } if (l.t > 1.35 && !l.said) { l.said = 1; this.h.sound('beam', 0.9); } } this.lanes = this.lanes.filter((l) => l.t < 2.1); }
  // ---------------------------------------------------------------- drawing
  draw() {
    const lead = this.pd === undefined ? 0 : clamp(this.h.focus().p.d - this.pd, 0, 4), T = this.o.T, sec = this.h.sec(), W = this.h.world(); if (this.g.parent !== W.scene) W.scene.add(this.g); const basis = () => { M.makeBasis(fr.R, fr.U, B.copy(fr.T).negate()); Q.setFromRotationMatrix(M); };
    let n = 0; for (const b of this.bolts) { if (b.sec !== sec || b.t < 0) continue; T.pos(b.d + lead, sec, b.x, b.h, P, fr); basis(); Q2.setFromEuler(E.set(0, -Math.atan2(b.vx, b.v), 0)); const k = b.dark ? 2.4 : 1; M.compose(P, Q.multiply(Q2), S.set(k, k, b.dark ? 0.55 : 1)); this.bm.setMatrixAt(n, M); C1.set(b.c).multiplyScalar(b.dark ? 3 : 5); this.bm.instanceColor.setXYZ(n++, C1.r, C1.g, C1.b); } this.bm.count = n; this.bm.instanceMatrix.needsUpdate = this.bm.instanceColor.needsUpdate = true; if (this.o.mode !== 'story') return;
    const u = this.hm.uniforms; u.uT.value = this.t % 600; u.uSky.value.set(W.look.hor || '#8899bb'); for (const k in this.fm) this.fm[k].count = 0;
    for (const f of this.foes) { if (f.sec !== sec) continue; const m = this.fm[f.k], i = m.count; T.pos(f.d + (f.k === 'thorn' ? 0 : lead), sec, f.x, f.h, P, fr); basis(); const s = KIND[f.k].size * (f.k === 'eye' ? 1.15 * (this.boss?.big || 1) : f.k === 'heart' ? 0.05 + 0.95 * f.open : f.pass ? 0.62 : 1); if (f.k === 'moth' || f.k === 'beetle') Q.multiply(Q2.setFromEuler(E.set(0.1, 0, clamp(-(f.vx || 0) * 0.03, -0.8, 0.8)))); else if (f.k === 'thorn') Q.multiply(Q2.setFromEuler(E.set(0, f.t * 1.4 + f.s * 6, 0))); else if (f.k === 'heart') Q.multiply(Q2.setFromEuler(E.set(this.t, this.t * 0.7, 0)));
      M.compose(P, Q, S.set(s, s * (f.k === 'eye' ? 0.12 + 0.88 * f.open : 1), s)); m.setMatrixAt(i, M); m.geometry.attributes.aS.setXYZW(i, f.s, f.flash || 0, f.k === 'heart' ? f.open * 1.2 : f.open ?? 0, f.k === 'moth' ? 0 : f.k === 'eye' ? 2 : f.k === 'heart' ? 2 : 1); m.count++; }
    for (const k in this.fm) { const m = this.fm[k]; if (!m.count) continue; m.instanceMatrix.needsUpdate = m.geometry.attributes.aS.needsUpdate = true; }
    const put = (o, h = 0) => { const on = o.sec === sec && !o.gone; o.g.visible = on; if (!on) return; T.pos(o.d + lead, sec, o.x, o.h + h, P, fr); basis(); o.g.position.copy(P); o.g.quaternion.copy(Q); }; if (this.boss?.t > 0) put(this.boss); if (this.ally?.t > 0) { put(this.ally, Math.sin(this.t * 1.4) * 0.2); }
    this.lm.visible = this.lanes.length > 0; if (this.lm.visible) { const pa = this.laneG.attributes, me = this.h.focus(), N = this.laneN; this.laneM.uniforms.uT.value = this.t % 100; for (let l = 0; l < 3; l++) { const q = this.lanes[l]; for (let i = 0; i < N; i++) for (const s of [0, 1]) { const j = (l * N + i) * 2 + s, d = me.p.d - 12 + i * 5.4; if (q) T.pos(d, sec, q.x + (s ? q.r : -q.r), 0.32, P, fr); else P.set(0, -1e5, 0); pa.position.setXYZ(j, P.x, P.y, P.z); pa.uv.setXY(j, s, i / N); pa.aK.setX(j, q ? (q.t < 1.35 ? Math.min(0.99, q.t * 1.4) : 1 + (q.t - 1.35) / 0.75) : 0); } } pa.position.needsUpdate = pa.uv.needsUpdate = pa.aK.needsUpdate = true; }
  }
  // where the autopilot had better be: -1 (left rail) to 1, or nothing if the way is clear
  safe(e) {
    const p = e.p, w = this.o.T.loops[p.sec].sample(this.o.T.local(p.d, p.sec), (this.smp3 ||= {})).w - 3, bad = []; for (const l of this.lanes) if (l.t < 1.95) bad.push([l.x, l.r + 2.2]); for (const f of this.foes) if ((f.k === 'thorn' || f.pass) && f.d > p.d - 2 && f.d < p.d + (f.pass ? 190 : 130)) bad.push([f.x, f.pass ? 5 : 4.2]); for (const b of this.bolts) if (b.dark && b.tgt === e && b.d - p.d < 45 && b.d > p.d) bad.push([b.x + b.vx * 0.2, 3]); if (!bad.length) return;
    let best = p.x / w, bs = 1e9; for (let i = -6; i <= 6; i++) { const x = (i / 6) * w, s = bad.reduce((a, [q, r]) => a + (Math.abs(x - q) < r ? 60 : 0), 0) + Math.abs(x - p.x); if (s < bs) { bs = s; best = i / 6; } } return best;
  }
  // the rivals' and the autopilot's trigger finger
  wants(e, skill) { const g = e.gun; if (g && (g.jam || g.heat > (g.rest || 0.7))) { g.hold = this.o.mode === 'battle' ? 3.2 + Math.random() * (4 - skill) : 1; g.rest = 0.3 + Math.random() * 0.25; return false; } if (g?.hold > 0) return false; const t = this.aim(e); if (!t) return false; const q = t.p || t, dx = Math.abs(q.x - e.p.x), dq = q.d - e.p.d; return dq < (this.o.mode === 'battle' ? 70 + skill * 20 : 170) && dx < 4.5 + dq * 0.03; }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } }); }
}
