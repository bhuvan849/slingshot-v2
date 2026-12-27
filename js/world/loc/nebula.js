// Pillars Run, the Eagle Nebula. Mostly free flight through a forest of dark gas pillars, each rimmed in gold where
// the young star cluster lights it, against teal and rose gas. The pillars are real volumes you fly between (a dark
// core inside two soft glowing shells); the sky is layered gas; the near space is full of wisps, proplyds, newborn
// stars and shoals of crystal.
import * as THREE from 'three';
import { fbm2, smooth } from '../../util.js';

const V = THREE.Vector3;

export const look = {
  top: '#03040c', mid: '#06101e', hor: '#0c2230', low: '#060a14',
  // the key light is the cluster; the fill is the gas itself: teal from above, rose from below
  sun: '#ffe6bd', sunDir: [-0.587, 0.469, -0.66], sunK: 2.4, amb: 0.9, skyFill: '#2f8f8c', groundFill: '#70304a',
  stars: 1.2, band: 0, haze: 0.08, disc: 0.2, fog: 0.00018, fogc: '#0c2028', envK: 1.1, expo: 1,
  track: '#10262e', edge: '#ffd98a', glow: '#ffd98a', pad: '#22b8a8', prop: '#2c3a40', rock: '#5a4a52', accent: '#f0b24a',
  deckRough: 0.42, deckMetal: 0.4, deckMirror: 0.6,
  ambient: { color: '#ffe2b0', size: 0.16, count: 500, drift: [0.4, 0.2, 0.3], twinkle: 1, glow: 1.6, box: 170 },
  ui: '#10262b', ink: '#fbefd8', on: '#231300',
};
const GOLD = '#ffc56a', TEAL = '#2fd0c0', ROSE = '#e0507a';

export function build(w, kit) {
  const { C, hdr } = kit, lp = w.loop, sun = new V(...look.sunDir).normalize(), clear = clearance(lp);
  const pal = { uGold: { value: hdr(GOLD, 1) }, uTeal: { value: C(TEAL) }, uRose: { value: C(ROSE) }, uSun: { value: sun }, uHaze: { value: C('#2c4d57') }, uFloor: { value: C('#0a1422') }, uHero: { value: new V(0, 0, -1) } };
  // The great frame: early in the first free flight the path runs at the gap between two pillars. A star hangs in
  // that gap: it lies along the line from the approach to the gap, infinitely far off, so it stays there as you close.
  const f1 = lp.flights[0], sA = f1 ? f1.s + 0.14 * f1.len : 0.16 * lp.L, sG = f1 ? f1.s + 0.34 * f1.len : 0.21 * lp.L;
  const from = lp.pos(sA, 0, 0, new V()), hero = lp.pos(sG, 0, 0, new V()).sub(from).normalize(); pal.uHero.value.copy(hero);

  kit.sky(w, look);
  gas(w, kit, pal);
  stars(w, kit, sun, hero);
  pillars(w, kit, pal, clear, { sun, hero, from, sG });
  wisps(w, kit, pal, clear);
  proplyds(w, kit, pal, clear);
  crystals(w, kit, clear);
  outpost(w, kit);
}

