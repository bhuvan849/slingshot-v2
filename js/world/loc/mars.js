// Mars, Olympus Descent. The lap starts on a bench high on the volcano's flank, dives off a spur over a reservoir,
// follows a still canal along the floor of a terraced canyon (corkscrew, then the half-pipe) and climbs back out.
// Terraforming is under way: moss terraces step down to the water, greenhouse tubes glow on them, turbines turn on
// the rims. Layered red mesas stand in ranks into an ochre haze under a butterscotch sky with a small pale sun.
import * as THREE from 'three';
import { fbm2, noise2, smooth, clamp, lerp } from '../../util.js';

export const look = {
  top: '#7b4a3a', mid: '#c98b5d', hor: '#f0cb9c', low: '#b97a4f',
  sun: '#ffdcb4', sunDir: [-0.92, 0.35, -0.25], sunK: 2.9, amb: 1, skyFill: '#e3a67c', groundFill: '#7c3c27',
  stars: 0.04, haze: 0.32, disc: 0, cloud: 0.42, cloudc: '#ffe7ca',
  fog: 0.00058, fogc: '#e4b688', fogY: 55, fogH: 0.012, envK: 0.9, expo: 1,
  track: '#241a22', edge: '#45dcc6', glow: '#49f0d8', pad: '#ffe066', deckMirror: 0.5, deckRough: 0.5, // a satin deck: with the sun this low, a glossier one turns to glare when you head west
  prop: '#7d3f2a', rock: '#9a452c', dust: '#e6b58a', wash: '#dba577', accent: '#4be0ca',
  ambient: { color: '#efc49a', size: 0.13, count: 900, drift: [16, -0.4, 5], glow: 0.9, box: 140, solid: true },
  ui: '#5b1f22', ink: '#ffeeda', on: '#062420',
};

const V3 = THREE.Vector3;
const MOSS = ['#1c6f63', '#3f8f55', '#6fa64c']; // teal to green: the only cool colours in the place, with the deck's edge light

// ---------------------------------------------------------------------------------------------- water and terraces
const WATER = 8; // level of the reservoir and the canal
const QUAY = WATER + 3; // top of the quay, the lowest terrace
const TREAD = 40, RISE = 9, LEVELS = 5; // moss terraces: width, height and number of steps up each side of the canyon
const TERRACED = LEVELS * TREAD; // metres from the water's edge to the foot of the canyon wall
const WALL = TERRACED + 52; // ... and to the top of it
const BED = WATER - 6;
const AQUEDUCT = 122; // height of the aqueducts' tops

// The canal, north to south: [x, z, half-width]. It widens into the reservoir that the deck dives over, then runs
// under the corkscrew and the half-pipe, and leaves to the south-east where the deck turns away to climb.
const CANAL = [
  [-1230, -3700, 56], [-1010, -2300, 56], [-830, -1420, 60], [-770, -1040, 110], [-745, -800, 232], [-752, -610, 120],
  [-775, -400, 66], [-900, -185, 64], [-1040, -10, 64], [-1072, 160, 66], [-1040, 335, 66], [-955, 495, 66], [-825, 620, 68],
  [-690, 720, 62], [-600, 860, 58], [-555, 1100, 56], [-530, 1800, 56], [-520, 3700, 56],
];
// A dry side ravine, [x, z, floor height]: it heads under the jump, then swings away from the deck and down to the
// reservoir.
const RAVINE = [[80, -470, 86], [-62, -480, 50], [-250, -418, 36], [-420, -432, 24], [-545, -510, 14], [-620, -590, 8]];

// The canal as a list of points every 20 m and a map of "metres to the water's edge" (negative over water).
function buildCanal(mid) {
  const curve = new THREE.CatmullRomCurve3(CANAL.map(([x, z, hw]) => new V3(x, hw, z)), false, 'centripetal');
  const pts = curve.getSpacedPoints(Math.round(curve.getLength() / 20)); // each is (x, half-width, z)
  const half = 3700, cell = 25, n = Math.ceil((2 * half) / cell) + 1, x0 = mid.x - half, z0 = mid.z - half, FAR = 900;
  const E = new Float32Array(n * n).fill(FAR), reach = WALL + 480;
  for (let j = 0; j + 1 < pts.length; j++) {
    const a = pts[j], b = pts[j + 1], r = Math.max(a.y, b.y) + reach, ex = b.x - a.x, ez = b.z - a.z, len2 = ex * ex + ez * ez;
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(a.x, b.x) + r - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - r - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(a.z, b.z) + r - z0) / cell));
    for (let q = j0; q <= j1; q++) for (let i = i0; i <= i1; i++) {
      const px = x0 + i * cell, pz = z0 + q * cell, t = clamp(((px - a.x) * ex + (pz - a.z) * ez) / len2, 0, 1);
      const e = Math.hypot(px - a.x - ex * t, pz - a.z - ez * t) - lerp(a.y, b.y, t), k = q * n + i;
      if (e < E[k]) E[k] = e;
    }
  }
  const edge = (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell; if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return FAR;
    const i = Math.floor(fx), q = Math.floor(fz), a = fx - i, b = fz - q, k = q * n + i;
    return lerp(lerp(E[k], E[k + 1], a), lerp(E[k + n], E[k + n + 1], a), b);
  };
  // the point beside canal sample j, on `side` (1 = right of the flow, the west bank), e metres from the water's edge
  const iso = (j, side, e, out) => {
    const p = pts[j], a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], tl = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = (-(b.z - a.z) / tl) * side, nz = ((b.x - a.x) / tl) * side;
    let lo = p.y - 60, hi = p.y + e + 90;
    for (let i = 0; i < 14; i++) { const r = (lo + hi) / 2; if (edge(p.x + nx * r, p.z + nz * r) < e) lo = r; else hi = r; }
    const r = (lo + hi) / 2; return out.set(p.x + nx * r, 0, p.z + nz * r);
  };
  return { pts, edge, iso };
}

// ---------------------------------------------------------------------------------------------- the land
const bench = (h, step) => { const t = h / step, k = Math.floor(t); return (k + smooth(0.42, 0.8, t - k)) * step; }; // flat benches with cliffs between: mesa country
const cellRand = (i, j, k) => noise2(i + 101 * k, j - 57 * k); // noise2 on whole numbers is a plain hash

// Free-standing mesas: one per cell of a coarse grid (some cells empty), each a flat cap, a cliff and a scree apron.
function buttes(x, z) {
  const S = 460, ci = Math.floor(x / S), cj = Math.floor(z / S), rag = noise2(x * 0.012, z * 0.012) - 0.5; let best = 0;
  for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
    if (cellRand(a, b, 0) > 0.6) continue;
    const cx = (a + 0.2 + 0.6 * cellRand(a, b, 1)) * S, cz = (b + 0.2 + 0.6 * cellRand(a, b, 2)) * S, r = 70 + 150 * cellRand(a, b, 3) ** 2, top = 60 + 150 * cellRand(a, b, 4);
    const q = Math.hypot(x - cx, z - cz) + rag * r * 0.7;
    if (q > r * 1.9) continue;
    let v = top * 0.35 * (1 - smooth(r, r * 1.9, q)) + top * 0.65 * (1 - smooth(r * 0.8, r * 0.98, q));
    if (r > 120) v += top * 0.4 * (1 - smooth(r * 0.36, r * 0.46, q)); // the big ones carry a second tier
    if (v > best) best = v;
  }
  return best;
}

