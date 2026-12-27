// Ceres Drift, the asteroid belt. Open space: black sky, a small sharp sun, the zodiacal band, Ceres close by with its
// salt spots, a comet. The lap is mostly free flight between hundreds of tumbling rocks; the deck exists only through
// the station at the start, across the back of one very large asteroid, and through the rings of a refinery.
//
// Nothing here may come within 45 m of the flight path (the designed hazards are the circuit's own), so every rock is
// sized by how far it is from the path.
import * as THREE from 'three';
import { smooth, noise2 } from '../../util.js';

// The sun stands in the south-east, 20 degrees up: behind you at the start (the station is fully lit), ahead and to the
// left across the great asteroid and on the second flight (long shadows, rim-lit rocks). Ceres hangs low in the
// north, ahead and to the right of the start, a little more than half lit. The comet is in the southern sky, its tail blown away from the sun.
const SUN = [0.72, 0.34, 0.6], CERES = [0.5, 0.12, -0.85], COMET = [0.3, 0.32, 0.9];

export const look = {
  top: '#000001', mid: '#010103', hor: '#020206', low: '#010103', sun: '#fff6ea', sunDir: SUN, sunK: 4.1, amb: 0.26, skyFill: '#42506e', groundFill: '#2c241d',
  stars: 1.7, band: 0.5, haze: 0, disc: 0, fog: 0, fogc: '#000000', envK: 0.75, expo: 1.15,
  track: '#1f2227', edge: '#ffb02e', glow: '#ffb02e', pad: '#5ad1ff', prop: '#7d8086', rock: '#8a8076', deckRough: 0.16, deckSpec: 0.3, deckGlint: 0.6, deckMirror: 0.55,
  ambient: { color: '#ffe6bd', size: 0.11, count: 420, drift: [0.4, 0.06, -0.3], twinkle: 1, glow: 1.5, box: 170 }, // dust motes: something to fly past
  ui: '#1b1d22', ink: '#f1ece0', accent: '#ffb02e', on: '#1e1400',
};

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), HALF = Math.PI / 2, TAU = Math.PI * 2;
const unit = (a) => new V3(...a).normalize();
const WHITE = '#c9c6bf', GREY = '#7e8187', DARK = '#2b2e33', STEEL = '#e9ecf0', GOLD = '#c9952f', BLUE = '#223f86', HAZARD = '#d9861c';
const AMBER = '#ffb02e', WARM = '#ffd9a0', RED = '#ff3b2f', HOT = '#ff5a1e', EMBER = '#b8381a', CYAN = '#8fdcff';
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (top, bottom, h, n = 12, open = false) => new THREE.CylinderGeometry(top, bottom, h, n, 1, open);
const ball = (r, n = 18, m = 12) => new THREE.SphereGeometry(r, n, m);
const hoop = (r, t, n = 40, m = 6) => new THREE.TorusGeometry(r, t, m, n);

// Collects the pieces of structures into a few merged meshes, one per material, so a whole station costs a few draw calls.
class Works {
  constructor(kit) { this.kit = kit; this.bins = new Map(); this.base = new THREE.Matrix4(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new V3(); this.one = new V3(1, 1, 1); this.c = new THREE.Color(); }
  // run fn with pieces placed in the frame given by a matrix (for instance the deck's own frame at some point of the lap)
  frame(matrix, fn) { const keep = this.base.clone(); this.base.multiply(matrix); fn(); this.base.copy(keep); }
  world(x, y, z) { return new V3(x, y, z).applyMatrix4(this.base); }
  // one piece: geometry g into a bin, coloured c (times k: lights go above 1), at p, turned r = [rx, ry, rz] or a quaternion
  put(bin, g, c, p, r, k = 1) {
    this.q.identity(); if (r) { if (r.isQuaternion) this.q.copy(r); else this.q.setFromEuler(this.e.set(r[0], r[1], r[2])); }
    this.m.compose(p ? this.v.set(p[0], p[1], p[2]) : this.v.set(0, 0, 0), this.q, this.one).premultiply(this.base);
    if (g.index) g = g.toNonIndexed(); g.applyMatrix4(this.m); this.kit.tint(g, this.c.set(c).multiplyScalar(k));
    if (!this.bins.has(bin)) this.bins.set(bin, []); this.bins.get(bin).push(g); return this;
  }
  // a bar from a to b ([x, y, z] each): beams, pipes, booms
  bar(bin, a, b, r, c, n = 6, k = 1) {
    const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    return this.put(bin, cyl(r, r, len, n), c, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(len)), k);
  }
  mesh(bin, mat, cast = true) { const list = this.bins.get(bin); if (!list) return null; const m = new THREE.Mesh(this.kit.mergeGeometries(list), mat); m.castShadow = cast; m.receiveShadow = cast; return m; }
  // every bin as a mesh, added to a parent
  addTo(parent, mats, cast = true) { for (const bin of [...this.bins.keys()]) { const m = this.mesh(bin, mats[bin], cast && bin !== 'lamp'); if (m) parent.add(m); } }
}

const GLINT = 'outgoingLight = min(outgoingLight, vec3(2.6));'; // the sun's glint on polished things: enough to sparkle, not to flood the bloom
function materials(w, kit) {
  return {
    hull: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.62, metalness: 0.3 }, { key: 'belt-hull' }), // painted plate, trusses
    steel: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.18, metalness: 1 }, { key: 'belt-steel', final: GLINT }), // polished skin: shows the sun and Ceres
    foil: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.3, metalness: 1 }, { key: 'belt-foil', final: GLINT, normal: 'normal = normalize(normal + (vec3(ns(vOp * 1.4), ns(vOp * 1.4 + 7.), ns(vOp * 1.4 + 13.)) - .5) * .8);' }), // crinkled gold foil
    // solar cells: blue glass with silver busbars
    panel: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.25, metalness: 0.5, side: THREE.DoubleSide }, { key: 'belt-panel', final: GLINT,
      color: '{ vec2 pc = abs(fract(vWp.xz * .22 + vWp.y * .22) - .5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5), smoothstep(.46, .49, max(pc.x, pc.y)) * .6); }' }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }), // lit windows, light strips, furnace mouths
  };
}

