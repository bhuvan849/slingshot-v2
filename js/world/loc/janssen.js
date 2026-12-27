// 55 Cancri e, Janssen Forge. An island of black basalt in a sea of lava, under a huge white-orange star that hangs
// low in the smoke. The lap starts among the forge works, crosses a field of cooled lava, threads a forest of giant
// diamond crystals, jumps a fjord where a lava river falls into the sea, and comes home along the shore: there the
// crust has set into a shelf of black glass that mirrors the star, the crystals and the glow.
import * as THREE from 'three';
import { fbm2, noise2, smooth, clamp, lerp } from '../../util.js';

export const look = {
  top: '#0a0407', mid: '#2a0b10', hor: '#a83c18', low: '#3a0d08',
  sun: '#ffb478', sunDir: [-0.9, 0.2, -0.38], sunK: 2, amb: 0.85, skyFill: '#3e1b28', groundFill: '#7e2c13',
  stars: 0.14, haze: 0.22, disc: 0.15, cloud: 0.6, cloudc: '#4c1f1b',
  fog: 0.00048, fogc: '#3d140f', fogY: 25, fogH: 0.015, envK: 0.55, expo: 1,
  // a dark deck with a cool edge reads against any amount of glow
  track: '#121016', edge: '#6fe6ff', glow: '#7deaff', pad: '#b8ff6a', deckMirror: 0.6, deckRough: 0.6, // satin: the star is low and often dead ahead
  prop: '#2a1c22', rock: '#1d1519', wash: '#ff9450', accent: '#6fe6ff',
  ambient: { color: '#ff8a3a', size: 0.16, count: 1000, drift: [2.5, 5, 1], twinkle: 1, glow: 2.4, box: 150 }, // embers on the updraught
  ui: '#3d0e12', ink: '#fff0d8', on: '#04222a',
};

const V3 = THREE.Vector3;
const LAVA = 13; // level of the sea of lava, and of the lakes
const BED = LAVA - 7;

// The coast, walked with the sea on the right: south shore west to east, up the east side, back along the north.
// The deck runs just offshore from lap fraction 0.60 to 0.93.
const COAST = [
  [-4200, 1900], [-2200, 1250], [-900, 860], [-250, 705], [60, 640], [150, 585], [300, 560], [420, 508], [520, 452], [610, 440], [700, 478], [790, 524], [890, 540], [990, 522],
  [1085, 490], [1170, 444], [1240, 384], [1300, 308], [1335, 220], [1347, 120], [1375, 30], [1440, -40], [1480, -170], [1440, -330], [1330, -470], [1150, -600], [900, -700],
  [500, -790], [0, -860], [-600, -1000], [-2000, -1500], [-4200, -2600],
];
const LAKES = [[270, 90, 185], [1130, 200, 130]]; // [x, z, radius]: calderas open to the sea below, so their lava stands at sea level
const FJORD = [[1085, -640, 60], [1075, -420, 48], [1068, -250, 42], [1071, -156, 40], [1086, -98, 38]]; // [x, z, half-width], from the sea to its head; the jump crosses it
// Rivers of lava on the land, each from a vent or crater to a lake or the shore: [half-width, [x, z]...]
const RIVERS = [
  [11, [420, -400], [360, -280], [300, -150], [290, -100]], // out of the hairpin into the west lake
  [9, [-300, 60], [-120, 30], [0, 12], [100, 40]], // under the start straight into the west lake
  [10, [10, -420], [110, -500], [170, -620], [200, -770]], // across the lava field to the north shore
  [12, [780, -350], [790, -200], [770, -60], [720, 80], [700, 190], [680, 300], [640, 400], [618, 430]], // from the cone, through the crystals, over the cliff by the shore run
  [13, [1165, 60], [1125, -20], [1092, -84]], // the one that feeds the great fall at the head of the fjord
];
const CONES = [[-900, -100, 430, 330], [780, -380, 150, 95], [-700, -700, 300, 220]]; // [x, z, radius, height]