const maxFilter = (a, r) => a.map((_, i) => { let m = -Infinity; for (let j = -r; j <= r; j++) m = Math.max(m, a[(i + j + a.length) % a.length]); return m; });
const boxFilter = (a, r) => a.map((_, i) => { let s = 0; for (let j = -r; j <= r; j++) s += a[(i + j + a.length) % a.length]; return s / (2 * r + 1); });

// The shape of the land. Returns { model(x, z): height, clear(u): how far under the deck the ground lies at lap
// fraction u }.
function buildLand(w, canal) {
  const lp = w.loop, N = lp.N, P = new V3();
  // The racing space under each sample: deck edges (they dip on banked bends and all the way round in the corkscrew),
  // rails, and ships up to 6 m off the surface. The ground has to stay 4.5 m below all of it.
  const drop = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = i * lp.ds, wd = lp.w[i]; let lo = Infinity;
    for (const [x, h] of [[-wd, 0], [wd, 0], [-wd - 0.9, 2.6], [wd + 0.9, 2.6], [-wd, 6], [wd, 6]]) lo = Math.min(lo, lp.pos(s, x, h, P).y);
    drop[i] = lp.P[i].y - lo;
  }
  const need = boxFilter(maxFilter(drop, 8), 6).map((v) => v + 4.5);

  // Where the deck runs over dry land, the land follows it: these anchors are spread outward by inverse-distance
  // weighting, so the descent gets its own spur and valley instead of pylons or cuttings.
  const anchors = [];
  for (let i = 0; i < N; i += 6) { const p = lp.P[i]; if (canal.edge(p.x, p.z) > WALL + 30) anchors.push(p.x, p.z, p.y - need[i] - 0.5); }
  const half = 3700, cell = 60, n = Math.ceil((2 * half) / cell) + 1, x0 = w.field.mid.x - half, z0 = w.field.mid.z - half, G = new Float32Array(n * n), D = new Float32Array(n * n);
  for (let q = 0; q < n; q++) for (let i = 0; i < n; i++) {
    const px = x0 + i * cell, pz = z0 + q * cell; let sw = 0, sv = 0, dm = Infinity;
    for (let a = 0; a < anchors.length; a += 3) { const d2 = (px - anchors[a]) ** 2 + (pz - anchors[a + 1]) ** 2 + 1600, wt = 1 / (d2 * Math.sqrt(d2)); sw += wt; sv += wt * anchors[a + 2]; if (d2 < dm) dm = d2; }
    G[q * n + i] = sv / sw; D[q * n + i] = Math.sqrt(dm - 1600);
  }
  const at = (A, fx, fz) => { const i = Math.floor(fx), q = Math.floor(fz), a = fx - i, b = fz - q, k = q * n + i; return lerp(lerp(A[k], A[k + 1], a), lerp(A[k + n], A[k + n + 1], a), b); };

  const ravine = (x, z) => { // height of the ravine's V at this point
    let best = Infinity;
    for (let j = 0; j + 1 < RAVINE.length; j++) {
      const a = RAVINE[j], b = RAVINE[j + 1], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez), 0, 1);
      const d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t), v = lerp(a[2], b[2], t) + Math.max(0, d - 26) * 3.2; if (v < best) best = v;
    }
    return best;
  };

  const model = (x, z) => {
    const e = canal.edge(x, z);
    // mesa country: a plateau cut into benches, higher along the canyon so that the canyon has proper walls
    let h = bench(100 + 150 * (fbm2(x * 0.00115 + 3.7, z * 0.00115 + 1.3) - 0.47) + 26 * (fbm2(x * 0.004 + 9, z * 0.004 + 4) - 0.47) + 44 * smooth(WALL + 460, WALL + 30, e), 26);
    const fx = (x - x0) / cell, fz = (z - z0) / cell, inside = fx >= 0 && fz >= 0 && fx < n - 1 && fz < n - 1, far = inside ? at(D, fx, fz) : 1e4;
    if (far < 760) h = lerp(at(G, fx, fz), h, smooth(220, 760, far)); // near the deck the land goes where the deck goes
    h += buttes(x, z) * smooth(150, 330, far) * smooth(WALL + 20, WALL + 160, e);
    // the volcano: everything east of the start straight keeps rising, in tiers
    const xe = x - 10 + 60 * (noise2(z * 0.0035 + 7, 0.5) - 0.5) + 110 * (fbm2(x * 0.003, z * 0.003) - 0.47);
    h += bench(130 * smooth(85, 250, xe) + 360 * smooth(240, 2200, xe), 30);
    h = Math.min(h, ravine(x, z) + 10 * (noise2(x * 0.02, z * 0.02) - 0.5));
    // the canyon: canal bed, a ramp under the terraces, then the wall up to the country
    if (e < WALL) { const c = Math.max(BED, QUAY - RISE - 1.5 + (Math.max(e, 0) / TREAD) * RISE); h = lerp(c, h, smooth(TERRACED - 4, WALL, e)); }
    return h + (noise2(x * 0.021, z * 0.021) - 0.5) * 5 * smooth(TERRACED, WALL, e);
  };

  const clr = new Float32Array(N);
  for (let i = 0; i < N; i++) clr[i] = Math.max(need[i], lp.P[i].y - model(lp.P[i].x, lp.P[i].z));
  const clrS = boxFilter(maxFilter(clr, 4), 4);
  return { model, clear: (u) => clrS[Math.min(N - 1, Math.round(u * N))] };
}

// ---------------------------------------------------------------------------------------------- shaders
// One rock for the whole place: horizontal beds whose colour depends on height, slowly warped so the layers undulate.
// Terrain, boulders, spires and terrace walls all use it, so a bed can be followed from a cliff onto a fallen block.
const ROCK_PARS = `uniform vec3 mRed, mRust, mPale, mDark, mDust;
float mWy, mFine;
vec3 marsRock(vec3 p, float up) {
  float wy = p.y + 46. * ns(vec3(p.xz * .0032, 2.)) + 14. * ns(vec3(p.xz * .011, 9.)) + 5. * ns(vec3(p.xz * .034, 5.));
  wy += 15. * ns(vec3(7.3, wy * .045, 2.1));                                          // beds of uneven thickness
  mWy = wy; mFine = smoothstep(1.2, .3, fwidth(wy));                                  // thin beds fade out where they would shimmer
  float major = wy / 23., id = floor(major), fr = fract(major);
  vec3 c = mix(mRed, mRust, hs(vec3(id, 3., 1.)));
  c = mix(c, mPale, step(.7, hs(vec3(id, 9., 4.))) * .7);
  c *= .76 + .4 * mix(.5, ns(vec3(4.2, wy * .8, 1.7)), mFine);
  c = mix(c, mDark, .5 * smoothstep(.86, .97, fr));                                   // a dark cap on each major layer
  c *= 1. - .28 * smoothstep(.45, .9, ns(vec3(p.x * .22, p.y * .03, p.z * .22))) * (1. - up); // varnish streaks down the faces
  return c;
}
// For a normal hook, after marsRock: tips the normal up and down across the thin beds, so that steep faces catch the
// light in ledges. Returns a world-space offset.
vec3 marsLedge(float up) {
  return vec3(0., (ns(vec3(4.2, (mWy + .7) * .8, 1.7)) - ns(vec3(4.2, (mWy - .7) * .8, 1.7))) * 2.6 * (1. - up) * mFine, 0.);
}`;
const LEDGE = 'normal = normalize(normal + mat3(viewMatrix) * marsLedge(up));';
const rockUniforms = (kit) => ({ mRed: { value: kit.C('#8f3320') }, mRust: { value: kit.C('#b4542c') }, mPale: { value: kit.C('#dc9a66') }, mDark: { value: kit.C('#4a1f1a') }, mDust: { value: kit.C('#cf8a55') } });
const mossUniforms = (kit) => ({ mMossA: { value: kit.C(MOSS[0]) }, mMossB: { value: kit.C(MOSS[1]) }, mMossC: { value: kit.C(MOSS[2]) } });

