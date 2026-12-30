// CameraDirector: all camera behaviour, and the lens treatment (blur, colour fringing, vignette, flash) post.js applies.
//
// The one rule of the chase camera: it lives in the TRACK's moving frame. Every spring here works on an offset from
// the ship (metres behind, across, above), never on a world position. A spring on a world position trails a moving
// target by speed x smoothing time, which at racing speed is 20 m or more: the ship becomes a dot and the world seems
// to crawl. Offsets have no such lag, so the ship keeps its size at any speed and frame rate.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';
import { HYPER } from './physics.js';

const V = THREE.Vector3, F = () => ({ R: new V(), T: new V(), U: new V() });
const P0 = new V(), P1 = new V(), LOOK = new V(), CP = new V(), CL = new V(), UP = new V(), PR = new V(), fr = F(), fr2 = F(), fr3 = F(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
// smooth pseudo-random wobble, -1..1: sums of sines that never line up, so shake reads as a shudder and not as static
const wob = (t, k) => Math.sin(t * 31 + k * 1.7) * 0.5 + Math.sin(t * 47.3 + k * 4.1) * 0.32 + Math.sin(t * 73.7 + k * 2.3) * 0.18;

// back, up: metres from the ship. aim: height of the point looked at. fov at rest. gain: how much the lens opens with speed.
export const VIEWS = [
  { name: 'Chase', back: 9.4, up: 2.9, aim: 2.7, fov: 62, gain: 1 },
  { name: 'Low', back: 7.1, up: 1.55, aim: 2.3, fov: 68, gain: 1 },
  { name: 'Far', back: 13.5, up: 4.6, aim: 2.6, fov: 58, gain: 0.9 },
  { name: 'Nose', back: -1.6, up: 0.75, aim: 1.7, fov: 76, gain: 0.7, nose: true },
];

export class CameraDirector {
  constructor(cam) {
    this.cam = cam; this.rear = new THREE.PerspectiveCamera(62, 3, 0.5, 16000); this.rear.layers.enable(1); this.view = 0;
    this.s = { x: 0, xv: 0, psi: 0, h: 1.1, up: new V(0, 1, 0), q: new THREE.Quaternion(), fov: 60, air: 0, drift: 0, fly: 0, steer: 0, back: 10, vs: 0, roll: 0, bend: 0, vk: VIEWS[0], vb: 9.4, vu: 2.9, va: 2.7, vf: 62 };
    this.snap = true; this.kick = 0; this.trauma = 0; this.dip = 0; this.burn = 0; this.whip = 0; this.orbit = 0; this.orbitDir = 1; this.reveal = 0; this.hitT = 0; this.orb = 0.6; this.lobbyA = 0; this.punch = 0; this.shove = 0; this.show = 0; this.showDir = 1;
    this.lens = { blur: 0, ca: 0.1, vig: 0.26, sat: 1, flash: 0, tint: 0, bloom: 0, fx: 0.5, fy: 0.5, wet: 0, wetC: new THREE.Vector4(0, 0, 0, 0) };
    this.pan = { a: 0, v: 0, air: 1 }; // the swing round the ship, radians: + looks across its nose to the right
    this.gaze = { y: 0, p: 0, on: false, idle: 9 }; // free look: the pilot turning the camera by hand (main.js feeds it)
    this.free = null; // lab: { d, x, h, look: { d, x, h }, fov }
  }
  get nose() { return !!VIEWS[this.view].nose; }
  cycle(k = 1) { this.view = (this.view + k + VIEWS.length) % VIEWS.length; return VIEWS[this.view].name; }
  // moments reported by the game. v: strength or detail.
  cue(name, v = 1) {
    const K = (k) => (this.kick = Math.max(this.kick, k)), S = (k) => (this.trauma = Math.min(1, this.trauma + k)), Z = (k) => (this.punch = Math.max(this.punch, k)), L = this.lens, out = this.s.x >= 0 ? -1 : 1;
    switch (name) {
      case 'pad': case 'ring': K(0.7); Z(0.6); L.bloom = Math.max(L.bloom, 0.18); break;
      case 'turbo': K(0.4 + 0.22 * v); Z(0.3 + 0.22 * v); L.bloom = Math.max(L.bloom, 0.07 * v); break;
      case 'clean': case 'geyser': K(0.4); break;
      case 'burn': K(1); Z(1); this.burn = 2; L.bloom = Math.max(L.bloom, 0.25); break;
      case 'ultra': K(1); Z(1); S(0.3); this.burn = 2; this.show = 1.15; this.showDir = this.s.x > 0 ? -1 : 1; L.flash = Math.max(L.flash, 0.45); L.bloom = Math.max(L.bloom, 0.3); break; // the transformation: swing out to its flank and back
      case 'wave': S(0.35); Z(0.7); L.bloom = Math.max(L.bloom, 0.2); break; case 'feed': K(0.5); Z(0.5); break;
      case 'slingshot': K(1); Z(0.8 + 0.4 * v); L.bloom = Math.max(L.bloom, 0.2); break;
      case 'rocket': K(1); Z(1); S(0.25); break;
      case 'land': this.dip = Math.min(1, 0.4 + v * 0.4); S(0.18 + 0.12 * v); break;
      case 'bottom': this.dip = 1; S(0.4); break;
      case 'spin': S(0.8); this.hitT = 0.9; this.shove = out * 0.8; break;
      case 'wall': S(clamp(0.16 + v * 0.012, 0.2, 0.5)); this.shove = out * 0.45; break;
      case 'bump': S(clamp(0.08 + v * 0.014, 0.12, 0.45)); break;
      case 'devil': case 'spout': S(0.45); break;
      case 'hole': this.whip = 0.5; break; // I dropped a singularity: glance up the track at it
      case 'comet': K(-0.5); S(0.25); break; // recoil when I fire one
      case 'shield': this.orbit = 0.7; this.orbitDir = v < 0 ? -1 : 1; break;
      case 'block': S(0.45); this.shove = out * 0.4; L.flash = Math.max(L.flash, 0.3); break;
      case 'warpout': K(1); S(0.35); L.flash = Math.max(L.flash, 0.5); break;
      case 'hyper': L.flash = 1; S(0.35); break; // the flash hides the cut into the tunnel
      case 'arrive': this.reveal = 1; K(0.7); L.flash = 1; this.snap = true; break;
      case 'roll': S(0.12); break;
      case 'zap': S(0.3); this.hitT = Math.max(this.hitT, 0.25); break;
      case 'near': this.shove = clamp(-v * 0.16, -0.75, 0.75); K(0.45); S(0.12); break; // skimming past a rival: the camera is sucked towards it
      case 'mach': K(1); Z(1); S(0.3); L.bloom = Math.max(L.bloom, 0.3); break;
      case 'cut': this.snap = true; break;
      default:
    }
  }
  // Point the camera, and tell the lens where on screen the view is heading: the blur spreads from there.
  aim(pos, look, up, roll, fov, dt, soft) {
    const cam = this.cam, s = this.s, L = this.lens; cam.position.copy(pos); M.lookAt(pos, look, up); Q.setFromRotationMatrix(M);
    if (soft) s.q.slerp(Q, 1 - Math.exp(-soft * dt)); else s.q.copy(Q);
    cam.quaternion.copy(s.q); cam.up.copy(up); if (roll) cam.rotateZ(roll);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); PR.copy(look).project(cam); if (PR.z < 1 && Math.abs(PR.x) < 1.2 && Math.abs(PR.y) < 1.2) { L.fx = PR.x * 0.5 + 0.5; L.fy = PR.y * 0.5 + 0.5; }
  }
  // c: { mode: 'lobby' | 'race', T, e: focus entity, t: race clock, now, calm, finished, lookBack, aspect, lobbyR }
  update(dt, c) {
    const s = this.s, L = this.lens;
    // timers decay whatever the mode
    this.kick = this.kick > 0 ? Math.max(0, this.kick - dt * 1.5) : Math.min(0, this.kick + dt * 2.5); this.trauma = Math.max(0, this.trauma - dt * 1.5); this.dip = Math.max(0, this.dip - dt * 3); this.punch = ease(this.punch, 0, 5, dt); this.shove = ease(this.shove, 0, 6, dt);
    this.show = Math.max(0, this.show - dt); this.burn = Math.max(0, this.burn - dt); this.whip = Math.max(0, this.whip - dt); this.orbit = Math.max(0, this.orbit - dt); this.reveal = Math.max(0, this.reveal - dt / 1.25); this.hitT = Math.max(0, this.hitT - dt);
    L.flash = Math.max(0, L.flash - dt * 2.4); L.bloom = ease(L.bloom, 0, 5, dt);
    const e = c.e; if (!e || !e.pos) return;
    const T = c.T, p = e.p, sec = p.sec, calm = c.calm, tall = c.aspect < 1;

    if (this.free) { // lab camera: fixed track coordinates
      const f = this.free; T.pos(f.d, sec, f.x || 0, f.h ?? 6, CP, fr); T.pos(f.look?.d ?? f.d + 30, sec, f.look?.x ?? 0, f.look?.h ?? 2, LOOK);
      this.aim(CP, LOOK, fr.U, 0, f.fov || 60, dt); Object.assign(L, { blur: 0, ca: 0.1, vig: 0.22, sat: 1 }); return;
    }
    if (c.mode === 'lobby') { // the garage: a low, slow sweep round the pilot's ship, close enough to see the world slide over its paint
      this.lobbyA += dt * (calm ? 0 : 0.11); this.show1 = (this.show1 || 0) + ((c.hangar ? 1 : 0) - (this.show1 || 0)) * (1 - Math.exp(-dt * 3)); this.turnA = c.hangar ? (this.turnA ?? 0.98) + dt * (calm ? 0 : 0.42) : undefined; if (c.hangar) this.lastA = this.turnA; /* in the hangar the ship is walked all the way round, from a little higher */ const a0 = 0.98 + Math.sin(this.lobbyA) * 0.42, a1 = Math.atan2(Math.sin((this.lastA ?? a0) - a0), Math.cos((this.lastA ?? a0) - a0)), a = a0 + a1 * this.show1, r = (c.lobbyR ?? 14) * (1 + 0.5 * (e.ship?.ultra.k || 0)); // (back a step while it shows its ultimate form)
      T.pos(p.d, sec, p.x, 0, P0, fr); CP.copy(P0).addScaledVector(fr.T, -Math.cos(a) * r).addScaledVector(fr.R, Math.sin(a) * r).addScaledVector(fr.U, 2.7 + Math.sin(this.lobbyA * 0.7) * 0.5 + 2.6 * this.show1);
      this.aim(CP, LOOK.copy(P0).addScaledVector(fr.U, 1.7), fr.U, 0, 40, dt); Object.assign(L, { blur: 0, ca: 0.06, vig: 0.34, sat: 1 }); this.snap = true; return;
    }

    // ---- what the ship is doing, smoothed
    const snap = this.snap; this.snap = false; const E = (k, to, rate) => { s[k] = snap ? to : ease(s[k], to, rate, dt); };
    E('x', p.x, 7.5); E('psi', p.psi, 6); E('h', p.h, p.ground ? 10 : 4.5); // in the air the camera lags, so you see the drop
    E('air', !p.ground && !p.fly && p.air > 0.2 ? 1 : 0, 4); E('drift', p.drift || 0, 4.5); E('fly', p.fly ? 1 : 0, 2.5); E('steer', p.steer || 0, 5); E('vs', p.vs, 1.9);
    const vw = VIEWS[this.view]; E('vb', vw.back, 7); E('vu', vw.up, 7); E('va', vw.aim, 7); E('vf', vw.fov, 7);
    const sp = clamp(p.vs / 118, 0, 1.6), boost = p.boost > 0 ? 1 : 0, rush = smooth(0.25, 1.05, sp), nose = vw.nose ? 1 : 0;
    const hyIn = p.hyp > 0 ? clamp((HYPER - p.hyp) / 0.55, 0, 1) : 0, rv = this.reveal * this.reveal;
    const orbit = this.orbit > 0 ? Math.sin((1 - this.orbit / 0.7) * Math.PI) * (1 - nose) : 0, whip = this.whip > 0 ? Math.sin((1 - this.whip / 0.5) * Math.PI) : 0;

    if (c.finished) { // slow orbit while the results come up
      this.orb += dt * (calm ? 0.08 : 0.26); T.pos(p.d, sec, p.x, p.h, P0, fr); s.up.lerp(fr.U, 1 - Math.exp(-dt * 6)).normalize();
      CP.copy(P0).addScaledVector(fr.T, -Math.cos(this.orb) * 12).addScaledVector(fr.R, Math.sin(this.orb) * 12).addScaledVector(fr.U, 3); s.fov = ease(s.fov, 50, 3, dt);
      this.aim(CP, LOOK.copy(P0).addScaledVector(fr.U, 0.8), s.up, 0, s.fov, dt); Object.assign(L, { blur: ease(L.blur, 0, 4, dt), ca: 0.08, vig: 0.36, sat: 1 }); return;
    }
    if (c.lookBack) { // glance behind
      T.pos(p.d + 9, sec, p.x, Math.max(0, p.h) + 2.6, CP, fr); T.pos(p.d - 30, sec, p.x, 1.8, LOOK); this.aim(CP, LOOK, fr.U, 0, 76, dt); this.snap = true;
      Object.assign(L, { blur: 0.25 * rush, ca: 0.1, vig: 0.3, sat: 1 }); return;
    }

    // ---- where it sits. Thrust makes the ship pull away and braking lets it swell back; the difference between the
    // speed and its slow average is that pull. A boost adds a short snap on top.
    const pull = clamp((p.vs - s.vs) * 0.07, -2.2, 3.1), kick = this.kick * 1.5;
    const back = (s.vb + (nose ? 0 : rush * 0.35 + Math.max(0, sp - 1) * 0.5 + pull + kick + s.fly * 2 - (p.dil > 0 ? 1.5 : 0) - hyIn * 2)) * (tall && !nose ? 1.22 : 1) + rv * 14 - orbit * 1.5;
    s.back = snap ? back : ease(s.back, back, 9, dt);
    const up = s.vu + (nose ? 0 : s.fly * 0.7 + s.air * 1.3 - smooth(0, 0.4, this.burn) * 0.6 - rush * 0.55 - Math.max(0, sp - 1) * 0.35) - this.dip * (nose ? 0.25 : 0.75) + rv * 8;
    // ---- panning. The camera swings round the ship like a crane on a heavy arm: to the outside of the bend that is
    // coming, so you look across the ship at the apex; further round in a drift, to show its flank; and out to one side
    // under a long jump, to show the drop. The swing has weight (a critically damped spring), so it eases in and out.
    const pn = this.pan, oa = T.sample(p.d + 12 + p.vs * 0.4, sec, (this.oa ||= {})); if (p.ground || p.fly) pn.air = (Math.sign(oa.kh) || 1) * (Math.abs(oa.kh) > 0.001 ? 1 : p.x > 0 ? -1 : 1);
    const want = p.hyp > 0 || p.warp > 0 || nose ? 0 : clamp((clamp(oa.kh * 30, -0.24, 0.24) * Math.min(1, sp) + s.drift * 0.13 + s.air * pn.air * 0.34 + s.fly * s.steer * 0.16) * (calm ? 0.35 : 1) * (tall ? 0.6 : 1), -0.5, 0.5);
    if (snap) { pn.a = want; pn.v = 0; } else for (let q = dt; q > 1e-5; q -= 0.02) { const h = Math.min(q, 0.02); pn.v += ((want - pn.a) * 20 - pn.v * 8.9) * h; pn.a += pn.v * h; }
    const swing = Math.sin(pn.a), along = s.back * Math.cos(pn.a);
    const o = T.sample(p.d - s.back, sec, (this.o ||= {})), room = p.fly || !o.surf ? 60 : o.w - 0.8; // never outside the rail
    const away = (Math.sin(s.psi) * s.back * 0.36 + s.drift * 1.3 * (1 - nose)) * (tall ? 0.3 : 1) + swing * s.back, far = s.back * (tall ? 0.3 : 0.46); // however the reasons to swing add up, the ship stays in the middle part of the picture
    const side = clamp(s.x - clamp(away, -far, far) + orbit * 8 * this.orbitDir + this.shove, -room, room);
    T.pos(p.d - along, sec, side, Math.max(-6, s.h) + up, CP, fr);

    // ---- what it looks at: a point up the road, further off the faster you go, so the view turns into a bend before
    // the ship does and the apex is already in the picture.
    const reach = 20 + 26 * sp + whip * 60; T.sample(p.d + reach * 0.8, sec, o); s.bend = snap ? o.kh : ease(s.bend, o.kh, 5, dt);
    T.pos(p.d + reach, sec, s.x * (tall ? 0.96 : 0.72) + (Math.sin(s.psi) * 9 + s.drift * 1.5) * (tall ? 0.35 : 1) + swing * (4 + reach * 0.12), Math.max(-6, s.h) + s.va - 1.1 + rv * 2 + s.air * -1.2, LOOK, fr2);
    UP.copy(fr.U).addScaledVector(fr2.U, 0.35).normalize(); s.up.lerp(UP, snap ? 1 : 1 - Math.exp(-dt * 11)).normalize();

    // ---- lean: into the turn, a little more in a drift
    const lean = calm ? 0 : clamp(-s.steer * 0.062 - s.drift * 0.065 - clamp(s.bend * 11, -0.07, 0.07), -0.17, 0.17); s.roll = snap ? lean : ease(s.roll, lean, 5, dt);

    // ---- lens width: the strongest cue for speed there is. It opens fast and closes slowly.
    const calmK = calm ? 0.35 : 1, wide = (rush * 15 + Math.max(0, sp - 1) * 17 + boost * 9 + this.punch * 6) * calmK * vw.gain + (p.warp > 0 ? 12 : 0) + hyIn * 34 * calmK + rv * 8 - (p.dil > 0 ? 6 : 0) + s.air * 3;
    let fov = s.vf + wide; if (c.aspect < 1.1) fov = Math.max(fov, Math.min(92, 2 * Math.atan(Math.tan((25 + wide * 0.35) * 0.01745) / c.aspect) * 57.3)); else if (c.aspect > 2) fov -= (Math.min(c.aspect, 2.6) - 2) * 14; // an upright phone needs a taller view to keep the road's width; a very wide one needs less
    s.fov = snap ? fov : ease(s.fov, fov, fov > s.fov ? (hyIn > 0 ? 4 : 7) : 2.4, dt);

    // ---- shake: damage and landings through trauma squared; plus a fine tremor that grows with speed
    const tr = calm ? 0 : this.trauma * this.trauma * 0.9 + rush * 0.012 + boost * 0.03 + hyIn * 0.12, t = c.now;

    if (c.t < 0) { // countdown: from beside the grid at deck height, over the field, settling exactly into the chase view
      const u = calm ? 1 : smooth(-4.1, -0.45, c.t), a = (1 - u) * 2.5, r = lerp(17, s.back, u);
      T.pos(p.d, sec, p.x, 0, P0, fr3); CL.copy(P0).addScaledVector(fr3.T, -Math.cos(a) * r).addScaledVector(fr3.R, Math.sin(a) * r).addScaledVector(fr3.U, lerp(1.5, p.h + up, u) + Math.sin(u * Math.PI) * 4.5);
      CP.lerp(CL, 1 - smooth(0.9, 1, u)); LOOK.lerp(P1.copy(P0).addScaledVector(fr3.U, 1.4), 1 - smooth(0.35, 1, u)); this.aim(CP, LOOK, s.up, 0, lerp(46, s.fov, u), dt);
      Object.assign(L, { blur: 0, ca: 0.08, vig: 0.3, sat: 1 }); return;
    }
    { // ---- free look: the pilot's own hand on the camera. It turns round the ship, and drifts back when let go.
      const g = this.gaze; if (!g.on) { g.idle += dt; if (g.idle > 0.7) { g.y = ease(g.y, 0, 4, dt); g.p = ease(g.p, 0, 4, dt); } } else g.idle = 0;
      const m = Math.abs(g.y) + Math.abs(g.p); if (m > 0.004) {
        if (nose) { P1.copy(LOOK).sub(CP).applyAxisAngle(fr.U, -g.y).addScaledVector(fr.U, -Math.sin(g.p) * 30); LOOK.copy(CP).add(P1); }
        else {
          const k = smooth(0, 0.35, m), r = s.back + 1.5; T.pos(p.d, sec, s.x, Math.max(0, s.h) + 1.1, P0, fr3);
          CL.copy(P0).addScaledVector(fr3.T, -Math.cos(g.y) * Math.cos(g.p) * r).addScaledVector(fr3.R, -Math.sin(g.y) * Math.cos(g.p) * r).addScaledVector(fr3.U, Math.max(-0.4, 1.6 + Math.sin(g.p) * r));
          CP.lerp(CL, k); LOOK.lerp(P1.copy(P0).addScaledVector(fr3.T, Math.cos(g.y) * 4).addScaledVector(fr3.U, 0.6), k);
        }
      }
    }
    if (this.show > 0 && !nose && !calm) { // it is still your ship to fly: the swing is wide but the road ahead never leaves the picture
      const k = Math.sin(Math.min(1, (1.15 - this.show) / 1.15) ** 0.7 * Math.PI) ** 1.2, a = 0.85 * k * this.showDir * (tall ? 0.55 : 1), r = s.back * (1 + 0.12 * k); T.pos(p.d, sec, s.x, Math.max(0, s.h), P0, fr3);
      CL.copy(P0).addScaledVector(fr3.T, -Math.cos(a) * r).addScaledVector(fr3.R, Math.sin(a) * r).addScaledVector(fr3.U, up * (1 - 0.35 * k)); CP.lerp(CL, k); LOOK.lerp(P1.copy(P0).addScaledVector(fr3.T, 4.5).addScaledVector(fr3.U, 1), k * 0.95); }
    const wide1 = tall ? 0.7 : 1; if (!calm && p.ground && !nose) CP.addScaledVector(fr.U, Math.sin(p.d * 0.4488) * 0.016 * rush); // the joints of the road, felt more than seen
    if (tr) CP.addScaledVector(fr.R, wob(t, 1) * tr * 0.9 * wide1).addScaledVector(fr.U, wob(t, 5) * tr * 0.7);
    this.aim(CP, LOOK, s.up, s.roll + (this.hitT > 0 && !calm ? Math.sin(t * 26) * 0.05 * this.hitT : 0) + wob(t, 9) * tr * 0.035, s.fov, dt, snap ? 0 : 16);

    // ---- lens
    const blur = calm ? 0 : clamp(rush * 0.3 + Math.max(0, sp - 1) * 0.5 + boost * 0.32 + Math.max(0, this.kick) * 0.4 + (p.warp > 0 ? 0.7 : 0) + hyIn * 0.8, 0, 1.3);
    L.blur = ease(L.blur, blur, 7, dt); L.ca = ease(L.ca, 0.07 + L.blur * 0.4 + this.hitT * 0.9, 8, dt);
    L.vig = ease(L.vig, 0.26 + (p.dil > 0 ? 0.4 : 0) + boost * 0.1, 5, dt); L.sat = ease(L.sat, p.dil > 0 ? 0.3 : 1 + boost * 0.08, 5, dt); L.tint = ease(L.tint, p.dil > 0 ? 1 : 0, 5, dt);
  }
  // the little picture of what is behind you
  updateRear(c) { const p = c.e.p; c.T.pos(p.d - 2, p.sec, p.x, Math.max(0.5, p.h) + 2.4, this.rear.position, fr2); c.T.pos(p.d - 70, p.sec, p.x, 2, P1); this.rear.up.copy(fr2.U); this.rear.lookAt(P1); }
}
