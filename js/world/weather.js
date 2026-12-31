// Weather that comes and goes during a race. Each world has its own kind; when it starts, and how long it lasts, follows
// from the number of the race, so everyone on the grid sees the same sky. It changes what is already there (the sky's
// colours, the sun, the haze, how wet the road is) and adds one mesh: whatever is falling, moved entirely by its shader.
import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from '../util.js';

const C = (v) => new THREE.Color(v), V = THREE.Vector3;
// n: how many bits fall (High), box: the space they fill round you, v: their velocity, len: seconds of streak, w: width, c: colour, glow.
// sky: the colour the sky leans to and how far. sun, amb: what is left of the light. haze: times the fog. wet: water on the road. zap: lightning. disc: what is left of the sun's disc
const KINDS = {
  rain: { env: 0.62, n: 2200, box: 70, v: [5, -46, 3], len: 0.07, w: 0.026, c: '#cfe2f2', glow: 1.5, sky: ['#5a6875', 0.92], sun: 0.25, amb: 0.72, haze: 3, wet: 1, disc: 0.05, air: 1 },
  squall: { env: 0.6, n: 2300, box: 70, v: [22, -44, 9], len: 0.07, w: 0.028, c: '#d5ecf5', glow: 1.5, sky: ['#37596e', 0.9], sun: 0.24, amb: 0.7, haze: 2.8, wet: 1, disc: 0.05, zap: 1, air: 1 },
  storm: { env: 0.58, n: 2000, box: 70, v: [26, -38, 8], len: 0.07, w: 0.028, c: '#ffe0bc', glow: 1.4, sky: ['#4a2418', 0.82], sun: 0.25, amb: 0.66, haze: 2.6, wet: 0.7, disc: 0.1, zap: 1, air: 1 },
  acid: { env: 0.6, n: 2000, box: 70, v: [10, -36, 6], len: 0.07, w: 0.028, c: '#eaff9a', glow: 1.4, sky: ['#6d5a1c', 0.8], sun: 0.28, amb: 0.7, haze: 2.6, wet: 0.8, disc: 0.1, zap: 1, air: 1 },
  methane: { n: 2000, box: 70, v: [4, -20, 2], len: 0.1, w: 0.04, c: '#ffd2a0', glow: 1.7, sky: ['#2a140c', 0.4], sun: 0.6, amb: 0.8, haze: 1.7, wet: 1, zap: 1, air: 1 },
  dust: { env: 0.75, n: 1800, box: 80, v: [44, -1.5, 14], len: 0.07, w: 0.05, c: '#e6a874', glow: 1, sky: ['#a65c34', 0.9], sun: 0.4, amb: 0.85, haze: 5, wet: 0, disc: 0.2, air: 0.7 },
  snow: { n: 2300, box: 64, v: [9, -9, 5], len: 0.022, w: 0.06, c: '#ffffff', glow: 1.6, sky: ['#8ea6c4', 0.72], sun: 0.45, amb: 0.9, haze: 3.6, wet: 0.3, disc: 0.2, air: 0.5 },
  hail: { env: 0.65, n: 1700, box: 70, v: [30, -34, 10], len: 0.028, w: 0.05, c: '#c9e6ff', glow: 2.4, sky: ['#10245c', 0.78], sun: 0.35, amb: 0.8, haze: 1.8, wet: 0.5, zap: 1, air: 0.9 },
  ash: { n: 1600, box: 70, v: [3, -5, 2], len: 0.02, w: 0.06, c: '#ff9a4a', glow: 2.4, sky: ['#2a0c08', 0.5], sun: 0.6, amb: 0.8, haze: 2, wet: 0, air: 0.4 },
  spores: { n: 1700, box: 90, v: [2, 3.5, 1], len: 0.03, w: 0.07, c: '#b8ffcf', glow: 2.4, sky: ['#0d3a34', 0.4], sun: 0.6, amb: 0.85, haze: 1.7, wet: 0.6, air: 0.2 },
  meteors: { n: 90, box: 900, v: [150, -95, 60], len: 1.3, w: 0.5, c: '#ffd9a0', glow: 3.4, sky: ['#0a0c18', 0], sun: 1, amb: 1, haze: 1, wet: 0, air: 0 },
  ions: { n: 200, box: 700, v: [40, 16, 170], len: 1.1, w: 0.32, c: '#9fd8ff', glow: 2.6, sky: ['#1a1440', 0.12], sun: 0.95, amb: 1, haze: 1, wet: 0, air: 0.1 },
  embers: { n: 900, box: 110, v: [18, 26, 8], len: 0.05, w: 0.05, c: '#ffb04a', glow: 3, sky: ['#4a0e02', 0.25], sun: 1.1, amb: 1.05, haze: 1.3, wet: 0, air: 0.5 },
  eclipse: { env: 0.32, n: 0, sky: ['#0a1030', 0.96], sun: 0.05, amb: 0.3, haze: 1, wet: 0, disc: 0, stars: 0.9, air: 0 },
};
const PLACE = { earth: ['rain', 'eclipse'], venus: ['acid'], mars: ['dust'], jupiter: ['storm'], titan: ['methane'], hycean: ['squall'], trappist: ['spores'], europa: ['snow'], pluto: ['snow', 'meteors'], neptune: ['hail'], uranus: ['snow'], moon: ['meteors', 'eclipse'], mercury: ['ions', 'embers'], belt: ['meteors'], rings: ['meteors'], sun: ['embers'], janssen: ['ash'], horizon: ['ions'], nebula: ['ions'], pulsar: ['ions'] };

