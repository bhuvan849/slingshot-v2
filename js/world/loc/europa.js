// Europa, Cryo Rift: a mirror of ice under Jupiter. The plain is one great reflecting sheet (it mirrors the planet,
// the aurora, the loop and the ships); the land only breaks through it as tabular bergs, a glacier shelf the deck
// climbs onto, far ranges, and the rift under the jump, where the light of the ocean below comes up.
import * as THREE from 'three';
import { fbm2, noise2, smooth, lerp, rng } from '../../util.js';

const V3 = THREE.Vector3;
const ICE_Y = 10; // height of the ice plain. The lowest banked deck edge of the lap is at 12.6, so the sheet sits just under it.
const TAU = Math.PI * 2;

export const look = {
  top: '#020a18', mid: '#0a3a54', hor: '#9fd6e4', low: '#4f9db0',
  sun: '#eaf4ff', sunDir: [-0.74, 0.4, -0.58], sunK: 3.3, amb: 0.6, skyFill: '#6fa8cc', groundFill: '#8fc8d6',
  stars: 0.9, haze: 0.15, disc: 0.2, // the aurora is drawn as curtains of its own (below), not by the sky shader
  fog: 0.0003, fogc: '#9bd0de', fogY: 14, fogH: 0.012, envK: 0.9, expo: 1,
  track: '#0d2733', edge: '#ff7a3a', glow: '#ff8a48', pad: '#fff27a', prop: '#c8dfe6', rock: '#bfe6e6', wash: '#86bcd0', // (the spray is drawn unlit: pure white would glare against this dark sky)
  deckMirror: 0.6, deckRough: 0.56, // (satin, so that the low sun does not flare across the deck when you drive into it; the mirror image stays sharp)
  ambient: { color: '#dff6ff', size: 0.15, count: 380, drift: [1.4, -0.3, 0.5], twinkle: 1, glow: 1.7, box: 140 }, // diamond dust
  ui: '#0b3a45', ink: '#eafaf7', accent: '#ff8142', on: '#220b00',
};
const ICE = { deep: '#0f5878', mid: '#62b4d2', tip: '#eaf8ff', crack: '#27e8d8', algae: '#3dffa8' };

// ------------------------------------------------------------------------------------------------ shapes
// Skins a stack of rings with flat facets. rings: arrays of Vector3, all the same length, wound from +x toward +z.
// col(t, colour) paints ring t (0 = first ring, 1 = last); R, if given, shades every facet a little differently.
function skin(rings, col, R) {
  const pos = [], rgb = [], c = new THREE.Color(), n = rings.length, m = rings[0].length;
  for (let j = 0; j < n - 1; j++) for (let k = 0; k < m; k++) {
    const f = R ? 0.84 + R() * 0.32 : 1;
    for (const [dj, dk] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) {
      const p = rings[j + dj][(k + dk) % m]; pos.push(p.x, p.y, p.z);
      col((j + dj) / (n - 1), c); rgb.push(c.r * f, c.g * f, c.b * f);
    }
  }
  return soup(pos, rgb);
}
// a geometry from loose triangles, every facet with its own normal
function soup(pos, rgb) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (rgb) g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
const C_DEEP = new THREE.Color(ICE.deep), C_MID = new THREE.Color(ICE.mid), C_TIP = new THREE.Color(ICE.tip);
// ice is dense and blue at the foot and white where it thins toward the tip
const iceTint = (t, c) => (t < 0.5 ? c.copy(C_DEEP).lerp(C_MID, t / 0.5) : c.copy(C_MID).lerp(C_TIP, (t - 0.5) / 0.5));