// The racing space. Returns a function giving how far a point is from the path's centreline, less the room the
// track needs there: 50 m in free flight, 28 m round a deck. Positive is clear space in metres (at most one cell).
function clearance(lp) {
  const cell = 256, grid = new Map(), key = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, at = (v) => Math.floor(v / cell);
  for (let i = 0; i < lp.N; i += 2) { const p = lp.P[i], k = key(at(p.x), at(p.y), at(p.z)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  return (p) => {
    let best = cell; const cx = at(p.x), cy = at(p.y), cz = at(p.z);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(key(cx + dx, cy + dy, cz + dz)); if (!list) continue;
      for (const i of list) { const d = lp.P[i].distanceTo(p) - (lp.fly[i] ? 50 : 28); if (d < best) best = d; }
    }
    return best;
  };
}

// ---- the sky: glowing gas in layers, laid over the kit's stars. Warped noise gives filaments; the cluster has
// blown a brighter, golder cavity round itself; dust lanes cut across; below the horizon lies the bank of cloud the
// pillars rise from. (Not `transparent`, so it is drawn with the sky, before everything else.)
function gas(w, kit, pal) {
  const m = kit.add(w.far, new THREE.SphereGeometry(6600, 48, 32), kit.glowMat(w, `
    vec3 d = normalize(vW - cameraPosition); float wn = ns(d * 2.1 + 4.);
    vec3 q = d * 1.5 + vec3(wn, wn * .7 + .2, 1. - wn) * .8 + vec3(uT * .003, 0., 0.);
    float m1 = fb(q + 2.), m2 = fb(q * 1.6 + 11.), fil = ns(q * 5.5 + 3.), lanes = smoothstep(.52, .7, ns(q * 2.4 + 21.) * .6 + fil * .4);
    float core = pow(clamp(dot(d, uSun), 0., 1.), 4.), teal = smoothstep(.33, .68, m1), rose = smoothstep(.48, .8, m2) * (1. - .6 * teal), ridge = pow(1. - abs(2. * fil - 1.), 3.);
    vec3 c = uTeal * teal * (.1 + .3 * m2 + .3 * ridge * teal) + uRose * rose * (.1 + .3 * m1 + .3 * ridge * rose);
    c += uGold * core * (.1 + .3 * m1) + mix(uGold, vec3(.8, .9, 1.), .5) * pow(clamp(dot(d, uHero), 0., 1.), 60.) * .3;
    c *= 1. - .8 * lanes * (1. - core * .5);
    c += mix(uRose, uTeal, smoothstep(.35, .65, m1)) * smoothstep(.1, -.45, d.y) * (.05 + .16 * m2); // the cloud bank below
    c += vec3(.012, .02, .04); // the dark is deep blue, not black
    gl_FragColor = vec4(c, 1.);`, pal, { pre: 'uniform vec3 uGold, uTeal, uRose, uSun, uHero;', p: { side: THREE.BackSide, blending: kit.ADD, depthWrite: false, fog: false } }));
  m.renderOrder = -9.5; m.frustumCulled = false;
}

// ---- stars with cross flares: quads that always face the screen, so the spikes stay square to the picture like a
// telescope's. One mesh per call. list: [{ p: position, size, c: colour, k: brightness }]
function flares(w, kit, parent, list) {
  const n = list.length, pos = new Float32Array(n * 12), quad = new Float32Array(n * 8), tag = new Float32Array(n * 8), col = new Float32Array(n * 12), idx = [];
  list.forEach((s, i) => {
    const c = kit.C(s.c).multiplyScalar(s.k ?? 1), ph = (i * 0.618) % 1;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], j) => { pos.set([s.p.x, s.p.y, s.p.z], i * 12 + j * 3); quad.set([x, y], i * 8 + j * 2); tag.set([s.size, ph], i * 8 + j * 2); col.set([c.r, c.g, c.b], i * 12 + j * 3); });
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aQ', new THREE.BufferAttribute(quad, 2)); g.setAttribute('aS', new THREE.BufferAttribute(tag, 2)); g.setAttribute('aC', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uT: w.u.uT }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false,
    vertexShader: `attribute vec2 aQ, aS; attribute vec3 aC; uniform float uT; varying vec2 vQ; varying vec3 vC;
      void main() { vQ = aQ; vC = aC * (1. + .16 * sin(uT * (2. + aS.y * 3.) + aS.y * 40.)); vec4 mv = modelViewMatrix * vec4(position, 1.); mv.xy += aQ * aS.x; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vC;
      void main() { vec2 p = vQ; float r = length(p) + 1e-4, core = exp(-r * r * 900.), halo = .004 / (r * r + .004) * smoothstep(1., .1, r);
        float sp = (exp(-abs(p.y) * 90.) * exp(-abs(p.x) * 3.5) + exp(-abs(p.x) * 90.) * exp(-abs(p.y) * 3.5)) * smoothstep(1., .4, r);
        gl_FragColor = vec4(vC * (core * 3.2 + halo * .22 + sp * .6), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; m.renderOrder = 4; parent.add(m); return m;
}
function stars(w, kit, sun, hero) {
  const R = w.rand, far = [{ p: hero.clone().multiplyScalar(5200), size: 1700, c: '#d6e8ff', k: 2.4 }], a = new V(), b = new V();
  // the cluster that lights everything: a knot of blue-white stars round the key light's direction
  a.crossVectors(sun, new V(0, 1, 0)).normalize(); b.crossVectors(sun, a);
  for (let i = 0; i < 7; i++) { const r = 0.03 + 0.13 * R(), t = R() * 6.283; far.push({ p: sun.clone().addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).normalize().multiplyScalar(5200), size: 200 + 220 * R(), c: R() < 0.7 ? '#cfe2ff' : '#fff0d8', k: 0.8 + 0.4 * R() }); }
  // others scattered over the sky
  for (let i = 0; i < 16; i++) { const p = new V(R() - 0.5, R() * 0.9 - 0.25, R() - 0.5).normalize(); if (p.dot(hero) > 0.96) continue; far.push({ p: p.multiplyScalar(5200), size: 110 + 190 * R(), c: ['#cfe2ff', '#ffe8c8', '#ffd0dc'][i % 3], k: 0.7 + 0.5 * R() }); }
  flares(w, kit, w.far, far).renderOrder = -7;
  // newborn stars among the pillars of the nursery: near enough to drift past
  const near = kit.around(w, { every: 70, tries: 2, r: [170, 900], pow: 1.1, zone: ['nursery', 'pillars'] }).map((s) => ({ p: new V(s.x, s.y, s.z), size: 26 + 60 * s.a * s.a, c: ['#cfe2ff', '#e8f0ff', '#ffe8c8'][Math.floor(s.b * 3)], k: 0.8 + 0.6 * s.c }));
  if (near.length) flares(w, kit, w.scene, near);
}

// A pillar, in units of its own radius: about 16 tall, standing on y = 0. A lumpy column that tapers to a waist
// and swells again into a head, built as rings of vertices round a wandering spine. Smaller columns split off its
// side (the "fingers"). uv.y runs from foot to tip.
function pillarGeo(kit, seed, fingers) {
  const column = (h, rad, sd, ny, na) => {
    const pos = [], uv = [], idx = [], row = na + 1;
    for (let i = 0; i <= ny; i++) {
      const t = i / ny, cx = Math.sin(t * 2.6 + sd) * 0.55 * t, cz = Math.cos(t * 2.1 + sd * 1.7) * 0.45 * t;
      const cap = t > 0.9 ? Math.sqrt(Math.max(1 - ((t - 0.9) / 0.1) ** 2, 0)) : 1; // rounded tip
      const prof = (1.3 - 0.6 * smooth(0, 0.5, t) + 0.25 * Math.exp(-(((t - 0.87) / 0.09) ** 2))) * cap;
      for (let j = 0; j <= na; j++) {
        const a = (j / na) * 6.2832, ca = Math.cos(a), sa = Math.sin(a), r = rad * prof * (0.6 + 0.8 * fbm2(ca * 1.1 + t * 5 + sd * 3.1, sa * 1.1 - t * 4 + sd * 1.3, 3));
        pos.push(cx * rad + ca * r, t * h, cz * rad + sa * r); uv.push(j / na, t);
        if (i < ny && j < na) { const q = i * row + j; idx.push(q, q + row, q + 1, q + 1, q + row, q + row + 1); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const nm = g.attributes.normal, v = new V(); // close the seam where the rings meet themselves
    for (let i = 0; i <= ny; i++) { const p = i * row, q = p + na; v.set(nm.getX(p) + nm.getX(q), nm.getY(p) + nm.getY(q), nm.getZ(p) + nm.getZ(q)).normalize(); nm.setXYZ(p, v.x, v.y, v.z); nm.setXYZ(q, v.x, v.y, v.z); }
    return g;
  };
  const parts = [column(16, 1, seed, 36, 16)], m = new THREE.Matrix4(), e = new THREE.Euler();
  for (let i = 0; i < fingers; i++) {
    const a = seed * 2.3 + i * 2.5, y = 7.6 + i * 1.5 + (seed % 1) * 0.8; // they start above the level of the path (see `across` below) and lean out only a little
    parts.push(column(4.4 + i * 0.5, 0.46, seed + 7 + i * 3, 20, 12).applyMatrix4(m.makeRotationFromEuler(e.set(0.3, a, 0, 'YXZ')).setPosition(Math.sin(a) * 0.5, y, Math.cos(a) * 0.5)));
  }
  return kit.merged(parts);
}

// ---- the pillars. Each is drawn three times: a dark core whose edge glows where the cluster lights it, and two
// inflated shells that add a soft, wispy glow outside its outline, so the edge is gas, not a surface.
function pillars(w, kit, pal, clear, { sun, hero, from, sG }) {
  const T = THREE, { C } = kit, lp = w.loop, R = w.rand, geos = [pillarGeo(kit, 1.3, 2), pillarGeo(kit, 4.1, 3), pillarGeo(kit, 7.7, 1)];
  const vert = `uniform float uPuff; varying vec3 vW, vN, vO; varying vec2 vUv; varying float vSeed;
    void main() { vUv = uv; vO = position; vec4 p = vec4(position + normal * uPuff, 1.); vec3 n = normal; vSeed = 0.;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n; vSeed = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      #endif
      p = modelMatrix * p; vN = normalize(mat3(modelMatrix) * n); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;
  const pre = 'uniform vec3 uGold, uTeal, uRose, uSun, uHaze, uFloor, uDark, uDark2; uniform float uK; varying float vSeed;';
  // distance turns a pillar to haze, and its foot sinks into the cloud bank
  const depth = 'float dist = distance(vW, cameraPosition), air = exp(-dist * .00022), sunk = smoothstep(-140., -640., vW.y);';
  const core = kit.glowMat(w, `
    vec3 n = normalize(vN), v = normalize(vW - cameraPosition); float fres = 1. - clamp(-dot(n, v), 0., 1.), lit = clamp(dot(n, uSun) * .5 + .5, 0., 1.), side = smoothstep(.35, .9, lit);
    float tex = fb(vO * vec3(1.3, .45, 1.3) + vSeed * 20.); ${depth}
    vec3 c = mix(uDark, uDark2, tex) * (.5 + .8 * lit) + mix(uRose, uTeal, tex) * .03 * (1. - lit); // dark gas; the shadowed side takes the colour of the gas round it
    c += uGold * side * side * .09 * (.4 + tex); // the lit face: dusty gold-brown
    c += uGold * pow(fres, 3.5) * (.06 + 1.1 * side) * (.5 + tex); // the rim: gas boiling off where the cluster's light strikes
    c += mix(uTeal, uRose, tex) * pow(fres, 4.) * .12 * (1. - side); // the far side's rim glows with the gas behind it
    c += uGold * smoothstep(.55, 1., vUv.y) * pow(lit, 4.) * smoothstep(.5, .72, tex) * .5; // hot patches on the head
    c = mix(mix(uHaze, c, air), uFloor, sunk);
    gl_FragColor = vec4(c, 1.);`, { ...pal, uPuff: { value: 0 }, uK: { value: 1 }, uDark: { value: C('#120c0c') }, uDark2: { value: C('#2a1a12') } }, { pre, vert, p: { fog: false } });
  const shell = (puff, k, lo, hi) => kit.glowMat(w, `
    vec3 n = normalize(vN), v = normalize(vW - cameraPosition); float e = abs(dot(n, v)), side = smoothstep(.35, .9, clamp(dot(n, uSun) * .5 + .5, 0., 1.));
    float wisp = fb(vW * .011 + vec3(0., -uT * .012, 0.) + vSeed * 9.); ${depth}
    float edge = pow(smoothstep(0., ${lo}, e), 1.5) * (1. - smoothstep(${lo}, ${hi}, e)) * smoothstep(.3, .7, wisp + side * .2);
    gl_FragColor = vec4(mix(mix(uRose, uTeal, wisp) * .35, uGold * .6, side) * edge * uK * air * (1. - sunk), 1.);`, { ...pal, uPuff: { value: puff }, uK: { value: k } }, { pre, vert, p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } });
  const glow = shell(0.1, 0.45, '.22', '.5'), halo = shell(0.4, 0.18, '.3', '.7');

  // every pillar leans toward the cluster that is eating it away
  const axis = new V(0, 1, 0).addScaledVector(sun, 0.42).normalize(), lean = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis), P = new V(), fr = { R: new V(), T: new V(), U: new V() };
  const fits = (base, r, k) => { for (let t = 0.02; t <= 1; t += 0.04) if (clear(P.copy(base).addScaledVector(axis, t * 16 * r * k)) < r * 1.75 + 8) return false; return true; };
  // not in the hero star's line of sight from the approach
  const hides = (c, r) => { P.subVectors(c, from); const along = P.dot(hero); return along > 0 && P.addScaledVector(hero, -along).length() < r * 2.2 + 50; };
  const list = [[], [], []];
  const stand = (c, r, k, across, g, guard = true) => { // c: where its axis crosses the level of the path
    const base = c.clone().addScaledVector(axis, -across * 16 * r * k); if (guard && hides(c, r)) return false; if (!fits(base, r, k)) return false;
    list[g].push({ base, r, k, turn: R() * 6.283 }); return true;
  };
  // beside the path: [metres along the lap, side, radius, height factor]. The first two are the gateway of the great frame.
  const beside = [[sG, -1, 42, 1.15], [sG, 1, 38, 1.3], [sG - 250, 1, 28, 1], [sG + 260, -1, 46, 1.1], [sG + 470, 1, 40, 1.2], [sG + 700, -1, 34, 1.25],
    [2100, 1, 36, 1.1], [2310, -1, 40, 1.2], [2700, -1, 44, 1.15], [2700, 1, 36, 1.3], [3000, 1, 48, 1.05], [3250, -1, 38, 1.2], [3470, 1, 42, 1.1], [3470, -1, 34, 1.3],
    [3860, -1, 40, 1.1], [4250, -1, 44, 1.2], [4250, 1, 36, 1.1], [4480, 1, 34, 1.25], [4800, -1, 38, 1.15], [4950, 1, 42, 1.1], [250, -1, 40, 1.2], [520, 1, 36, 1.1]];
  beside.forEach(([s, side, r, k], i) => {
    lp.pos(s, 0, 0, P, fr); const at = P.clone(), out = fr.R.clone().multiplyScalar(side); out.addScaledVector(axis, -out.dot(axis)).normalize(); // straight out from the path, square to the pillar
    for (let off = 52 + r * 1.75; off < 330; off += 12) if (stand(at.clone().addScaledVector(out, off), r, k, 0.36 + 0.1 * ((i * 0.37) % 1), i % 3, i > 1)) break;
  });
  // the forest beyond: bigger ones, further off, all round the lap
  const mid = new T.Box3().setFromPoints(lp.P).getCenter(new V());
  for (let i = 0, made = 0; i < 80 && made < 9; i++) {
    const a = R() * 6.283, d = 380 + 1250 * R(), r = 60 + 60 * R(); P.set(mid.x + Math.cos(a) * d, mid.y + (R() - 0.5) * 160, mid.z + Math.sin(a) * d);
    if (clear(P) >= 256 && stand(P.clone(), r, 0.9 + 0.4 * R(), 0.44, i % 3)) made++;
  }
  const o = new T.Object3D(), raise = (parent, items, g, order) => {
    if (!items.length) return;
    for (const [mat, ro] of [[core, order], [glow, 2], [halo, 2]]) {
      const m = new T.InstancedMesh(geos[g], mat, items.length);
      items.forEach((it, i) => { o.position.copy(it.base); o.quaternion.copy(lean).multiply(new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), it.turn)); o.scale.set(it.r, it.r * it.k, it.r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; m.renderOrder = ro; parent.add(m);
    }
  };
  list.forEach((items, g) => raise(w.scene, items, g, 0));
  // giants on the horizon: these ride with the camera. A group of three stands ahead of the start straight.
  const far = [[], [], []];
  [[-0.2, -0.97, 220, 1.1], [-0.02, -1, 180, 1.3], [0.17, -0.98, 150, 1], [0.9, 0.4, 200, 1.1], [-0.3, 0.95, 210, 1.05], [-0.98, 0.1, 170, 1.2]].forEach(([x, z, r, k], i) => {
    const c = new V(x, 0.02, z).normalize(); if (c.dot(hero) > 0.975) return; c.multiplyScalar(4300 + (i % 3) * 320); far[i % 3].push({ base: c.addScaledVector(axis, -0.36 * 16 * r * k), r, k, turn: i * 1.7 });
  });
  far.forEach((items, g) => raise(w.far, items, g, -9));
}

