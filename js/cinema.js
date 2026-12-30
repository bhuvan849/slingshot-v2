// Everything filmed rather than flown: the fly-past before the countdown, the television cameras after the finish, the
// replay of a race's best moments, the podium, and photo mode. main.js asks it once a frame whether it wants the camera.
// None of it touches the race: a replay moves copies of the ships' states and puts the real ones back afterwards.
import * as THREE from 'three';
import { clamp, lerp, mod, smooth } from './util.js';
import { COURSES, LOCATIONS } from './courses.js';
import { createShip, label, disposeOf, COLORS } from './ships.js';
import * as kit from './world/kit.js';

const V = THREE.Vector3, fr = { R: new V(), T: new V(), U: new V() }, f2 = { R: new V(), T: new V(), U: new V() }, CP = new V(), LK = new V(), A = new V();
export const INTRO = 6.6, COUNT = 4.2; // seconds of fly-past, then of countdown
const HZ = 20, W = 14; // the recorder: samples a second, numbers a sample
const $ = (id) => document.getElementById(id), hash = (n) => Math.abs(Math.sin(n * 91.17 + 4.1) * 4375.85) % 1;

export class Cinema {
  constructor(G, director, fx, post, hooks) { Object.assign(this, { G, director, fx, post, hooks }); this.kind = ''; this.tape = new Map(); this.moments = []; this.look = 0; this.ph = { yaw: 0.6, pitch: 0.16, dist: 13, fov: 46 }; this.wirePhoto(); }
  // which film is running shows in the page as body[data-film], and the style sheet does the rest
  set(kind) { if (this.kind === kind) return; this.kind = kind; document.body.dataset.film = kind; this.hooks.frameView(); }
  get frozen() { return this.kind === 'replay' || (this.kind === 'podium' && this.hooks.alone()) || (this.kind === 'photo' && this.still); }

  // ---------------------------------------------------------------- recording
  start() { this.end(); this.tape.clear(); this.moments = []; this.rec = 0; this.rank = 0; this.set(''); this.cut = -1; const c = COURSES[this.G.race.c]; $('cardName').textContent = c.name; $('cardPlace').textContent = c.kind === 'route' ? c.blurb : LOCATIONS[c.sectors[0]].place; $('cardLaps').textContent = this.G.race.l === 1 ? '1 lap' : `${this.G.race.l} laps`; if (this.G.mis) { $('cardName').textContent = this.G.mis.m.name; $('cardLaps').textContent = this.G.misBrief(this.G.mis.m); } $('cardSkip').hidden = !this.hooks.alone(); }
  record(t, list) {
    const n = Math.floor(t * HZ); if (n < this.rec) return; this.rec = n + 1;
    for (const e of this.G.ents.values()) {
      let q = this.tape.get(e.id); if (!q) this.tape.set(e.id, (q = { a: new Float32Array(HZ * 60 * W), n0: n, n: 0 })); const k = (n - q.n0) * W; if (k + W > q.a.length) { if (q.a.length > HZ * 1500 * W) continue; const b = new Float32Array(q.a.length * 2); b.set(q.a); q.a = b; }
      const p = e.p, fl = (p.boost > 0) | ((p.shield > 0) << 1) | ((p.ground ? 1 : 0) << 2) | ((p.fly ? 1 : 0) << 3) | ((p.drift + 1) << 4) | ((e.gone ? 1 : 0) << 6) | ((p.ul > 0 ? 1 : 0) << 7);
      for (let j = q.n; j <= n - q.n0; j++) q.a.set([p.d, p.x, p.h, p.psi, p.vs, p.steer, p.spin, p.warp, p.hyp, fl, p.sec, p.charge, p.pit, p.rol], j * W); q.n = n - q.n0 + 1;
    }
    const me = this.G.focus, r = list.indexOf(me) + 1; if (this.rank && r !== this.rank && t > 7 && !me.fin) this.mark(r < this.rank ? 3 : 1.5); this.rank = r;
  }
  mark(weight) { const p = this.G.focus?.p; if (p && this.G.t > 5 && p.hyp <= 0 && p.warp <= 0) this.moments.push({ t: this.G.t, w: weight, sec: p.sec }); }
  canReplay() { return this.tape.size > 0 && this.G.focus && (this.hooks.alone() || [...this.G.ents.values()].every((e) => e.fin || e.gone)); }