// A crystal shard standing on y = 0: h tall, r wide; nearly straight-sided, then cut to a chisel point.
// lean bends it sideways (a fraction of its height). rings3 (1 to 3) is how many sections it is built from.
function shard(h, r, sides, lean, R, rings3 = 3) {
  const ts = [[0, 1], [0, 0.62, 1], [0, 0.34, 0.76, 1]][rings3 - 1], ws = [[1, 0.05], [1, 0.7, 0.05], [1, 0.88, 0.62, 0.04]][rings3 - 1], rings = [], turn = R() * TAU;
  const tipX = (R() - 0.5) * r * 0.9, tipZ = (R() - 0.5) * r * 0.9; // the point is never dead centre
  ts.forEach((t, j) => {
    const rad = r * ws[j] * (0.88 + R() * 0.24), last = j === ts.length - 1, ring = [];
    const cx = lean * h * t * t + (last ? tipX : j ? (R() - 0.5) * r * 0.35 : 0), cz = last ? tipZ : j ? (R() - 0.5) * r * 0.35 : 0;
    for (let k = 0; k < sides; k++) { const a = turn + (k / sides) * TAU; ring.push(new V3(cx + Math.cos(a) * rad, h * t, cz + Math.sin(a) * rad)); }
    rings.push(ring);
  });
  return skin(rings, iceTint, R);
}
// A spire: two or three tall crystals grown from one root, with a crown of small ones leaning out. One unit tall.
function spire(kit, seed) {
  const R = rng(seed), parts = [], mains = 2 + (seed % 2), smalls = 3 + (seed % 3);
  for (let k = 0; k < mains + smalls; k++) {
    const main = k < mains, h = k === 0 ? 1 : main ? 0.5 + R() * 0.32 : 0.14 + R() * 0.24, a = (k / (main ? mains : smalls)) * TAU + R() * 1.2, out = k === 0 ? 0 : main ? 0.035 + R() * 0.03 : 0.05 + R() * 0.07;
    const g = shard(h, h * (main ? 0.05 + R() * 0.022 : 0.1 + R() * 0.05), main ? 6 : 5, (R() - 0.5) * 0.06, R, main ? 3 : 2);
    g.rotateZ(k === 0 ? 0 : -(main ? 0.06 + R() * 0.12 : 0.25 + R() * 0.4)).rotateY(-a).translate(Math.cos(a) * out, -0.02, Math.sin(a) * out);
    parts.push(g);
  }
  return kit.merged(parts);
}
// Penitentes: a tuft of thin blades that all lean one way (toward +x; they are turned to face the sun when placed).
function blades(kit, seed) {
  const R = rng(seed), parts = [];
  for (let k = 0; k < 4; k++) parts.push(shard(0.45 + R() * 0.55, 0.08 + R() * 0.05, 3, 0.25 + R() * 0.2, R, 1).translate((R() - 0.5) * 0.9, 0, (R() - 0.5) * 0.9));
  return kit.merged(parts);
}
// A frost flower: flat feathered petals fanning out from one root.
function frostFlower(R) {
  const pos = [], rgb = [], lo = new THREE.Color('#a9dcea'), hi = new THREE.Color('#ffffff'), n = 9;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + R() * 0.5, len = 0.6 + R() * 0.4, up = 0.25 + R() * 0.75, wd = 0.1 + R() * 0.07, ca = Math.cos(a), sa = Math.sin(a);
    const pts = [[0, 0, 0], [len * 0.55, up * len * 0.4, -wd], [len * 0.55, up * len * 0.4, wd], [len, up * len, 0]].map(([o, y, s]) => [ca * o - sa * s, y, sa * o + ca * s]);
    for (const i of [0, 1, 2, 1, 3, 2]) { pos.push(...pts[i]); const c = i === 0 ? lo : hi; rgb.push(c.r, c.g, c.b); }
  }
  return soup(pos, rgb);
}
// A horn of ice following a curve, r0 thick at the foot and r1 at the point: used for the arches.
function horn(curve, r0, r1, sides, segs, R) {
  const fr = curve.computeFrenetFrames(segs, false), rings = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, p = curve.getPoint(t), rad = lerp(r0, r1, Math.pow(t, 0.8)) * (0.85 + R() * 0.3), ring = [];
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU; ring.push(p.clone().addScaledVector(fr.normals[j], Math.cos(a) * rad).addScaledVector(fr.binormals[j], -Math.sin(a) * rad)); } // wound so the facets look outward
    rings.push(ring);
  }
  return skin(rings, iceTint, R);
}
// Research station pieces. Each is [hull, lights]: the hull is painted per vertex, the lights are drawn glowing.
function stationParts(kit) {
  const T = THREE, t = kit.tint, hull = '#dfe9ee', dark = '#2a3840', band = '#ff7a3a';
  // a pod: a cabin on legs with a sensor dome, a mast and a row of windows
  const pod = [t(new T.CapsuleGeometry(2.3, 6.5, 5, 12).rotateZ(Math.PI / 2).translate(0, 4.6, 0), hull), t(new T.CylinderGeometry(2.36, 2.36, 0.8, 12).rotateZ(Math.PI / 2).translate(2.4, 4.6, 0), band),
    t(new T.SphereGeometry(1.4, 10, 5, 0, TAU, 0, Math.PI / 2).translate(-1.8, 6.6, 0), hull), t(new T.CylinderGeometry(0.06, 0.06, 6, 4).translate(2.8, 9.8, 0), dark)];
  for (const [x, z] of [[-3.2, -2], [3.2, -2], [-3.2, 2], [3.2, 2]]) pod.push(t(new T.CylinderGeometry(0.18, 0.3, 3.4, 5).translate(x, 1.5, z), dark));
  const podLit = [];
  for (const x of [-2.3, -0.8, 0.7]) for (const z of [-2.3, 2.3]) podLit.push(new T.BoxGeometry(1, 0.7, 0.14).translate(x, 5, z));
  // a tower: a mast with a ring of cabins near the top
  const tower = [t(new T.CylinderGeometry(1.2, 2, 30, 8).translate(0, 15, 0), hull), t(new T.TorusGeometry(4.6, 1.5, 6, 16).rotateX(Math.PI / 2).translate(0, 24, 0), hull),
    t(new T.CylinderGeometry(0.5, 2.6, 3, 8).translate(0, 31.5, 0), dark), t(new T.CylinderGeometry(0.07, 0.07, 9, 4).translate(0, 37, 0), dark), t(new T.CylinderGeometry(2.3, 2.3, 0.9, 8).translate(0, 12, 0), band)];
  const towerLit = [new T.TorusGeometry(6.12, 0.2, 4, 24).rotateX(Math.PI / 2).translate(0, 24, 0), new T.TorusGeometry(1.75, 0.14, 4, 12).rotateX(Math.PI / 2).translate(0, 18, 0)];
  // a dome: a faceted shell with some panels lit from inside
  const ico = new T.IcosahedronGeometry(8, 1), p = ico.attributes.position, shell = [], lit = [], R = rng(41);
  for (let i = 0; i < p.count; i += 3) {
    if (p.getY(i) + p.getY(i + 1) + p.getY(i + 2) < 1) continue; // the upper half only
    const out = R() < 0.3 ? lit : shell;
    for (let k = 0; k < 3; k++) out.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
  }
  const dome = [t(soup(shell), hull), t(new T.CylinderGeometry(8.3, 8.6, 1.4, 20).translate(0, 0.5, 0), dark)];
  return [[kit.merged(pod), kit.merged(podLit)], [kit.merged(tower), kit.merged(towerLit)], [kit.merged(dome), soup(lit)]];
}

