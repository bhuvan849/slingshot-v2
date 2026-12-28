// A Loop is one location's closed circuit, sampled every few metres into frames (position, forward, right, up).
// A Track strings one or more loops into a route: one continuous race distance d, with a light-speed gate between loops.
import * as THREE from 'three';
import { clamp, lerp, mod, smooth } from './util.js';
import { LOCATIONS } from './courses.js';

const V = THREE.Vector3;
export const STEP = 3; // metres between samples
export const ARC_MAX = 1.25; // steepest half-pipe wall: radians at the deck edge
export const FLY_H = 4; // height of the flight line above the path in free flight
export const ROW = [-0.62, 0, 0.62]; // item crystals across the deck, as fractions of the usable width
const ROWS = [1, 3]; // which of a circuit's possible places for a row of crystals are used: two, about half a lap apart

export class Loop {
  constructor(loc) {
    const def = loc.circuit;
    this.id = loc.id; this.phys = loc.phys; this.def = def; this.space = !!loc.space;
    const pts = [], ups = [], wid = [], up = new V(0, 1, 0);
    for (const p of def.points) {
      if (p.loop) { // vertical loop, entered at `at` heading `dir`, leaving `shift` metres to the right
        const o = new V(...p.at), f = new V(p.dir[0], 0, p.dir[1]).normalize(), r = new V().crossVectors(f, up), n = 12;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2, k = smooth(0, 1, i / n);
          pts.push(o.clone().addScaledVector(f, p.loop * Math.sin(a) + (k - 0.5) * 30 + 15).addScaledVector(up, p.loop * (1 - Math.cos(a))).addScaledVector(r, p.shift * k));
          ups.push(f.clone().multiplyScalar(-Math.sin(a)).addScaledVector(up, Math.cos(a))); wid.push(def.width);
        }
      } else { pts.push(new V(p[0], p[1], p[2])); ups.push(up.clone()); wid.push(p[3] || def.width); }
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'), upc = new THREE.CatmullRomCurve3(ups, true, 'centripetal');
    curve.arcLengthDivisions = 8000;
    const N = (this.N = Math.round(curve.getLength() / STEP)), m = pts.length;
    this.P = []; this.T = []; this.R = []; this.U = [];
    const w = (this.w = new Float32Array(N));
    for (let i = 0; i < N; i++) {
      const t = curve.getUtoTmapping(i / N);
      this.P.push(curve.getPoint(t)); this.U.push(upc.getPoint(t).normalize());
      const q = t * m, a = Math.floor(q) % m; w[i] = lerp(wid[a], wid[(a + 1) % m], smooth(0, 1, q - Math.floor(q)));
    }
    this.L = 0; for (let i = 0; i < N; i++) this.L += this.P[i].distanceTo(this.P[(i + 1) % N]);
    this.ds = this.L / N;
    const at = (A, i) => A[mod(i, N)], c = new V();
    for (let i = 0; i < N; i++) this.T.push(new V().subVectors(at(this.P, i + 1), at(this.P, i - 1)).normalize());
    for (let i = 0; i < N; i++) { const T = this.T[i], U = this.U[i]; U.addScaledVector(T, -U.dot(T)).normalize(); this.R.push(new V().crossVectors(T, U)); }
    const curv = (A) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = c.subVectors(at(this.T, i + 2), at(this.T, i - 2)).dot(A[i]) / (4 * this.ds); return this.blur(o, 5); };

    // Banking: the deck leans into bends. `bk` is that designed lean (it tilts gravity across the deck, see physics);
    // corkscrews are added on top as pure rotation of the frame.
    const bk = (this.bk = this.blur(this.blur(curv(this.R).map((k) => clamp(k * 130, -0.72, 0.72)), 12), 12));
    const roll = Float32Array.from(bk);
    for (const r of def.rolls) for (let i = 0; i < N; i++) { const u = i / N; if (u > r.a) roll[i] += r.turns * Math.PI * 2 * smooth(r.a, r.b, u); }
    for (let i = 0; i < N; i++) {
      const b = roll[i], U = this.U[i].clone(), R = this.R[i].clone();
      this.U[i].copy(U).multiplyScalar(Math.cos(b)).addScaledVector(R, Math.sin(b));
      this.R[i].copy(R).multiplyScalar(Math.cos(b)).addScaledVector(U, -Math.sin(b));
    }
    this.kh = curv(this.R); this.kv = curv(this.U);