  // ---------------------------------------------------------------- replay: the start, up to four of the best moments, the finish
  replay() {
    if (!this.canReplay()) return; const G = this.G, end = G.focus.fin ? G.focus.fin / 1000 : G.t; this.end();
    const picked = []; for (const m of [...this.moments].sort((a, b) => b.w - a.w)) if (picked.length < 4 && m.t < end - 10 && !picked.some((q) => Math.abs(q.t - m.t) < 8)) picked.push(m); picked.sort((a, b) => a.t - b.t);
    this.clips = [{ a: 0, b: 5.5 }, ...picked.map((m) => ({ a: Math.max(5.5, m.t - 3.2), b: m.t + 2, slow: m.w > 3.5 ? m.t : 0 })), { a: Math.max(0, end - 5.5), b: end + 0.9, slow: end - 0.25 }]; this.clip = 0; this.rt = 0;
    this.saved = [...G.ents.values()].map((e) => [e, { ...e.p }]); this.taken = G.worlds.map((w) => w && [w, w.taken.slice()]).filter(Boolean); for (const [w] of this.taken) w.taken.fill(0); this.sheetWas = !$('sheet').hidden; $('sheet').hidden = true; this.set('replay'); this.fx.clear?.(); this.cut = -1; for (const e of G.ents.values()) e.trail?.reset();
  }
  sample(e, t) {
    const q = this.tape.get(e.id); if (!q) return; const u = clamp(t * HZ - q.n0, 0, q.n - 1.001), i = Math.floor(u), f = u - i, a = q.a, k = i * W, j = Math.min(i + 1, q.n - 1) * W, p = e.p, same = a[k + 10] === a[j + 10] && Math.abs(a[k] - a[j]) < 60, m = (n) => (same ? a[k + n] + (a[j + n] - a[k + n]) * f : a[k + n]), was = p.spin > 0;
    p.d = m(0); p.x = m(1); p.h = m(2); p.psi = m(3); p.vs = m(4); p.steer = m(5); p.spin = a[k + 6]; p.warp = a[k + 7]; p.hyp = a[k + 8]; const fl = a[k + 9]; p.boost = fl & 1 ? 0.3 : 0; p.shield = fl & 2 ? 2 : 0; p.ul = fl & 128 ? 0.3 : 0; p.ground = !!(fl & 4); p.fly = !!(fl & 8); p.drift = ((fl >> 4) & 3) - 1; p.sec = a[k + 10]; p.charge = a[k + 11]; p.pit = m(12); p.rol = m(13); p.fall = p.inv = p.dil = p.roll = 0; p.vx = 0; p.vh = same ? (a[j + 2] - a[k + 2]) * HZ : 0;
    if (p.spin > 0 && !was && e.pos && p.sec === this.G.sec) this.fx.blast(e.pos, A.set(0, 1, 0), Math.max(0, p.h), new V().copy(e.fwd || A).multiplyScalar(p.vs), COLORS[e.color], 0.7);
  }
  // called at the top of a frame: moves the ships to where the tape says
  play(dt) {
    if (this.kind !== 'replay' && !(this.kind === 'photo' && this.from === 'replay')) return; if (this.kind === 'photo') dt = 0;
    const c = this.clips[this.clip], near = c.slow ? Math.abs(this.rt + c.a - c.slow) : 9; this.rt += dt * (near < 0.7 ? lerp(0.22, 1, smooth(0.15, 0.7, near)) : 1);
    if (c.a + this.rt > c.b) { this.clip = (this.clip + 1) % this.clips.length; this.rt = 0; this.cut = -1; this.director.lens.flash = 0.35; for (const e of this.G.ents.values()) e.trail?.reset(); } this.time = this.clips[this.clip].a + this.rt; for (const e of this.G.ents.values()) this.sample(e, this.time);
  }
  // the time the world should show, if not the race's own
  get clock() { return this.kind === 'replay' || (this.kind === 'photo' && this.from === 'replay') ? this.time : null; }
  end() {
    if (this.kind === 'photo') this.photo(false); if (this.kind === 'replay') { for (const [e, p] of this.saved) Object.assign(e.p, p); for (const [w, t] of this.taken) w.taken.set(t); for (const e of this.G.ents.values()) e.trail?.reset(); if (this.sheetWas) $('sheet').hidden = false; this.time = null; this.podDone = false; }
    if (this.pod) { disposeOf(this.pod.g); for (const s of this.pod.ships) s.dispose(); this.pod = null; } this.set('');
  }