// The hours. On a world with a real sky the race runs from day into night (or from night into morning): the sky's
// colours at sundown and in the dark (top, middle, horizon), and the colour of the light. Nothing new is drawn for it.
const HOURS = {
  earth: [['#28307e', '#c4587c', '#ffb26c', '#ffa060'], ['#040818', '#0c1a44', '#24447e', '#a8c0ff']], venus: [['#5c2410', '#b84c1c', '#ffb45c', '#ffa050'], ['#160705', '#451809', '#a04a1a', '#ff9a58']],
  mars: [['#54363e', '#7f86a8', '#c4e2ff', '#d8e4ff'], ['#08070f', '#231622', '#553248', '#ffb494']], jupiter: [['#3a1e3c', '#a4506c', '#ffb486', '#ffb080'], ['#0a0817', '#231938', '#58395a', '#ffcaa4']],
  hycean: [['#1a2a70', '#cc5c9c', '#ffb48c', '#ffb27a'], ['#040f28', '#0b2a4a', '#1c6e7e', '#94ffec']], trappist: [['#2a1040', '#a02c50', '#ff8a4a', '#ff9a68'], ['#070516', '#1a123f', '#47286a', '#ffa89a']],
  titan: [['#1c0a0c', '#5a1a14', '#d86a2c', '#ffb070'], ['#080306', '#220a10', '#54201e', '#ffa888']], uranus: [['#1c3a70', '#6c7ccc', '#ffccdc', '#ffd8dc'], ['#04161f', '#0a3444', '#2a7480', '#ccfff8']], neptune: [['#141c62', '#5a50b4', '#ff9ec4', '#ffc4dc'], ['#02051c', '#0a1650', '#2c4ca4', '#b4ccff']],
};
const LIT = [[1, 1, 1, 1], [0.85, 0.85, 0.75, 1], [0.16, 0.42, 0.45, 0.22]]; // at noon, sundown and night: what is left of the sun, the light of the sky, what surfaces mirror of it, and the sun's disc