// ---------------------------------------------------------------------------------------------- the map of the lava
// A grid over the whole place: how far each point is from the nearest lava (negative when over it), how hot the
// ground is (rivers, craters), and whether it lies in a lake. Both the land model and the shaders read it.
function buildSea(mid) {
  const half = 3700, n = 512, size = 2 * half, cell = size / n, x0 = mid.x - half, z0 = mid.z - half, REACH = 420;
  const E = new Float32Array(n * n), H = new Float32Array(n * n), lake = new Uint8Array(n * n);
  const cx = (i) => x0 + (i + 0.5) * cell, cz = (q) => z0 + (q + 0.5) * cell, col = (x) => Math.floor((x - x0) / cell), lim = (i) => clamp(i, 0, n - 1);
  const coast = new THREE.CatmullRomCurve3(COAST.map(([x, z]) => new V3(x, 0, z)), false, 'centripetal').getSpacedPoints(520);
  // land or sea: fill the land, which is everything between the coast and the far west, one row at a time
  const poly = [...coast, new V3(-9000, 0, coast[coast.length - 1].z), new V3(-9000, 0, coast[0].z)], xs = [];
  for (let q = 0; q < n; q++) {
    const z = cz(q); xs.length = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (a.z > z !== b.z > z) xs.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i < n; i++) { const x = cx(i); let inside = false; for (let k = 0; k + 1 < xs.length; k += 2) if (x >= xs[k] && x < xs[k + 1]) inside = true; E[q * n + i] = inside ? REACH : -REACH; }
  }
  // near the coast, the true distance to it
  const near = (ax, az, bx, bz, r, fn) => { // calls fn(cell index, distance to the segment, position along it) for every cell within r
    const ex = bx - ax, ez = bz - az, len2 = ex * ex + ez * ez || 1;
    for (let q = lim(Math.floor((Math.min(az, bz) - r - z0) / cell)); q <= lim(Math.ceil((Math.max(az, bz) + r - z0) / cell)); q++)
      for (let i = lim(col(Math.min(ax, bx) - r)); i <= lim(col(Math.max(ax, bx) + r) + 1); i++) {
        const px = cx(i), pz = cz(q), t = clamp(((px - ax) * ex + (pz - az) * ez) / len2, 0, 1), d = Math.hypot(px - ax - ex * t, pz - az - ez * t); if (d < r) fn(q * n + i, d, t);
      }
  };
  for (let j = 0; j + 1 < coast.length; j++) near(coast[j].x, coast[j].z, coast[j + 1].x, coast[j + 1].z, REACH, (k, d) => { if (d < Math.abs(E[k])) E[k] = Math.sign(E[k]) * d; });
  // the lakes (ragged circles) and the fjord are lava too
  for (const [lx, lz, r] of LAKES) near(lx, lz, lx, lz, r * 1.3 + REACH, (k, d) => {
    const a = Math.atan2(cz(Math.floor(k / n)) - lz, cx(k % n) - lx), e = d - r * (0.86 + 0.28 * noise2(Math.cos(a) * 1.6 + lx, Math.sin(a) * 1.6 + lz));
    if (e < E[k]) { E[k] = e; if (e < 0) lake[k] = 255; }
  });
  for (let j = 0; j + 1 < FJORD.length; j++) { const a = FJORD[j], b = FJORD[j + 1]; near(a[0], a[1], b[0], b[1], 70 + REACH, (k, d, t) => { const e = d - lerp(a[2], b[2], t); if (e < E[k]) { E[k] = e; if (e < 0) lake[k] = 130; } }); }
  // heat: the rivers, and the floors of the craters
  const rivers = RIVERS.map(([hw, ...pts]) => ({ hw, pts: new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z)), false, 'centripetal').getSpacedPoints(Math.ceil(pts.length * 24)) }));
  for (const { hw, pts } of rivers) for (let j = 0; j + 1 < pts.length; j++) near(pts[j].x, pts[j].z, pts[j + 1].x, pts[j + 1].z, hw + 20, (k, d) => { H[k] = Math.max(H[k], 1 - smooth(hw - 1, hw + 18, d)); });
  for (const [x, z, r] of CONES) near(x, z, x, z, r * 0.2, (k, d) => { H[k] = Math.max(H[k], 1 - smooth(r * 0.08, r * 0.15, d)); });

  const at = (A, x, z) => { // bilinear; beyond the grid the edge value carries on (sea stays sea)
    const fx = clamp((x - x0) / cell - 0.5, 0, n - 1.001), fz = clamp((z - z0) / cell - 0.5, 0, n - 1.001), i = Math.floor(fx), q = Math.floor(fz), a = fx - i, b = fz - q, k = q * n + i;
    return lerp(lerp(A[k], A[k + 1], a), lerp(A[k + n], A[k + n + 1], a), b);
  };
  const data = new Uint8Array(n * n * 4);
  for (let k = 0; k < n * n; k++) { data[k * 4] = clamp(-E[k] / 2, 0, 255); data[k * 4 + 1] = H[k] * 255; data[k * 4 + 2] = lake[k]; data[k * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { edge: (x, z) => at(E, x, z), heat: (x, z) => at(H, x, z), rivers, uniforms: { tMap: { value: tex }, uMap: { value: new THREE.Vector3(x0, z0, 1 / size) } }, tex };
}
const MAP_PARS = 'uniform sampler2D tMap; uniform vec3 uMap;'; // r: metres offshore / 510, g: heat, b: lake
const MAP_AT = 'texture2D(tMap, (vWp.xz - uMap.xy) * uMap.z)';

// ---------------------------------------------------------------------------------------------- the land
const maxFilter = (a, r) => a.map((_, i) => { let m = -Infinity; for (let j = -r; j <= r; j++) m = Math.max(m, a[(i + j + a.length) % a.length]); return m; });
const boxFilter = (a, r) => a.map((_, i) => { let s = 0; for (let j = -r; j <= r; j++) s += a[(i + j + a.length) % a.length]; return s / (2 * r + 1); });

// Returns { model(x, z): height of the land, clear(u): how far under the deck the ground lies at lap fraction u }.
function buildLand(w, sea) {
  const lp = w.loop, N = lp.N, P = new V3();
  // The racing space under each sample (deck edges dip on banked bends; rails; ships up to 6 m off the surface):
  // the ground stays 4.5 m below all of it.
  const drop = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = i * lp.ds, wd = lp.w[i]; let lo = Infinity;
    for (const [x, h] of [[-wd, 0], [wd, 0], [-wd - 0.9, 2.6], [wd + 0.9, 2.6], [-wd, 6], [wd, 6]]) lo = Math.min(lo, lp.pos(s, x, h, P).y);
    drop[i] = lp.P[i].y - lo;
  }
  const need = boxFilter(maxFilter(drop, 8), 6).map((v) => v + 4.5);
  // Where the deck is over land, the land follows it (spread outward by inverse-distance weighting).
  const anchors = [];
  for (let i = 0; i < N; i += 6) { const p = lp.P[i]; if (sea.edge(p.x, p.z) > 34) anchors.push(p.x, p.z, p.y - need[i] - 0.5); }
  const half = 3700, cell = 60, n = Math.ceil((2 * half) / cell) + 1, x0 = w.field.mid.x - half, z0 = w.field.mid.z - half, G = new Float32Array(n * n), D = new Float32Array(n * n);
  for (let q = 0; q < n; q++) for (let i = 0; i < n; i++) {
    const px = x0 + i * cell, pz = z0 + q * cell; let sw = 0, sv = 0, dm = Infinity;
    for (let a = 0; a < anchors.length; a += 3) { const d2 = (px - anchors[a]) ** 2 + (pz - anchors[a + 1]) ** 2 + 1600, wt = 1 / (d2 * Math.sqrt(d2)); sw += wt; sv += wt * anchors[a + 2]; if (d2 < dm) dm = d2; }
    G[q * n + i] = sv / sw; D[q * n + i] = Math.sqrt(dm - 1600);
  }
  const at = (A, fx, fz) => { const i = Math.floor(fx), q = Math.floor(fz), a = fx - i, b = fz - q, k = q * n + i; return lerp(lerp(A[k], A[k + 1], a), lerp(A[k + n], A[k + n + 1], a), b); };

  const model = (x, z) => {
    const e = sea.edge(x, z); if (e < -26) return BED;
    // a plateau of old flows, ridged where they piled up
    let h = 34 + 40 * fbm2(x * 0.0017 + 3, z * 0.0017 + 8) + 24 * (1 - Math.abs(2 * fbm2(x * 0.004 + 11, z * 0.004 + 5) - 0.94)) ** 2;
    const fx = (x - x0) / cell, fz = (z - z0) / cell, inside = fx >= 0 && fz >= 0 && fx < n - 1 && fz < n - 1, far = inside ? at(D, fx, fz) : 1e4;
    if (far < 700) h = lerp(at(G, fx, fz), h, smooth(200, 700, far));
    for (const [cx, cz, r, top] of CONES) { // volcanoes: concave flanks, a crater in the top
      const q = Math.hypot(x - cx, z - cz) / r; if (q < 1) h += top * (Math.pow(1 - q, 1.4) - 0.3 * (1 - smooth(0.05, 0.16, q))) * smooth(120, 260, far);
    }
    h -= 4 * sea.heat(x, z); // rivers run in shallow channels
    return lerp(BED, h, smooth(-26, 24, e)) + (noise2(x * 0.03, z * 0.03) - 0.5) * 4 * smooth(10, 60, e); // sea cliffs
  };
  const clr = new Float32Array(N);
  for (let i = 0; i < N; i++) clr[i] = Math.max(need[i], lp.P[i].y - model(lp.P[i].x, lp.P[i].z));
  const clrS = boxFilter(maxFilter(clr, 4), 4);
  return { model, clear: (u) => clrS[Math.min(N - 1, Math.round(u * N))] };
}