// ------------------------------------------------------------------------------------------------ the path
// The lap as a list of points, to measure how far anything is from where ships fly.
function pathOf(lp) {
  const n = Math.ceil(lp.N / 3), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const p = lp.P[Math.min(i * 3, lp.N - 1)]; a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; }
  const gapTo = (pts, x, y, z) => { let best = 1e12; for (let i = 0; i < pts.length; i += 3) { const d = (pts[i] - x) ** 2 + (pts[i + 1] - y) ** 2 + (pts[i + 2] - z) ** 2; if (d < best) best = d; } return Math.sqrt(best); };
  const decks = []; for (let i = 0; i < lp.N; i += 4) if (lp.surf[i]) decks.push(lp.P[i].x, lp.P[i].y, lp.P[i].z);
  return { gap: (x, y, z) => gapTo(a, x, y, z), deckGap: (x, y, z) => gapTo(decks, x, y, z), lanes: [], laneGap(x, y, z) { let best = 1e9; for (const l of this.lanes) best = Math.min(best, gapTo(l.pts, x, y, z)); return best; } };
}
// The haulers' lanes: two closed curves that follow the lap about 300 m out, one on each side, beyond the stations'
// solar wings. Made first, so that the rocks can be kept off them.
function buildLanes(lp, path) {
  for (const side of [1, -1]) {
    const pts = []; for (let u = 0; u < 1; u += 0.028) pts.push(lp.pos(u * lp.L, side * (305 + 28 * Math.sin(u * 19 + side)), 46 * Math.sin(u * 13 + 2 * side), new V3()));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'), n = 400, flat = new Float32Array(n * 3), q = new V3();
    for (let i = 0; i < n; i++) { curve.getPoint(i / n, q); flat[i * 3] = q.x; flat[i * 3 + 1] = q.y; flat[i * 3 + 2] = q.z; }
    path.lanes.push({ curve, pts: flat });
  }
}
// the deck's own frame at distance s as a matrix: x to the right, y up from the surface, z back along the track
function frameAt(lp, s, h = 0) {
  const P = new V3(), fr = { R: new V3(), T: new V3(), U: new V3() }; lp.pos(s, 0, h, P, fr);
  return new THREE.Matrix4().makeBasis(fr.R, fr.U, fr.T.clone().negate()).setPosition(P);
}

// ------------------------------------------------------------------------------------------------ sky
function buildSky(w, kit) {
  const sun = unit(SUN), ceres = unit(CERES), comet = unit(COMET);
  kit.sky(w, look);
  // the sun: a small disc far brighter than anything else, so the bloom gives it a tight glare and nothing more
  const disc = kit.add(w.far, new THREE.CircleGeometry(16, 24), new THREE.MeshBasicMaterial({ color: kit.hdr('#fff6ea', 5), fog: false, depthWrite: false }));
  disc.position.copy(sun).multiplyScalar(5200); disc.lookAt(0, 0, 0); disc.renderOrder = -8;
  // The zodiacal band: sunlight on the dust of the plane the belt lies in, brightest toward the sun, with the far
  // rocks of the belt as a dusting of faint points along it.
  const pole = UP.clone().addScaledVector(sun, -UP.dot(sun)).normalize();
  const band = kit.add(w.far, new THREE.SphereGeometry(6600, 32, 20), kit.glowMat(w, `vec3 d = normalize(vW - cameraPosition); float lat = dot(d, uPole), el = max(dot(d, uSun), 0.);
    float glow = exp(-lat * lat * 34.) * (.3 + .7 * el * el * el) + exp(-lat * lat * 7.) * pow(el, 9.) * 1.6;
    vec3 q = d * 300., i = floor(q); float h = hs(i), speck = step(.992 - .012 * exp(-lat * lat * 30.), h) * smoothstep(.32, 0., length(fract(q) - .5)) * (.25 + hs(i + 5.));
    gl_FragColor = vec4(vec3(1., .9, .76) * glow * .055 + vec3(.95, .86, .76) * speck * exp(-lat * lat * 9.) * .9, 1.);`,
    { uPole: { value: pole }, uSun: { value: sun } }, { pre: 'uniform vec3 uPole, uSun;', p: { side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false } }));
  band.renderOrder = -9; band.frustumCulled = false;

  // Ceres: dark cratered rock, half lit, with the bright salt deposits of its crater floors
  const lit = sun.clone().addScaledVector(ceres, -0.25).normalize(), toUs = ceres.clone().negate(), east = sun.clone().addScaledVector(ceres, -sun.dot(ceres)).normalize(), north = new V3().crossVectors(toUs, east);
  const spot = (e, n) => toUs.clone().multiplyScalar(0.78).addScaledVector(east, e).addScaledVector(north, n).normalize();
  const body = kit.add(w.far, new THREE.SphereGeometry(1500, 96, 64), kit.glowMat(w, `vec3 n = normalize(vN);
    float big = fb(n * 2.1 + 1.3), mid = fb(n * 6.3 + 4.), fine = ns(n * 31.);
    vec3 c = mix(uA, uB, smoothstep(.3, .72, big)) * (.78 + .44 * mid) * (.9 + .2 * fine);
    for (int k = 0; k < 3; k++) { // craters at three sizes: a dark bowl inside a pale rim
      float sc = k == 0 ? 5. : k == 1 ? 11. : 23.; vec3 p = n * sc + float(k) * 7.3, i = floor(p), f = fract(p);
      vec3 o = .3 + .4 * vec3(hs(i), hs(i + 3.1), hs(i + 6.7)); float r = .1 + .16 * hs(i + 9.2), d = length(f - o) / r;
      c *= 1. - step(.45, hs(i + 12.5)) * (.34 * smoothstep(1., .55, d) - .22 * smoothstep(.28, 0., abs(d - 1.))); }
    float salt = 0.; for (int k = 0; k < 3; k++) { float a = acos(clamp(dot(n, uSpot[k]), -1., 1.)); salt += smoothstep(k == 0 ? .052 : .03, 0., a) + .35 * smoothstep(k == 0 ? .16 : .09, 0., a) * mid; }
    salt += smoothstep(.83, .9, fb(n * 13. + 9.)) * .5;
    float day = smoothstep(-.06, .32, dot(n, uLit));
    c = c * day + vec3(1., .98, .94) * min(salt, 1.5) * 1.5 * smoothstep(.0, .25, dot(n, uLit));
    gl_FragColor = vec4(c + uA * .012, 1.);`,
    { uLit: { value: lit }, uA: { value: kit.C('#4a443d') }, uB: { value: kit.C('#a59a8a') }, uSpot: { value: [spot(0.42, 0.16), spot(0.2, -0.36), spot(0.56, -0.12)] } },
    { pre: 'uniform vec3 uLit, uA, uB, uSpot[3];', p: { depthWrite: false, fog: false } }));
  body.position.copy(ceres).multiplyScalar(5200); body.renderOrder = -8;

  // The comet: a bright head, a broad pale dust tail that curves, and a thin blue ion tail, both blown away from the sun
  const away = sun.clone().negate().addScaledVector(comet, sun.dot(comet)).normalize(), len = 3600, wide = 1700;
  const tail = kit.add(w.far, new THREE.PlaneGeometry(len, wide), kit.glowMat(w, `float u = vUv.x, v = (vUv.y - .5) * 2.;
    float flow = fb(vec3(u * 7. - uT * .12, v * 5., 2.)), strand = ns(vec3(u * 3. - uT * .05, v * 26., 5.));
    float dv = (v - .55 * u * u) / (.05 + .5 * u), dust = exp(-dv * dv) * pow(max(1. - u, 0.), 1.4) * (.5 + .7 * flow) * (.7 + .5 * strand);
    float iv = (v + .16 * u) / (.012 + .07 * u), ion = exp(-iv * iv) * pow(max(1. - u, 0.), 1.8) * (.6 + .8 * ns(vec3(u * 16. - uT * .5, 3., 1.)));
    float r = length(vec2(u * ${(len / wide).toFixed(3)}, v)), coma = exp(-r * 22.) * 2.6 + exp(-r * 110.) * 9.;
    gl_FragColor = vec4(vec3(1., .93, .8) * dust * .5 + vec3(.45, .7, 1.) * ion * .65 + vec3(.85, .95, 1.) * coma * smoothstep(0., .004, u + .003), 1.);`,
    {}, { p: { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide } }));
  const head = comet.clone().multiplyScalar(5000), across = new V3().crossVectors(away, comet).normalize();
  tail.matrixAutoUpdate = false; tail.matrix.makeBasis(away, across, comet.clone().negate()).setPosition(head.clone().addScaledVector(away, len / 2)); tail.renderOrder = -7; tail.frustumCulled = false;
}