// ------------------------------------------------------------------------------------------------ sky
// Jupiter: belts and zones with ragged edges, the Great Red Spot in its pale collar, festoons along the equator,
// grey poles, a moon's shadow. Drawn like a kit body (far away, riding with the camera) but with its own shader.
function jupiter(w, kit, dir, r, sun) {
  const d = new V3(...dir).normalize(), g = new THREE.Group();
  g.position.copy(d).multiplyScalar(5200); g.lookAt(0, 0, 0); g.rotateZ(0.2); g.rotateX(-0.1); w.far.add(g); // +z faces us; the bands sit at a slight angle
  const uni = { uL: { value: sun.clone().multiplyScalar(0.85).addScaledVector(d, -0.7).normalize() }, uHor: w.skyU.uHor, uHz: { value: 0.5 } }; // lit from the sun's side, turned toward us so it reads as a globe
  const m = kit.add(g, new THREE.SphereGeometry(r, 72, 48), kit.glowMat(w, `
    vec3 n = normalize(vO); float flow = uT * .004;
    vec3 wq = n * vec3(3.5, 9., 3.5) + vec3(flow, 0., 0.); float y = n.y + (ns(wq) * .6 + ns(wq * 2.03 + 7.1) * .4 - .5) * .06 + (ns(n * vec3(15., 36., 15.)) - .5) * .014;
    float belt = jb(y, .10, .27, .018) + jb(y, -.36, -.11, .02) + jb(y, .40, .48, .014) * .7 + jb(y, -.57, -.47, .014) * .65 + jb(y, .61, .66, .012) * .5 + jb(y, -.75, -.68, .012) * .5;
    vec3 sq = vec3(n.x * 5., y * 70., n.z * 5.) + vec3(flow * 3., 0., 0.); float streak = ns(sq) * .62 + ns(sq * 2.03 + 7.1) * .38; // (two octaves are plenty at this size, and Jupiter fills the start-line view in all three passes)
    vec3 c = mix(mix(vec3(.90, .82, .66), vec3(.99, .95, .86), streak), mix(vec3(.46, .25, .14), vec3(.70, .43, .26), streak), clamp(belt * (.7 + .6 * streak), 0., 1.));
    c = mix(c, vec3(.40, .48, .58), smoothstep(.58, .78, ns(vec3(n.x * 9. + y * 26., y * 34., n.z * 9. + y * 26.))) * jb(y, -.07, .1, .03) * .55);
    c = mix(c, vec3(.40, .42, .46) * (.8 + .4 * streak), smoothstep(.62, .9, abs(n.y)) * .8);
    vec3 sc = normalize(vec3(.36, -.37, .86)), se = normalize(cross(vec3(0., 1., 0.), sc)), sn = cross(sc, se);
    vec2 sp = vec2(dot(n - sc, se) / .17, dot(n - sc, sn) / .09); float sr = length(sp), front = step(0., n.z);
    float sw = .5 + .5 * sin((atan(sp.y, sp.x) + (1. - clamp(sr, 0., 1.)) * 4. + uT * .02) * 3. + sr * 9.);
    c = mix(c, vec3(.97, .93, .84), smoothstep(1.6, 1.05, sr) * front * .7);
    c = mix(c, mix(vec3(.82, .34, .2), vec3(.6, .19, .12), sw * smoothstep(1., .2, sr)), smoothstep(1., .82, sr) * front);
    c *= 1. - .9 * smoothstep(.034, .02, length(n - normalize(vec3(-.3, .17, .94))));
    vec3 wn = normalize(vN), v = normalize(cameraPosition - vW); float mu = clamp(dot(wn, v), 0., 1.), day = smoothstep(-.2, .6, dot(wn, uL));
    c *= mix(.42, 1., pow(mu, .45)) * (.03 + day) * .9;
    c += vec3(.015, .04, .07) * (1. - day) + vec3(.7, .85, 1.) * pow(1. - mu, 4.) * .3 * day;
    gl_FragColor = vec4(mix(c, uHor, smoothstep(.12, -.02, normalize(vW - cameraPosition).y) * uHz), 1.);`, uni,
    { pre: 'uniform vec3 uL,uHor;uniform float uHz;float jb(float y,float a,float b,float e){return smoothstep(a-e,a+e,y)*(1.-smoothstep(b-e,b+e,y));}', p: { depthWrite: false, fog: false } }));
  m.renderOrder = -8;
}
// Aurora: three long folded curtains hung round the sky, green at the hem and violet above, with fine rays that
// shimmer. Drawn after the planets and before the land, so it is always behind the scenery.
function aurora(w, kit) {
  const R = rng(77), pos = [], uv = [], seed = [], idx = [];
  let base = 0;
  for (const [az0, span, elev, s] of [[1.08, 1.45, 0.2, 1], [-1.95, 1.3, 0.17, 2], [3.05, 1.7, 0.22, 3]]) { // bearing from north, width (radians), hem height
    const n = 150, ph = [R() * TAU, R() * TAU, R() * TAU, R() * TAU];
    for (let i = 0; i <= n; i++) {
      const t = i / n, az = az0 + span * (t - 0.5) + 0.09 * Math.sin(t * 11 + ph[0]) + 0.045 * Math.sin(t * 29 + ph[1]);
      const r = 4300 * (1 + 0.2 * Math.sin(t * 6.3 + ph[2]) + 0.08 * Math.sin(t * 17 + ph[3])); // the curtain wanders nearer and farther: that is what folds it
      const y0 = r * Math.tan(elev + 0.04 * Math.sin(t * 7 + ph[1])), y1 = y0 + r * (0.75 + 0.2 * Math.sin(t * 9 + ph[0]));
      pos.push(Math.sin(az) * r, y0, -Math.cos(az) * r, Math.sin(az) * r * 0.9, y1, -Math.cos(az) * r * 0.9);
      uv.push(t * span, 0, t * span, 1); seed.push(s, s);
      if (i < n) idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      base += 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(seed, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
  const m = kit.add(w.far, g, kit.glowMat(w, `
    float u = vUv.x, v = vUv.y, sd = vS * 7.3;
    float ray = pow(ns(vec3(u * 140. + uT * .05, uT * .12, sd)) * .65 + ns(vec3(u * 42. - uT * .03, uT * .07, sd + 3.)) * .35, 1.7);
    float fold = .25 + .75 * smoothstep(.3, .7, ns(vec3(u * 9. - uT * .012, uT * .02, sd)));
    float a = smoothstep(0., .03, v) * exp(-v * mix(5.5, 2.4, ray)) * fold * (.3 + ray) * smoothstep(0., .1, u) * smoothstep(0., .1, uSpan(vS) - u);
    vec3 c = mix(uA, uB, smoothstep(.1, .65, v)) + vec3(1., .4, .75) * smoothstep(.05, 0., v) * .4;
    gl_FragColor = vec4(c * a * 1.3, 1.);`, { uA: { value: kit.C('#4dffb0') }, uB: { value: kit.C('#a06bff') } },
    { pre: 'uniform vec3 uA,uB;varying float vS;float uSpan(float s){return s<1.5?1.45:s<2.5?1.3:1.7;}', vpars: 'attribute float aS;varying float vS;', vmain: 'vS=aS;',
      p: { blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false } }));
  m.renderOrder = -6; m.frustumCulled = false;
}

// ------------------------------------------------------------------------------------------------ the world
export function build(w, kit) {
  const { C, hdr, std } = kit, T = THREE, lp = w.loop, f = w.field, R = w.rand, sunD = new V3(...look.sunDir).normalize();
  kit.sky(w, look);
  kit.body(w, { k: 'star', dir: look.sunDir, r: 30, c: '#9fb4cc', c2: '#dfeaf5' }); // the Sun: small and sharp out here
  jupiter(w, kit, [0.07, 0.37, -1], 1750, sunD); // dead ahead of the start straight, behind the loop
  kit.body(w, { k: 'rock', dir: [0.52, 0.5, -1], r: 30, c: '#c9b25a', c2: '#f4e8a2' }); // Io
  kit.body(w, { k: 'ice', dir: [-0.62, 0.3, -1], r: 44, c: '#8a8f96', c2: '#d8e2ea' }); // Ganymede
  aurora(w, kit);

  // ---- the rift: a crack across the plain, square to the deck, right under the jump
  const jump = lp.jumps[0], rs = jump.s + 8 + jump.gap * 0.5, rp = lp.pos(rs, 0, 0, new V3()), rt = lp.T[lp.idx(rs)];
  const rdx = -rt.z / Math.hypot(rt.x, rt.z), rdz = rt.x / Math.hypot(rt.x, rt.z), RHW = jump.gap * 0.5 - 22, RLEN = 600; // direction along the rift; half-width of the open crack and its half-length
  const wander = (al) => 26 * Math.sin(al * 0.011) + 9 * Math.sin(al * 0.034), riftW = (al) => RHW * (1 - smooth(RLEN * 0.3, RLEN, Math.abs(al)));
  // metres from the rift's (wandering) centreline, and its half-width there. The same maths runs in the ice shader.
  const rift = (x, z) => { const qx = x - rp.x, qz = z - rp.z, al = qx * rdx + qz * rdz; return [Math.abs(qx * -rdz + qz * rdx + wander(al)), riftW(al)]; };
  const riftPoint = (al, ac) => [rp.x + rdx * al - rdz * (ac - wander(al)), rp.z + rdz * al + rdx * (ac - wander(al))]; // a point ac metres to one side of the centreline

  // ---- land. Most of it lies under the ice sheet and is never seen; these are the parts that break through.
  const mid = f.mid, ridged = (x, z) => 1 - Math.abs(fbm2(x, z) * 2 - 1);
  const height = (x, z, d) => {
    let h = -34;
    // tabular bergs frozen into the plain, kept back from the deck so the mirror runs right up to it
    const berg = smooth(0.56, 0.595, fbm2(x * 0.0017 + 11, z * 0.0017 + 4)) * smooth(100, 240, d);
    if (berg > 0) h = lerp(h, ICE_Y + 16 + 46 * noise2(x * 0.003 + 2, z * 0.003) + 9 * ridged(x * 0.012, z * 0.012), berg);
    // the glacier shelf: where the deck rides high (the second half of the spires), the ice rises under it
    const us = f.u(x, z) + (noise2(x * 0.008, z * 0.008) - 0.5) * 0.012, wide = 190 + 170 * noise2(x * 0.004 + 5, z * 0.004);
    const shelf = smooth(0.3, 0.307, us) * (1 - smooth(0.455, 0.462, us)) * (1 - smooth(wide - 22, wide, d));
    if (shelf > 0) h = lerp(h, f.y(x, z) - 17 + (fbm2(x * 0.007 + 3, z * 0.007) - 0.5) * 6, shelf);
    // ranges on the horizon, lower to the north so Jupiter stands clear of them
    const rr = Math.hypot(x - mid.x, z - mid.z), far = smooth(1700, 3300, rr);
    if (far > 0) h = Math.max(h, lerp(-34, ICE_Y - 30 + Math.pow(ridged(x * 0.0009 + 7, z * 0.0009), 3) * (190 + 260 * smooth(-0.5, 0.5, (z - mid.z) / rr)) + fbm2(x * 0.004, z * 0.004) * 70, far));
    // the rift: a low broken lip either side, then straight down
    const [ac, hw] = rift(x, z);
    if (hw > 1 && ac < hw + 90) {
      h = lerp(h, ICE_Y + 2.2 + 2.5 * noise2(x * 0.05, z * 0.05), smooth(hw + 90, hw + 55, ac) * smooth(1, 14, hw));
      h -= (1 - smooth(hw * 0.3, hw, ac)) * (150 + 30 * noise2(x * 0.01, z * 0.01)) * smooth(12, 30, hw);
    }
    return h;
  };
  // The land keeps clear of the deck by design (plain far below it, shelf 17 m under it), so the kit's own
  // levelling near the deck is switched off (near and far below zero): it would fill the rift under the jump.
  kit.terrain(w, {
    height, near: -2, far: -1, clear: 14, size: 6200, seg: [112, 176, 232][w.q], rimLift: 1.25, base: '#cfeef2', // (a coarser mesh than the kit's default: nearly all of it is under the ice)
    uniforms: { uSnow: { value: C('#cfe6ee') }, uBlue: { value: C('#4fa6c8') }, uDeep: { value: C('#115a78') }, uCrk: { value: C(ICE.crack) }, uIceY: { value: ICE_Y } },
    fpars: 'uniform vec3 uSnow,uBlue,uDeep,uCrk;uniform float uIceY;float tFlat,tDep,tB,tCrev,tStr;vec3 tN;',
    color: `float tA = fb(vec3(vWp.xz * .018, 1.)); tB = fb(vec3(vWp.xz * .12, 4.));
      { // relief finer than the mesh: bumps of a few metres, read from the noise by its slope on screen
        vec3 px = dFdx(vWp), py = dFdy(vWp), n0 = normalize(vWn), r1 = cross(py, n0), r2 = cross(n0, px); float det = dot(px, r1);
        tCrev = smoothstep(.05, 0., abs(ns(vec3(vWp.xz * .021, 7.)) - .5)) * smoothstep(.4, .6, tA); // crevasses: grooves in the relief, blue inside
        float bh = tA * 4.5 + (tB * .7 - tCrev * 1.5) * smoothstep(5., 1.2, length(px) + length(py));
        tN = normalize(abs(det) * n0 - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2) + n0 * 1e-4); }
      tFlat = smoothstep(.55, .85, tN.y + (tB - .5) * .15);
      tStr = fb(vec3(vWp.xz * .004, vWp.y * .3 + tA * 2.)); // layers of old ice in the cliffs: wavering bands
      vec3 cliff = mix(uDeep, uBlue, smoothstep(.3, .7, tStr) * .7 + tB * .3);
      vec3 top = mix(uSnow * (.8 + .34 * tB), uBlue * .7, tCrev * .85);
      tDep = clamp((uIceY - vWp.y) / 140., 0., 1.); // how far down the rift
      diffuseColor.rgb = mix(mix(cliff, top, tFlat), uDeep * .3, smoothstep(0., .35, tDep));`,
    rough: 'roughnessFactor = mix(mix(.42, .85, tFlat), .45, step(.988, hs(floor(vWp * 2.5))));', // glossy cliffs (not so glossy that the low sun flares on them), glints in the snow
    normal: 'normal = normalize(mat3(viewMatrix) * tN);',
    emissive: `totalEmissiveRadiance += uCrk * (tDep * .22 + pow(tDep, 3.) * 2.6) * (.6 + .8 * fb(vec3(vWp.xz * .03 + uT * .05, vWp.y * .05 - uT * .25))) * 2.6 // the ocean's light wells up from the bottom of the rift
      + uCrk * (1. - tFlat) * smoothstep(.025, 0., abs(tStr - .5)) * .3;`, // and a seam glows here and there in the cliffs
  });
  for (const o of w.scene.children) if (o.material === w.land.material) o.renderOrder = 1; // the land (and its far apron) after the ice sheet, which hides nearly all of it

  // ---- the ice plain: a real mirror, broken into plates
  const open = lp.pos(lp.L * 0.045, 0, 0, new V3()); // midway between the start line and the loop
  kit.water(w, {
    y: ICE_Y, size: 30000, deep: ICE.deep, ripple: 0, speed: 0, rough: 0.1, k: 'iceK', p: { envMapIntensity: 0.5 },
    uniforms: { uFrost: { value: C('#d5ecf2') }, uClear: { value: C('#0f4f6c') }, uCrk: { value: C(ICE.crack) }, uAlg: { value: C(ICE.algae) }, uRust: { value: C('#b0806a') },
      uRift: { value: new T.Vector4(rp.x, rp.z, rdx, rdz) }, uRiftS: { value: new T.Vector2(RHW, RLEN) }, uOpen: { value: new V3(open.x, open.z, 560) } },
    fpars: `uniform vec3 uFrost,uClear,uCrk,uAlg,uRust,uOpen; uniform vec4 uRift; uniform vec2 uRiftS; float iceK; vec3 iceGl;
      vec2 ih2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      // plates of ice: x = 0 on the joint between two plates and grows into them; yz = a random pair for the plate
      vec3 plates(vec2 p) {
        vec2 i = floor(p), f = fract(p), id = vec2(0.); float d1 = 9., d2 = 9.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(float(x), float(y)), o = ih2(i + g); float d = length(g + o - f);
          if (d < d1) { d2 = d1; d1 = d; id = o; } else if (d < d2) d2 = d;
        }
        return vec3(d2 - d1, id);
      }`,
    color: `vec2 ip = vWp.xz; vec3 ivd = cameraPosition - vWp; float idist = length(ivd); vec3 iv = ivd / max(idist, .001);
      float ify = max(iv.y, .03), ifr = pow(1. - clamp(iv.y, 0., 1.), 4.), isee = 1. - ifr; // isee: how well you can look down into the ice
      { vec2 rq = ip - uRift.xy; float ral = dot(rq, uRift.zw), rac = dot(rq, vec2(-uRift.w, uRift.z)) + 26. * sin(ral * .011) + 9. * sin(ral * .034);
        float rhw = uRiftS.x * (1. - smoothstep(uRiftS.y * .3, uRiftS.y, abs(ral)));
        if (abs(rac) < rhw + 22. && rhw > 12.) discard; } // the plain is torn open over the rift (the cut edge hides under the lip of the land)
      float ipx = fwidth(ip.x) + fwidth(ip.y); // metres of ice under one pixel
      float frost = smoothstep(.54, .72, fb(vec3(ip.x * .0042 + ip.y * .0018, ip.y * .0105 - ip.x * .0026, 2.)) + .22 * (ns(vec3(ip * .085, 5.)) - .5)) // wind-blown drifts
        * smoothstep(uOpen.z * .5, uOpen.z, length(ip - uOpen.xy)); // swept clear round the start and the loop, where the mirror is the whole picture
      vec3 pl = plates(ip / 85.), ps = plates(ip / 13. + 7.);
      float wL = ipx / 85., wS = ipx / 13., lodL = smoothstep(.5, .12, wL), lodS = smoothstep(.35, .08, wS);
      float joint = smoothstep(.014 + wL * 1.4, .003, pl.x) * lodL, hair = smoothstep(.04 + wS * 1.5, .008, ps.x) * lodS * smoothstep(.3, .7, ns(vec3(ip * .011, 6.)));
      float lit = smoothstep(.45, .7, ns(vec3(ip * .0031, 9.))); // the joints are alight in some fields and dark in others
      float deepJ = smoothstep(.2, 0., plates((ip - iv.xz / ify * 4.) / 85.).x) * isee * lodL; // the same joints deeper down, shifted by the view
      float lw = ns(vec3(ip * .0011, 3.)) * .5; // long lines of salt across the whole plain, wandering a little
      float lmin = min(abs(fract(dot(ip, vec2(.891, .454)) / 340. + lw) - .5) * 340., abs(fract(dot(ip, vec2(-.358, .934)) / 520. + lw * 1.3) - .5) * 520.);
      float band = smoothstep(11., 3., lmin), core = smoothstep(1.1 + ipx, .25, lmin) * smoothstep(40., 8., ipx);
      // every plate tilts a little its own way, so the mirror image breaks along the joints
      wob = vec3(pl.y - .5, 0., pl.z - .5) * min(idist, 700.) * .007 * (1. - .6 * frost) * lodL + vec3(ps.y - .5, 0., ps.z - .5) * min(idist, 260.) * .0035 * lodS;
      vec3 ic = mix(uClear * (.8 + .4 * pl.y), uFrost, frost); ic = mix(ic, uFrost, hair * .4); ic = mix(ic, uRust, band * .35 * (1. - .5 * frost)); ic = mix(ic, uFrost * 1.05, core * .8);
      diffuseColor.rgb = ic * (1. - .5 * joint);
      vec2 ap = (ip - iv.xz / ify * 6.) * mat2(.8, -.6, .6, .8); float af = fb(vec3(ap * .021, uT * .02)), am = ns(vec3(ap * .0058 + 3., 4.)); // algae under the ice, seen through it (so it shifts with the view)
      float alg = (smoothstep(.07, 0., abs(af - .5)) + .35 * smoothstep(.2, 0., abs(af - .5))) * smoothstep(.5, .68, am); // threads along the contours of a drifting field, in colonies
      iceGl = uCrk * (joint * lit * 1.5 + deepJ * lit * .45 + core * lit * .5) + uAlg * alg * (.6 + .4 * sin(uT * .7 + ap.x * .05 + af * 20.)) * isee * (1. - .8 * frost) * .8;
      iceGl *= smoothstep(2600., 900., idist);
      iceGl += vec3(1.) * pow(ns(vec3(ip * 2.3, 1.) + iv * 4.), 22.) * frost * smoothstep(170., 25., idist) * 2.2; // glints in the frost
      iceK = mix(.97, .3, frost) * (1. - .7 * joint) * mix(.62, 1., ifr) / mix(.22, 1., ifr);`, // mirror strength: clear ice at a glancing angle is a perfect mirror
    final: 'outgoingLight = min(outgoingLight, vec3(1.12)) + iceGl;', // (the sun's own highlight is capped: its mirror image is what should shine)
  });

  // ---- ice things share one material: blue and dense at the foot, white at the tip, glowing where the light comes through
  const iceMat = (key, p = {}) => std(w, '#ffffff', { vertexColors: true, roughness: 0.16, metalness: 0, ...p }, {
    key, uniforms: { uRim: { value: C('#bfeeff') }, uCrk: { value: C(ICE.crack) }, uSunD: { value: sunD } }, fpars: 'uniform vec3 uRim,uCrk,uSunD;',
    emissive: `{ vec3 sv = normalize(cameraPosition - vWp); float sy = clamp(vOp.y, 0., 1.);
      totalEmissiveRadiance += uRim * pow(1. - clamp(abs(dot(normalize(vWn), sv)), 0., 1.), 3.) * .1 // thin edges let light through
        + uRim * pow(clamp(dot(-sv, uSunD), 0., 1.), 6.) * (.15 + .85 * sy) * .7 // and the whole spire lights up against the sun
        + uCrk * pow(1. - sy, 5.) * .25; }`, // a glow at the root, from the ice below
    final: 'outgoingLight = min(outgoingLight, vec3(4.));', // a facet that catches the low sun square-on would otherwise flood the bloom
  });
  const ice = (w.euIce = iceMat('eu-ice'));
  const onIce = (s) => Math.max(s.y, ICE_Y), outOfRift = (s) => { const [ac, hw] = rift(s.x, s.z); return hw < 4 || ac > hw + 20; };
  const wdAt = (s) => lp.w[lp.idx(s.s)];

  // ---- spires: they grow in groves with open mirror between; thick in the spires zone, a scattering elsewhere
  const grove = (x, z) => fbm2(x * 0.0042 + 7, z * 0.0042 + 1);
  const spireSpots = kit.spots(w, { every: [14, 9, 7][w.q], tries: 2, off: [8, 460], pow: 1.5, keep: (s) => {
    const thr = s.zone === 'spires' ? 0.46 : 0.57, g = grove(s.x, s.z);
    if (g < thr || !outOfRift(s) || ((s.zone === 'loop' || s.zone === 'station') && s.off < 45)) return false; // the loop and the start keep an open mirror round them
    s.g = smooth(thr, thr + 0.16, g); return true; // taller toward the heart of a grove
  } });
  const spireSet = (o, s) => {
    const tall = Math.min(16 + 100 * s.g * (0.35 + 0.65 * s.b), (s.d - wdAt(s) - 4) * 3.4); // never tall enough to lean over the deck
    if (tall < 7) return false;
    o.position.y = onIce(s) - 1; o.scale.set(tall * (0.85 + s.a * 0.4), tall, tall * (0.85 + s.a * 0.4));
  };
  const spires = [spire(kit, 11), spire(kit, 18), spire(kit, 26)];
  spires.forEach((geo, v) => kit.instances(w, geo, ice, spireSpots.filter((s) => Math.floor(s.c * 3) === v), spireSet, { range: 1500, chunk: 640, cast: true }));
  // giants either side of the loop: with Jupiter behind, they frame it from the start straight
  const lpDef = lp.def.points.find((p) => p.loop);
  if (lpDef) {
    const [ox, , oz] = lpDef.at, fx = lpDef.dir[0], fz = lpDef.dir[1], along = (a, side) => ({ s: 0, x: ox + fx * a - fz * side, z: oz + fz * a + fx * side, y: ICE_Y, rot: R() * TAU, a: R(), b: R(), c: R() }); // a metres on from the loop's foot, side metres to its right
    const giants = [along(-70, -110), along(70, -150), along(210, -95), along(-60, 170), along(80, 215), along(230, 160)];
    kit.instances(w, spires[1], ice, giants, (o, s) => { const tall = 105 + s.b * 60; o.position.y = ICE_Y - 2; o.scale.set(tall * 1.1, tall, tall * 1.1); }, { range: 5000, chunk: 1e9, cast: true });
  }
  // ---- penitentes: fields of small blades, all leaning toward the sun
  const sunAz = Math.atan2(-sunD.z, sunD.x), few = w.q > 1 ? 3 : w.q;
  kit.along(w, blades(kit, 5), ice, { every: 2.6, tries: few, off: [5, 150], pow: 1.6, range: 330, chunk: 360,
    keep: (s) => noise2(s.x * 0.011, s.z * 0.011) > (s.zone === 'spires' ? 0.4 : 0.6) && outOfRift(s),
    place: (o, s) => { const k = 2.5 + s.a * 4.5; o.position.y = onIce(s) - 0.2; o.rotation.set(0, sunAz + (s.b - 0.5) * 0.5, 0); o.scale.set(k, k * (0.8 + s.c * 0.8), k); } });
  // ---- frost flowers: feathery white clusters in their thousands
  kit.along(w, frostFlower(rng(3)), iceMat('eu-flower', { side: T.DoubleSide, roughness: 0.3 }), { every: 2.4, tries: few, off: [4, 110], pow: 1.8, range: 290, chunk: 360,
    keep: (s) => noise2(s.x * 0.016 + 40, s.z * 0.016) > 0.45 && outOfRift(s),
    place: (o, s) => { const k = 1.6 + s.a * s.a * 5; o.position.y = onIce(s) + 0.05; o.scale.set(k, k * (0.6 + s.b * 0.8), k); } });
  // ---- blocks of broken ice: strewn about, and heaped along the lip of the rift
  const block = kit.tint(kit.lump(1, 0, 0.8, true), '#bfe4f0');
  const blockSet = (o, s) => { const k = 0.8 + s.a * s.a * 8; o.position.y = onIce(s) + k * 0.2; o.scale.set(k * (0.7 + s.b * 0.6), k * (0.5 + s.c * 0.7), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); };
  kit.along(w, block, ice, { every: 13, tries: 2, off: [5, 260], pow: 2, range: 800, chunk: 640, keep: outOfRift, place: blockSet });
  const lip = [];
  for (let al = -RLEN * 0.8; al < RLEN * 0.8; al += 6) for (const sd of [-1, 1]) {
    const hw = riftW(al), [x, z] = riftPoint(al, sd * (hw + R() * 50));
    if (hw > 6 && f.dist(x, z) > lp.w[0] + 9) lip.push({ s: 0, x, z, y: w.ground(x, z), rot: R() * TAU, a: 0.3 + R() * 0.7, b: R(), c: R() });
  }
  kit.instances(w, block, ice, lip, blockSet, { range: 2400, chunk: 1e9 });
  // the light of the ocean stands in the rift like a veil; the jump goes straight through it
  {
    const pos = [], uv = [], ks = [], idx = [];
    for (const off of [-9, 8]) {
      const base = pos.length / 3; let i = 0;
      for (let al = -RLEN * 0.9; al <= RLEN * 0.9; al += 15, i++) {
        const [x, z] = riftPoint(al, off), k = riftW(al) / RHW;
        pos.push(x, ICE_Y - 110, z, x, ICE_Y + 62, z); uv.push(al, 0, al, 1); ks.push(k, k);
        if (al + 15 <= RLEN * 0.9) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aK', new T.Float32BufferAttribute(ks, 1));
    g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
    const veil = kit.add(w.scene, g, kit.glowMat(w, `float v = vUv.y, rays = ns(vec3(vUv.x * .07, uT * .3, 1.)) * .6 + ns(vec3(vUv.x * .23, uT * .55 + 4., 2.)) * .4;
      gl_FragColor = vec4(uCrk * smoothstep(1., .2, v) * smoothstep(0., .25, v) * (.08 + rays * rays * rays * 1.6) * vK * .32, 1.);`, { uCrk: { value: C(ICE.crack) } },
      { pre: 'uniform vec3 uCrk;varying float vK;', vpars: 'attribute float aK;varying float vK;', vmain: 'vK=aK;', p: { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false } }));
    veil.renderOrder = 2;
  }

  // ---- geyser plumes far off, catching the sun
  {
    const pts = [];
    for (let i = 0; i <= 12; i++) pts.push(new T.Vector2(0.012 + 0.2 * Math.pow(i / 12, 1.7), i / 12)); // a jet that fans out as it climbs
    const list = [[0.62, 1750, 780], [1.45, 1500, 560], [1.9, 2300, 900], [2.75, 1350, 520], [3.5, 2000, 820], [4.35, 1300, 600], [5.05, 2200, 880], [5.75, 1650, 640]] // bearing from north, metres from the middle, height
      .map(([az, dist, tall]) => ({ s: 0, x: mid.x + Math.sin(az) * dist, z: mid.z - Math.cos(az) * dist, y: ICE_Y, rot: az * 3, a: tall, b: R(), c: R() }));
    kit.instances(w, new T.LatheGeometry(pts, 20), kit.glowMat(w, `float a = vUv.x * 6.2832, y = vUv.y;
      float n = fb(vec3(cos(a) * 2.2, sin(a) * 2.2, y * 5.5 - uT * .5 + vSd)), n2 = ns(vec3(cos(a) * 7., sin(a) * 7., y * 18. - uT * 1.4 + vSd));
      float body = smoothstep(.2 + y * .35, .62 + y * .2, n + .25 * n2);
      float soft = pow(clamp(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0., 1.), 1.5); // no hard outline
      float toSun = pow(clamp(dot(normalize(vW - cameraPosition), uSunD), 0., 1.), 4.);
      gl_FragColor = vec4(mix(uC1, uC2, smoothstep(0., .5, y)) * (.55 + .4 * n) + uSunC * toSun * .45, body * soft * smoothstep(0., .03, y) * (1. - smoothstep(.5, 1., y)) * .8);`,
      { uC1: { value: C('#a8dcec') }, uC2: { value: C('#f4fbff') }, uSunC: { value: C(look.sun) }, uSunD: { value: sunD } },
      { pre: 'uniform vec3 uC1,uC2,uSunC,uSunD;varying float vSd;', vpars: 'varying float vSd;', vmain: '\n#ifdef USE_INSTANCING\nvSd=instanceMatrix[3].x*.013+instanceMatrix[3].z*.007;\n#else\nvSd=0.;\n#endif\n',
        p: { transparent: true, depthWrite: false, side: T.DoubleSide, fog: false } }),
      list, (o, s) => { const wide = s.a * (0.6 + s.b * 0.8); o.scale.set(wide, s.a, wide); }, { chunk: 1e9, receive: false }).forEach((m) => (m.renderOrder = 2));
    kit.lights(w, list.map((s) => new V3(s.x, ICE_Y + 6, s.z)), ICE.crack, 40, 1.6); // the vents glow
  }

  // ---- the research station by the start, and outposts round the lap: pods, towers and domes on the ice
  {
    const kinds = stationParts(kit), hullM = std(w, '#ffffff', { vertexColors: true, roughness: 0.3, metalness: 0.55 }, { key: 'eu-hull', final: 'outgoingLight = min(outgoingLight, vec3(4.));' });
    const litM = new T.MeshBasicMaterial({ color: hdr('#ffc27a', 2.2) }), gardenM = new T.MeshBasicMaterial({ color: hdr('#7df2d0', 0.95) }); // small windows may blaze; the domes' big panels must not, or their bloom floods the picture
    const sites = [...kit.spots(w, { every: 30, tries: 2, off: [26, 180], pow: 1.1, zone: 'station' }), ...kit.spots(w, { every: 330, off: [45, 150], pow: 1, zone: (z) => z !== 'station' && z !== 'loop', keep: outOfRift })];
    const beacons = [], lamps = [];
    kinds.forEach(([hull, lit], v) => {
      const mine = sites.filter((s) => (s.c < 0.55 ? 0 : s.c < 0.75 ? 1 : 2) === v && (v < 2 || s.off > 60)), set = (o, s) => { o.position.y = onIce(s); o.scale.setScalar(v === 2 ? 0.7 + s.a * 0.8 : 1 + s.a * 0.5); };
      kit.instances(w, hull, hullM, mine, set, { range: 2600, chunk: 1e9 });
      kit.instances(w, lit, v === 2 ? gardenM : litM, mine, set, { range: 2600, chunk: 1e9, receive: false });
      for (const s of mine) (v === 1 ? beacons : lamps).push(new V3(s.x, onIce(s) + (v === 1 ? 42 * (1 + s.a * 0.5) : v === 0 ? 13 * (1 + s.a * 0.5) : 2), s.z));
    });
    kit.lights(w, beacons, '#ff5a3a', 9, 2.6, 1); // tower beacons blink
    kit.lights(w, lamps, '#ffd9a0', 4.5, 1.8);
    // landing lights on the ice either side of the start straight
    const row = kit.spots(w, { every: 36, tries: 2, off: [14, 14], pow: 1, zone: 'station' });
    kit.lights(w, row.map((s) => new V3(s.x, ICE_Y + 0.6, s.z)), '#9ff4ff', 2.6, 2.2); // (small: big soft lights close to the camera are costly in every pass)
  }
}

// An arch of ice: two horns that lean together and cross above the deck, with lights strung along the inside.
export function arch(w, g, wd, kit) {
  const R = rng(Math.abs(Math.round(g.position.x * 7 + g.position.z * 13)) + 1), drop = g.position.y - ICE_Y + 12, parts = [], beads = [];
  for (const sd of [-1, 1]) {
    const c = new THREE.QuadraticBezierCurve3(new V3(sd * (wd + 13), -drop, sd * 2), new V3(sd * (wd + 12), 30 + drop * 0.3, 0), new V3(-sd * 5, 40 + sd * 2, -sd * 3));
    const side = new THREE.QuadraticBezierCurve3(new V3(sd * (wd + 22), -drop, -sd * 7), new V3(sd * (wd + 24), 4, -sd * 5), new V3(sd * (wd + 17), 20, -sd * 2)); // a smaller horn at its foot
    parts.push(horn(c, 5.5, 0.5, 6, 12, R), horn(side, 3.2, 0.3, 6, 6, R));
    for (let i = 6; i <= 12; i++) beads.push(c.getPoint(i / 12.5).add(new V3(-sd * 1.5, -3.2, 0)));
  }
  const m = new THREE.Mesh(kit.merged(parts), w.euIce); m.castShadow = true; g.add(m);
  g.updateMatrixWorld(true);
  // every bead well clear of the ships; all the arches' beads are drawn as one set of lights, rebuilt as each arch is added
  const all = (w.euBeads = w.euBeads || { pts: [], m: null });
  all.pts.push(...beads.filter((p) => p.y > 15.5).map((p) => p.applyMatrix4(g.matrixWorld)));
  if (all.m) { w.scene.remove(all.m); all.m.geometry.dispose(); all.m.material.dispose(); }
  all.m = kit.lights(w, all.pts, ICE.crack, 3.4, 1.8);
}