  // ---------------------------------------------------------------- podium: the first three, on the start line, in front of the stands
  podium(list) {
    const G = this.G, w = G.world, T = G.T, top = list.filter((e) => e.fin).slice(0, 3); if (!top.length || this.pod) return; const g = new THREE.Group(), ships = [], at = [[0, 3.1], [-10.5, 2], [10.5, 1.25]], S0 = 24; w.scene.add(g);
    const put = (o, x, h, back = 0) => { T.loops[G.sec].pos(S0 - back, x, h, o.position, fr); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fr.R, fr.U, A.copy(fr.T).negate())); g.add(o); return o; };
    const dark = kit.std(w, '#15171e', { roughness: 0.55, metalness: 0.5 }), beam = kit.glowMat(w, 'float e=pow(abs(dot(normalize(vN),normalize(cameraPosition-vW))),1.8);gl_FragColor=vec4(uC*e*pow(vUv.y,1.5)*(.8+.2*ns(vec3(vW.xz*.4,uT*.3))),1.);', { uC: { value: new THREE.Color('#fff1d8').multiplyScalar(0.22) } }, { pre: 'uniform vec3 uC;', p: { transparent: true, blending: kit.ADD, depthWrite: false, side: THREE.DoubleSide } });
    top.forEach((e, i) => {
      const [x, h] = at[i], c = COLORS[e.color]; put(new THREE.Mesh(new THREE.CylinderGeometry(4.7, 5.1, h, 8, 1).rotateY(Math.PI / 8), dark), x, h / 2); put(new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.09, 6, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), new THREE.MeshBasicMaterial({ color: kit.hdr(c, 2.4) })), x, h).rotateY(0);
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const k = cv.getContext('2d'); k.fillStyle = '#fff'; k.font = 'italic 800 120px "Barlow Condensed", "Arial Narrow", sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(i + 1, 60, 70); const tx = new THREE.CanvasTexture(cv), num = put(new THREE.Mesh(new THREE.PlaneGeometry(1.1 * h + 0.3, 1.1 * h + 0.3), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, color: kit.hdr('#ffffff', 1.4) })), x, h * 0.5, -4.66); num.rotateY(Math.PI);
      const s = createShip(e.kind, c); put(s.o, x, h + 2.1); s.o.scale.setScalar(1.22); s.o.rotateX(-0.27); // nose dipped toward the camera, to show its back
      s.o.updateMatrixWorld(true); s.base = s.o.position.clone(); s.up = fr.U.clone(); s.q = s.o.quaternion.clone(); ships.push(s); const tag = put(label(e.name, c), x, h + 6.2); tag.scale.set(7.2, 1.8, 1); const b = put(new THREE.Mesh(new THREE.CylinderGeometry(1, 6.4, 26, 24, 1, true), beam), x, 13 + h * 0.5); b.renderOrder = 4;
    });
    { // paper, turning as it falls, for as long as the picture is up
      const n = 320, geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4), c = new Float32Array(n * 3), cols = [w.look.accent, w.look.glow, w.look.pad, '#ffffff', ...top.map((e) => COLORS[e.color])].map((q) => new THREE.Color(q)); for (let i = 0; i < n; i++) { s.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); const q = cols[i % cols.length]; c.set([q.r, q.g, q.b], i * 3); } geo.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 3)); geo.instanceCount = n; this.cu = { uT: { value: 0 } };
      const m = put(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.cu, side: THREE.DoubleSide, vertexShader: 'attribute vec4 aS;attribute vec3 aC;uniform float uT;varying vec3 vC;void main(){float t=uT*(.13+.07*aS.w)+aS.y,y=1.-fract(t),on=step(1.,t+step(.0,uT-1.)*1.);float a=uT*(3.+5.*aS.w)+aS.x*40.,b=uT*(2.+3.*aS.z)+aS.y*30.;vec3 p=position*vec3(.42,.26,1.)*(.7+.6*aS.z);p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;p.xy=mat2(cos(b),sin(b),-sin(b),cos(b))*p.xy;vC=aC*(.55+.6*abs(cos(a)));p+=vec3((aS.x-.5)*38.+sin(uT*1.3+aS.z*20.)*1.4,y*22.-1.,(aS.z-.5)*26.+cos(uT+aS.x*20.));gl_Position=projectionMatrix*modelViewMatrix*vec4(p*on,1.);}', fragmentShader: 'varying vec3 vC;void main(){gl_FragColor=vec4(vC,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })), 0, 0); m.frustumCulled = false; }
    this.pod = { g, ships, S0, t: 0 }; this.set('podium'); this.G.sound.play('cheer', 1);
  }

  // ---------------------------------------------------------------- photo mode
  photo(on) {
    const G = this.G; if (on) { if (this.kind === 'photo') return; this.from = this.kind; this.still = this.hooks.alone(); $('pause').hidden = true; this.sheetHid = !$('sheet').hidden; $('sheet').hidden = true; const s = this.director.s; void s; this.ph.yaw = 0.7; this.ph.pitch = 0.14; this.ph.dist = 12; this.ph.fov = 44; $('lensR').value = 44; this.set('photo'); $('snap').focus({ preventScroll: true }); }
    else if (this.kind === 'photo') { const back = this.from; this.from = ''; this.director.cue('cut'); if (this.sheetHid) $('sheet').hidden = false; this.set(back || ''); if (!back && G.mode === 'race' && !G.done) this.hooks.pause(true); }
  }
  wirePhoto() {
    const P = this.ph, v = $('view'), pts = new Map(); let gap = 0; const on = () => this.kind === 'photo';
    v.addEventListener('pointerdown', (e) => { if (!on()) return; pts.set(e.pointerId, [e.clientX, e.clientY]); v.setPointerCapture(e.pointerId); gap = 0; }); const up = (e) => { pts.delete(e.pointerId); gap = 0; }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
    v.addEventListener('pointermove', (e) => { const q = pts.get(e.pointerId); if (!on() || !q) return; if (pts.size === 1) { P.yaw += (e.clientX - q[0]) * 0.006; P.pitch = clamp(P.pitch + (e.clientY - q[1]) * 0.005, -0.06, 1.35); } q[0] = e.clientX; q[1] = e.clientY; if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) P.dist = clamp((P.dist * gap) / d, 5, 70); gap = d; } });
    v.addEventListener('wheel', (e) => { if (on()) { e.preventDefault(); P.dist = clamp(P.dist * Math.exp(e.deltaY * 0.0012), 5, 70); } }, { passive: false });
    addEventListener('keydown', (e) => { if (!on() || e.target.tagName === 'INPUT') return; const k = { ArrowLeft: [-0.06, 0], ArrowRight: [0.06, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.code]; if (k) { e.preventDefault(); P.yaw += k[0]; P.pitch = clamp(P.pitch + k[1], -0.06, 1.35); } if (e.code === 'Equal') P.dist = Math.max(5, P.dist * 0.92); if (e.code === 'Minus') P.dist = Math.min(70, P.dist * 1.08); });
    $('lensR').oninput = (e) => { P.fov = +e.target.value; }; const looks = ['Natural', 'Vivid', 'Noir']; $('looks').replaceChildren(...looks.map((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', i === 0); b.onclick = () => { this.look = i; [...$('looks').children].forEach((q, j) => q.setAttribute('aria-pressed', i === j)); }; return b; }));
    $('snap').onclick = () => { this.want = true; };
  }
  // The picture is taken straight after it is drawn, at up to twice the screen's sharpness, then the canvas goes back to normal.
  shutter(draw) {
    if (!this.want) return; this.want = false; const P = this.post, k = P.k, cv = P.gl.domElement; P.sharp = true; P.size(); this.hooks.frameView(); draw(); const G = this.G, name = `slingshot-${G.world.id}-${Date.now() % 1e6}.png`;
    cv.toBlob(async (b) => {
      P.sharp = false; P.k = k; P.size(); this.hooks.frameView(); if (!b) return; const file = new File([b], name, { type: 'image/png' });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('snap').textContent = 'Saved'; setTimeout(() => ($('snap').textContent = 'Save photo'), 1500);
    }, 'image/png'); this.G.sound.play('shutter'); this.director.lens.flash = 0.6;
  }

  // ---------------------------------------------------------------- the cameras. Returns true if it has placed the camera this frame.
  camera(dt, now) {
    const G = this.G, D = this.director, L = D.lens, T = G.T, e = G.focus; if (G.mode !== 'race' || !e?.pos) return false; const p = e.p, tall = innerWidth < innerHeight, calmLens = () => Object.assign(L, { blur: 0, ca: 0.06, vig: 0.32, sat: 1 });
    if (G.t < -COUNT - 0.02 && !this.kind && !G.calm) { this.set('intro'); this.fx.clear?.(); }
    if (this.kind === 'intro') { if (G.t >= -COUNT) { this.set(''); D.cue('cut'); return false; } this.intro(G.t + COUNT + INTRO, tall); calmLens(); return true; }
    if (this.kind === 'photo') {
      const P = this.ph; T.pos(p.d, p.sec, p.x, Math.max(0, p.h) + 0.9, LK, fr); const c = Math.cos(P.pitch) * P.dist; CP.copy(LK).addScaledVector(fr.T, -Math.cos(P.yaw) * c).addScaledVector(fr.R, Math.sin(P.yaw) * c).addScaledVector(fr.U, Math.sin(P.pitch) * P.dist);
      D.aim(CP, LK, fr.U, 0, P.fov, 0); Object.assign(L, { blur: 0, ca: 0.03, vig: [0.3, 0.22, 0.55][this.look], sat: [1, 1.32, 0][this.look] }); return true;
    }
    if (this.kind === 'podium') {
      const q = this.pod; q.t += dt; this.cu.uT.value = q.t; const a = Math.sin(q.t * 0.16) * (G.calm ? 0.1 : 0.5), sh = $('sheet').hidden ? null : $('sheet').firstElementChild.getBoundingClientRect(), fw = sh && !tall ? sh.left : innerWidth, fh = sh && tall ? sh.top : innerHeight, r = clamp((35 * innerHeight) / (0.689 * fw), (13 * innerHeight) / (0.689 * fh), 90) + 6 - 6 * smooth(0, 5, q.t), lp = T.loops[G.sec]; lp.pos(q.S0, 0, 0, LK, fr); CP.copy(LK).addScaledVector(fr.T, Math.cos(a) * r).addScaledVector(fr.R, Math.sin(a) * r).addScaledVector(fr.U, 5.5 + Math.sin(q.t * 0.21) * 1.5); LK.addScaledVector(fr.U, 4.2);
      q.ships.forEach((s, i) => { s.o.position.copy(s.base).addScaledVector(s.up, Math.sin(now * 1.5 + i * 2) * 0.16); s.o.quaternion.copy(s.q).multiply(new THREE.Quaternion().setFromAxisAngle(A.set(0, 1, 0), Math.sin(now * 0.3 + i) * 0.35)); s.update(dt, { visible: true, thrust: 0.25, steer: Math.sin(now * 0.7 + i) * 0.4, rail: G.world.look.glow, run: now * 9 }); }); D.aim(CP, LK, fr.U, 0, 38, dt); calmLens(); return true;
    }
    if (this.kind === 'replay' || (G.done && e.fin && p.hyp <= 0)) { if (p.hyp > 0) return false; this.tv(dt, e, tall); return true; }
    return false;
  }
  // three shots: down the road at a speed no ship can reach, up over the course, and along the ships on the grid
  intro(t, tall) {
    const G = this.G, T = G.T, D = this.director, lp = T.loops[0], n = Math.min(2, Math.floor(t / (INTRO / 3))), u = (t - (n * INTRO) / 3) / (INTRO / 3), wide = tall ? 14 : 0, run = (G.world.runs || [])[1] || (G.world.runs || [])[0], s0 = run ? run[0] - 150 : lp.L * 0.3; let up = fr.U;
    if (n !== this.cut) { this.cut = n; this.off = lp.arches.reduce((o, a) => (a > lp.L - 350 && a < lp.L - 262 ? a + 354 - lp.L : o), 0); // not from inside an arch
      D.lens.flash = n ? 0.25 : 0.6; }
    if (n === 0) { const s = s0 + 470 * (u * 0.55 + u * u * 0.45); lp.pos(s, 0, lerp(13, 3.2, smooth(0, 0.7, u)), CP, fr); lp.pos(s + 42, 0, 4, LK, f2); D.aim(CP, LK, up, 0, 70 + wide, 0); }
    else if (n === 1) { const s = lp.L - 330 + u * 60 + (this.off ??= 0); lp.pos(s, 0, lerp(7, 64, smooth(0, 1, u)), CP, fr); lp.pos(s + 190, 0, lerp(10, -6, u), LK, f2); up = f2.U; D.aim(CP, LK, up, 0, 58 + wide, 0); }
    else { const back = -10 - 8 * Math.max(3, G.ents.size); lp.pos(lerp(10, back * 0.72, smooth(0, 1, u)), lerp(-2.4, 2.4, u), 1.9, CP, fr); lp.pos(lerp(-16, back - 6, smooth(0, 1, u)), lerp(4, -2, u), 1.6, LK, f2); D.aim(CP, LK, up, 0, 52 + wide, 0); }
  }
  // Television: the lap is cut into stretches and each has its own camera, so a ship is handed from one to the next. A
  // camera at the rail or over the road stands still, follows the ship round and zooms to hold its size.
  tv(dt, e, tall) {
    const G = this.G, T = G.T, D = this.director, p = e.p, lp = T.loops[p.sec], s = T.local(p.d, p.sec), len = 235, k = Math.floor(s / len), o = lp.sample(s, {}), mid = (k + 0.62) * len, m = lp.sample(mid, {}), flat = m.surf && !m.fly && m.cs * m.w < 0.3; let kind = Math.floor(hash(k + p.sec * 31 + 2) * 5); if (o.fly || !flat) kind = 3 + (k % 2); const id = p.sec * 1000 + k * 10 + kind;
    const first = id !== this.cut; this.cut = id; let fov = 40; const side = hash(k * 3 + 1) < 0.5 ? -1 : 1; T.pos(p.d, p.sec, p.x, Math.max(0, p.h) + 0.6, LK, fr);
    if (kind < 3) { if (kind === 2) lp.pos(mid, side * m.w * 0.3, 10.5, CP, f2); else lp.pos(mid, side * (m.w + 1.9), kind ? 4.6 : 3.2, CP, f2); const d = CP.distanceTo(LK); fov = clamp(2 * Math.atan((tall ? 15 : 8.5) / d) * 57.3, tall ? 22 : 13, 64); D.aim(CP, LK, f2.U, 0, first ? fov : D.s.fov + (fov - D.s.fov) * (1 - Math.exp(-7 * dt)), dt, first ? 0 : 22); }
    else { const u = mod(s, len) / len, front = kind === 3; T.pos(p.d + (front ? 13 - u * 3 : -17 + u * 9), p.sec, p.x * 0.8 + side * (front ? 4.5 - u * 9 : 3), Math.max(0, p.h) + (front ? 1.7 : 7.5 - u * 3), CP, f2); fov = tall ? 66 : front ? 46 : 58; D.aim(CP, LK, fr.U, 0, fov, dt, 0); }
    D.s.fov = D.cam.fov; D.s.up.copy(fr.U); D.snap = true; Object.assign(D.lens, { blur: kind < 3 || G.calm ? 0.05 : 0.45, ca: 0.08, vig: 0.36, sat: 1.04 });
  }
}