// ------------------------------------------------------------------------------------------------ rocks
// An asteroid: a lump with craters knocked into it, stretched. Unit size; welded, so the light rolls smoothly over it.
// The craters are also painted into the vertex colours (dark floors, pale rims), which reads even on small stones.
function asteroid(kit, rand, detail, stretch = [1, 1, 1]) {
  const g = kit.lump(1, detail, 0.75, false, rand() * 40), p = g.attributes.position, col = new Float32Array(p.count * 3), v = new V3(), dents = [];
  for (let i = 0; i < 4 + detail * 4; i++) dents.push([new V3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), 0.02 + 0.3 * rand() * rand(), 0.5 + 0.5 * rand()]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const dir = v.clone().normalize(); let r = v.length(), tone = 0.82 + 0.3 * noise2(dir.x * 3 + dir.z, dir.y * 3 - dir.z);
    for (const [d, size, depth] of dents) { const q = (1 - dir.dot(d)) / size; if (q < 1.5) { r -= depth * Math.sqrt(size) * 0.42 * smooth(1, 0.2, q); tone *= q < 1 ? 0.62 + 0.38 * q : 1 + 0.25 * smooth(1.5, 1, q); } }
    p.setXYZ(i, dir.x * r * stretch[0], dir.y * r * stretch[1], dir.z * r * stretch[2]); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = tone;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
// Instanced rocks tumble in the vertex shader: each turns about its own axis at its own rate, taken from where it is.
const TUMBLE = {
  vpars: 'vec3 tuTurn(vec3 p, vec3 ax, float a) { return mix(dot(ax, p) * ax, p, cos(a)) + cross(ax, p) * sin(a); }',
  vert: `
#ifdef USE_INSTANCING
  { vec3 tuO = instanceMatrix[3].xyz; float tuH = fract(sin(dot(tuO, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 tuA = normalize(vec3(sin(tuH * 37.), cos(tuH * 91.), sin(tuH * 53. + 1.)) + vec3(.001, .002, .003)); float tuW = uT * (.03 + .2 * tuH) + tuH * 40.;
    transformed = tuTurn(transformed, tuA, tuW); objectNormal = tuTurn(objectNormal, tuA, tuW);
    vNormal = normalize(normalMatrix * (mat3(instanceMatrix) * objectNormal)); }
#endif`,
};
const ROCK = { // warm grey, mottled, paler where dust has gathered
  color: '{ float rk = fb(vOp * 2.3), rd = ns(vOp * 9.); diffuseColor.rgb *= (.66 + .62 * rk) * (.86 + .28 * rd); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.28, 1.12, .92), smoothstep(.5, .72, fb(vOp * .9 + 4.))); }',
};

function buildRocks(w, kit, path) {
  const rand = w.rand, mat = kit.std(w, look.rock, { roughness: 0.95, metalness: 0.05, vertexColors: true }, { key: 'belt-rock', ...TUMBLE, ...ROCK });
  // Round the flights: hundreds, each sized by the room it has (never nearer than 47 m to the flight line, whatever
  // way it turns). None near the decks: the stations and the great asteroid have the sky to themselves.
  const fit = (s, want) => { if (path.deckGap(s.x, s.y, s.z) < 300) return false; s.k = Math.min(want, (path.gap(s.x, s.y, s.z) - 47) / 1.25, (path.laneGap(s.x, s.y, s.z) - 16) / 1.25); return s.k > 0.9; };
  const near = kit.around(w, { every: 7, tries: 2, r: [58, 520], pow: 1.6, keep: (s) => s.b < 0.62 && fit(s, 1.2 + 58 * Math.pow(s.a, 5)) });
  const far = kit.around(w, { every: 30, tries: 1, r: [560, 2000], pow: 1, keep: (s) => fit(s, 10 + 150 * Math.pow(s.a, 3)) });
  const set = (o, s) => { o.scale.setScalar(s.k); o.rotation.set(s.a * 6, s.rot, s.b * 6); };
  const shapes = (detail) => [asteroid(kit, rand, detail, [1, 0.8, 0.9]), asteroid(kit, rand, detail, [1.35, 0.75, 0.85]), asteroid(kit, rand, detail, [0.9, 1, 1.2])];
  const small = shapes(1), mid = shapes(2), big = shapes(3);
  for (let i = 0; i < 3; i++) {
    const pick = (list, lo, hi) => list.filter((s, n) => n % 3 === i && s.k >= lo && s.k < hi);
    kit.instances(w, small[i], mat, pick(near, 0, 3), set, { range: 520, chunk: 600 });
    kit.instances(w, mid[i], mat, pick(near, 3, 12), set, { range: 1500, chunk: 900 });
    kit.instances(w, big[i], mat, [...pick(near, 12, 1e9), ...pick(far, 0, 1e9)], set, { chunk: 1e9 });
  }
  // A few great ones turn slowly on their own. Two of them flank the first flight, so the line threads between them.
  const heroM = kit.std(w, look.rock, { roughness: 0.95, metalness: 0.05, vertexColors: true }, { key: 'belt-hero', ...ROCK }), lp = w.loop, P = new V3();
  let n = 0;
  for (const [u, x, h, r, spin] of [[0.222, -116, 14, 54, 0.05], [0.226, 112, -22, 48, -0.04], [0.3, -150, -60, 70, 0.03], [0.56, 138, 40, 60, 0.045], [0.612, -128, -34, 50, -0.05], [0.66, 160, 30, 66, 0.03], [0.875, -122, 26, 46, 0.05], [0.9, 130, -30, 52, -0.04]]) {
    lp.pos(u * lp.L, x, h, P); const k = Math.min(r, (path.gap(P.x, P.y, P.z) - 47) / 1.3); if (k < 12) continue;
    const m = kit.add(w.scene, big[n++ % 3], heroM); m.position.copy(P); m.scale.setScalar(k); m.castShadow = m.receiveShadow = true;
    const axis = new V3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), q0 = new THREE.Quaternion().setFromAxisAngle(axis, rand() * 6), q = new THREE.Quaternion();
    w.tick.push((t) => { m.quaternion.copy(q0).multiply(q.setFromAxisAngle(axis, t * spin)); });
  }
  // the belt far off: specks that slide against the stars as you move
  const dots = []; for (let i = 0; i < 1500; i++) { const a = rand() * TAU, r = 1700 + 3600 * rand(); dots.push(new V3(600 + Math.cos(a) * r, (rand() - 0.5) * 900 * (0.3 + rand()), -40 + Math.sin(a) * r)); }
  kit.lights(w, dots, '#c9bba6', 1.5, 0.8);
  const beamM = kit.glowMat(w, 'float f = .7 + .3 * sin(uT * 37. + vW.x * .3) * sin(uT * 23.), core = smoothstep(.5, 0., abs(vUv.x - .5)); gl_FragColor = vec4(vec3(1., .55, .2) * (1.2 + 3. * core * core) * f, 1.);', {}, { p: { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false } });
  return { big, heroM, beamM }; // shared with the mines and the refinery: the fine shapes, the still-rock material, the cutting-beam material
}