// ---------------------------------------------------------------------------------------------- shaders
// Molten rock by temperature: dull red, orange, yellow-white at the hottest. Only the hottest blooms.
const LAVA_GLSL = `vec3 jLavaC(float heat) {
  vec3 c = mix(vec3(.5, .045, .01), vec3(1.7, .48, .07), smoothstep(.25, .7, heat));
  return mix(c, vec3(2.7, 1.6, .5), smoothstep(.7, .95, heat));
}`;
// The sheet of lava: `color` decides what is crust and what is melt, `final` mirrors the world in the crust and
// makes the melt glow. (The kit's own mirror blend is switched off with k: 0.)
const SHEET_COLOR = `vec4 jm = ${MAP_AT}; float jOff = jm.r * 510., jLake = jm.b;
  float jA = ns(vec3(vWp.xz * .011 + uT * .0025, 1.)), jB = ns(vec3(vWp.xz * .034 - uT * .004, 5.)), jM = .55 * jA + .45 * jB;
  float jOut = smoothstep(30., 260., jOff);                                   // 0 on the shelf of black glass by the shore, 1 out at sea
  // The crust is cracked into plates: a wide net of cracks and a fine one, each the line where a noise crosses one
  // half. Dividing by the noise's slope turns "how far from one half" into "how many metres from the line", so the
  // cracks keep an even width instead of swelling into pools wherever the noise runs flat. Far away, where a crack
  // is thinner than a pixel, it is dimmed instead of being left to shimmer.
  float jPx = length(fwidth(vWp.xz)) + 1e-4;                                  // metres across one pixel, here
  float jD1 = abs(jA - .5) / (length(vec2(dFdx(jA), dFdy(jA))) / jPx + 1e-5), jD2 = abs(jM - .5) / (length(vec2(dFdx(jM), dFdy(jM))) / jPx + 1e-5);
  float jW1 = mix(1.1, 3.2, jOut), jW2 = mix(.7, 2., jOut);
  float jNet = max((1. - smoothstep(jW1 - jPx, jW1 + jPx, jD1)) * clamp(1.5 * jW1 / jPx, 0., 1.), .8 * (1. - smoothstep(jW2 - jPx, jW2 + jPx, jD2)) * clamp(1.5 * jW2 / jPx, 0., 1.));
  // here and there the crust has foundered and the melt lies open: seldom by the shore, often in the lakes
  float jOpen = smoothstep(.64 - .26 * jLake, .74 - .26 * jLake, .6 * ns(vec3(vWp.xz * .0045, 9.)) + .4 * jA) * max(jOut, jLake);
  jLava = clamp(max(jNet, jOpen), 0., 1.);
  jHeat = clamp(mix(.05 + .35 * jB + .14 * jLake, .48 + .42 * jB, jNet), 0., 1.); // open melt is a dull red that does not bloom; the cracks run hotter
  diffuseColor.rgb = vec3(.01, .009, .012);
  wob *= mix(1., 6., jOpen);`;
const SHEET_FINAL = `
  if (uReflOn > .5) {
    vec4 rq = uReflM * vec4(vWp + wob, 1.);
    if (rq.w > .001) {
      float fr = pow(1. - clamp(dot(normalize(cameraPosition - vWp), vec3(0., 1., 0.)), 0., 1.), 4.);
      vec2 ruv = rq.xy / rq.w; float edge = smoothstep(0., .04, ruv.x) * smoothstep(1., .96, ruv.x) * smoothstep(0., .04, ruv.y) * smoothstep(1., .96, ruv.y);
      vec3 rc = clamp(texture2D(tRefl, clamp(ruv, 0., 1.)).rgb, 0., 40.);
      rc *= .6 / (1. + .8 * dot(rc, vec3(.3, .5, .2))); // black glass: it mirrors everything darkly, and even the star only as a deep glow
      outgoingLight = mix(outgoingLight, outgoingLight * .4 + rc, edge * mix(.3, 1., fr) * (1. - jLava));
    }
  }
  outgoingLight = mix(outgoingLight, jLavaC(jHeat), jLava);`;