// ---- wisps: soft knots of gas hanging round the path (outside the racing space). They face the camera and
// stream past, which is what gives the gas its depth.
function wisps(w, kit, pal, clear) {
  const P = new V(), n = [1, 2, 3][w.q];
  const list = kit.around(w, { every: 26, tries: n, r: [75, 430], pow: 1.2, keep: (s) => { s.c = 45 + 120 * s.c * s.c; return clear(P.set(s.x, s.y, s.z)) > s.c * 0.5 + 14; } });
  const mat = kit.glowMat(w, `
    vec2 p = vUv * 2. - 1.; float n = fb(vec3(p * 1.5 + vH * 30., vH * 9. + uT * .025));
    float a = smoothstep(1., .1, length(p) + (n - .5) * 1.2) * vF;
    vec3 c = vH < .42 ? uTeal : vH < .78 ? uRose : uGold;
    gl_FragColor = vec4(c * a * (.05 + .08 * n), 1.);`, pal, { pre: 'uniform vec3 uGold, uTeal, uRose; varying float vH, vF;',
    vert: `varying vec3 vW, vN, vO; varying vec2 vUv; varying float vH, vF;
      void main() { vUv = uv; vO = position; vN = normal; vec3 c = instanceMatrix[3].xyz; vW = c; vH = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vec4 mv = modelViewMatrix * vec4(c, 1.); mv.xy += position.xy * length(instanceMatrix[0].xyz); vF = smoothstep(25., 90., -mv.z) * smoothstep(1100., 700., -mv.z); gl_Position = projectionMatrix * mv; }`,
    p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } });
  for (const m of kit.instances(w, new THREE.PlaneGeometry(1, 1), mat, list, (o, s) => o.scale.setScalar(s.c), { range: 1100, chunk: 500, receive: false })) m.renderOrder = 3;
}