const WHITE = C('#fff'), T1 = C('#fff');
export class Weather {
  // seed: the number of the race. force: a kind to use, from the first second (story missions, the lab)
  constructor(world, seed, force) {
    const R = rng((seed | 0) + world.id.length * 977), l = PLACE[world.id] || ['meteors']; this.w = world; this.kind = force || l[Math.floor(R() * l.length)]; const K = (this.K = KINDS[this.kind]); this.k = 0; this.zap = 0; this.next = 0; this.R = R;
    this.t0 = force ? 2 : 14 + R() * 16; this.len = 30 + R() * 16; this.gap = 34 + R() * 22; this.rise = 6;
    const s = world.skyU, h = world.scene.children.find((o) => o.isHemisphereLight); this.hemi = h; this.fixed = world.id === 'rings'; // (Saturn moves its own sun)
    this.was = { sun: world.sun.intensity, amb: h.intensity, fog: world.scene.fog.density, fogC: world.scene.fog.color.clone(), env: world.scene.environmentIntensity, grime: world.grime?.x ?? 0, ...(s && { top: s.uTop.value.clone(), mid: s.uMid.value.clone(), hor: s.uHor.value.clone(), cloud: s.uCloud.value, disc: s.uDisc.value, stars: s.uStars.value }) };
    this.orig = { ...this.was, sunC: world.sun.color.clone(), hemi: h.color.clone(), ground: h.groundColor.clone(), rim: world.u.uRimL.value.clone(), air: world.u.uAirG.value.clone() }; this.hours = s?.uTurn && HOURS[world.id]?.map((l) => l.map(C)); if (this.hours) for (const k of ['top', 'mid', 'hor', 'fogC']) this.was[k] = this.was[k].clone(); // (`was` is what the weather starts from; the hours move it)
    this.way = R() < 0.72 ? 1 : -1; // into the night, or out of it
    this.tint = C(K.sky[0]); this.dark = this.tint.clone().multiplyScalar(0.6);
    if (K.n) {
      const n = Math.round(K.n * [0.3, 0.6, 1][world.q]), p = new Float32Array(n * 12), c = new Float32Array(n * 8), ix = []; for (let i = 0; i < n; i++) { const r = [Math.random(), Math.random(), Math.random()]; [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach((q, j) => { p.set(r, i * 12 + j * 3); c.set(q, i * 8 + j * 2); }); const q = i * 4; ix.push(q, q + 1, q + 2, q, q + 2, q + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 2)); g.setIndex(ix);
      this.u = { uCam: { value: new V() }, uOff: { value: new V() }, uV: { value: new V() }, uK: { value: 0 }, uB: { value: K.box }, uW: { value: K.w }, uC: { value: C(K.c).multiplyScalar(K.glow) } };
      this.o = new THREE.Mesh(g, dropMat(this.u)); this.o.frustumCulled = false; this.o.renderOrder = 9; this.o.layers.set(1); this.o.visible = false; this.o.userData.keep = true; world.scene.add(this.o); this.v = new V(...K.v);
    }
  }
  // x: how far the race has run, 0 to 1
  hour(x) {
    if (!this.hours) return 0; let k = clamp(x, 0, 1); if (this.way < 0) k = 1 - k; k = Math.round(smooth(0.06, 0.86, k) * 500) / 500; if (k === this.hr) return k; this.hr = k; this.last = -1;
    const b = this.was, o = this.orig, [D, N] = this.hours, i = k < 0.5 ? 0 : 1, u = i ? k * 2 - 1 : k * 2, L = LIT[i], M = LIT[i + 1], f = (j) => lerp(L[j], M[j], u);
    ['top', 'mid', 'hor'].forEach((n, j) => { b[n].copy(i ? D[j] : o[n]).lerp(i ? N[j] : D[j], u); }); b.fogC.copy(o.fogC).lerp(b.hor, Math.min(1, k * 1.7)); if (k > 0.5) b.fogC.lerp(b.mid, u * 0.6);
    this.w.sun.color.copy(i ? D[3] : o.sunC).lerp(i ? N[3] : D[3], u); b.sun = o.sun * f(0); b.amb = o.amb * f(1); b.env = o.env * f(2); b.disc = o.disc * f(3); b.stars = Math.max(o.stars, i ? u * 1.1 : 0); b.cloud = o.cloud; this.turn = Math.min(1, k * 4); this.w.u.uNight.value = smooth(0.4, 0.92, k);
    // everything lit by the sky, and the haze over the distance, goes with it
    const H = this.w.u.uHue.value; for (const c of ['r', 'g', 'b']) H[c] = clamp((b.hor[c] * 0.5 + b.mid[c] + 0.004) / (o.hor[c] * 0.5 + o.mid[c] + 0.004), 0.12, 1.5); H.lerp(WHITE, 1 - Math.min(1, k * 2.4)); const m = Math.max(H.r, H.g, H.b); T1.copy(H).multiplyScalar(1 / m); // (the light of the sky takes only its tint: its strength is above)
    this.hemi.color.copy(o.hemi).multiply(T1); this.hemi.groundColor.copy(o.ground).multiply(T1); this.w.u.uRimL.value.copy(o.rim).multiply(H); this.w.u.uAirG.value.copy(o.air).multiply(H); return k;
  }
  // t: race clock, dt, cam, vel: how fast the camera moves through the air. Returns how strong it is (0 to 1).
  update(t, dt, cam, vel, calm) {
    const K = this.K, W = this.w, b = this.was, s = W.skyU, u = t - this.t0, cyc = this.len + this.gap, q = u < 0 ? -1 : u % cyc, k = (this.k = q < 0 || q > this.len ? 0 : smooth(0, this.rise, q) * smooth(this.len, this.len - 7, q));
    this.zap = Math.max(0, this.zap - dt * 5); if (K.zap && k > 0.6 && t > this.next) { this.zap = calm ? 0 : 0.6 + Math.random() * 0.4; this.boom = true; this.next = t + 3.5 + Math.random() * 7; } else if (this.zap > 0.2 && this.zap < 0.5 && Math.random() < 0.25) this.zap = 0.8; // lightning stutters
    if (k !== this.last || this.zap > 0) { this.last = k; const z = this.zap * this.zap;
      if (!this.fixed) W.sun.intensity = b.sun * lerp(1, K.sun, k); this.hemi.intensity = b.amb * lerp(1, K.amb, k) + z * 1.6; W.scene.fog.density = b.fog * lerp(1, K.haze, k); W.scene.environmentIntensity = b.env * lerp(1, K.env ?? 0.4 + 0.6 * K.amb, k); if (W.grime) W.grime.x = Math.max(b.grime, K.wet * k);
      W.scene.fog.color.copy(b.fogC).lerp(this.tint, K.sky[1] * 0.75 * k); if (s) { s.uTop.value.copy(b.top).lerp(this.dark, K.sky[1] * k); s.uMid.value.copy(b.mid).lerp(this.tint, K.sky[1] * k); s.uHor.value.copy(b.hor).lerp(this.tint, K.sky[1] * 0.8 * k); if (z) { s.uMid.value.addScalar(z * 0.3); s.uHor.value.addScalar(z * 0.2); } s.uCloud.value = K.wet > 0.5 ? lerp(b.cloud, Math.max(b.cloud, 0.95), k) : b.cloud; s.uDisc.value = b.disc * lerp(1, K.disc ?? 1, k); s.uStars.value = lerp(b.stars, Math.max(b.stars, K.stars ?? 0), k); if (s.uTurn) s.uTurn.value = Math.min(1, Math.max(k + z, this.turn || 0)); } }
    const o = this.o; if (o) { o.visible = k > 0.02 && !W.veiled; if (o.visible) { const U = this.u; U.uK.value = k; U.uCam.value.copy(cam.position); U.uOff.value.addScaledVector(this.v, dt); for (const a of ['x', 'y', 'z']) U.uOff.value[a] %= K.box; U.uV.value.copy(this.v).multiplyScalar(K.len).addScaledVector(vel, K.box < 200 ? -K.len * 0.4 : 0); } }
    return k;
  }
  // put the world back as it was
  end() { const u = this.w.u, r = this.orig; u.uNight.value = 0; u.uHue.value.set(1, 1, 1); u.uRimL.value.copy(r.rim); u.uAirG.value.copy(r.air); this.hemi.color.copy(r.hemi); this.hemi.groundColor.copy(r.ground); const b = this.orig, W = this.w, s = W.skyU; if (this.gone || W.gone) return; this.gone = true; W.sun.intensity = b.sun; W.sun.color.copy(b.sunC); this.hemi.intensity = b.amb; W.scene.fog.density = b.fog; W.scene.fog.color.copy(b.fogC); W.scene.environmentIntensity = b.env; if (W.grime) W.grime.x = b.grime; if (s) { s.uTop.value.copy(b.top); s.uMid.value.copy(b.mid); s.uHor.value.copy(b.hor); s.uCloud.value = b.cloud; s.uDisc.value = b.disc; s.uStars.value = b.stars; if (s.uTurn) s.uTurn.value = 0; } if (this.o) { this.o.geometry.dispose(); this.o.material.dispose(); this.o.removeFromParent(); } }
}
// a streak: a thin quad along its own path, wrapped round the camera so that a few hundred fill the air
export const dropMat = (u = { uCam: { value: new V() }, uOff: { value: new V() }, uV: { value: new V(0, -1, 0) }, uK: { value: 0 }, uB: { value: 70 }, uW: { value: 0.02 }, uC: { value: C('#fff') } }) => new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `attribute vec2 aC;uniform vec3 uCam,uOff,uV;uniform float uB,uK,uW;varying float vA,vY;void main(){vec3 p=mod(position*uB+uOff-uCam+uB*.5,uB)-uB*.5;vec3 q=p+uV*(aC.y-.5);vec3 sd=normalize(cross(normalize(uV),normalize(q)+vec3(1e-4)));float D=length(p);q+=sd*aC.x*uW*(1.+D*.035)*(uB>200.?.15+.85*aC.y:1.);
    float seed=fract(position.x*91.7+position.y*13.3);vA=step(seed,uK)*smoothstep(uB*.5,uB*.32,D)*(uB>200.?smoothstep(uB*.1,uB*.22,D):smoothstep(uB*.02,uB*.07,D))*(.35+.65*fract(seed*7.));vY=aC.y;gl_Position=projectionMatrix*viewMatrix*vec4(uCam+q,1.);}`,
  fragmentShader: 'uniform vec3 uC;varying float vA,vY;void main(){gl_FragColor=vec4(uC*vA*smoothstep(0.,.6,vY)*smoothstep(1.,.88,vY),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
export const KIND_OF = { storm: 'dust', flare: 'embers', squall: 'storm', snow: 'hail', beam: 'ions', dark: 'ions' }; // the weather that goes with what chases you (story.js FRONTS)
