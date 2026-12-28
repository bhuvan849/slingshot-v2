// CameraDirector: all camera behaviour. A chase camera on springs, with layered moves for speed, boosts, drifts,
// jumps, free flight, light speed and each power-up. It also decides the lens treatment (blur, colour fringing,
// vignette, saturation, flash) that post.js applies, and drives the rear-view camera.
// Rule: outside the light-speed tunnel and the finish, the player always sees the track ahead.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';
import { HYPER } from './physics.js';

const V = THREE.Vector3;
const P0 = new V(), P1 = new V(), LOOK = new V(), fr = { R: new V(), T: new V(), U: new V() }, fr2 = { R: new V(), T: new V(), U: new V() }, Q = new THREE.Quaternion();
const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

export class CameraDirector {
  constructor(cam) {
    this.cam = cam; this.rear = new THREE.PerspectiveCamera(62, 3, 0.5, 16000);
    this.s = { x: 0, psi: 0, h: 1.1, up: new V(0, 1, 0), fov: 68, air: 0, drift: 0, fly: 0, back: 14, roll: 0 };
    this.snap = true; this.kick = 0; this.shake = 0; this.dip = 0; this.burn = 0; this.whip = 0; this.orbit = 0; this.orbitDir = 1; this.reveal = 0; this.hitT = 0; this.orb = 0.6; this.lobbyA = 0.6;
    this.lens = { blur: 0, ca: 0.12, vig: 0.26, sat: 1, flash: 0, tint: 0 };
    this.free = null; // lab: { d, x, h, look: { d, x, h }, fov }
  }
  // moments reported by the game. v: strength or detail.
  cue(name, v = 1) {
    const K = (k) => (this.kick = Math.max(this.kick, k)), S = (k) => (this.shake = Math.max(this.shake, k));
    switch (name) {
      case 'pad': case 'ring': K(0.8); break;
      case 'turbo': K(0.45 + 0.2 * v); break;
      case 'clean': case 'geyser': K(0.4); break;
      case 'burn': K(1); this.burn = 2; break;
      case 'rocket': K(0.9); break;
      case 'land': this.dip = Math.min(1, 0.35 + v * 0.35); S(0.4); break;
      case 'bottom': this.dip = 1; S(0.6); break;
      case 'spin': S(1.3); this.hitT = 0.9; break;
      case 'wall': S(0.5); break;
      case 'bump': S(0.25); break;
      case 'devil': case 'spout': S(0.7); break;
      case 'hole': this.whip = 0.5; break; // I dropped a singularity: glance up the track at it
      case 'comet': K(-0.5); S(0.35); break; // recoil when I fire one
      case 'shield': this.orbit = 0.7; this.orbitDir = v < 0 ? -1 : 1; break;
      case 'block': S(0.7); this.lens.flash = Math.max(this.lens.flash, 0.35); break;
      case 'warpout': K(1); S(0.6); this.lens.flash = Math.max(this.lens.flash, 0.5); break;
      case 'hyper': this.lens.flash = 1; S(0.5); break; // the flash hides the cut into the tunnel
      case 'arrive': this.reveal = 1; K(0.7); this.lens.flash = 1; this.snap = true; break;
      case 'roll': S(0.2); break;
      case 'cut': this.snap = true; break;
      default:
    }
  }
  // c: { mode: 'lobby' | 'race', T, e: focus entity, t: race clock, calm, finished, lookBack, portrait, lobbyWide }
  update(dt, c) {
    const cam = this.cam, s = this.s, L = this.lens;
    // timers decay whatever the mode
    this.kick = this.kick > 0 ? Math.max(0, this.kick - dt * 1.5) : Math.min(0, this.kick + dt * 2.5); this.shake = Math.max(0, this.shake - dt * 2.6); this.dip = Math.max(0, this.dip - dt * 3.2);
    this.burn = Math.max(0, this.burn - dt); this.whip = Math.max(0, this.whip - dt); this.orbit = Math.max(0, this.orbit - dt); this.reveal = Math.max(0, this.reveal - dt / 1.25); this.hitT = Math.max(0, this.hitT - dt);
    L.flash = Math.max(0, L.flash - dt * 2.2);
    const e = c.e; if (!e || !e.pos) return;
    const T = c.T, p = e.p, sec = p.sec, calm = c.calm;

    if (this.free) { // lab camera: fixed track coordinates
      const f = this.free; T.pos(f.d, sec, f.x || 0, f.h ?? 6, cam.position, fr); T.pos(f.look?.d ?? f.d + 30, sec, f.look?.x ?? 0, f.look?.h ?? 2, LOOK); cam.up.copy(fr.U); cam.lookAt(LOOK);
      if (cam.fov !== (f.fov || 60)) { cam.fov = f.fov || 60; cam.updateProjectionMatrix(); } Object.assign(L, { blur: 0, ca: 0.1, vig: 0.22, sat: 1 }); return;
    }
    if (c.mode === 'lobby') { // slow turntable round the pilot's ship
      this.lobbyA += dt * (calm ? 0 : 0.13); const a = 0.62 + Math.sin(this.lobbyA) * 0.45, r = c.lobbyWide ? 19 : 13.5;
      T.pos(p.d, sec, 0, 0, P0, fr); cam.position.copy(P0).addScaledVector(fr.T, -Math.cos(a) * r).addScaledVector(fr.R, Math.sin(a) * r).addScaledVector(fr.U, 3.3);
      cam.up.copy(fr.U); cam.lookAt(LOOK.copy(P0).addScaledVector(fr.U, 3.2).addScaledVector(fr.T, 0.5)); if (cam.fov !== 58) { cam.fov = 58; cam.updateProjectionMatrix(); }
      Object.assign(L, { blur: 0, ca: 0.08, vig: 0.3, sat: 1 }); this.snap = true; return;
    }

    // ---- chase state, on springs
    const snap = this.snap; this.snap = false;
    const kx = snap ? 1 : 1 - Math.exp(-dt * 9), kp = snap ? 1 : 1 - Math.exp(-dt * 7);
    s.x += (p.x - s.x) * kx; s.psi += (p.psi - s.psi) * kp; s.h += (p.h - s.h) * (snap ? 1 : 1 - Math.exp(-dt * (p.ground ? 10 : 4.5))); // in the air the camera lags, so you see the drop
    s.air = ease(s.air, !p.ground && !p.fly && p.air > 0.2 ? 1 : 0, 4, dt); s.drift = ease(s.drift, p.drift || 0, 5, dt); s.fly = ease(s.fly, p.fly ? 1 : 0, 2.5, dt);
    const sp = clamp(p.vs / 110, 0, 1.6), boost = p.boost > 0 ? 1 : 0, burn = smooth(0, 0.4, this.burn);
    const hyIn = p.hyp > 0 ? clamp((HYPER - p.hyp) / 0.55, 0, 1) : 0, rv = this.reveal * this.reveal;
    const orbit = this.orbit > 0 ? Math.sin((1 - this.orbit / 0.7) * Math.PI) : 0, whip = this.whip > 0 ? Math.sin((1 - this.whip / 0.5) * Math.PI) : 0;
    const P = e.pos;

    if (c.t < 0 && !calm) { // countdown: a crane shot that sweeps over the grid and settles behind the ship
      const u = smooth(-4.2, -0.5, c.t), a = (1 - u) * 2.5, r = lerp(46, 13, u), hgt = lerp(17, 4.4, u);
      T.pos(p.d, sec, p.x, 0, P0, fr); cam.position.copy(P0).addScaledVector(fr.T, -Math.cos(a) * r).addScaledVector(fr.R, Math.sin(a) * r).addScaledVector(fr.U, hgt);
      T.pos(p.d + 15 * u, sec, p.x, 1.7, LOOK); s.up.copy(fr.U); cam.up.copy(fr.U); cam.lookAt(LOOK); s.fov = lerp(52, 66, u); cam.fov = s.fov; cam.updateProjectionMatrix();
      Object.assign(L, { blur: 0, ca: 0.1, vig: 0.3, sat: 1 }); this.snap = true; return;
    }
    if (c.finished) { // slow orbit while the results come up
      this.orb += dt * (calm ? 0.1 : 0.32); T.pos(p.d, sec, p.x, p.h, P0, fr);
      cam.position.copy(P0).addScaledVector(fr.T, -Math.cos(this.orb) * 13.5).addScaledVector(fr.R, Math.sin(this.orb) * 13.5).addScaledVector(fr.U, 4.2);
      s.up.lerp(fr.U, 1 - Math.exp(-dt * 6)).normalize(); cam.up.copy(s.up); cam.lookAt(LOOK.copy(P0).addScaledVector(fr.U, 0.8)); s.fov = ease(s.fov, 54, 3, dt); cam.fov = s.fov; cam.updateProjectionMatrix();
      Object.assign(L, { blur: 0, ca: 0.1, vig: 0.34, sat: 1 }); return;
    }
    if (c.lookBack) { // glance behind
      T.pos(p.d + 12, sec, p.x, Math.max(0, p.h) + 3.4, cam.position, fr); T.pos(p.d - 30, sec, p.x, 1.5, LOOK); cam.up.copy(fr.U); cam.lookAt(LOOK); cam.fov = 74; cam.updateProjectionMatrix(); this.snap = true;
      Object.assign(L, { blur: 0, ca: 0.1, vig: 0.3, sat: 1 }); return;
    }

    // ---- where the camera sits: behind, above, a little to the outside of a drift
    const back = 12.5 + sp * 3 + this.kick * 3.4 + s.fly * 4 + rv * 16 - (p.dil > 0 ? 2.5 : 0) - hyIn * 5 - orbit * 3 + boost * 1.2;
    const up = 4.3 + s.fly * 1.3 + s.air * 1.7 - burn * 1.5 - this.dip * 0.9 + rv * 11 - hyIn * 1.6 - sp * 0.35;
    const side = s.x * 0.93 - Math.sin(s.psi) * 4.5 - s.drift * 3 + orbit * 8 * this.orbitDir;
    s.back = snap ? back : ease(s.back, back, 6, dt);
    T.pos(p.d - s.back, sec, side, Math.max(-6, s.h) + up, cam.position, fr);
    // shake: hits, landings, and a little buzz near top speed
    const sh = calm ? 0 : (this.shake + Math.max(0, sp - 1.15) * 0.12 + hyIn * 0.3) * (c.portrait ? 0.68 : 1);
    if (sh) cam.position.addScaledVector(fr.R, Math.sin(c.now * 71) * sh * 0.55).addScaledVector(fr.U, Math.cos(c.now * 83) * sh * 0.4);
    // roll with the deck, and lean a little with the ship in free flight and in a drift
    const roll = calm ? 0 : -(p.steer || 0) * 0.09 * s.fly - s.drift * 0.05 + (this.hitT > 0 ? Math.sin(c.now * 30) * 0.05 * this.hitT : 0);
    s.roll = ease(s.roll, roll, 6, dt); s.up.lerp(fr.U, snap ? 1 : 1 - Math.exp(-dt * 12)).normalize(); cam.up.copy(s.up).applyAxisAngle(fr.T, s.roll);
    T.pos(p.d + 16 + whip * 70, sec, s.x + Math.sin(s.psi) * 7 - s.drift * 1.5, Math.max(-6, s.h) + 1.8 + rv * 3, LOOK); cam.lookAt(LOOK);
    // field of view: wider with speed, a punch on boosts, wide open into light speed
    const fov = (calm ? 70 : 64 + sp * 13 + boost * 7 + this.kick * 9 + (p.warp > 0 ? 24 : 0) + hyIn * 46 + rv * 14 - (p.dil > 0 ? 7 : 0)) + (c.portrait ? 12 : 0);
    s.fov = snap ? fov : ease(s.fov, fov, hyIn > 0 ? 3.5 : 5.5, dt); cam.fov = s.fov; cam.updateProjectionMatrix();

    // ---- lens
    const blur = calm ? 0 : clamp(Math.max(0, this.kick) * 0.7 + boost * 0.3 + Math.max(0, sp - 0.95) * 0.6 + (p.warp > 0 ? 0.9 : 0) + hyIn * 1.1, 0, 1.3);
    L.blur = ease(L.blur, blur, 8, dt); L.ca = ease(L.ca, 0.12 + blur * 0.55 + this.hitT * 0.8, 8, dt);
    L.vig = ease(L.vig, 0.26 + (p.dil > 0 ? 0.45 : 0) + boost * 0.08, 5, dt); L.sat = ease(L.sat, p.dil > 0 ? 0.3 : 1, 5, dt); L.tint = ease(L.tint, p.dil > 0 ? 1 : 0, 5, dt);
  }
  // the little picture of what is behind you
  updateRear(c) { const p = c.e.p; c.T.pos(p.d - 2, p.sec, p.x, Math.max(0.5, p.h) + 2.4, this.rear.position, fr2); c.T.pos(p.d - 70, p.sec, p.x, 2, P1); this.rear.up.copy(fr2.U); this.rear.lookAt(P1); }
}
void Q;