// ---- proplyds: new stars still in their cocoons of gas, each blown into a teardrop with its tail streaming away
// from the cluster and a bright arc on the side that faces it
function proplyds(w, kit, pal, clear) {
  const P = new V(), list = kit.around(w, { every: 30, tries: 2, r: [80, 420], pow: 1.2, zone: ['nursery'], keep: (s) => clear(P.set(s.x, s.y, s.z)) > 60 });
  const n = list.length; if (!n) return;
  const pos = new Float32Array(n * 12), quad = new Float32Array(n * 8), tag = new Float32Array(n * 8), idx = [];
  list.forEach((s, i) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], j) => { pos.set([s.x, s.y, s.z], i * 12 + j * 3); quad.set([x, y], i * 8 + j * 2); tag.set([9 + 22 * s.a, s.b], i * 8 + j * 2); }); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aQ', new THREE.BufferAttribute(quad, 2)); g.setAttribute('aS', new THREE.BufferAttribute(tag, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...pal, uT: w.u.uT }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aQ, aS; uniform vec3 uSun; varying vec2 vQ; varying float vS;
      void main() { vQ = aQ; vS = aS.y; vec3 ax = -uSun, side = normalize(cross(ax, cameraPosition - position) + vec3(1e-4)); // the long way lies along the cluster's light, the short way faces you
        gl_Position = projectionMatrix * viewMatrix * vec4(position + ax * (aQ.y * aS.x * 1.7) + side * (aQ.x * aS.x), 1.); }`,
    fragmentShader: `uniform vec3 uGold, uTeal, uRose; uniform float uT; varying vec2 vQ; varying float vS;
      void main() { vec2 p = vQ, h = p - vec2(0., -.5); float hl = length(h), tail = smoothstep(1., -.5, p.y), wd = mix(.05, .4, tail * tail);
        float body = p.y > -.5 ? smoothstep(wd, wd * .3, abs(p.x)) * tail : smoothstep(.42, .22, hl);
        float arc = smoothstep(.45, .38, hl) * smoothstep(.24, .38, hl) * smoothstep(.12, -.3, h.y);
        float disc = smoothstep(.05, .02, abs(h.y)) * smoothstep(.2, .14, abs(h.x));
        vec3 c = mix(uTeal, uRose, vS) * body * .2 + uGold * arc * 1.5 + vec3(.85, .93, 1.) * exp(-hl * hl * 300.) * 3. * (1. - disc) * (.85 + .15 * sin(uT * 3. + vS * 50.));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; m.renderOrder = 4; w.scene.add(m);
}