// ---------------------------------------------------------------------------------------------- shapes
const rnd = (seed) => { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; }; // for shapes, which are the same for everyone
function crystalCluster(kit, seed, count) { // one tall crystal and a spray of shorter ones leaning out from its foot; about 1 unit tall
  const r = rnd(seed), parts = [];
  for (let i = 0; i < count; i++) {
    const h = i ? 0.3 + r() * 0.45 : 1, g = kit.crystal(h, h * (0.1 + r() * 0.05), 6), az = r() * 6.283, lean = i ? 0.25 + r() * 0.55 : (r() - 0.5) * 0.16;
    parts.push(g.rotateZ(lean).rotateY(az).translate(Math.sin(az) * -0.04 * i, -0.03, Math.cos(az) * 0.04 * i));
  }
  return kit.merged(parts);
}
function columnPatch(seed) { // basalt columns: a honeycomb of hexagonal prisms of uneven height; about 1 unit tall and wide
  const r = rnd(seed), parts = [];
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    const x = (u + v * 0.5) * 0.174, z = v * 0.15, d = Math.hypot(x, z); if (d > 0.5) continue;
    const h = (0.35 + 0.65 * r()) * (1 - d * 0.9); parts.push(new THREE.CylinderGeometry(0.1, 0.1, h + 0.3, 6).translate(x, h / 2 - 0.15, z));
  }
  return parts;
}
function spatterCone() { // a small vent: steep cinder walls round a throat
  const pts = [[1, 0], [0.62, 0.55], [0.42, 0.96], [0.32, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 14);
}

// The forge works: every building is pushed, already in place, into one list of dark steel and one of glowing parts,
// so that the whole complex costs two draw calls.
function forgeParts(kit) {
  const steel = [], hot = [], m = new THREE.Matrix4(), T = THREE;
  const put = (list, g, c) => list.push(kit.tint(g, c).applyMatrix4(m));
  const at = (x, y, z, rot = 0, k = 1) => m.compose(new V3(x, y, z), new T.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rot), new V3(k, k, k));
  const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z), cyl = (r0, r1, h, x, y, z, n = 12) => new T.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z);
  return {
    steel, hot, flames: [],
    hall(x, y, z, rot, k = 1) { // a casting hall: buttressed walls, a clerestory, slit windows full of firelight
      at(x, y, z, rot, k); put(steel, box(34, 22, 64, 0, 9, 0), '#1b171c'); put(steel, box(16, 7, 58, 0, 23, 0), '#141116');
      for (let i = -2; i <= 2; i++) for (const sd of [-1, 1]) { put(steel, box(2.4, 24, 3, sd * 17.6, 10, i * 14), '#261e24'); if (i < 2) put(hot, box(0.6, 8, 5, sd * 17.2, 9, i * 14 + 7), '#ffa24a'); }
      put(hot, box(16.6, 1.1, 58.6, 0, 24.5, 0), '#ff8a36'); put(hot, box(10, 9, 0.6, 0, 5, 32.2), '#ffd08a');
    },
    stack(x, y, z, h) { // a chimney with two warning bands, burning off gas at the top
      at(x, y, z); put(steel, cyl(2.3, 4.4, h, 0, -4, 0), '#19151a'); for (const f of [0.62, 0.86]) put(hot, cyl(lerp(4.4, 2.3, f) + 0.25, lerp(4.4, 2.3, f) + 0.25, 1.1, 0, h * f - 4, 0), '#ff7a2c');
      this.flames.push([x, y + h - 4, z, 7 + h * 0.06]);
    },
    furnace(x, y, z, k = 1) { // the blast furnace: the tallest thing in the works
      at(x, y, z, 0, k); let yy = -6;
      for (const [r0, r1, h, c] of [[22, 22, 34, '#1d181d'], [14, 22, 44, '#17131a'], [14, 14, 40, '#1d181d'], [6, 14, 20, '#17131a'], [6, 6, 16, '#141116']]) {
        put(steel, cyl(r0, r1, h, 0, yy, 0, 16), c); put(steel, cyl(r1 + 3, r1 + 3, 1.4, 0, yy, 0, 16), '#2a2228'); put(hot, cyl(r1 + 0.3, r1 + 0.3, 1.6, 0, yy + 3.5, 0, 16), '#ff8a36'); yy += h;
      }
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.6; put(steel, new T.CylinderGeometry(2.2, 2.2, 96, 8).rotateZ(0.16).rotateY(a).translate(Math.sin(a + 1.571) * 24, 52, Math.cos(a + 1.571) * 24), '#231c22'); }
      this.flames.push([x, y + (yy - 6) * k, z, 16 * k]);
    },
    crane(x, y, z, rot) { // a gantry crane with a ladle of melt on the hook
      at(x, y, z, rot); for (const sd of [-1, 1]) put(steel, box(2.2, 50, 2.2, sd * 17, 23, 0), '#241d22');
      put(steel, box(40, 3, 3.4, 0, 48, 0), '#2a2228'); put(steel, box(4, 3, 4.4, 5, 45, 0), '#141116'); put(steel, box(0.4, 18, 0.4, 5, 35, 0), '#141116');
      put(steel, cyl(4.2, 3.2, 6, 5, 20, 0), '#1b171c'); put(hot, cyl(3.7, 3.7, 0.5, 5, 26, 0), '#ffd08a');
    },
    crucible(x, z, top) { // a platform on legs in the lava, pouring from a great crucible; top = height of its deck
      at(x, 0, z); const hh = top - BED;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(steel, box(3, hh, 3, sx * 12, BED + hh / 2, sz * 12), '#241d22');
      put(steel, box(32, 3, 32, 0, top, 0), '#1b171c'); put(steel, cyl(10, 7, 11, 0, top + 1.5, 0, 14), '#141116'); put(hot, cyl(9.2, 9.2, 0.6, 0, top + 12.2, 0, 14), '#ffd08a');
      put(hot, box(1.8, top + 6 - LAVA, 1.8, 11.2, (top + 6 + LAVA) / 2, 0), '#ffb45a'); put(steel, box(4, 1.2, 2.6, 10, top + 6.4, 0), '#141116');
      for (const sd of [-1, 1]) put(hot, box(32.4, 0.5, 0.5, 0, top + 1.8, sd * 16), '#ff7a2c');
    },
  };
}