// ------------------------------------------------------------------------------------------------ the great asteroid
// The deck crosses the back of one very large asteroid. It is built along the deck: a fat spindle whose spine hangs
// under the track, so that its upper surface passes 9 m below the deck all the way, and which is free to be as rough as
// it likes everywhere else.
function buildGreatRock(w, kit, works, lamps, rocks) {
  const lp = w.loop, f1 = lp.flights[0], f2 = lp.flights[1], s0 = f1.s + f1.len + 56, s1 = f2.s - 56, span = s1 - s0, rand = w.rand;
  const RV = 150, RH = 220, CLEAR = 9, D = new V3(), fr = { R: new V3(), T: new V3(), U: new V3() };
  const dents = Array.from({ length: 16 }, () => [rand(), rand() * TAU, 18 + 50 * rand(), 0.05 + 0.1 * rand()]);
  const o1 = rand() * 30, o2 = rand() * 30;
  // the surface at t along the spindle (0..1) and angle phi round it (the top is at 90 degrees)
  const at = (t, phi, out) => {
    lp.pos(s0 + t * span, 0, 0, D, fr); const fat = Math.pow(Math.max(1 - (2 * t - 1) ** 2, 0), 0.42), rv = RV * fat, rh = RH * fat, c = Math.cos(phi), sn = Math.sin(phi);
    const rough = sn > 0 ? smooth(23, 90, Math.abs(c) * rh) : 1; // smooth where the deck passes over
    let n = 0.3 * (noise2(c * 1.3 + t * 5 + o1, sn * 1.3 + o2) - 0.5) * 2 + 0.11 * (noise2(c * 3.7 - t * 13 + o2, sn * 3.7 + t * 9 + o1) - 0.5) * 2 + 0.04 * (noise2(c * 11 + t * 40, sn * 11 - t * 31) - 0.5) * 2;
    for (const [tc, pc, size, depth] of dents) { let da = Math.abs(phi - pc); if (da > Math.PI) da = TAU - da; n -= depth * smooth(size, 0, Math.hypot((t - tc) * span, da * (rv + rh) * 0.5)); }
    const k = 1 + n * rough;
    return out.copy(D).addScaledVector(fr.U, -(CLEAR + rv)).addScaledVector(fr.R, c * rh * k).addScaledVector(fr.U, sn * rv * k);
  };
  const nt = 150, np = 96, pos = [], uv = [], idx = [], p = new V3();
  for (let i = 0; i <= nt; i++) for (let j = 0; j < np; j++) { at(i / nt, (j / np) * TAU, p); pos.push(p.x, p.y, p.z); uv.push(i / nt, j / np); }
  for (let i = 0; i < nt; i++) for (let j = 0; j < np; j++) { const a = i * np + j, b = i * np + ((j + 1) % np), c = a + np, d = b + np; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const rock = kit.add(w.scene, g, kit.std(w, look.rock, { roughness: 0.95, metalness: 0.05 }, { key: 'belt-great', uniforms: { uSpan: { value: span }, uRH: { value: RH } }, fpars: 'uniform float uSpan, uRH;',
    // amber lamplight on the ground beside the deck: a wash from the deck's own lights, and a pool under each work lamp
    // (the lamps stand every 46 m, 27 m out on either side). vU is (way along, way round) of the spindle.
    emissive: `{ float gt = vU.x, gfat = pow(max(1. - (2. * gt - 1.) * (2. * gt - 1.), 0.), .42), glat = cos(vU.y * 6.28318) * uRH * gfat, gtop = step(0., sin(vU.y * 6.28318));
      float galong = (fract((gt * uSpan - 53.) / 46.) - .5) * 46., gpool = exp(-(pow(abs(glat) - 27., 2.) + galong * galong) / 420.);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .26) * gtop * (1.5 * gpool + .3 * exp(-glat * glat / 2600.)); }`,
    // mottled regolith with small soft craters, paler where dust has gathered
    color: `{ float gb = fb(vOp * .011), gm = fb(vOp * .05 + 3.), gf = ns(vOp * .6); vec3 gc = diffuseColor.rgb * (.62 + .7 * gb) * (.86 + .28 * gm) * (.94 + .12 * gf);
      vec3 gp = vOp * .028, gi = floor(gp); vec3 go = .3 + .4 * vec3(hs(gi), hs(gi + 3.1), hs(gi + 6.7)); float gr = .12 + .16 * hs(gi + 9.2), gd = length(fract(gp) - go) / gr;
      gc *= 1. - step(.4, hs(gi + 12.5)) * (.2 * smoothstep(1., .4, gd) - .14 * smoothstep(.3, 0., abs(gd - 1.)));
      diffuseColor.rgb = mix(gc, gc * vec3(1.26, 1.14, .98), smoothstep(.55, .8, gm)); }`,
    // hummocks and pits too small for the mesh, as a slope given to the light
    normal: `{ vec3 bp = vOp * .05, bx = vec3(.3, 0., 0.); float b0 = ns(bp) + .4 * ns(bp * 3.1 + 5.);
      vec3 bg = vec3(ns(bp + bx) + .4 * ns((bp + bx) * 3.1 + 5.), ns(bp + bx.yxy) + .4 * ns((bp + bx.yxy) * 3.1 + 5.), ns(bp + bx.yyx) + .4 * ns((bp + bx.yyx) * 3.1 + 5.)) - b0;
      normal = normalize(normal - mat3(viewMatrix) * bg * 1.2); }` }));
  rock.receiveShadow = true;

  // the point of the surface under the deck's frame at distance s, x metres to the side (null beyond the rock's edge)
  const under = (s, x, out) => { const t = (s - s0) / span, rh = RH * Math.pow(Math.max(1 - (2 * t - 1) ** 2, 0), 0.42); return t > 0.01 && t < 0.99 && Math.abs(x) < rh * 0.9 ? at(t, Math.acos(x / rh), out) : null; };
  // what stands on it beside the deck: legs under the deck, work lights on posts, mining camps
  const P = new V3(), Q = new V3();
  for (let s = s0 + 30; s < s1 - 20; s += 46) {
    const m = frameAt(lp, s), inv = m.clone().invert();
    works.frame(m, () => { for (const sd of [-1, 1]) if (under(s, sd * 26, P)) { const foot = P.clone().applyMatrix4(inv); works.bar('hull', [sd * 9, -3.4, 0], [foot.x, foot.y - 0.6, foot.z], 0.7, GREY, 6); } });
    for (const sd of [-1, 1]) {
      const x = sd * (lp.w[lp.idx(s)] + 9); if (!under(s + 23, x, P)) continue;
      lp.pos(s + 23, x, 7, Q); works.bar('hull', [P.x, P.y, P.z], [Q.x, Q.y, Q.z], 0.22, GREY, 5); lamps.amber.push(Q.clone());
    }
  }
  // boulders lying on it near the deck: something to see rush by
  const lying = [];
  for (let i = 0; i < 260; i++) { const s = s0 + 16 + rand() * (span - 32), x = (rand() < 0.5 ? -1 : 1) * (24 + 150 * rand() * rand()); if (under(s, x, P)) lying.push({ x: P.x, y: P.y, z: P.z, s: 0, rot: rand() * 6, a: rand(), b: rand(), k: 0.8 + 6 * Math.pow(rand(), 3) }); }
  kit.instances(w, rocks.big[0], rocks.heroM, lying, (o, q) => { o.scale.setScalar(q.k); o.rotation.set(q.a * 6, q.rot, q.b * 6); }, { cast: true, chunk: 1e9 });
  // camps: a drum and tanks on the surface beside the deck, a derrick with a beacon, a lit pad
  for (const [u, x] of [[0.25, -74], [0.52, 80], [0.74, -70]]) {
    const s = s0 + u * span, base = under(s, x, new V3()); if (!base) continue;
    const up = base.clone().sub(lp.pos(s, 0, -(CLEAR + RV * 0.8), Q, fr)).normalize(), right = new V3().crossVectors(up, fr.T).normalize();
    works.frame(new THREE.Matrix4().makeBasis(right, up, new V3().crossVectors(right, up)).setPosition(base), () => {
      works.put('steel', cyl(5, 5, 22, 18), STEEL, [0, 5.5, 0], [0, 0, HALF]).put('hull', box(9, 5, 7), WHITE, [16, 2.5, 6]).put('lamp', box(9.1, 1.1, 5), WARM, [16, 3, 6], null, 1.7).put('foil', ball(4.5, 14, 10), GOLD, [-16, 4.5, -4]).put('hull', cyl(13, 14, 1, 24), DARK, [4, 0.3, -26]);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; works.bar('hull', [Math.cos(a) * 5 - 20, 0, Math.sin(a) * 5 + 14], [-20, 30, 14], 0.35, HAZARD, 5); }
      lamps.red.push(works.world(-20, 31, 14)); for (let i = 0; i < 8; i++) lamps.cyan.push(works.world(4 + Math.cos(i * 0.785) * 13.4, 1, -26 + Math.sin(i * 0.785) * 13.4)); lamps.amber.push(works.world(16, 7, 6), works.world(0, 12, 0));
    });
  }
  return { at, s0, span };
}