    // Half-pipes: cross-section curvature. The deck curls up at the sides so that the wall angle at the edge is `arc`.
    const cs = (this.cs = new Float32Array(N)), ramp = 110 / this.L;
    for (const q of def.pipes) for (let i = 0; i < N; i++) { const u = i / N, k = smooth(q.a, q.a + ramp, u) * (1 - smooth(q.b - ramp, q.b, u)); cs[i] = Math.max(cs[i], (k * Math.min(q.arc, ARC_MAX)) / w[i]); }

    // surface, rails, free flight
    this.surf = new Uint8Array(N).fill(1); this.rl = new Uint8Array(N).fill(1); this.rr = new Uint8Array(N).fill(1); this.fly = new Uint8Array(N);
    const S = (u) => mod(u, 1) * this.L, L = this.L;
    const span = (A, s, len, v) => { for (let d = 0; d <= len; d += this.ds) A[this.idx(s + d)] = v; };
    this.jumps = def.jumps.map((j) => ({ ...j, s: S(j.u), vh: (loc.phys.G * j.air) / 2 }));
    this.flights = def.flights.map((f) => ({ ...f, s: S(f.u) }));
    this.rings = []; // ring gates on the flight line
    for (const f of this.flights) f.rings.forEach((x, i) => this.rings.push({ s: mod(f.s + (f.len * (i + 1)) / (f.rings.length + 1), L), x, i: this.rings.length }));
    this.wells = def.wells.map((j) => { // each well sits on the inside of its bend, so its pull helps you turn
      const s = S(j.u); let k = 0; for (let d = -60; d <= 60; d += 6) k += this.kh[this.idx(s + d)]; return { ...j, s, side: k > 0 ? 1 : -1 };
    });
    this.pads = def.pads.map(([u, x]) => ({ s: S(u), x }));
    this.items = def.items.filter((_, i) => ROWS.includes(i)).map((u) => { const s = S(u), k = w[this.idx(s)] - 5; return { s, xs: ROW.map((f) => f * k) }; });
    this.rifts = def.rifts.map((j) => ({ ...j, s: S(j.u) }));
    this.hazards = def.hazards.map((j) => ({ ph: 0, amp: 0, w: 0, x: 0, r: 3, ...j, s: S(j.u) }));
    this.arches = def.arches.map(S);
    this.zones = def.zones || [];
    for (const j of this.jumps) { span(this.surf, j.s + 8, j.gap, 0); span(this.rl, j.s + 8, j.gap, 0); span(this.rr, j.s + 8, j.gap, 0); }
    for (const f of this.flights) { span(this.surf, f.s, f.len, 0); span(this.rl, f.s, f.len, 0); span(this.rr, f.s, f.len, 0); span(this.fly, f.s, f.len, 1); }
    for (const q of this.wells) span(q.side > 0 ? this.rr : this.rl, q.s - q.len * 0.4, q.len * 0.8, 0);
    this.o = {};
  }
  blur(a, r) { const n = a.length, o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += a[mod(i + j, n)]; o[i] = s / (2 * r + 1); } return o; }
  idx(s) { return Math.floor(mod(s, this.L) / this.ds) % this.N; }
  zone(s) { const u = mod(s, this.L) / this.L; for (const z of this.zones) if (u >= z.a && u < z.b) return z.tag; return ''; }
  // everything physics needs to know about the deck at local distance s
  sample(s, o = this.o) {
    const q = mod(s, this.L) / this.ds, i = Math.floor(q) % this.N, j = (i + 1) % this.N, f = q - Math.floor(q);
    o.kh = lerp(this.kh[i], this.kh[j], f); o.kv = lerp(this.kv[i], this.kv[j], f); o.w = lerp(this.w[i], this.w[j], f);
    o.bk = lerp(this.bk[i], this.bk[j], f); o.cs = lerp(this.cs[i], this.cs[j], f);
    o.ty = this.T[i].y; o.surf = this.surf[i]; o.rl = this.rl[i]; o.rr = this.rr[i]; o.fly = this.fly[i]; o.i = i; return o;
  }
  // World position of (s, x, h): s along the loop, x across the deck (measured along the surface, so on a half-pipe
  // it runs up the wall), h off the surface along its normal. Fills the local frame when given one.
  pos(s, x, h, out, fr) {
    const q = mod(s, this.L) / this.ds, i = Math.floor(q) % this.N, j = (i + 1) % this.N, f = q - Math.floor(q), P = this.P, R = this.R, U = this.U;
    const g = 1 - f, rx = R[i].x * g + R[j].x * f, ry = R[i].y * g + R[j].y * f, rz = R[i].z * g + R[j].z * f, ux = U[i].x * g + U[j].x * f, uy = U[i].y * g + U[j].y * f, uz = U[i].z * g + U[j].z * f;
    const c = this.cs[i] * g + this.cs[j] * f;
    let a = x, b = h, th = 0;
    if (c > 1e-6) { th = x * c; const sn = Math.sin(th), cn = Math.cos(th); a = sn / c - h * sn; b = (1 - cn) / c + h * cn; } // along an arc of radius 1/c
    out.set(P[i].x * g + P[j].x * f + rx * a + ux * b, P[i].y * g + P[j].y * f + ry * a + uy * b, P[i].z * g + P[j].z * f + rz * a + uz * b);
    if (fr) {
      fr.R.set(rx, ry, rz).normalize(); fr.T.copy(this.T[i]).lerp(this.T[j], f).normalize(); fr.U.crossVectors(fr.R, fr.T).normalize();
      if (th) { const sn = Math.sin(th), cn = Math.cos(th), R0 = fr.R, U0 = fr.U, x0 = R0.x, y0 = R0.y, z0 = R0.z; R0.set(x0 * cn + U0.x * sn, y0 * cn + U0.y * sn, z0 * cn + U0.z * sn); U0.set(U0.x * cn - x0 * sn, U0.y * cn - y0 * sn, U0.z * cn - z0 * sn); }
    }
    return out;
  }
  // metres from s to the far side of the jump gap that contains it (with a landing margin), or 0 when s is over deck
  gapLeft(s) { for (const j of this.jumps) { const k = mod(s - j.s - 4, this.L); if (k < j.gap + 12) return j.gap + 12 - k; } return 0; }
  // how far into a flight s is, as [metres in, metres left], or null
  flightAt(s) { for (const f of this.flights) { const k = mod(s - f.s, this.L); if (k < f.len) return [k, f.len - k]; } return null; }
}