// ---------------------------------------------------------------------------------------------- far things
// The skyline, painted on a ring at the horizon: two ranges of volcanoes lost in glowing smoke. The great cone to the
// north, over the start straight, is erupting.
function skyline(w, kit) {
  const T = THREE, ring = kit.add(w.far, new T.CylinderGeometry(5000, 5000, 2000, 144, 1, true), kit.glowMat(w, `
    float a = vUv.x * 6.28318, y = vUv.y; vec3 d = vec3(sin(a), 0., cos(a));
    if (y > .62) discard;                                                       // nothing reaches higher: skip the sky above cheaply
    float far = .17 + .05 * (ns(d * 2.2 + 3.) + .5 * ns(d * 7. + 1.)) + jCone(a, 3.1416, .42, .34) + jCone(a, 1.2, .3, .16) + jCone(a, 5.6, .26, .13) + jCone(a, 2.2, .2, .1);
    float near = .12 + .045 * (ns(d * 5. + 9.) + .5 * ns(d * 14. + 4.)) + jCone(a, 4.05, .2, .07) + jCone(a, .3, .24, .09);
    if (y > max(far, near)) discard;
    bool front = y < near; float top = front ? near : far;
    vec3 c = mix(uFogC, front ? uDark : mix(uDark, uFogC, .5), .1 + .85 * smoothstep(.04, top, y));   // the feet of the ranges are lost in the smoke
    if (!front) c += uHot * smoothstep(.7, .92, ns(vec3(a * 46., y * 3., 2.))) * smoothstep(far - .2, far, y) * (.4 + .6 * ns(vec3(a * 20., y * 9. + uT * .1, 5.))); // lava running down the cones
    gl_FragColor = vec4(c, 1.);`, { uFogC: { value: kit.C(look.fogc) }, uDark: { value: kit.C('#0d0709') }, uHot: { value: kit.hdr('#ff5a14', 1.6) } },
    { pre: `uniform vec3 uFogC, uDark, uHot;
      float jCone(float a, float at, float wide, float high) { float d = abs(mod(a - at + 3.14159, 6.28318) - 3.14159) / wide; return high * (pow(clamp(1. - d, 0., 1.), 1.5) - .1 * smoothstep(.14, 0., d)); }`,
      p: { side: T.BackSide, depthWrite: false, fog: false } }));
  ring.position.y = 760; ring.renderOrder = -7; ring.frustumCulled = false;
  // the eruption: a glow that swells and sinks over the crater, and lava bombs thrown out along their arcs
  const crater = new V3(0, 760 + (0.17 + 0.34 * 0.9 - 0.5) * 2000 + 60, -5000), glow = kit.glow('#ff6a1e', 1300, 0.9); glow.position.copy(crater); w.far.add(glow);
  w.tick.push((t) => { glow.material.opacity = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.23); });
  const n = 40, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), ph = new Float32Array(n), r = rnd(77);
  for (let i = 0; i < n; i++) { pos.set([crater.x, crater.y - 60, crater.z], i * 3); vel.set([(r() - 0.5) * 1700, 900 + r() * 900, 0], i * 3); ph[i] = r(); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aV', new T.BufferAttribute(vel, 3)); g.setAttribute('aPh', new T.BufferAttribute(ph, 1));
  const bombs = new T.Points(g, new T.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
    vertexShader: 'attribute vec3 aV; attribute float aPh; uniform float uT, uPx; varying float vA; void main() { float t = fract(uT * .07 + aPh); vec3 p = position + aV * t - vec3(0., 1500., 0.) * t * t; vA = smoothstep(0., .06, t) * (1. - t); gl_PointSize = 5. * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(2.6, 1.1, .25) * vA * clamp(1. - r, 0., 1.), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  bombs.frustumCulled = false; bombs.renderOrder = -6; w.far.add(bombs);
}

// ---------------------------------------------------------------------------------------------- build
const state = new WeakMap(); // what arch() needs from build(), per world

export function build(w, kit) {
  const { hdr, std } = kit, f = w.field, lp = w.loop, T = THREE, R = w.rand, dens = [0.45, 0.7, 1][w.q];

  // ---- sky: smoke, and the star: enormous, low in the west-north-west, over the shore run and the forge
  kit.sky(w, look);
  kit.body(w, { k: 'star', dir: [-0.9, 0.17, -0.38], r: 900, c: '#e2681c', c2: '#ffe2b4' });
  skyline(w, kit);

  // ---- land and lava
  const sea = buildSea(f.mid), land = buildLand(w, sea);
  { const keeper = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: sea.tex })); keeper.visible = false; w.scene.add(keeper); } // so that the world disposes of the map with everything else
  kit.terrain(w, {
    height: land.model, clear: land.clear, near: 30, far: 150, size: 7000, seg: [150, 240, 310][w.q], rimLift: 1.3, base: '#1c1418', p: { roughness: 0.8 },
    uniforms: { ...sea.uniforms, uBasA: { value: kit.C('#0d0a0d') }, uBasB: { value: kit.C('#1f171c') }, uAsh: { value: kit.C('#3d3234') } },
    fpars: MAP_PARS + LAVA_GLSL + 'uniform vec3 uBasA, uBasB, uAsh; float jGloss, jUp, jN1, jN2; vec4 jMap;',
    // basalt: charcoal with a violet cast, columns showing on the steep faces, ash in the hollows, glassy where a
    // flow froze smooth
    color: `jUp = normalize(vWn).y; jMap = ${MAP_AT}; jN1 = ns(vec3(vWp.xz * .013, 1.)); jN2 = ns(vec3(vWp.xz * .07, 4.));
      vec3 c = mix(uBasA, uBasB, jN1) * mix(1., .65 + .6 * ns(vec3(vWp.xz * .24, 2.)), smoothstep(.85, .5, jUp));
      c = mix(c, uAsh, smoothstep(.55, .8, jN2) * smoothstep(.85, .97, jUp) * .45);
      jGloss = smoothstep(.5, .72, jN1 + .3 * jN2) * smoothstep(.8, .95, jUp);
      diffuseColor.rgb = c * (1. - .7 * smoothstep(.3, .6, jMap.g));`,
    rough: 'roughnessFactor = mix(.86, .14, jGloss);',
    emissive: `float jRiv = smoothstep(.4, .58, jMap.g + (jN2 - .5) * .3);                       // the rivers, with ragged banks
      float jCrack = smoothstep(.04, 0., abs(ns(vec3(vWp.xz * .011, 4.)) + .45 * ns(vec3(vWp.xz * .034, 2.)) - .72)) * smoothstep(.35, .6, jN1) * smoothstep(.6, .9, jUp); // cracks still glowing in the old flows
      float jFlow = ns(vec3(vWp.xz * .05, uT * .22));
      totalEmissiveRadiance += jLavaC(.2 + .5 * jFlow) * jRiv + vec3(1.5, .4, .06) * jCrack * (.55 + .45 * jFlow);
      totalEmissiveRadiance += vec3(.9, .2, .04) * (.16 * smoothstep(${(LAVA + 26).toFixed(1)}, ${(LAVA + 1).toFixed(1)}, vWp.y) + .16 * smoothstep(.02, .35, jMap.g) * (1. - jRiv)); // everything near the lava is lit by it`,
  });
  kit.water(w, {
    // Rough to the key light on purpose: the mirror pass already shows the star in the glass, and a glossy highlight on
    // top of that turns the whole shelf to glare. (The kit's own mirror blend is off; SHEET_FINAL does it.)
    y: LAVA, deep: '#050406', shallow: '#0a0708', ripple: 0.05, speed: 0.25, rough: w.q > 0 ? 0.85 : 0.12, p: { envMapIntensity: w.q > 0 ? 0.15 : 1 }, k: '0.',
    uniforms: sea.uniforms, fpars: MAP_PARS + LAVA_GLSL + 'float jLava, jHeat;', color: SHEET_COLOR, final: SHEET_FINAL,
  });

  // The sheet's mirror pass draws the whole scene a second time. Small things that stand back from the lava are never
  // missed in the reflection, so they are left out of it.
  const unmirrored = [];
  { const pass = w.mirrors[w.mirrors.length - 1]?.mir; // kit.water has just added it (not on the low tier)
    if (pass) { const draw = pass.render.bind(pass), was = [];
      pass.render = (...a) => { for (let i = 0; i < unmirrored.length; i++) { was[i] = unmirrored[i].visible; unmirrored[i].visible = false; }
        draw(...a);
        for (let i = 0; i < unmirrored.length; i++) unmirrored[i].visible = was[i]; }; } }

  // ---- shared helpers for scenery
  const lapS = (x, z) => f.u(x, z) * lp.L, spot = (x, y, z, rot = 0) => ({ s: lapS(x, z), x, y, z, rot, a: R(), b: R(), c: R() });
  // Scenery keeps out of the racing space: 5 m clear of the deck edge and rails of whichever part of the lap is
  // nearest (the field's distance is coarse, hence the extra 4 m). r is how far the thing reaches sideways.
  const clearOf = (s, r) => Math.min(s.off ?? 1e9, f.dist(s.x, s.z) - lp.w[lp.idx(s.s)] - 4) - r > 5;
  const dry = 1.5, cool = (s) => sea.heat(s.x, s.z) < 0.05; // not in the lava, not in a river

  // ---- diamond: clusters of crystals from knee height to the size of towers. Facets mirror the sky, glow coolly at
  // grazing angles, and flash when they catch the light.
  const gem = std(w, '#bcdcec', { roughness: 0.07, metalness: 0.6, envMapIntensity: 3 }, {
    key: 'jn-gem', uniforms: { uCool: { value: hdr('#8fe4ff', 1) } }, fpars: 'uniform vec3 uCool; float gId, gFr;',
    color: `vec3 gN = normalize(vWn), gV = normalize(cameraPosition - vWp); gFr = 1. - abs(dot(gN, gV)); gId = hs(floor(gN * 7. + .5) + 3.);
      diffuseColor.rgb = mix(vec3(.3, .55, .72), vec3(.85, .95, 1.), gId);`,
    emissive: `float gFlash = pow(clamp(sin(uT * 1.2 + gId * 60. + dot(gV, gN) * 14.), 0., 1.), 48.);
      totalEmissiveRadiance += uCool * (.06 + .7 * gFr * gFr * gFr) + (vec3(1.) + .35 * cos(6.283 * (gId + vec3(0., .33, .67)))) * 2.8 * gFlash;`,
  });
  const inZone = (z, ...tags) => tags.includes(z);
  unmirrored.push(...kit.along(w, crystalCluster(kit, 5, 5), gem, { every: 3.6 / dens, tries: 2, off: [4.5, 85], pow: 1.8, land: dry, range: 420, chunk: 300,
    keep: (s) => cool(s) && (s.zone === 'crystals' ? s.c > 0.2 : s.c > 0.86),
    place: (o, s) => { const k = 1.5 + s.a * s.a * 7; o.scale.setScalar(k); o.rotation.set((s.b - 0.5) * 0.4, s.rot, (s.c - 0.5) * 0.4); } }));
  { const size = (s) => 11 + s.a * 26;
    kit.along(w, crystalCluster(kit, 11, 6), gem, { every: 24 / dens, tries: 2, off: [10, 210], pow: 1.5, land: dry, range: 1000, cast: true,
      keep: (s) => cool(s) && (inZone(s.zone, 'crystals', 'shore', 'obsidian') ? s.c > 0.25 : s.c > 0.8) && clearOf(s, size(s) * 0.5),
      place: (o, s) => { const k = size(s); o.scale.setScalar(k); o.rotation.set((s.b - 0.5) * 0.3, s.rot, (s.c - 0.5) * 0.3); o.position.y -= k * 0.04; } }); }
  { const size = (s) => 55 + s.a * 95; // the towers
    kit.along(w, crystalCluster(kit, 23, 7), gem, { every: 85, tries: 3, off: [36, 280], pow: 1.2, land: dry, range: 2000, cast: true,
      keep: (s) => cool(s) && (inZone(s.zone, 'crystals', 'shore', 'obsidian') ? s.c > 0.2 : s.c > 0.78) && clearOf(s, size(s) * 0.5),
      place: (o, s) => { const k = size(s); o.scale.setScalar(k); o.rotation.set((s.b - 0.5) * 0.24, s.rot, (s.c - 0.5) * 0.24); o.position.y -= k * 0.05; } }); }

  // ---- basalt: columns along the cliffs and in outcrops, glassy black boulders, cinders
  // one shader for columns, cones, boulders and cinders: uMode 0 is weathered basalt, 1 is black volcanic glass
  const rock = (mode, p) => std(w, '#ffffff', p, { key: 'jn-rock', uniforms: { uMode: { value: mode } }, fpars: 'uniform float uMode; float bUp;',
    color: 'bUp = normalize(vWn).y; diffuseColor.rgb = uMode > .5 ? vec3(.0037, .003, .0044) : mix(vec3(.022, .017, .022), vec3(.1, .085, .095), smoothstep(.5, .95, bUp)) * (.75 + .5 * ns(vec3(vWp.xz * .5, vWp.y * .08)));', // basalt: paler worn tops on dark shafts
    rough: 'if (uMode < .5) roughnessFactor = mix(.6, .3, smoothstep(.5, .95, bUp));',
    emissive: `totalEmissiveRadiance += vec3(.9, .2, .04) * .16 * smoothstep(${(LAVA + 26).toFixed(1)}, ${(LAVA + 1).toFixed(1)}, vWp.y) * (1. - bUp * .5);` }); // lit by the lava when low down
  const basalt = rock(0, { roughness: 0.55 });
  { const size = (s) => 12 + s.a * 30, coastal = (s) => { const e = sea.edge(s.x, s.z); return e > 6 && e < 80; };
    kit.along(w, kit.merged(columnPatch(7)), basalt, { every: 15 / dens, tries: 2, off: [7, 240], pow: 1.5, land: dry, range: 1100, cast: true,
      keep: (s) => cool(s) && (coastal(s) ? s.c > 0.2 : s.c > 0.72) && clearOf(s, size(s) * 0.6),
      place: (o, s) => { const k = size(s); o.scale.set(k, k * (0.8 + s.b * 0.9), k); o.position.y -= k * 0.12; } }); }
  const glass = rock(1, { roughness: 0.12, metalness: 0.3 });
  { const size = (s) => 1.2 + s.a * s.a * 7;
    unmirrored.push(...kit.along(w, kit.lump(1, 2, 0.6, false, 4), glass, { every: 13 / dens, tries: 2, off: [6, 170], pow: 1.8, land: dry, range: 900, cast: true, keep: (s) => cool(s) && clearOf(s, size(s) * 1.3),
      place: (o, s) => { const k = size(s); o.scale.set(k * (0.7 + s.b * 0.6), k * (0.5 + s.c * 0.5), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); o.position.y += k * 0.1; } })); }
  unmirrored.push(...kit.along(w, kit.lump(1, 0, 0.7, true, 9), glass, { every: 3 / dens, tries: 2, off: [4.5, 60], pow: 2, land: dry, range: 380, chunk: 300, keep: cool,
    place: (o, s) => { const k = 0.3 + s.a * s.a * 1.4; o.scale.set(k * (0.7 + s.b * 0.7), k * (0.5 + s.c * 0.5), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); } }));

  // ---- spatter cones on the lava field, each with a throat of melt and a beacon of its own light
  { const list = kit.spots(w, { every: 46, tries: 2, off: [16, 230], pow: 1.3, land: dry, zone: (z, u) => u > 0.06 && u < 0.3, keep: (s) => cool(s) && s.c > 0.35 && clearOf(s, (5 + s.a * 12) * 1.1) });
    const set = (o, s) => { const k = 5 + s.a * 12; o.scale.set(k, k * (0.7 + s.b * 0.5), k); o.position.y -= 1; };
    unmirrored.push(...kit.instances(w, spatterCone(), basalt, list, set, { range: 1500, cast: true }));
    kit.instances(w, new T.CircleGeometry(0.4, 14).rotateX(-Math.PI / 2).translate(0, 0.9, 0), new T.MeshBasicMaterial({ color: hdr('#ff7a22', 2.4) }), list, set, { range: 1500, receive: false });
    kit.lights(w, list.map((s) => new V3(s.x, s.y + (5 + s.a * 12) * (0.7 + s.b * 0.5) + 1.5, s.z)), '#ff8a36', 9, 1.1); }

  // ---- lava falls: where a river reaches a cliff it runs on down the face, and the great fall at the head of the fjord
  { const fallMat = kit.glowMat(w, `float n = fb(vec3(vUv.x * 7., vUv.y * 4. + uT * 1.5, 1.)), m = ns(vec3(vUv.x * 30., vUv.y * 10. + uT * 3.6, 3.));
      float e = smoothstep(0., .22, vUv.x) * smoothstep(1., .78, vUv.x);
      vec3 c = mix(vec3(1.3, .28, .03), vec3(2.7, 1.5, .4), smoothstep(.4, .8, n + .3 * m)); gl_FragColor = vec4(c * (.6 + .5 * n), e * (.65 + .35 * m));`, {}, { p: { transparent: true, depthWrite: false, side: T.DoubleSide } });
    const pos = [], uv = [], idx = [], feet = [];
    for (const { hw, pts } of sea.rivers) { // the last stretch of each river, from the cliff top, carried straight on until it is out over the lava
      const n = pts.length, a = pts[n - 2], b = pts[n - 1], dl = Math.hypot(b.x - a.x, b.z - a.z), path = []; let j = n - 1, row = -1;
      while (j > 0 && sea.edge(pts[j].x, pts[j].z) < 34) j--;
      for (; j < n; j++) path.push([pts[j].x, pts[j].z]);
      for (let d = 4; d < 110; d += 4) path.push([b.x + ((b.x - a.x) / dl) * d, b.z + ((b.z - a.z) / dl) * d]);
      for (let i = 0; i < path.length; i++) {
        const [x, z] = path[i], [nx, nz] = path[Math.min(i + 1, path.length - 1)], [px, pz] = path[Math.max(i - 1, 0)], tl = Math.hypot(nx - px, nz - pz) || 1;
        const sx = (-(nz - pz) / tl) * hw * 1.5, sz = ((nx - px) / tl) * hw * 1.5, y = Math.max(w.ground(x, z) + 0.8, LAVA + 0.4), v = pos.length / 3;
        pos.push(x - sx, y, z - sz, x + sx, y, z + sz); uv.push(0, -i * 0.08, 1, -i * 0.08);
        if (row >= 0) idx.push(row, row + 1, v, row + 1, v + 1, v); row = v;
        if (sea.edge(x, z) < -14) { feet.push(new V3(x, LAVA + 2, z)); break; }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const falls = kit.add(w.scene, g, fallMat); falls.frustumCulled = false; falls.renderOrder = 3;
    kit.lights(w, feet, '#ff8a36', 26, 1.3); }

  // ---- ash clouds out over the sea and the hinterland, their bellies lit from below. None stands over the circuit
  // itself: seen from underneath, one would fill the sky (and the frame budget).
  { const cloud = kit.glowMat(w, `float r = length(vUv - .5) * 2., n = fb(vec3(vW.xz * .0017 + uT * .004, 1.));
      float lit = smoothstep(.4, .75, ns(vec3(vW.xz * .0045 - uT * .006, 4.)));
      gl_FragColor = vec4(mix(vec3(.05, .028, .03), vec3(.95, .3, .07), lit * .6), smoothstep(.36, .66, n + .28 * (1. - r)) * smoothstep(1., .5, r) * .88);`, {}, { p: { transparent: true, depthWrite: false, side: T.DoubleSide } });
    const list = [[2500, 380, 900, 1400], [600, 360, 1800, 1400], [900, 400, -1800, 1500], [-1400, 420, 100, 1700]]
      .map(([x, y, z, k]) => ({ ...spot(x, y, z, R() * 6.28), k }));
    kit.instances(w, new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), cloud, list, (o, s) => { o.scale.set(s.k, 1, s.k * 0.75); }, { receive: false, chunk: 1e9 }).forEach((m) => { m.renderOrder = 4; m.frustumCulled = false; }); }

  // ---- the forge works, west of the start straight (so that from the shore run they stand against the star), with
  // crucibles pouring into the lake on the east side and two platforms out in the sea
  const steel = std(w, '#ffffff', { vertexColors: true, roughness: 0.5, metalness: 0.6 }), hot = new T.MeshBasicMaterial({ color: hdr('#ffffff', 2.1), vertexColors: true }); // both take their colour from the geometry
  { const fg = forgeParts(kit), gy = (x, z) => w.ground(x, z) - 1;
    fg.furnace(-215, gy(-215, 250), 250, 1);
    for (const [x, z, rot, k] of [[-92, 130, 0, 1], [-98, 345, 0, 1.1], [-250, 70, 1.57, 1.2], [-320, 420, 0.3, 1.3], [-100, -140, 0, 0.9]]) fg.hall(x, gy(x, z), z, rot, k);
    for (const [x, z, h] of [[-150, 190, 112], [-62, 430, 84], [-335, 250, 132], [-255, 480, 96], [-125, 30, 90], [-60, 240, 70], [-420, 120, 120]]) fg.stack(x, gy(x, z), z, h);
    fg.crane(-150, gy(-150, 300), 300, 0.2); fg.crane(-60, gy(-60, 20), 20, 1.4);
    fg.crucible(128, 150, 44); fg.crucible(140, 10, 40);
    for (const [x, z] of [[-170, 810], [-430, 905]]) { fg.crucible(x, z, 46); fg.stack(x - 22, 44, z + 6, 70); fg.stack(x + 8, 44, z - 24, 54); }
    const works = kit.add(w.scene, kit.merged(fg.steel), steel); works.castShadow = true; works.frustumCulled = false;
    kit.add(w.scene, kit.merged(fg.hot), hot).frustumCulled = false;
    const flame = kit.glowMat(w, `float n = fb(vec3(vO.x * 3., vO.y * 2.4 - uT * 2.6, vO.z * 3. + vW.x * .1));
      gl_FragColor = vec4(mix(vec3(2.6, 1.3, .3), vec3(1.4, .25, .03), clamp(vO.y * 1.2, 0., 1.)), smoothstep(.2, .65, n + .5 - vO.y) * clamp(1. - vO.y, 0., 1.));`, {}, { p: { transparent: true, depthWrite: false, side: T.DoubleSide } });
    kit.instances(w, new T.ConeGeometry(0.5, 1, 10, 4, true).translate(0, 0.5, 0), flame, fg.flames.map(([x, y, z, k]) => ({ ...spot(x, y, z), k })), (o, s) => { o.scale.set(s.k, s.k * 3, s.k); }, { receive: false, chunk: 1e9 }).forEach((m) => { m.renderOrder = 4; });
    kit.lights(w, fg.flames.map(([x, y, z, k]) => new V3(x, y + k, z)), '#ffb060', 16, 1.6); }

  state.set(w, { gem, steel, hot });
}