// ------------------------------------------------------------------------------------------------ the station
// The start is a dry dock: hoops round the deck every 85 m joined by four long beams, with habitats, tanks and solar
// wings hung on the outside, and a habitat wheel turning round the track behind the grid.
function buildStation(w, kit, works, mats, lamps) {
  const lp = w.loop, R = 50, hoops = [];
  for (let k = -5; k <= 7; k++) hoops.push(42.5 + k * 85);
  const corner = (m, a, r = R) => new V3(Math.cos(a) * r, 6 + Math.sin(a) * r, 0).applyMatrix4(m), angles = [0.6, Math.PI - 0.6, Math.PI + 0.75, -0.75];
  let last = null;
  hoops.forEach((s, n) => {
    const m = frameAt(lp, s);
    works.frame(m, () => {
      works.put('hull', hoop(R, 1.5, 48), DARK, [0, 6, 0]).put('lamp', hoop(R - 1.55, 0.22, 48, 4), AMBER, [0, 6, 0], null, 1.5);
      works.bar('hull', [0, -3.6, 0], [0, 6 - R, 0], 1.1, GREY, 6).bar('hull', [-9, -3.4, 0], [-30, 6 - R * 0.8, 0], 0.6, GREY, 5).bar('hull', [9, -3.4, 0], [30, 6 - R * 0.8, 0], 0.6, GREY, 5); // the deck hangs in the hoop
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52; lamps.amber.push(works.world(Math.cos(a) * (R - 2.2), 6 + Math.sin(a) * (R - 2.2), 0)); }
      if (n % 3 === 0) lamps.red.push(works.world(0, 6 + R + 2.4, 0), works.world(0, 6 - R - 2.4, 0));
    });
    if (last) angles.forEach((a) => { const p = corner(last, a), q = corner(m, a); works.bar('hull', [p.x, p.y, p.z], [q.x, q.y, q.z], 1, GREY, 5); });
    // between hoops: habitats along the upper beams, tanks under the lower ones
    if (last && n % 2 === 1 && n !== 3) for (const a of angles.slice(0, 2)) { // (the wheel turns between hoops 2 and 3)
      const p = corner(last, a, R + 9), q = corner(m, a, R + 9), mid = p.clone().lerp(q, 0.5), dir = q.clone().sub(p).normalize(), turn = new THREE.Quaternion().setFromUnitVectors(UP, dir);
      const inward = corner(last, 0, 0).lerp(corner(m, 0, 0), 0.5).sub(mid).normalize();
      works.put('steel', new THREE.CapsuleGeometry(7, 46, 8, 20), STEEL, [mid.x, mid.y, mid.z], turn);
      for (let i = -4; i <= 4; i++) { const c = mid.clone().addScaledVector(dir, i * 5).addScaledVector(inward, 6.5); works.put('lamp', box(1.6, 2.4, 1.6), WARM, [c.x, c.y, c.z], turn, 1.25); } // windows looking down on the track
    }
    if (last && n % 2 === 0) for (const a of angles.slice(2)) { const p = corner(last, a, R + 10).lerp(corner(m, a, R + 10), 0.5); works.put(n % 4 ? 'hull' : 'foil', ball(8.5, 18, 12), n % 4 ? WHITE : GOLD, [p.x, p.y, p.z]); }
    last = m;
  });
  // solar wings: a boom either side with two blue blades, turned to face the sun
  const sun = unit(SUN);
  for (const s of [-212.5, 127.5, 467.5]) {
    const m = frameAt(lp, s);
    for (const sd of [-1, 1]) {
      const a = corner(m, sd > 0 ? 0 : Math.PI, R + 1), b = corner(m, sd > 0 ? 0 : Math.PI, R + 200), dir = b.clone().sub(a).normalize(), face = sun.clone().addScaledVector(dir, -sun.dot(dir)).normalize();
      works.bar('hull', [a.x, a.y, a.z], [b.x, b.y, b.z], 0.9, GREY, 6); lamps.red.push(b.clone());
      const blade = new THREE.Matrix4().makeBasis(dir, new V3().crossVectors(face, dir), face);
      for (const [d0, off] of [[34, 19], [34, -19], [118, 19], [118, -19]]) { const c = a.clone().addScaledVector(dir, d0 + 38).addScaledVector(new V3().crossVectors(face, dir), off); works.frame(blade.clone().setPosition(c), () => works.put('panel', box(76, 32, 0.4), BLUE).put('hull', box(77, 1, 0.9), GREY, [0, 16.4 * Math.sign(off), 0])); }
    }
  }
  // the habitat wheel, behind the grid: it turns, so it is its own group
  const wheel = new THREE.Group(), ww = new Works(kit); wheel.applyMatrix4(frameAt(lp, -170, 6)); w.scene.add(wheel);
  ww.put('hull', hoop(96, 8, 72, 10), WHITE).put('hull', hoop(56, 2.4, 56, 6), GREY).put('lamp', hoop(96, 8.12, 72, 3).scale(1, 1, 0.22), WARM, null, null, 1.5);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ww.bar('hull', [Math.cos(a) * 58, Math.sin(a) * 58, 0], [Math.cos(a) * 89, Math.sin(a) * 89, 0], 2.2, GREY, 6).put('foil', box(12, 9, 14), GOLD, [Math.cos(a + 0.52) * 104, Math.sin(a + 0.52) * 104, 0], [0, 0, a + 0.52]); }
  ww.addTo(wheel, mats); w.tick.push((t) => { wheel.rotation.z = t * 0.07; });
  // the control gallery: a long lit cabin slung under the top of the dock, over the grid
  works.frame(frameAt(lp, 0), () => {
    works.put('hull', box(30, 6, 64), WHITE, [0, 51, 0]).put('lamp', box(30.3, 1.3, 60), WARM, [0, 50.4, 0], null, 1.2).put('lamp', box(20, 0.3, 54), WARM, [0, 47.9, 0], null, 1.05).put('hull', box(31, 0.8, 66), GREY, [0, 54.4, 0]);
    for (const dz of [-30, 30]) works.bar('hull', [-10, 54, dz], [-14, 56, dz], 0.5, GREY, 5).bar('hull', [10, 54, dz], [14, 56, dz], 0.5, GREY, 5);
  });
  // the engineering keel: a truss hanging far below the dock with gold tanks and two dull-red radiators
  works.frame(frameAt(lp, 340), () => {
    for (const [dx, dz] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) works.bar('hull', [dx, 6 - R, dz], [dx, -190, dz], 0.7, GREY, 5);
    for (let y = -60; y > -190; y -= 22) for (const [a, b] of [[[-5, -5], [5, 5]], [[5, -5], [-5, 5]]]) works.bar('hull', [a[0], y, a[1]], [b[0], y - 22, b[1]], 0.4, GREY, 4);
    for (const [y, sd] of [[-78, 1], [-118, -1], [-158, 1]]) works.put('foil', ball(15, 20, 14), GOLD, [sd * 20, y, 0]);
    for (const sd of [-1, 1]) works.put('hull', box(0.8, 64, 44), DARK, [0, -126, sd * 30]).put('lamp', box(0.9, 60, 40), EMBER, [0, -126, sd * 30], null, 0.5);
    lamps.red.push(works.world(0, -193, 0)); for (const y of [-70, -110, -150]) lamps.amber.push(works.world(6, y, 6), works.world(-6, y, -6));
  });
  works.frame(frameAt(lp, 212.5), () => { // a mast above with dishes
    works.bar('hull', [0, 6 + R, 0], [0, 6 + R + 110, 0], 0.9, GREY, 6);
    for (const [y, r] of [[90, 12], [128, 8]]) works.put('hull', new THREE.SphereGeometry(r, 24, 8, 0, TAU, 0, 0.9), WHITE, [r * 0.6, 6 + R + y - 50 + r, 0], [Math.PI + 0.9, 0.4, 0]);
    lamps.red.push(works.world(0, 6 + R + 112, 0), works.world(0, 6 + R + 60, 0));
  });
  // a big dish on a boom over the start
  works.frame(frameAt(lp, 42.5), () => {
    works.bar('hull', [0, 6 + R, 0], [0, 6 + R + 34, 0], 1, GREY, 6).put('hull', new THREE.SphereGeometry(18, 28, 8, 0, TAU, 0, 0.9), WHITE, [0, 6 + R + 52, 0], [Math.PI + 0.5, 0, 0.3]).put('hull', cyl(0.5, 0.5, 16, 5), GREY, [-2, 6 + R + 40, 4], [0.5, 0, 0.3]);
    lamps.red.push(works.world(0, 6 + R + 35, 0));
  });
}