// The mirror for the water's `final` hook. The kit's own blend is switched off (k: 0) so that the reflection can be
// weighted our way: a stronger floor, so the canal still shows the canyon when you look down on it from the deck.
const MIRROR = `
  if (uReflOn > .5) {
    vec4 rq = uReflM * vec4(vWp + wob, 1.);
    if (rq.w > .001) {
      float fr = pow(1. - clamp(dot(normalize(cameraPosition - vWp), vec3(0., 1., 0.)), 0., 1.), 4.);
      vec2 ruv = rq.xy / rq.w; float edge = smoothstep(0., .04, ruv.x) * smoothstep(1., .96, ruv.x) * smoothstep(0., .04, ruv.y) * smoothstep(1., .96, ruv.y);
      vec3 rc = clamp(texture2D(tRefl, clamp(ruv, 0., 1.)).rgb, 0., 40.) * vec3(.78, .96, .93);
      outgoingLight = mix(outgoingLight, outgoingLight * .5 + rc, edge * mix(.32, 1., fr) * (1. - .35 * wRuf) * uMirK);
    }
  }`;

// ---------------------------------------------------------------------------------------------- shapes
// All about one unit tall, scaled when placed.
function hoodoo(kit) { // a stack of weathered blocks with a wider cap rock
  const parts = []; let y = 0;
  [[0.3, 0.42], [0.24, 0.36], [0.17, 0.3], [0.27, 0.16]].forEach(([r, h], i) => { parts.push(kit.lump(1, 2, 0.45, false, 20 + i * 7).scale(r, h * 0.62, r).translate(i % 2 ? 0.03 : -0.02, y + h * 0.5, 0)); y += h * 0.82; });
  return kit.merged(parts);
}
function rockArch() { // a natural arch: half a ring, thick at the feet, thin at the crown, knocked about by noise
  const g = new THREE.TorusGeometry(1, 0.17, 10, 30, Math.PI), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), cx = Math.cos(a), cy = Math.sin(a);
    const k = (1 + 1.1 * (1 - cy) ** 2) * (0.75 + 0.6 * noise2(a * 3 + 9, z * 4 + (x - cx) * 5)), wob = 1 + 0.1 * (noise2(a * 2.2, 3.3) - 0.5);
    p.setXYZ(i, cx * wob + (x - cx) * k, Math.max(-0.15, cy * wob + (y - cy) * k), z * k);
  }
  g.computeVertexNormals(); return g;
}
function cypress(kit) { // a hardy engineered conifer: two stacked cones, dark below and greener at the tip
  const cone = (r, h, y, c) => kit.tint(new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2, 0), c);
  return kit.merged([cone(0.17, 0.7, 0.06, '#14463f'), cone(0.12, 0.6, 0.4, '#1f6a50'), kit.tint(new THREE.CylinderGeometry(0.02, 0.03, 0.12, 5).translate(0, 0.05, 0), '#3a221a')]);
}
function greenhouse() { // half a cylinder lying along z: radius 1, length 1
  return new THREE.CylinderGeometry(1, 1, 1, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
}
function turbine(kit) { // returns [mast and nacelle, rotor]; the rotor turns in the shader about the hub at (0, 1, 0.07)
  const mast = kit.merged([new THREE.CylinderGeometry(0.011, 0.028, 1, 8).translate(0, 0.5, 0), new THREE.BoxGeometry(0.04, 0.036, 0.13).translate(0, 1, 0.01), new THREE.SphereGeometry(0.022, 8, 6).translate(0, 1, 0.08)]);
  const blades = [0, 1, 2].map((i) => new THREE.ConeGeometry(0.021, 0.5, 4).scale(1, 1, 0.22).translate(0, 0.25, 0).rotateZ((i * Math.PI * 2) / 3).translate(0, 1, 0.07));
  return [mast, kit.merged(blades)];
}
function coolingTower() { // an atmosphere processor: a waisted concrete shell
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(0.5 - 0.2 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.04 * t, t)); }
  return new THREE.LatheGeometry(pts, 20);
}