// Gantries. Among the crystals: two great crystals leaning together over the deck. Elsewhere: a forge gate of dark
// steel with a cool light bar and heat in its vents.
export function arch(w, g, wd, kit, s) {
  const T = THREE, { gem, steel, hot } = state.get(w), beads = [], box = (bw, bh, bd, x, y, z, c) => kit.tint(new T.BoxGeometry(bw, bh, bd).translate(x, y, z), c);
  g.updateMatrixWorld(true);
  if (w.loop.zone(s) === 'crystals') {
    // They stand well back and lean in at half a radian, so that they pass 20 m and more above the deck's edges.
    // Drawn as instances of the crystal material, like every other crystal: no shader of their own.
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new V3(1, 1, 1);
    kit.instances(w, kit.crystal(96, 8, 6), gem, [-1, 1].map((sd) => ({ s, sd, x: 0, y: 0, z: 0, rot: 0 })), (o, sp) => {
      m.compose(new V3(sp.sd * (wd + 30), -20, sp.sd * 4), q.setFromEuler(e.set(0, 0, sp.sd * 0.5)), one).premultiply(g.matrixWorld).decompose(o.position, o.quaternion, o.scale);
    }, { cast: true });
    beads.push(new V3(0, 58, 0), new V3(-7, 50, -4), new V3(7, 50, 4));
  } else {
    const dark = [], lit = [];
    for (const sd of [-1, 1]) { dark.push(box(7, 62, 9, sd * (wd + 12), -3, 0, '#19151a')); for (const y of [2, 10, 18]) lit.push(box(0.5, 4.5, 6, sd * (wd + 8.3), y, 0, '#ff7a2c')); }
    dark.push(box(wd * 2 + 31, 7, 10, 0, 26.5, 0, '#19151a')); lit.push(box(wd * 2 + 14, 0.6, 0.6, 0, 22.6, 5.2, look.glow));
    kit.add(g, kit.merged(dark), steel).castShadow = true; kit.add(g, kit.merged(lit), hot);
    for (let x = -wd; x <= wd; x += 7) beads.push(new V3(x, 21.6, 0));
  }
  kit.lights(w, beads.map((b) => b.applyMatrix4(g.matrixWorld)), look.glow, 3.4, 1.8);
}