// ------------------------------------------------------------------------------------------------ the refinery
// The deck corkscrews through the refinery: light hoops joined by pipes that wind round with the roll, and in the
// middle the smelter ring, a heavy torus with furnace drums on its rim glowing orange.
function buildRefinery(w, kit, works, lamps, path, rocks) {
  const lp = w.loop, roll = lp.def.rolls[0], sa = roll.a * lp.L, sb = roll.b * lp.L, mid = (sa + sb) / 2, R = 52;
  const ringAt = (m, a, r) => new V3(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(m);
  let last = null, n = 0;
  for (let s = sa - 130; s <= sb + 150; s += 62) {
    const m = frameAt(lp, s), heavy = Math.abs(s - mid) < 31;
    works.frame(m, () => {
      works.put('hull', hoop(R, heavy ? 2.4 : 1.3, 48), DARK).put('lamp', hoop(R - (heavy ? 2.5 : 1.4), 0.22, 48, 4), AMBER, null, null, 1.5);
      for (let i = 0; i < 4; i++) lamps.amber.push(works.world(Math.cos(i * HALF + 0.8) * (R - 2.4), Math.sin(i * HALF + 0.8) * (R - 2.4), 0));
    });
    if (last) for (let i = 0; i < 3; i++) {
      const p = ringAt(last, (i / 3) * TAU + 0.5, R + 1.5), q = ringAt(m, (i / 3) * TAU + 0.5, R + 1.5); works.bar('steel', [p.x, p.y, p.z], [q.x, q.y, q.z], 1.3, STEEL, 8);
      if ((n + i) % 3 === 0 && !heavy) { // an ore silo slung outside the pipe, striped, with a lit hatch
        const a = ringAt(last, (i / 3) * TAU + 0.5, R + 15), b = ringAt(m, (i / 3) * TAU + 0.5, R + 15), c = a.clone().lerp(b, 0.5), turn = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
        works.put('hull', cyl(11, 11, 44, 18), DARK, [c.x, c.y, c.z], turn).put('hull', cyl(11.2, 11.2, 5, 18, true), HAZARD, [c.x, c.y, c.z], turn).put('lamp', cyl(4.5, 4.5, 44.5, 12), AMBER, [c.x, c.y, c.z], turn, 1.3);
      }
    }
    last = m; n++;
  }
  // the smelter ring
  works.frame(frameAt(lp, mid), () => {
    works.put('hull', hoop(86, 13, 72, 12), GREY).put('lamp', hoop(86, 13.15, 72, 3).scale(1, 1, 0.16), AMBER, null, null, 1.4).put('hull', hoop(70.5, 1.2, 64, 5), HAZARD);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; works.bar('hull', [Math.cos(a) * 54, Math.sin(a) * 54, 0], [Math.cos(a) * 74, Math.sin(a) * 74, 0], 1.8, DARK, 6); }
    for (let i = 0; i < 8; i++) { // furnace drums round the rim, mouths glowing
      const a = (i / 8) * TAU, c = Math.cos(a), sn = Math.sin(a);
      works.put('hull', cyl(9, 9, 30, 16), DARK, [c * 106, sn * 106, 0], [HALF, 0, 0]).put('lamp', cyl(7.4, 7.4, 30.4, 16), HOT, [c * 106, sn * 106, 0], [HALF, 0, 0], 2.3).put('hull', cyl(9.3, 9.3, 4, 16, true), HAZARD, [c * 106, sn * 106, 9], [HALF, 0, 0]);
      works.bar('steel', [c * 99, sn * 99, -6], [c * 118, sn * 118, -6], 1.1, STEEL, 6).put('foil', ball(6, 14, 10), GOLD, [Math.cos(a + 0.39) * 104, Math.sin(a + 0.39) * 104, -4]);
      lamps.hot.push(works.world(c * 106, sn * 106, 15.6), works.world(c * 106, sn * 106, -15.6)); if (i % 2 === 0) lamps.red.push(works.world(c * 120, sn * 120, 0));
      // a radiator plate standing out from the rim between the drums, glowing dull red
      const b = a + 0.39; works.put('hull', box(46, 1, 20), DARK, [Math.cos(b) * 138, Math.sin(b) * 138, 0], [0, 0, b]).put('lamp', box(42, 1.2, 17), EMBER, [Math.cos(b) * 138, Math.sin(b) * 138, 0], [0, 0, b], 0.5);
    }
  });
  // two beams from the smelter ring slice rocks hauled in beside it
  const m = frameAt(lp, mid);
  for (const [a, r, dz] of [[0.6, 250, -60], [3.5, 270, 70]]) {
    const from = new V3(Math.cos(a) * 100, Math.sin(a) * 100, 0).applyMatrix4(m), to = new V3(Math.cos(a) * r, Math.sin(a) * r, dz).applyMatrix4(m);
    if (path.gap(to.x, to.y, to.z) > 80) cutter(w, kit, rocks, from, to, 20);
  }
}