// An aqueduct in elevation: a wall `len` long from y0 up to y1, pierced by tall round-headed arches. The piers stand
// `bay` apart and are placed so that the point `mid` along it falls in the middle of an opening.
function aqueduct(len, y0, y1, bay, mid) {
  const wall = new THREE.Shape([[0, y0], [len, y0], [len, y1], [0, y1]].map(([x, y]) => new THREE.Vector2(x, y))), pier = 7, r = (bay - pier) / 2, spring = y1 - 9 - r;
  for (let c = mid - Math.ceil(mid / bay) * bay; c < len + bay; c += bay) {
    const a = c - r, b = c + r; if (a < 4 || b > len - 4) continue;
    const hole = new THREE.Path(); hole.moveTo(a, y0 + 1); hole.lineTo(a, spring); hole.absarc(c, spring, r, Math.PI, 0, true); hole.lineTo(b, y0 + 1); hole.closePath(); wall.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(wall, { depth: 9, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -4.5);
}
function commMast(kit) { // a relay mast with cross-arms and a dish
  const parts = [new THREE.CylinderGeometry(0.008, 0.02, 1, 6).translate(0, 0.5, 0), new THREE.SphereGeometry(0.07, 12, 5, 0, 6.283, 0, 1).rotateX(-1.2).translate(0, 0.66, 0.03)];
  for (const y of [0.55, 0.78, 0.94]) parts.push(new THREE.BoxGeometry(0.16 - y * 0.08, 0.008, 0.008).translate(0, y, 0));
  return kit.merged(parts);
}
// A sheet lying just above the deck from s0 for len metres; uv = (metres across from the centre line, metres along).
function deckSheet(lp, s0, len, h) {
  const pos = [], uv = [], idx = [], n = Math.ceil(len / 4), cols = 8, P = new V3(), o = {};
  for (let i = 0; i <= n; i++) {
    const d = (len * i) / n, wd = lp.sample(s0 + d, o).w;
    for (let c = 0; c <= cols; c++) { const x = -wd + (2 * wd * c) / cols; lp.pos(s0 + d, x, h, P); pos.push(P.x, P.y, P.z); uv.push(x, d); }
    if (i < n) for (let c = 0; c < cols; c++) { const q = i * (cols + 1) + c; idx.push(q, q + 1, q + cols + 1, q + 1, q + cols + 2, q + cols + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------------------------------------- terraces
// Each terrace is a wall and a tread laid along a line of constant distance from the water. The land underneath is a
// plain ramp (see buildLand), so the terraces are crisp where a height field alone would be lumpy.
// Returns { ok(side, k, j): is there a tread at level k beside canal sample j, at(side, k, j, frac, out): a point on it }.
function buildTerraces(w, kit, canal, land, rockU) {
  const f = w.field, pos = [], uv = [], idx = [], A = new V3(), B = new V3(), C = new V3(), M = new V3(), n = canal.pts.length;
  const lamps = [], okMap = new Uint8Array(2 * LEVELS * n), slot = (side, k, j) => ((side > 0 ? 1 : 0) * LEVELS + k) * n + j;
  const inRange = (p) => Math.abs(p.x - f.mid.x) < 3350 && Math.abs(p.z - f.mid.z) < 3350;
  // first decide where each terrace exists: it needs the land behind it, and must keep out of the deck's way
  for (const side of [-1, 1]) for (let k = 0; k < LEVELS; k++) for (let j = 0; j < n; j++) {
    if (!inRange(canal.pts[j])) continue;
    canal.iso(j, side, (k + 0.5) * TREAD, M); const top = QUAY + k * RISE, dd = f.dist(M.x, M.z);
    const limit = dd < 150 ? f.y(M.x, M.z) - land.clear(f.u(M.x, M.z)) + 0.6 * Math.max(0, dd - 26) : Infinity;
    okMap[slot(side, k, j)] = k === 0 || (land.model(M.x, M.z) > top - RISE - 4 && top < limit) ? 1 : 0;
  }
  const ok = (side, k, j) => j >= 0 && j < n && okMap[slot(side, k, j)] === 1;
  for (const side of [-1, 1]) for (let k = 0; k < LEVELS; k++) {
    const top = QUAY + k * RISE; let prev = -1;
    for (let j = 0; j < n; j++) {
      if (!inRange(canal.pts[j])) { prev = -1; continue; }
      // Where a terrace stops, the row just past its end stands on the same line, sunk into the ground: an end wall.
      const here = ok(side, k, j), q = here ? j : ok(side, k, j - 1) ? j - 1 : ok(side, k, j + 1) ? j + 1 : j;
      canal.iso(q, side, k ? k * TREAD : -0.6, A); canal.iso(q, side, k * TREAD + 1, B); canal.iso(q, side, (k + 1) * TREAD + (k === LEVELS - 1 ? 10 : 1.6), C);
      const yA = here ? (k ? top - RISE - 2 : WATER - 4) : w.ground(A.x, A.z) - 2, yB = here ? top : w.ground(B.x, B.z) - 2, yC = here ? top : w.ground(C.x, C.z) - 2, s = j * 20, v = pos.length / 3;
      pos.push(A.x, yA, A.z, B.x, yB, B.z, B.x, yB, B.z, C.x, yC, C.z); uv.push(s, -1, s, -0.001, s, here ? 0 : -0.6, s, here ? 1 : -0.6);
      if (prev >= 0) idx.push(prev, prev + 1, v, prev + 1, v + 1, v, prev + 2, prev + 3, v + 2, prev + 3, v + 3, v + 2);
      prev = v;
      if (k === 0 && j % 3 === 0) lamps.push(new V3(B.x, QUAY + 4.5, B.z));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mat = kit.std(w, '#ffffff', { roughness: 0.92, metalness: 0, side: THREE.DoubleSide }, {
    key: 'mars-terrace', uniforms: { ...rockU, ...mossUniforms(kit), mSoil: { value: kit.C('#4f2519') } },
    fpars: ROCK_PARS + 'uniform vec3 mMossA, mMossB, mMossC, mSoil; float tDitch;',
    color: `tDitch = 0.;
      if (vU.y < 0.) { // the wall: dry-stone courses of the local rock, moss spilling over the lip
        float by = vWp.y / 1.1, bx = vU.x / 2.6 + .5 * mod(floor(by), 2.), near = smoothstep(.5, .12, fwidth(by));
        vec3 c = marsRock(vWp, 0.) * (.74 + .26 * hs(vec3(floor(bx), floor(by), 3.)) * near);
        c *= 1. - .4 * near * max(smoothstep(.4, .5, abs(fract(by) - .5)), smoothstep(.44, .5, abs(fract(bx) - .5)));
        c = mix(c, mMossA * .8, smoothstep(-.4, -.02, vU.y) * smoothstep(.3, .65, ns(vec3(vU.x * .3, vWp.y * .5, 2.))));
        diffuseColor.rgb = c;
      } else {         // the tread: beds of moss in rows along the contour, a path at the lip, a ditch at the back
        float tm = vU.y * ${TREAD.toFixed(1)}, bed = ns(vec3(vU.x * .02, floor(tm / 6.) * 3.1, vWp.y * .2));
        vec3 moss = mix(mMossA, mMossB, smoothstep(.3, .7, bed)); moss = mix(moss, mMossC, .7 * smoothstep(.62, .8, ns(vec3(vWp.xz * .03, 4.))));
        moss *= .8 + .4 * ns(vec3(vWp.xz * .8, 1.));
        float rows = mix(1., smoothstep(.1, .3, abs(fract(tm / 3.) - .5)), smoothstep(.9, .25, fwidth(tm)));   // furrows, faded out with distance
        vec3 c = mix(mSoil, moss, .25 + .75 * rows);
        c = mix(c, mSoil * 1.2, step(.95, fract(vU.x / 64.)) * .7);                      // a cross path now and then
        c = mix(c, mDust * .85, smoothstep(4.2, 3.7, tm)); c = mix(c, vec3(.74, .6, .47), smoothstep(1.3, 1.05, tm));
        tDitch = smoothstep(35.6, 36., tm) * smoothstep(38.4, 38., tm);
        diffuseColor.rgb = mix(c, vec3(.02, .07, .07), tDitch);
      }`,
    rough: 'roughnessFactor = mix(roughnessFactor, .05, tDitch);',
  });
  const m = kit.add(w.scene, g, mat); m.receiveShadow = true; m.frustumCulled = false;
  kit.lights(w, lamps, '#aef5e6', 5, 1.9);
  return {
    ok,
    at: (side, k, j, frac, out) => { canal.iso(j, side, (k + frac) * TREAD + 1, out); out.y = QUAY + k * RISE; return out; },
  };
}

// ---------------------------------------------------------------------------------------------- build
const state = new WeakMap(); // what arch() needs from build(), per world

export function build(w, kit) {
  const { hdr, std } = kit, f = w.field, lp = w.loop, T = THREE, R = w.rand, dens = [0.45, 0.7, 1][w.q];
  const sun = new V3(...look.sunDir).normalize();

  // ---- sky: a small pale sun in a cold halo, low in the west: it lies ahead on the dive, and glints off the
  // reservoir below; on the long straights it is off to one side, so the deck is not lost in its glare. Two moons.
  kit.sky(w, look);
  for (const [size, k, col] of [[190, 3.2, '#fff4e2'], [1500, 0.5, '#bcd4ff']]) { const s = kit.glow(col, size, k); s.position.copy(sun).multiplyScalar(5200); w.far.add(s); }
  kit.body(w, { k: 'rock', dir: [0.16, 0.36, -0.92], r: 150, c: '#b89a86', c2: '#e6d2c0' }); // Phobos, over the start straight
  kit.body(w, { k: 'rock', dir: [-0.3, 0.5, 0.82], r: 40, c: '#c9b4a2', c2: '#f0e2d2' }); // Deimos, over the canyon
  // far to the north, beyond the end of the start straight: the space elevator, a thread from the horizon to the
  // zenith with climbers creeping along it
  { const H = 5600, cable = kit.add(w.far, new T.PlaneGeometry(24, H), kit.glowMat(w, `float x = abs(vUv.x - .5) * 2.;
      float car = smoothstep(.994, 1., fract(vUv.y * 5. - uT * .012)) + smoothstep(.994, 1., fract(vUv.y * 5. + uT * .008 + .4));
      vec3 c = vec3(1., .9, .76) * (.5 * pow(clamp(1. - x, 0., 1.), 2.) + 3. * car * step(x, .75)) * smoothstep(1., .2, vUv.y) * smoothstep(0., .03, vUv.y);
      gl_FragColor = vec4(c, 1.);`, {}, { p: { blending: kit.ADD, transparent: true, depthWrite: false, fog: false } }));
    cable.position.set(520, H / 2 - 150, -5170); cable.lookAt(0, cable.position.y, 0); cable.renderOrder = -6;
    const port = kit.glow('#fff2d8', 110, 1.8); port.position.set(520, 2500, -5170); w.far.add(port); }

  // ---- land and water
  const canal = buildCanal(f.mid), land = buildLand(w, canal), rockU = rockUniforms(kit), mossU = mossUniforms(kit);
  kit.terrain(w, {
    height: land.model, clear: land.clear, near: 30, far: 150, size: 7000, seg: [150, 240, 310][w.q], rimLift: 1.35, base: '#b5532f',
    uniforms: { ...rockU, ...mossU, uW: { value: WATER } },
    fpars: ROCK_PARS + 'uniform vec3 mMossA, mMossB, mMossC; uniform float uW; float mWet, mMoss;',
    color: `float up = normalize(vWn).y;
      vec3 rock = marsRock(vWp, up);
      // dust lies on everything that is not steep; the wind combs it into ripples and keeps a little of it moving
      float dn = ns(vec3(vWp.xz * .012, 1.)), dm = ns(vec3(vWp.xz * .06, 4.));
      vec3 dust = mDust * (.8 + .28 * dn + .14 * dm);
      dust *= 1. + .06 * sin((vWp.x * .8 + vWp.z * .35) * 1.6 + 9. * dm);
      float blow = smoothstep(.56, .86, ns(vec3(vWp.x * .014 - uT * .5, vWp.z * .06 - uT * .15, uT * .05)));
      dust = mix(dust, mDust * 1.3, blow * .32);
      vec3 c = mix(rock, dust, smoothstep(.7, .9, up));
      // moss has taken the low ground of the canyon, and is starting in patches higher up
      mMoss = max(smoothstep(74., 40., vWp.y), .22) * smoothstep(.8, .93, up) * smoothstep(.42, .6, .62 * ns(vec3(vWp.xz * .02, 7.)) + .38 * dm);
      c = mix(c, mix(mMossA, mMossB, dn) * (.72 + .56 * dm), mMoss * .9);
      mWet = smoothstep(uW + 2.6, uW + .2, vWp.y);                                        // dark wet banks at the waterline
      diffuseColor.rgb = mix(c, c * .4, mWet);`,
    rough: 'roughnessFactor = mix(.94, .4, mWet);',
    normal: w.q > 1 ? LEDGE : '',
  });
  const mirrorK = { value: 1 };
  kit.water(w, {
    y: WATER, deep: '#117a70', shallow: '#3aa892', ripple: 0.12, speed: 0.35, rough: 0.035, p: { envMapIntensity: w.q > 0 ? 0.12 : 1 }, k: '0.', // the kit's own mirror blend is replaced by MIRROR below
    uniforms: { uMirK: mirrorK }, fpars: 'uniform float uMirK; float wRuf;',
    // cat's paws: slow patches where a breath of wind ruffles the mirror
    color: 'wRuf = smoothstep(.52, .78, ns(vec3(vWp.xz * .011 + uT * .012, 4.))); wob *= 1. + 5. * wRuf; diffuseColor.rgb *= 1. + .5 * wRuf;',
    final: MIRROR,
  });
  // The water's mirror pass draws the whole scene a second time. Two savings. From the summit, the descent and most of
  // the climb the canyon's water is out of sight or lost in the haze, so there the pass is skipped; it fades back in
  // as the camera comes within 560 m of the water. And rocks, moss and rafts are left out of it: they stand back
  // from the water or lie flat on it, and are never missed in the reflection.
  const unmirrored = [];
  { const pass = w.mirrors[w.mirrors.length - 1]?.mir; // kit.water has just added it (not on the low tier)
    if (pass) { const draw = pass.render.bind(pass), was = []; let near = true;
      pass.render = (...a) => {
        if (!near) { pass.u.uReflOn.value = 0; return; }
        for (let i = 0; i < unmirrored.length; i++) { was[i] = unmirrored[i].visible; unmirrored[i].visible = false; }
        draw(...a);
        for (let i = 0; i < unmirrored.length; i++) unmirrored[i].visible = was[i];
      };
      w.tick.push((t, cam) => { const d = canal.edge(cam.position.x, cam.position.z); near = d < 560; mirrorK.value = smooth(560, 420, d); }); } }
  const terrace = buildTerraces(w, kit, canal, land, rockU);

  // ---- shared helpers for scenery
  const P = new V3(), Q = new V3(), lapS = (x, z) => f.u(x, z) * lp.L; // nearest lap distance: what the kit chunks scenery by
  const spot = (x, y, z, rot = 0) => ({ s: lapS(x, z), x, y, z, rot, a: R(), b: R(), c: R() });
  const natural = (s) => canal.edge(s.x, s.z) > TERRACED + 8; // not on the terraces or in the water
  // Scenery keeps out of the racing space: 5 m clear of the deck edge and rails of whichever part of the lap is
  // nearest (the field's distance is coarse, hence the extra 4 m). r is how far the thing reaches sideways.
  const clearOf = (s, r) => Math.min(s.off ?? 1e9, f.dist(s.x, s.z) - lp.w[lp.idx(s.s)] - 4) - r > 5;
  // One shader for every solid thing that is not land, water, terrace, glass or tree: what it paints depends on a
  // number, uMode. Each material made here is the same program with a different number in it, which keeps down the
  // count of shaders to compile, the slow part of building a world.
  const solid = (mode, roughness) => std(w, '#ffffff', { roughness }, {
    key: 'mars-solid', uniforms: { ...rockU, ...mossU, uG: { value: hdr(look.glow, 2.1) }, uMode: { value: mode } },
    fpars: ROCK_PARS + 'uniform vec3 mMossA, mMossB, mMossC, uG; uniform float uMode;',
    color: `float up = normalize(vWn).y;
      if (uMode < .5) diffuseColor.rgb = mix(marsRock(vWp, up), mDust * .92, smoothstep(.55, .9, up) * .75); // 0 rock: dust settles on the tops
      else if (uMode < 1.5) { float mk = ns(vec3(vWp.xz * .11, 3.)); vec3 mc = mix(mMossA, mMossB, smoothstep(.3, .7, mk)); diffuseColor.rgb = mix(mc * .55, mix(mc, mMossC, .4), smoothstep(0., .5, vOp.y)); } // 1 moss cushion
      else if (uMode < 2.5) { float rk = hs(vec3(floor(vWp.xz / 19.), 2.)); diffuseColor.rgb = mix(mix(mMossA, mMossB, rk), mMossC, step(.8, rk)) * (.5 + .7 * smoothstep(.1, .17, vOp.y)) * (.85 + .3 * ns(vec3(vWp.xz * .6, 1.))); } // 2 algae raft
      else if (uMode < 3.5) diffuseColor.rgb = mix(vec3(.69, .6, .48) * (.8 + .25 * ns(vec3(vOp.y * 30., atan(vOp.z, vOp.x + 1e-4) * 6., 1.))), vec3(.55, .3, .2), smoothstep(.25, 0., vOp.y) * .7); // 3 concrete, rust-stained at the foot
      else diffuseColor.rgb = mix(marsRock(vWp, up), vec3(.78, .62, .48), .62) * (.82 + .3 * hs(vec3(floor(vWp.y / 3.), floor((vWp.x + vWp.z) / 7.), 1.))); // 4 courses of pale dressed stone, stained by the rock they were cut from`,
    normal: `if (uMode < .5 || uMode > 3.5) { ${LEDGE} }`,
    emissive: `if (uMode > 3.5) totalEmissiveRadiance += uG * smoothstep(.5, .2, abs(vWp.y - ${(AQUEDUCT - 2.4).toFixed(1)})) * step(abs(up), .5); // the aqueduct's line of light
      else if (uMode > 2.5) totalEmissiveRadiance += uG * smoothstep(.012, .004, abs(vOp.y - .93)); // the ring round a cooling tower's lip`,
  });
  const rockMat = solid(0, 0.92); // rounded sandstone has smooth normals, scree has flat ones in its geometry
  state.set(w, { canal, rockMat });

  // ---- rock: scree and boulders by the deck, fins and hoodoos standing further out, a few natural arches
  unmirrored.push(...kit.along(w, kit.lump(1, 0, 0.7, true, 3), rockMat, { every: 3 / dens, tries: 2, off: [4.5, 70], pow: 2, land: 1, keep: natural, range: 420, chunk: 300,
    place: (o, s) => { const k = 0.3 + s.a * s.a * 1.5; o.scale.set(k * (0.7 + s.b * 0.7), k * (0.45 + s.c * 0.5), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); o.position.y += k * 0.1; } }));
  { const size = (s) => 1.5 + s.a * s.a * 8;
    unmirrored.push(...kit.along(w, kit.lump(1, 2, 0.6, false, 11), rockMat, { every: 15 / dens, tries: 2, off: [6, 190], pow: 1.8, land: 1, keep: (s) => natural(s) && clearOf(s, size(s) * 1.4), range: 900, cast: true,
      place: (o, s) => { const k = size(s); o.scale.set(k * (0.7 + s.b * 0.6), k * (0.5 + s.c * 0.5), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); o.position.y += k * 0.15; } })); }
  { const size = (s) => 16 + s.a * 46; // fins all strike the same way, like eroded dykes
    unmirrored.push(...kit.along(w, kit.lump(1, 3, 0.5, false, 5).scale(0.2, 1, 0.8).translate(0, 0.7, 0), rockMat, { every: 55 / dens, tries: 2, off: [14, 330], pow: 1.2, land: 1, range: 1900, cast: true,
      keep: (s) => natural(s) && fbm2(s.x * 0.004, s.z * 0.004) > 0.43 && clearOf(s, size(s) * 0.9),
      place: (o, s) => { const k = size(s); o.scale.set(k * (0.8 + s.b), k, k * (0.5 + s.c * 0.5)); o.rotation.set((s.b - 0.5) * 0.3, 0.5 + (s.c - 0.5) * 0.5, (s.a - 0.5) * 0.25); o.position.y -= k * 0.12; } })); }
  { const size = (s) => 8 + s.a * s.a * 34;
    unmirrored.push(...kit.along(w, hoodoo(kit), rockMat, { every: 30 / dens, tries: 2, off: [9, 260], pow: 1.5, land: 1, range: 1400, cast: true,
      keep: (s) => natural(s) && fbm2(s.x * 0.006 + 40, s.z * 0.006) > 0.46 && clearOf(s, size(s) * 0.5),
      place: (o, s) => { const k = size(s); o.scale.set(k * (0.8 + s.b * 0.5), k, k * (0.8 + s.c * 0.5)); o.position.y -= k * 0.05; } })); }
  { const size = (s) => 24 + s.a * 40;
    unmirrored.push(...kit.along(w, rockArch(), rockMat, { every: 330, tries: 3, off: [50, 300], pow: 1, land: 1, keep: (s) => natural(s) && clearOf(s, size(s) * 1.25), range: 2100, cast: true,
      place: (o, s) => { const k = size(s); o.scale.set(k, k * (0.75 + s.b * 0.5), k * (0.8 + s.c * 0.6)); o.position.y -= 2; } })); }

  // ---- moss cushions wherever the ground is not bare rock: thousands, low, in the terraforming colours
  unmirrored.push(...kit.along(w, new T.SphereGeometry(1, 7, 4, 0, 6.283, 0, 1.45).scale(1, 0.5, 1), solid(1, 0.95), { every: 3.2 / dens, tries: 2, off: [4.5, 75], pow: 1.8, land: 1, range: 420, chunk: 300,
    keep: (s) => natural(s) && fbm2(s.x * 0.02, s.z * 0.02) > (s.y < 75 ? 0.36 : 0.52),
    place: (o, s) => { const k = 0.7 + s.a * s.a * 3; o.scale.set(k * (0.8 + s.b * 0.6), k * (0.6 + s.c * 0.6), k); } }));

  // ---- the terraces' own things: cypresses and lamps on the quay, greenhouse tubes on the treads above
  const trees = [], tubes = [], tubeLights = [];
  for (const side of [-1, 1]) for (let j = 2; j < canal.pts.length - 2; j++) {
    if (terrace.ok(side, 0, j)) for (const fr of [0.2, 0.7]) if (R() < 0.7) { terrace.at(side, 0, j, 0.16 + R() * 0.1, P); terrace.at(side, 0, j + 1, 0.2, Q); P.lerp(Q, fr).setY(QUAY); trees.push(spot(P.x, QUAY, P.z, R() * 6.28)); }
    if (terrace.ok(side, 2, j) && j % 2 === 0 && R() < 0.5) { terrace.at(side, 2, j, 0.1, P); trees.push(spot(P.x, P.y, P.z, R() * 6.28)); }
    for (const k of [1, 3]) if ((j + k) % 4 === 0 && terrace.ok(side, k, j - 1) && terrace.ok(side, k, j + 2) && R() < 0.62) {
      terrace.at(side, k, j, 0.5, P); terrace.at(side, k, j + 1, 0.5, Q); const sp = spot((P.x + Q.x) / 2, P.y, (P.z + Q.z) / 2, Math.atan2(Q.x - P.x, Q.z - P.z)); tubes.push(sp);
      tubeLights.push(new V3(sp.x, sp.y + 9.5, sp.z));
    }
  }
  // ... and a nursery beside the start straight, on the bench
  for (const sp of kit.spots(w, { every: 74, off: [15, 17], pow: 1, zone: 'summit', side: -1 })) { const i = lp.idx(sp.s); tubes.push({ ...sp, rot: Math.atan2(lp.T[i].x, lp.T[i].z) }); tubeLights.push(new V3(sp.x, sp.y + 9.5, sp.z)); }
  kit.instances(w, cypress(kit), std(w, '#ffffff', { vertexColors: true, roughness: 0.85, flatShading: true }, { key: 'mars-tree', ...kit.sway(0.012, 1.1) }), trees,
    (o, s) => { const k = 9 + s.a * 8; o.scale.set(k * (0.8 + s.b * 0.4), k, k * (0.8 + s.b * 0.4)); }, { range: 1100 });
  const glassMat = std(w, '#0a2a22', { roughness: 0.12, metalness: 0.5 }, {
    key: 'mars-glass', uniforms: { uGrow: { value: hdr('#57e88a', 1) }, uLamp: { value: hdr('#eaffd0', 2.4) } }, fpars: 'uniform vec3 uGrow, uLamp; float gFrame;',
    // vOp: x across, y up, z along. Hoops and glazing bars frame panes; behind them rows of growing-lamps and foliage.
    color: `float gAng = atan(vOp.y, vOp.x + 1e-4) / 3.14159, gEnd = step(.497, abs(vOp.z));
      gFrame = max(max(smoothstep(.4, .5, abs(fract(vOp.z * 9.) - .5)), smoothstep(.43, .5, abs(fract(gAng * 7.) - .5))), smoothstep(.06, .0, vOp.y));
      gFrame = mix(gFrame, max(smoothstep(.42, .5, abs(fract(vOp.x * 2.5) - .5)), smoothstep(.86, .95, length(vOp.xy))), gEnd);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .76, .7), gFrame);`,
    rough: 'roughnessFactor = mix(roughnessFactor, .6, gFrame);',
    metal: 'metalnessFactor *= 1. - gFrame;',
    emissive: `float gLamp = smoothstep(.07, .0, abs(fract(gAng * 3. + .5) - .5)) * step(.3, fract(vOp.z * 9. + .25));
      float gLeaf = smoothstep(.75, .25, vOp.y + .5 * ns(vec3(vOp.z * 60., vOp.x * 4., 1.)));
      totalEmissiveRadiance += (1. - gFrame) * (uGrow * (.28 + .5 * gLeaf) + uLamp * gLamp * (1. - gEnd));`,
  });
  kit.instances(w, greenhouse(), glassMat, tubes, (o, s) => { o.scale.set(8.5, 8.5, 46 + s.a * 10); }, { range: 1500, cast: true });
  kit.lights(w, tubeLights, '#8dffb0', 7, 0.8);

  // ---- algae rafts on the water: hexagonal bioreactor pads in clusters, a beacon on each cluster
  { const rafts = [], beacons = [];
    for (let j = 6; j < canal.pts.length - 6; j += 4) {
      const c = canal.pts[j], n = c.y > 100 ? 3 : 1; // more of them out on the reservoir
      for (let q = 0; q < n; q++) {
        const a = R() * 6.28, d = R() * (c.y - 26), cx = c.x + Math.cos(a) * d, cz = c.z + Math.sin(a) * d, rad = 9 + R() * 16; if (canal.edge(cx, cz) > -rad - 4 || R() < 0.25) continue;
        for (let u = -6; u <= 6; u++) for (let v = -6; v <= 6; v++) { const x = (u + v * 0.5) * 4.7, z = v * 4.07; if (Math.hypot(x, z) < rad && R() < 0.72) rafts.push(spot(cx + x, WATER + 0.05, cz + z, 0)); }
        beacons.push(new V3(cx, WATER + 2.2, cz));
      }
    }
    unmirrored.push(...kit.instances(w, new T.CylinderGeometry(2.45, 2.6, 0.34, 6).translate(0, 0.17, 0), solid(2, 0.5), rafts, null, { range: 800 }));
    kit.lights(w, beacons, look.glow, 4, 1.8, 0.5); }

  // ---- wind turbines along both rims of the canyon, up the climb where the crosswind blows, and by the start.
  // Masts, rotors and every other pole share one shader: with spin = 1 it turns the geometry about the hub at (0, 1).
  const spinner = (colour, spin, p) => std(w, colour, p, { key: 'mars-spin', uniforms: { uSpin: { value: spin } }, vpars: 'uniform float uSpin;', vert: `{
#ifdef USE_INSTANCING
      float ra = uSpin * (uT * 1.1 + instanceMatrix[3].x * .37 + instanceMatrix[3].z * .21); vec2 rq = transformed.xy - vec2(0., 1.); float rc = cos(ra), rs = sin(ra);
      transformed.xy = vec2(rc * rq.x - rs * rq.y, rs * rq.x + rc * rq.y) + vec2(0., 1.);
#endif
    }` });
  { const list = [];
    for (const side of [-1, 1]) for (let j = 4; j < canal.pts.length - 4; j += 7) { canal.iso(j + (side > 0 ? 3 : 0), side, WALL + 34 + R() * 60, P); const y = w.ground(P.x, P.z); if (y > 70 && f.dist(P.x, P.z) > 70 && Math.abs(P.z - f.mid.z) < 2400) list.push(spot(P.x, y, P.z)); }
    list.push(...kit.spots(w, { every: 120, off: [55, 210], pow: 1, zone: ['climb', 'summit'], land: 1, keep: (s) => natural(s) && clearOf(s, (62 + s.a * 40) * 0.5 + 6) }));
    const [mast, rotor] = turbine(kit), white = { roughness: 0.45, metalness: 0.1 }, face = Math.atan2(sun.x, sun.z) + 0.4; // they face the wind, which today is out of the west
    const set = (o, s) => { const k = 62 + s.a * 40; o.scale.setScalar(k); o.rotation.y = face + (s.b - 0.5) * 0.3; o.position.y -= 2; };
    kit.instances(w, mast, spinner('#ece5d8', 0, white), list, set, { range: 2200 });
    kit.instances(w, rotor, spinner('#f2ece0', 1, white), list, set, { range: 2200 });
    kit.lights(w, list.map((s) => new V3(s.x, s.y + (62 + s.a * 40) * 1.03 - 2, s.z)), '#ff5a3c', 5, 2.2, 1); }

  // ---- atmosphere processors on the far rim, each breathing a slow plume downwind; dust devils out on the plain
  { const shell = solid(3, 0.7);
    const plumeGeo = new T.CylinderGeometry(2.6, 0.42, 1, 20, 8, true).translate(0, 0.5, 0), pp = plumeGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); pp.setX(i, pp.getX(i) + y * y * 3.4); pp.setZ(i, pp.getZ(i) + y * y * 1.1); } // leaning downwind
    const veil = (rgb, k) => kit.glowMat(w, `float a = vUv.x * 6.283, n = fb(vec3(cos(a) * 1.6, sin(a) * 1.6, vUv.y * 3. - uT * .22)), soft = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
      gl_FragColor = vec4(uVeil.rgb * (.7 + .5 * n), smoothstep(.3, .68, n + .2 * (1. - vUv.y)) * smoothstep(0., .08, vUv.y) * pow(clamp(1. - vUv.y, 0., 1.), 1.5) * soft * uVeil.a);`,
      { uVeil: { value: new T.Vector4(...rgb, k) } }, { pre: 'uniform vec4 uVeil;', p: { transparent: true, depthWrite: false, side: T.DoubleSide } }); // one shader, two colours
    const steam = veil([1, 0.86, 0.72], 0.6);
    for (const [x, z] of [[-1480, 130], [-1400, 560], [-1320, -860], [-560, 1180]]) {
      const y = w.ground(x, z), k = 60 + R() * 30; P.set(x, y, z);
      const tower = kit.add(w.scene, coolingTower(), shell); tower.position.set(P.x, y - 3, P.z); tower.scale.set(k * 0.8, k, k * 0.8); tower.castShadow = true;
      const plume = kit.add(w.scene, plumeGeo, steam); plume.position.set(P.x, y + k * 0.96, P.z); plume.scale.set(k * 0.5, k * 1.7, k * 0.5); plume.renderOrder = 3;
    }
    const devil = veil([0.86, 0.62, 0.42], 0.5);
    for (const [x, z, k] of [[-1750, -320, 150], [-1500, 900, 110], [-330, -1500, 130], [-1700, -1500, 170]]) {
      const m = kit.add(w.scene, new T.CylinderGeometry(0.2, 0.05, 1, 16, 6, true).translate(0, 0.5, 0), devil); m.scale.set(k, k * 2.2, k); m.renderOrder = 3;
      w.tick.push((t) => { const a = t * 0.02 + x; m.position.set(x + Math.cos(a) * 160, w.ground(x, z) - 4, z + Math.sin(a * 1.3) * 160); m.rotation.y = t * 0.6; });
    } }

  // ---- two aqueducts stride across the canyon from rim to rim, high over the deck: one where the corkscrew begins,
  // one over the half-pipe. They carry meltwater to the terraces, and a line of light.
  { const stone = solid(4, 0.85);
    for (const u0 of [0.412, 0.6]) {
      const dp = lp.P[Math.floor(u0 * lp.N)]; let j = 0;
      for (let q = 1; q < canal.pts.length; q++) if (Math.hypot(canal.pts[q].x - dp.x, canal.pts[q].z - dp.z) < Math.hypot(canal.pts[j].x - dp.x, canal.pts[j].z - dp.z)) j = q;
      canal.iso(j, -1, WALL + 40, P); canal.iso(j, 1, WALL + 40, Q);
      const len = Math.hypot(Q.x - P.x, Q.z - P.z), dx = (Q.x - P.x) / len, dz = (Q.z - P.z) / len, mid = (dp.x - P.x) * dx + (dp.z - P.z) * dz; // the deck passes through the middle of an arch
      const m = kit.add(w.scene, aqueduct(len, WATER - 8, AQUEDUCT, 62, mid), stone); m.position.set(P.x, 0, P.z); m.rotation.y = Math.atan2(-dz, dx); m.castShadow = true;
    }
  }

  // ---- relay masts by the start
  { const list = kit.spots(w, { every: 150, off: [28, 62], pow: 1, zone: 'summit', side: 1 }), set = (o, s) => { o.scale.setScalar(40 + s.a * 16); };
    kit.instances(w, commMast(kit), spinner('#d8d2c8', 0, { roughness: 0.5, metalness: 0.5 }), list, set, { range: 2400, cast: true });
    kit.lights(w, list.map((s) => new V3(s.x, s.y + 40 + s.a * 16, s.z)), '#ff5a3c', 4, 2.2, 1); }

  // ---- the crosswind stretch: sand snakes across the deck and windsocks swing, both in time with the gusts that
  // push the ships (physics: sideways push = sin(0.9 t + phase))
  const gusts = lp.hazards.find((z) => z.t === 'wind');
  if (gusts) {
    const u = { uGust: { value: 0 }, uShift: { value: 0 }, uLen: { value: gusts.len } };
    const sand = kit.add(w.scene, deckSheet(lp, gusts.s, gusts.len, 0.3), kit.glowMat(w, `float x = vUv.x - uShift;
      float n = fb(vec3(x * .045, vUv.y * .3, 3.)) + .35 * ns(vec3(x * .16, vUv.y * 1.3, 7.));
      float ends = smoothstep(0., 50., vUv.y) * smoothstep(uLen, uLen - 50., vUv.y);
      gl_FragColor = vec4(vec3(.93, .7, .47), smoothstep(.68, .9, n) * abs(uGust) * ends * .5);`, u, { pre: 'uniform float uGust, uShift, uLen;', p: { transparent: true, depthWrite: false, side: T.DoubleSide } }));
    sand.frustumCulled = false; sand.renderOrder = 2;
    const poles = [], base = [], o = new T.Object3D();
    for (let d = 20; d < gusts.len; d += 48) for (const sd of [-1, 1]) {
      const wd = lp.sample(gusts.s + d, {}).w; w.place(o, gusts.s + d, sd * (wd + 4.5), 9.5); base.push([o.position.clone(), o.quaternion.clone()]);
      const y = w.ground(o.position.x, o.position.z); poles.push({ ...spot(o.position.x, y, o.position.z), h: o.position.y - y });
    }
    kit.instances(w, new T.CylinderGeometry(0.13, 0.18, 1, 6).translate(0, 0.5, 0), spinner('#d8d2c8', 0, { roughness: 0.5, metalness: 0.5 }), poles, (q, sp) => { q.scale.set(1, sp.h, 1); }, { range: 900 });
    const socks = new T.InstancedMesh(new T.CylinderGeometry(0.28, 0.9, 5.5, 8, 1, true).rotateZ(-Math.PI / 2).translate(2.75, 0, 0),
      std(w, '#ffffff', { roughness: 0.8, side: T.DoubleSide }, { key: 'mars-sock', color: 'diffuseColor.rgb = mix(vec3(.95, .33, .1), vec3(.95), step(.5, fract(vOp.x * .55)));' }), base.length);
    socks.frustumCulled = false; w.scene.add(socks);
    const zAxis = new V3(0, 0, 1), turn = new T.Quaternion();
    w.tick.push((t) => {
      const a = t * 0.9 + gusts.ph, g = Math.sin(a), dir = Math.tanh(4 * g); u.uGust.value = g; u.uShift.value = (-Math.cos(a) / 0.9) * 24;
      turn.setFromAxisAngle(zAxis, -Math.sign(dir) * (1 - Math.abs(g)) * 1.1); // a slack sock hangs, a full one flies level
      base.forEach(([p, q], i) => { o.position.copy(p); o.quaternion.copy(q).multiply(turn); o.scale.set(dir * (0.45 + 0.55 * Math.abs(g)), 1, 1); o.updateMatrix(); socks.setMatrixAt(i, o.matrix); });
      socks.instanceMatrix.needsUpdate = true;
    });
  }
}

// Gantries. Over land: a natural stone arch hung with lamps. Over the canal: a pipe bridge on two piers.
export function arch(w, g, wd, kit, s) {
  const { canal, rockMat } = state.get(w), T = THREE, beads = [];
  g.updateMatrixWorld(true);
  if (canal.edge(g.position.x, g.position.z) < 30) {
    const concrete = kit.std(w, '#cdbfae', { roughness: 0.7 }), steel = kit.std(w, '#3b2f33', { roughness: 0.35, metalness: 0.8 }), lit = new T.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.4) });
    for (const sd of [-1, 1]) { const pier = kit.add(g, new T.BoxGeometry(5, 66, 7), concrete); pier.position.set(sd * (wd + 11), -6, 0); pier.castShadow = true; kit.add(g, new T.BoxGeometry(0.5, 22, 0.5), lit).position.set(sd * (wd + 8.3), 12, 3.6); }
    for (const [y, r, z] of [[25.5, 2.3, 0], [21.6, 0.9, 2.6], [21.6, 0.9, -2.6]]) { const pipe = kit.add(g, new T.CylinderGeometry(r, r, wd * 2 + 30, 12).rotateZ(Math.PI / 2), steel); pipe.position.set(0, y, z); pipe.castShadow = true; }
    for (let x = -wd - 4; x <= wd + 4; x += 6.5) beads.push(new V3(x, 19.6, 0));
  } else {
    const R = wd + 19, curve = new T.CatmullRomCurve3([[-1, -40, 0], [-0.98, 0, 1], [-0.8, 24, -1], [-0.35, 37, 0], [0.1, 39, 1], [0.55, 33, 0], [0.9, 16, -1], [1.02, -40, 0]].map(([x, y, z]) => new V3(x * R, y, z * 3)));
    const ts = 44, geo = new T.TubeGeometry(curve, ts, 1, 12), p = geo.attributes.position, c = new V3();
    for (let i = 0; i < p.count; i++) { // swell the legs, thin the crown, and knock it about so it reads as weathered rock
      const ring = Math.floor(i / 13), t = ring / ts; curve.getPointAt(t, c);
      const k = (4.2 + 6 * (2 * t - 1) ** 2) * (0.72 + 0.56 * noise2(ring * 0.45 + 3, ((i % 13) % 12) * 0.9));
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    geo.computeVertexNormals(); // drawn as one instance, so that it shares the shader of the other rock
    kit.instances(w, geo, rockMat, [{ s, x: 0, y: 0, z: 0, rot: 0 }], (o) => { g.matrixWorld.decompose(o.position, o.quaternion, o.scale); }, { cast: true });
    for (let i = 9; i <= 35; i += 2) { curve.getPointAt(i / ts, c); const len = 4 + (i % 3) * 2.5; if (c.y - 7 - len > 15.5) beads.push(new V3(c.x, c.y - 7 - len, c.z)); }
  }
  kit.lights(w, beads.map((b) => b.applyMatrix4(g.matrixWorld)), look.glow, 3.4, 1.7);
}