const cache = new Map();
export const loopFor = (id) => { if (!cache.has(id)) { if (!LOCATIONS[id]) throw new Error('Unknown location: ' + id); cache.set(id, new Loop(LOCATIONS[id])); } return cache.get(id); };

export class Track {
  constructor(course) {
    this.course = course; this.loops = course.sectors.map(loopFor); this.n = this.loops.length; this.multi = this.n > 1;
    this.S = []; let s = 0; for (const l of this.loops) { this.S.push(s); s += l.L; }
    this.L = s; // one lap of the whole route
  }
  // Local distance on sector k's own loop for race distance d. It wraps inside that loop, so it is also right
  // behind the start line (negative d), when looking ahead past the gate, and after the finish.
  local(d, k) { const l = this.loops[k].L, q = d - this.S[k]; return mod(q - this.L * Math.round((q - l / 2) / this.L), l); }
  // which sector a race distance belongs to (for things placed on the track; ships carry their own sector)
  secAt(d) { const m = mod(d, this.L); let k = this.n - 1; while (k > 0 && m < this.S[k]) k--; return k; }
  // race distance at which a ship that is in sector k at distance d reaches that sector's light-speed gate
  gateAfter(d, k) { if (!this.multi) return Infinity; const l = this.loops[k].L, q = d - this.S[k]; return this.S[k] + this.L * Math.round((q - l / 2) / this.L) + l; }
  sample(d, k, o) { return this.loops[k].sample(this.local(d, k), o); }
  pos(d, k, x, h, out, fr) { return this.loops[k].pos(this.local(d, k), x, h, out, fr); }
}