// ------------------------------------------------------------------------------------------------ mines, beams, haulers
// A cutting beam from one point to a small rock it is slicing up: the beam flickers, the cut glares, the rock turns
function cutter(w, kit, rocks, from, to, size) {
  const prey = kit.add(w.scene, rocks.big[1], rocks.heroM); prey.position.copy(to); prey.scale.setScalar(size);
  const d = to.clone().sub(from), len = d.length() - size * 0.75, dir = d.clone().normalize(), beam = kit.add(w.scene, new THREE.CylinderGeometry(size * 0.045, size * 0.045, len, 6, 1, true), rocks.beamM);
  beam.position.copy(from).addScaledVector(dir, len / 2); beam.quaternion.setFromUnitVectors(UP, dir);
  const bite = kit.glow('#ffb060', size * 1.8, 3); bite.position.copy(from).addScaledVector(dir, len); w.scene.add(bite);
  w.tick.push((t) => { bite.scale.setScalar(size * 1.8 * (0.75 + 0.25 * Math.sin(t * 37) * Math.sin(t * 23))); prey.rotation.y = t * 0.08; });
}

// Mining outposts: a rig anchored on a middling asteroid, cutting a smaller rock nearby with a beam
function buildMines(w, kit, works, lamps, path, rocks) {
  const lp = w.loop, rand = w.rand, P = new V3(), Q = new V3();
  let n = 0;
  for (const [u, x, h, r] of [[0.19, 170, 46, 62], [0.262, -190, -10, 70], [0.535, -180, 30, 64], [0.63, 190, -40, 58], [0.86, 175, 50, 44]]) {
    lp.pos(u * lp.L, x, h, P); const k = Math.min(r, (path.gap(P.x, P.y, P.z) - 50) / 1.3); if (k < 20) continue;
    const m = kit.add(w.scene, rocks.big[n++ % 3], rocks.heroM); m.position.copy(P); m.scale.setScalar(k); m.rotation.set(rand() * 6, rand() * 6, rand() * 6); m.castShadow = m.receiveShadow = true;
    // the rig stands on the side toward the flight path, on the rock's real surface
    lp.pos(u * lp.L, 0, 0, Q); const out = Q.clone().sub(P).normalize(), side = new V3().crossVectors(out, UP).normalize(), fwd = new V3().crossVectors(side, out);
    const local = out.clone().applyQuaternion(m.quaternion.clone().invert()), pos = m.geometry.attributes.position, v = new V3(); let reach = 0.5;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const along = v.dot(local); if (along > reach && v.length() - along < 0.03) reach = along; }
    const base = P.clone().addScaledVector(out, k * (reach - 0.06));
    works.frame(new THREE.Matrix4().makeBasis(side, out, fwd).setPosition(base), () => {
      works.put('hull', cyl(k * 0.3, k * 0.34, k * 0.2, 10), DARK, [0, k * 0.05, 0]).put('steel', cyl(k * 0.09, k * 0.09, k * 0.42, 14), STEEL, [k * 0.12, k * 0.2, 0], [0, 0, HALF]).put('hull', box(k * 0.22, k * 0.1, k * 0.22), WHITE, [-k * 0.1, k * 0.2, 0]).put('lamp', box(k * 0.225, k * 0.035, k * 0.225), WARM, [-k * 0.1, k * 0.2, 0], null, 1.7);
      for (let i = 0; i < 4; i++) { const a = i * HALF + 0.78; works.bar('hull', [Math.cos(a) * k * 0.14, k * 0.15, Math.sin(a) * k * 0.14 + k * 0.16], [0, k * 0.62, k * 0.16], k * 0.012, HAZARD, 4); }
      lamps.red.push(works.world(0, k * 0.64, k * 0.16)); for (let i = 0; i < 5; i++) lamps.amber.push(works.world(Math.cos(i * 1.26) * k * 0.3, k * 0.17, Math.sin(i * 1.26) * k * 0.3));
    });
    const from = base.clone().addScaledVector(out, k * 0.2).addScaledVector(fwd, -k * 0.2), to = P.clone().addScaledVector(side, k * 2.4 * (x > 0 ? 1 : -1)).addScaledVector(fwd, k * 1.1).addScaledVector(out, k * 0.5);
    if (path.gap(to.x, to.y, to.z) > 50 + k * 0.4) cutter(w, kit, rocks, from, to, k * 0.26);
  }
}