// ---- crystal: shoals of it round the crystal decks, loose shards everywhere else. Faceted and glassy, each lit
// from inside in gold, teal or rose, turning slowly.
function crystals(w, kit, clear) {
  const { C } = kit, P = new V(), amount = [1, 2, 3][w.q];
  const gem = kit.std(w, '#dceff0', { roughness: 0.14, metalness: 0, flatShading: true, envMapIntensity: 2 }, { key: 'nb-gem',
    uniforms: { uG1: { value: C(GOLD) }, uG2: { value: C(TEAL) }, uG3: { value: C(ROSE) } }, vpars: 'varying float vHue;', fpars: 'varying float vHue; uniform vec3 uG1, uG2, uG3; vec3 gC;',
    vert: `
#ifdef USE_INSTANCING
      { float tH = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453); vHue = tH;
        vec3 tA = normalize(vec3(tH - .5, fract(tH * 7.3) - .5, .35)); float tW = uT * .22 * (.3 + tH), tC = cos(tW), tS = sin(tW);
        transformed = transformed * tC + cross(tA, transformed) * tS + tA * dot(tA, transformed) * (1. - tC); }
#else
      vHue = .5;
#endif`,
    // you look into the facets that face you (the colour inside) and off the ones that do not
    color: `{ float gF = abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))); gC = vHue < .4 ? uG2 : vHue < .74 ? uG1 : uG3;
      diffuseColor.rgb = mix(vec3(.9), gC * .6, .45 + .5 * gF * gF); }`,
    emissive: `{ float gR = 1. - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += gC * (pow(gR, 2.5) * .9 + .22 + .1 * sin(uT * (.6 + vHue) + vHue * 40.)); }` });
  // a shard is a crystal with a point at both ends; a shoal piece is a few of them grown from one root
  const shard = kit.merged([kit.crystal(1, 0.3, 6), kit.crystal(0.7, 0.3, 6).rotateX(Math.PI)]);
  const R = w.rand, up = new V(0, 1, 0), dir = new V(), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), spray = [];
  for (let i = 0; i < 7; i++) { dir.set(R() - 0.5, R() * 0.9 + 0.1, R() - 0.5).normalize(); spray.push(kit.crystal(0.5 + R() * 0.7, 0.1 + R() * 0.1, 6).applyMatrix4(m4.makeRotationFromQuaternion(qt.setFromUnitVectors(up, dir)))); }
  const near = (o) => kit.around(w, { ...o, keep: (s) => { s.c = o.size(s.c); return clear(P.set(s.x, s.y, s.z)) > s.c * 1.5; } });
  const put = (o, s) => { o.scale.set(s.c * (0.7 + 0.6 * s.a), s.c, s.c * (0.7 + 0.6 * s.b)); o.rotation.set(s.a * 6.283, s.rot, s.b * 6.283); };
  kit.instances(w, kit.merged(spray), gem, near({ every: 5, tries: amount, r: [31, 170], pow: 1.7, zone: ['crystal'], size: (u) => 3 + 16 * u * u }), put, { range: 1500, chunk: 300, receive: false });
  kit.instances(w, shard, gem, near({ every: 7, tries: amount, r: [32, 150], pow: 1.6, zone: ['crystal', 'outpost'], size: (u) => 2 + 9 * u * u }), put, { range: 1100, chunk: 300, receive: false });
  kit.instances(w, shard, gem, near({ every: 18, tries: amount, r: [58, 260], pow: 1.4, zone: ['pillars', 'nursery', ''], size: (u) => 2.5 + 12 * u * u * u }), put, { range: 1300, chunk: 400, receive: false });
}