// Ore haulers: tugs with a string of pods, going round the two lanes
function buildHaulers(w, kit, mats, path) {
  const hw = new Works(kit);
  hw.put('hull', box(5, 4.4, 7), WHITE, [0, 0, 13]).put('lamp', box(4.4, 1.1, 0.2), WARM, [0, 1, 16.6], null, 1.8).put('hull', box(1.4, 1.4, 22), DARK, [0, 0, 0]).put('hull', box(5.6, 5, 4.4), DARK, [0, 0, -13]).put('lamp', cyl(1.9, 1.9, 0.3, 14), CYAN, [0, 0, -15.3], [HALF, 0, 0], 3.2);
  for (const dz of [-6.4, 0, 6.4]) hw.put('foil', cyl(3.3, 3.3, 5.6, 8), GOLD, [0, 0, dz], [HALF, 0, 0.39]);
  hw.put('lamp', box(0.5, 0.5, 0.5), RED, [-3, 0, 13], null, 3).put('lamp', box(0.5, 0.5, 0.5), '#3bff7a', [3, 0, 13], null, 3);
  const lanes = path.lanes.map((l) => l.curve), n = 10, parts = ['hull', 'foil', 'lamp'].map((bin) => { const im = new THREE.InstancedMesh(hw.mesh(bin, mats[bin]).geometry, mats[bin], n); im.frustumCulled = false; w.scene.add(im); return im; });
  const o = new THREE.Object3D(), ahead = new V3();
  w.tick.push((t) => {
    for (let i = 0; i < n; i++) {
      const lane = lanes[i % 2], sense = i % 2 ? -1 : 1, u = ((sense * t * 0.0052 + i / n) % 1 + 1) % 1; // about 28 m/s; the two lanes run in opposite senses
      lane.getPointAt(u, o.position); lane.getTangentAt(u, ahead).multiplyScalar(sense); o.lookAt(ahead.add(o.position)); o.updateMatrix();
      for (const im of parts) im.setMatrixAt(i, o.matrix);
    }
    for (const im of parts) im.instanceMatrix.needsUpdate = true;
  });
}

export function build(w, kit) {
  buildSky(w, kit);
  const path = pathOf(w.loop), mats = materials(w, kit), works = new Works(kit), lamps = { amber: [], red: [], cyan: [], hot: [] };
  buildLanes(w.loop, path);
  const rocks = buildRocks(w, kit, path);
  buildGreatRock(w, kit, works, lamps, rocks);
  buildStation(w, kit, works, mats, lamps);
  buildRefinery(w, kit, works, lamps, path, rocks);
  buildMines(w, kit, works, lamps, path, rocks);
  buildHaulers(w, kit, mats, path);
  works.addTo(w.scene, mats);
  kit.lights(w, lamps.amber, AMBER, 3, 2.6); kit.lights(w, lamps.red, RED, 3.4, 3.2, 1); kit.lights(w, lamps.cyan, CYAN, 2.2, 2.4); kit.lights(w, lamps.hot, HOT, 5, 2.4);
}

// (The sun is low here and the deck is glossy: its glint is held to a sheen by look.deckGlint, in the deck shader.)

// a signal gantry: two posts and a cross-beam hung with amber lights
export function arch(w, g, wd, kit) {
  const X = wd + 8, H = 20, parts = [box(1.6, H + 4, 2.4).translate(-X, H / 2 - 2, 0), box(1.6, H + 4, 2.4).translate(X, H / 2 - 2, 0), box(X * 2 + 1.6, 2.2, 2.4).translate(0, H, 0), box(X * 2 - 6, 0.8, 0.8).translate(0, H - 3.4, 0)];
  for (let i = -2; i <= 2; i++) parts.push(box(0.5, 3.4, 0.5).translate((i * X) / 2.6, H - 1.7, 0));
  kit.add(g, kit.merged(parts), kit.std(w, DARK, { roughness: 0.55, metalness: 0.5 })).castShadow = true;
  kit.add(g, box(X * 2 - 6.4, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: kit.hdr(w.look.glow, 2.6) })).position.set(0, H - 4.1, 0);
  g.updateMatrixWorld(true); const pts = []; for (let i = -2; i <= 2; i++) pts.push(new V3((i * X) / 2.6, H - 4.8, 0).applyMatrix4(g.matrixWorld));
  kit.lights(w, pts, AMBER, 3, 2.8);
}