// ---- the outpost at the start: ribs over the straight, and a lighthouse standing off to one side
const made = new WeakMap(); // per world: what the ribs are made of
function outpost(w, kit) {
  const T = THREE, lp = w.loop, wd = lp.sample(0).w;
  const hull = kit.std(w, '#3d5258', { roughness: 0.4, metalness: 0.6 }, { key: 'nb-hull', color: '{ vec3 hP = vOp * .16 + .5; diffuseColor.rgb *= .8 + .3 * hs(floor(hP) + 3.); }' });
  const lamp = new T.MeshBasicMaterial({ color: kit.hdr(look.glow, 1.5) }), lit = [];
  made.set(w, { hull, lamp });
  for (const s of [-150, 110]) { const g = new T.Group(); w.place(g, s, 0, 0); w.scene.add(g); arch(w, g, wd, kit); }
  // the lighthouse: a spindle with a slowly turning ring and a lamp at its head
  const g = new T.Group(), ring = new T.Group(); w.place(g, 40, wd + 74, 6); w.scene.add(g); g.add(ring);
  kit.add(g, new T.CylinderGeometry(3.2, 5.5, 96, 10), hull).castShadow = true; kit.add(g, new T.SphereGeometry(5, 16, 10), lamp).position.y = 52;
  kit.add(ring, new T.TorusGeometry(24, 2.4, 8, 40).rotateX(Math.PI / 2), hull); kit.add(ring, new T.TorusGeometry(24, 0.5, 6, 40).rotateX(Math.PI / 2).translate(0, 2.7, 0), lamp);
  for (let i = 0; i < 3; i++) kit.add(ring, new T.BoxGeometry(21, 1.4, 1.8).translate(13, 0, 0).rotateY(i * 2.094), hull);
  for (const y of [-30, -8, 20]) kit.add(g, new T.CylinderGeometry(4.6, 4.6, 1, 16, 1, true).translate(0, y, 0), lamp);
  ring.position.y = 8; w.tick.push((t) => { ring.rotation.y = t * 0.15; });
  g.updateMatrixWorld(true); for (const y of [56, -50]) lit.push(new V(0, y, 0).applyMatrix4(g.matrixWorld));
  kit.lights(w, lit, look.glow, 7, 2.6, 0);
}

// A rib: an arch of dark alloy over the deck with a line of gold light under it and a spray of crystal at each foot.
export function arch(w, g, wd, kit) {
  const T = THREE, { hull, lamp } = made.get(w), R = wd + 11;
  kit.add(g, new T.TorusGeometry(R, 1.5, 8, 40, Math.PI), hull).castShadow = true; kit.add(g, new T.TorusGeometry(R - 1.7, 0.13, 6, 48, Math.PI), lamp);
  for (const sd of [-1, 1]) { const f = kit.add(g, new T.CylinderGeometry(1.8, 3, 9, 8), hull); f.position.set(sd * R, -4.5, 0); const c = kit.add(g, new T.OctahedronGeometry(2.2, 0), lamp); c.position.set(sd * R, -11, 0); c.scale.y = 1.8; }
}
