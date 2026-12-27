// The Moon, Tranquility Leap. A black sky with no haze, a low hard sun in the north-west, Earth over the northern range.
// The lap leaps two craters: the first holds the dome city, the second a radio telescope.
//
// There is no air, so the picture is made of light and shadow. The land is one mesh whose heights are worked out here
// (so that the craters survive under the deck), and its long shadows are baked once into a texture that stores, for
// every spot, the height below which the sun is hidden. Rocks and buildings read the same texture, so things standing
// on a shadowed crater floor are dark too.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise2, fbm2 } from '../../util.js';

// North-west and 16 degrees up: shadows three and a half times as long as things are tall. No long straight of the lap
// heads straight at it (the glare off the glossy deck would hide the way ahead); it stands off to one side instead.
const SUN = [-0.68, 0.27, -0.68];
const EARTH = [0.42, 0.33, -0.85]; // ahead and to the right of the start straight

export const look = {
  top: '#000002', mid: '#010206', hor: '#03040a', low: '#6b655a', sun: '#fff0d8', sunDir: SUN, sunK: 3.9, amb: 1, skyFill: '#8fa3c8', groundFill: '#a39680',
  stars: 1.25, band: 0.42, haze: 0, disc: 0, fog: 0, fogc: '#000000', fogY: 0, fogH: 0.02, envK: 0.9, expo: 1.25,
  track: '#1d2028', edge: '#ff5a36', glow: '#ff6a3c', pad: '#46b7ff', prop: '#8f897d', rock: '#8d867a', dust: '#cfc8ba', wash: '#807a70', deckRough: 0.15, deckSpec: 0.3, deckGlint: 0.6, deckMirror: 0.55,
  ui: '#1a2348', ink: '#f4eee0', accent: '#ff5a36', on: '#160603',
};

const V3 = THREE.Vector3;
const ridged = (x, z) => 1 - Math.abs(2 * fbm2(x, z, 3) - 1); // 0..1 with sharp crests: spurs and gullies

// ------------------------------------------------------------------------------------------------ crater detail
// One tiling texture of small craters, read at three sizes by the ground shader (so craters go on down to a hand's
// width). RG = slope of the surface, B = tone (bright rims and fresh ejecta), A = height, for shadows inside craters.
function craterTexture(rand, N = 512) {
  const H = new Float32Array(N * N), B = new Float32Array(N * N), mask = N - 1;
  const dig = (cx, cy, r, depth, bright) => {
    const reach = Math.ceil(r * 2), rim = depth * 0.22, ix = Math.floor(cx), iy = Math.floor(cy);
    for (let dy = -reach; dy <= reach; dy++) {
      const row = ((iy + dy) & mask) * N, fy = iy + dy - cy;
      for (let dx = -reach; dx <= reach; dx++) {
        const fx = ix + dx - cx, q = Math.sqrt(fx * fx + fy * fy) / r; if (q >= 2) continue;
        const k = row + ((ix + dx) & mask), out = (2 - q) * (2 - q);
        H[k] += q < 1 ? depth * (q * q - 1) + rim : rim * out; // a bowl, a raised rim, ejecta thinning outward
        B[k] += bright * (q < 1 ? 0.35 + 0.65 * q * q : out);
      }
    }
  };
  // most craters are old and soft; one in four is young: deep, sharp-rimmed, with a bright skirt
  for (let i = 0; i < 300; i++) {
    const r = 1.6 + 30 * Math.pow(rand(), 5), young = rand() < 0.25;
    dig(rand() * N, rand() * N, r, r * (young ? 0.3 + 0.12 * rand() : 0.05 + 0.08 * rand()), young ? 0.25 + 0.35 * rand() : 0);
  }
  for (let i = 0; i < 900; i++) { const r = 0.8 + rand() * 1.4; dig(rand() * N, rand() * N, r, -r * 0.45, 0); } // clods and pebbles stand proud
  // lumpy ground between the craters: value noise that tiles
  for (const [cells, amp] of [[8, 1.6], [16, 0.8], [32, 0.45], [64, 0.25]]) {
    const g = new Float32Array(cells * cells), cm = cells - 1, k = cells / N; for (let i = 0; i < g.length; i++) g[i] = rand() - 0.5;
    for (let y = 0; y < N; y++) {
      const gy = y * k, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 & cm) * cells, r1 = ((y0 + 1) & cm) * cells;
      for (let x = 0; x < N; x++) {
        const gx = x * k, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx), a = x0 & cm, b = (x0 + 1) & cm;
        const n = lerp(lerp(g[r0 + a], g[r0 + b], sx), lerp(g[r1 + a], g[r1 + b], sx), sy);
        H[y * N + x] += n * amp; if (cells > 8) B[y * N + x] += n * 0.3;
      }
    }
  }
  let lo = 1e9, hi = -1e9; for (let i = 0; i < H.length; i++) { if (H[i] < lo) lo = H[i]; if (H[i] > hi) hi = H[i]; }
  const px = new Uint8Array(N * N * 4), span = hi - lo;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, sx = (H[y * N + ((x + 1) & mask)] - H[y * N + ((x - 1) & mask)]) / 2, sy = (H[((y + 1) & mask) * N + x] - H[((y - 1) & mask) * N + x]) / 2;
    px[k * 4] = 127.5 + 127.5 * clamp(sx, -1, 1); px[k * 4 + 1] = 127.5 + 127.5 * clamp(sy, -1, 1);
    px[k * 4 + 2] = 255 * clamp(0.5 + B[k] * 0.5, 0, 1); px[k * 4 + 3] = (255 * (H[k] - lo)) / span;
  }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return { map: t, span }; // span: how many texels of height the alpha channel covers
}

// ------------------------------------------------------------------------------------------------ the land
// Height of a crater at q = distance / radius: a flat floor (if any), a bowl, a raised rim, ejecta thinning outward.
function craterShape(q, c) {
  if (q >= 2.4) return 0;
  if (q < 1) { const b = q <= c.floor ? 0 : (q - c.floor) / (1 - c.floor); return -c.depth + (c.depth + c.rim) * b * b; }
  return (c.rim / (q * q * q)) * (1 - smooth(1.8, 2.4, q));
}

function buildLand(w, kit) {
  const f = w.field, lp = w.loop, rand = w.rand, C = kit.C;
  const SIZE = 5000, SEG = [128, 256, 352][w.q], n1 = SEG + 1, cell = SIZE / SEG, x0 = f.mid.x - SIZE / 2, z0 = f.mid.z - SIZE / 2;
  const sun = new V3(...SUN).normalize(), sunFlat = Math.hypot(sun.x, sun.z), sx = sun.x / sunFlat, sz = sun.z / sunFlat, tanE = sun.y / sunFlat;

  // ---- the lie of the land before craters: a lava plain with slow swells, a mountain range to the north with a
  // saddle that frames Earth from the start line, highlands to the east, and the rim of the great basin far off
  const natural = (x, z) => {
    let h = 9 + (fbm2(x * 0.0008 + 11.3, z * 0.0008 + 5.1) - 0.5) * 56 + (fbm2(x * 0.0052, z * 0.0052) - 0.5) * 9;
    h += 50 * Math.exp(-(((x - 960) / 430) ** 2) - ((z - 60) / 390) ** 2); // the plateau the dome stretch climbs
    const dz = z - (-1800 + 150 * Math.sin(x * 0.0019 + 1)), wide = dz > 0 ? 350 : 560, fall = Math.exp(-((dz / wide) ** 2));
    if (fall > 0.002) {
      const saddle = 1 - 0.62 * Math.exp(-(((x - 990) / 260) ** 2));
      h += (210 + 240 * fbm2(x * 0.0015 + 3.3, 7.7, 2)) * smooth(-700, 250, x) * saddle * fall * (0.86 + 0.28 * ridged(x * 0.0014, z * 0.0014));
    }
    const east = smooth(1500, 2500, x + 0.3 * (z + 140)); if (east > 0) h += east * (50 + 230 * fbm2(x * 0.0011 + 8, z * 0.0011 + 2, 2)) * (0.85 + 0.3 * ridged(x * 0.0014, z * 0.0014));
    const dx = x - f.mid.x, dzz = z - f.mid.z, r = Math.hypot(dx, dzz);
    if (r > 4000) { const toSun = (dx * sx + dzz * sz) / r; h += smooth(4000, 7500, r) * (260 + 900 * fbm2(dx / r * 3 + 5, dzz / r * 3 + 9, 3)) * (1 - 0.7 * smooth(0.5, 0.95, toSun)); } // low where the sun stands
    return h;
  };
  const farLand = (x, z) => natural(x, z) - 40 * (1 - smooth(3600, 5200, Math.hypot(x - f.mid.x, z - f.mid.z))); // tucked under the fine mesh where they overlap

  // ---- craters. Two are designed: each jump leaps one. The rest are strewn about, the big ones kept off the deck.
  // The first leap crosses the city crater, whose middle lies ahead of the take-off so the domes are in view all the
  // way over. The second crosses a young pit; the telescope crater lies to the right of where you land.
  const beside = (j, along, across) => lp.pos(j.s + 8 + j.gap * along, across, 0, new V3()), jA = beside(lp.jumps[0], 0.5, 0), jB = beside(lp.jumps[1], 0.5, -28), jC = beside(lp.jumps[1], 2.05, 185);
  const city = { x: jA.x + 52, z: jA.z - 55, r: 250, depth: 60, rim: 12, floor: 0.42, fresh: 0.2 };
  const pit = { x: jB.x, z: jB.z, r: 100, depth: 42, rim: 9, floor: 0, fresh: 1 };
  const scope = { x: jC.x, z: jC.z, r: 180, depth: 52, rim: 10, floor: 0, fresh: 0 };
  const craters = [city, scope, pit];
  for (let i = 0; craters.length < 70 && i < 900; i++) {
    const r = 40 + 230 * Math.pow(rand(), 2.7), x = x0 + 260 + r + rand() * (SIZE - 520 - 2 * r), z = z0 + 260 + r + rand() * (SIZE - 520 - 2 * r);
    if (craters.slice(0, 3).some((c) => Math.hypot(x - c.x, z - c.z) < c.r * 1.2 + r)) continue;
    if (x > -330 - r && x < 330 + r && z > -90 - r && z < 500 + r) continue; // level ground for the base at the start line
    if (r > 105 && f.dist(x, z) < r + 50) continue;
    const depth = Math.min(r * (0.15 + 0.2 * rand()), 66);
    craters.push({ x, z, r, depth, rim: depth * 0.2, floor: r > 150 ? 0.3 : 0, fresh: rand() });
  }

  // ---- heights at the corners of the mesh. Near the deck the plain is drawn toward it, so the deck rides low over
  // the ground, but craters are dug afterwards: over a bowl the deck stands on tall legs.
  // Round the start line the ground is levelled for the base, only 7 m under the deck so that buildings stand over it.
  const G = new Float32Array(n1 * n1), D = new Float32Array(n1 * n1), DY = new Float32Array(n1 * n1);
  const atBase = (x, z) => smooth(340, 210, Math.abs(x)) * smooth(-150, -60, z) * smooth(570, 450, z);
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
    const x = x0 + i * cell, z = z0 + j * cell, k = j * n1 + i, d = (D[k] = f.dist(x, z)), b = atBase(x, z);
    const clear = Math.max(lerp(13, 7, b), 19 * Math.sin(Math.abs(lp.bk[f.idx(x, z)])) + 5); // a banked deck's low edge dips: keep under that too
    G[k] = lerp(f.y(x, z) - clear, lerp(natural(x, z), 19, b), smooth(36, 300, d)); DY[k] = f.y(x, z) - Math.max(clear - 3, 5); // DY: the highest the land may come near the deck
  }
  for (const c of craters) {
    const reach = c.r * 2.4, i0 = Math.max(0, Math.floor((c.x - reach - x0) / cell)), i1 = Math.min(SEG, Math.ceil((c.x + reach - x0) / cell)), j0 = Math.max(0, Math.floor((c.z - reach - z0) / cell)), j1 = Math.min(SEG, Math.ceil((c.z + reach - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * n1 + i, h = craterShape(Math.hypot(x0 + i * cell - c.x, z0 + j * cell - c.z) / c.r, c);
      G[k] += h > 0 ? h * smooth(38, 130, D[k]) : h; // no rim may rise beside the deck
    }
  }
  for (let k = 0; k < G.length; k++) G[k] = Math.min(G[k], DY[k] + Math.max(0, D[k] - 28) * 1.1); // and nothing pokes into the racing space

  // The land exactly as the mesh draws it (two triangles a cell, split the way PlaneGeometry splits them), so that
  // whatever is stood on it neither floats nor sinks.
  const ground = (x, z) => {
    const gx = (x - x0) / cell, gz = (z - z0) / cell; if (gx < -0.01 || gz < -0.01 || gx > SEG + 0.01 || gz > SEG + 0.01) return farLand(x, z);
    const i = clamp(Math.floor(gx), 0, SEG - 1), j = clamp(Math.floor(gz), 0, SEG - 1), fx = clamp(gx - i, 0, 1), fz = clamp(gz - j, 0, 1), k = j * n1 + i;
    const a = G[k], d = G[k + 1], b = G[k + n1], c = G[k + n1 + 1];
    return fx + fz <= 1 ? a + (d - a) * fx + (b - a) * fz : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  };

  // ---- textures: crater detail, and two maps over the fine mesh that are filled in by bake() at the end
  const M = w.q > 1 ? 1024 : 512, ts = SIZE / M, det = craterTexture(rand);
  const shd = new THREE.DataTexture(new Uint16Array(M * M * 2), M, M, THREE.RGFormat, THREE.HalfFloatType); shd.minFilter = shd.magFilter = THREE.LinearFilter;
  const mac = new THREE.DataTexture(new Uint8Array(M * M * 4), M, M, THREE.RGBAFormat, THREE.UnsignedByteType); mac.minFilter = THREE.LinearMipmapLinearFilter; mac.magFilter = THREE.LinearFilter; mac.generateMipmaps = true; mac.anisotropy = 4;
  for (const t of [det.map, shd, mac]) { const holder = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: t })); holder.visible = false; w.scene.add(holder); } // so the world disposes of them

  // the box that real-time shadows cover follows the ship; outside it the baked shadows of buildings and rocks take over
  const right = new V3(0, 1, 0).cross(sun).normalize(), up = sun.clone().cross(right), box = { value: 0 };
  w.tick.push(() => { box.value = w.sun.castShadow ? w.shadowR : 0; });
  const a2 = 0.6, a3 = -0.37;
  const shade = { uLShd: { value: shd }, uLMid: { value: new THREE.Vector2(f.mid.x, f.mid.z) }, uLInv: { value: 1 / SIZE }, uLSun: { value: sun } };
  const uniforms = {
    ...shade, uLMac: { value: mac }, uLDet: { value: det.map }, uLSunH: { value: new THREE.Vector2(sx, sz) }, uLRot: { value: new THREE.Vector4(Math.cos(a2), Math.sin(a2), Math.cos(a3), Math.sin(a3)) },
    uLSR: { value: right }, uLSU: { value: up }, uLFocus: { value: w.focus }, uLBox: box, uLTan: { value: tanE / det.span }, uLA: { value: C('#878074') }, uLB: { value: C('#d8cfbd') }, uLPave: { value: C('#77736c') },
  };

  kit.terrain(w, {
    height: ground, clear: -1e6, near: -2, far: -1, size: SIZE, seg: SEG, rim: false, base: '#a8a092', uniforms, // the heights above already keep clear of the deck
    fpars: `uniform sampler2D uLMac, uLShd, uLDet; uniform vec2 uLMid, uLSunH; uniform vec4 uLRot; uniform vec3 uLSun, uLSR, uLSU, uLFocus, uLA, uLB, uLPave; uniform float uLInv, uLBox, uLTan;
      vec3 lnN; float lnT, lnPave, lnLamp;
      vec2 lnRot(vec2 p, vec2 cs) { return vec2(p.x * cs.x - p.y * cs.y, p.x * cs.y + p.y * cs.x); }`,
    color: `
      vec2 lnQ = (vWp.xz - uLMid) * uLInv + .5; float lnIn = smoothstep(.5, .488, max(abs(lnQ.x - .5), abs(lnQ.y - .5)));
      vec4 lnM = texture2D(uLMac, lnQ); vec2 lnS = texture2D(uLShd, lnQ).rg; // R deck shadow, G tone, B lamplight, A paved; height of the shadows' top (land alone, land and buildings)
      lnPave = lnM.a * lnIn; lnLamp = lnM.b * lnIn;
      // crater detail at three sizes from one texture, turned against each other so the repeat does not show
      vec2 lnP1 = vWp.xz * (1. / 23.), lnP2 = lnRot(vWp.xz, uLRot.xy) * (1. / 97.), lnP3 = lnRot(vWp.xz, uLRot.zw) * (1. / 430.);
      vec4 lnD1 = texture2D(uLDet, lnP1), lnD2 = texture2D(uLDet, lnP2), lnD3 = texture2D(uLDet, lnP3);
      vec2 lnSl = (lnD1.rg - .5) * 1.4 + lnRot(lnD2.rg - .5, vec2(uLRot.x, -uLRot.y)) * 2. + lnRot(lnD3.rg - .5, vec2(uLRot.z, -uLRot.w)) * 2.;
      lnSl *= 1. - .85 * lnPave;
      // shadows inside those craters: is the ground a little way toward the sun higher than the sunbeam through here?
      vec2 lnU2 = lnRot(uLSunH, uLRot.xy) * (1. / 512.), lnU3 = lnRot(uLSunH, uLRot.zw) * (1. / 512.);
      float lnH2 = max(texture2D(uLDet, lnP2 + lnU2 * 5.).a - 5. * uLTan, texture2D(uLDet, lnP2 + lnU2 * 18.).a - 18. * uLTan) - lnD2.a;
      float lnH3 = max(texture2D(uLDet, lnP3 + lnU3 * 5.).a - 5. * uLTan, texture2D(uLDet, lnP3 + lnU3 * 18.).a - 18. * uLTan) - lnD3.a;
      float lnMicro = max(smoothstep(0., .03, lnH2), smoothstep(0., .03, lnH3)) * (1. - lnPave);
      // the long shadows: of the land everywhere, of the deck, and beyond the reach of real-time shadows those of buildings and rocks
      vec3 lnRel = vWp - uLFocus; float lnFar = uLBox > 0. ? smoothstep(uLBox * .82, uLBox, max(abs(dot(lnRel, uLSR)), abs(dot(lnRel, uLSU)))) : 1.;
      float lnSh = max(max(smoothstep(-.35, .35, lnS.r - vWp.y), smoothstep(.3, .62, lnM.r)), lnFar * smoothstep(-.35, .35, lnS.g - vWp.y)) * lnIn;
      lnSh = 1. - (1. - lnSh) * (1. - lnMicro);
      float lnTone = mix(.5, lnM.g, lnIn) + (lnD3.b - .5) * .5 + (lnD2.b - .5) * .4 + (lnD1.b - .5) * .3;
      diffuseColor.rgb = mix(mix(uLA, uLB, clamp(lnTone, 0., 1.)), uLPave, lnPave * .8);
      // Moon dust is not matt paint: it is bright seen at a glancing angle, brightest looking straight down-sun, dull looking up-sun
      vec3 lnV = normalize(cameraPosition - vWp), lnW = normalize(vWn); lnN = normalize(vec3(lnW.x - lnSl.x, lnW.y, lnW.z - lnSl.y));
      float lnL = max(dot(lnN, uLSun), 0.), lnE = max(dot(lnN, lnV), 0.);
      float lnG = dot(uLSun, lnV); // cosine of the angle between the sun and the eye, seen from the ground
      float lnPh = (lnL * .42 + 1.16 * lnL / (lnL + lnE + .07)) * mix(.55, 1., smoothstep(-.9, .5, lnG)) * (1. + .45 * pow(max(lnG, 0.), 14.));
      lnT = clamp(lnPh * .72, 0., 1.) * (1. - lnSh);`,
    rough: 'roughnessFactor = mix(mix(.97, .38, step(.9945, hs(floor(vWp * 2.7)))), .7, lnPave);', // glass beads glint in the dust
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .8, .55) * lnLamp;', // pools of lamplight, which show where the sun does not reach
    // hand the lighting a normal that makes the sun exactly as bright as worked out above (and dark in shadow)
    normal: `{ vec3 lnSv = normalize(mat3(viewMatrix) * uLSun), lnNv = normalize(mat3(viewMatrix) * lnN), lnPp = lnNv - lnSv * dot(lnNv, lnSv); float lnPl = length(lnPp);
      lnPp = lnPl > .001 ? lnPp / lnPl : normal; normal = normalize(lnSv * lnT + lnPp * sqrt(max(1. - lnT * lnT, 0.))); }`,
  });

  // ---- the far range: a ring of coarser land out to the horizon, finely divided round the compass so the skyline is smooth
  {
    const rings = 22, segs = 216, pos = [], idx = [], r0 = 2360, r1 = 15000;
    for (let k = 0; k < rings; k++) { const r = r0 * Math.pow(r1 / r0, k / (rings - 1)); for (let s = 0; s <= segs; s++) { const a = (s / segs) * Math.PI * 2, x = f.mid.x + Math.cos(a) * r, z = f.mid.z + Math.sin(a) * r; pos.push(x, farLand(x, z), z); } }
    for (let k = 0; k < rings - 1; k++) for (let s = 0; s < segs; s++) { const a = k * (segs + 1) + s, b = a + segs + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
    kit.add(w.scene, g, w.land.material).frustumCulled = false;
  }

  // ---- things that will be stamped into the baked maps
  const solids = [], marks = [], points = [], pools = [];
  const land = {
    ground, sun, city, scope, pit, craters,
    // a solid thing on the land that casts a long shadow: a dome (round: true) or a block of height h and radius r
    solid(x, z, r, h, round = false) { solids.push([x, z, r, h, round]); },
    // a point of something thin or small: its shadow falls where the sunbeam through it meets the land
    point(x, y, z, k = 1) { points.push([x, y, z, k]); },
    // something tall and thin standing at (x, y, z), h high: a streak of shadow
    streak(x, y, z, h, k = 1.6) { const n = Math.ceil(h / tanE / ts) + 1; for (let i = 1; i <= n; i++) points.push([x, y + (h * i) / n, z, k]); },
    // paint the ground: tone > 0 lightens, < 0 darkens; pave 0..1 makes it smooth and grey. r in metres.
    mark(x, z, r, tone = 0, pave = 0) { marks.push([x, z, r, tone, pave]); },
    // a pool of lamplight on the ground, r metres across, k strong
    pool(x, z, r, k = 1) { pools.push([x, z, r, k]); },
    line(x1, z1, x2, z2, r, tone = 0, pave = 0) { const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / (r * 0.6)); for (let i = 0; i <= n; i++) marks.push([lerp(x1, x2, i / n), lerp(z1, z2, i / n), r, tone, pave]); },
    // Options for kit.std / kit.surface that put a material into the land's baked shadow: where the sun is hidden
    // (lsSh = 1) its direct light is taken out again after the lighting; sky light and reflections stay.
    lit: (o = {}) => ({
      ...o, key: (o.key || 'plain') + '-moonlit', uniforms: { ...shade, ...(o.uniforms || {}) },
      fpars: 'uniform sampler2D uLShd; uniform vec2 uLMid; uniform float uLInv; float lsSh;' + (o.fpars || ''),
      color: `{ vec2 lsQ = (vWp.xz - uLMid) * uLInv + .5; lsSh = smoothstep(-.5, .5, texture2D(uLShd, lsQ).r - vWp.y) * step(abs(lsQ.x - .5), .49) * step(abs(lsQ.y - .5), .49); }` + (o.color || ''),
      final: 'outgoingLight -= (reflectedLight.directDiffuse + reflectedLight.directSpecular) * lsSh;' + (o.final || ''),
    }),
  };

  land.bake = () => {
    const Hc = new Float32Array(M * M), top = new Float32Array(M * M), shL = new Float32Array(M * M), shA = new Float32Array(M * M), cov = new Float32Array(M * M), thin = new Float32Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) Hc[j * M + i] = ground(x0 + (i + 0.5) * ts, z0 + (j + 0.5) * ts);
    // March across the map away from the sun, carrying the height of the shadow's top: it falls as it goes, and is
    // pushed up again by whatever stands higher. What arrives at a texel is the height below which that spot is dark.
    const ax = Math.abs(sx) >= Math.abs(sz), major = ax ? sx : sz, minor = ax ? sz : sx, dir = major > 0 ? 1 : -1, slope = minor / Math.abs(major), drop = ts * Math.hypot(1, slope) * tanE;
    const sweep = (H, out) => {
      for (let a = 0; a < M; a++) {
        const u = dir > 0 ? M - 1 - a : a, from = u + dir;
        for (let v = 0; v < M; v++) {
          let inc = -1e4;
          if (a > 0) { const vv = clamp(v + slope, 0, M - 1.001), v0 = Math.floor(vv), k0 = ax ? v0 * M + from : from * M + v0, k1 = ax ? k0 + M : k0 + 1; inc = top[k0] + (top[k1] - top[k0]) * (vv - v0) - drop; }
          const k = ax ? v * M + u : u * M + v; out[k] = inc; top[k] = Math.max(H[k], inc);
        }
      }
    };
    sweep(Hc, shL);
    if (solids.length) {
      const Ho = Hc.slice();
      for (const [x, z, r, h, round] of solids) {
        const ci = (x - x0) / ts - 0.5, cj = (z - z0) / ts - 0.5, rr = Math.max(r / ts - 0.5, 0.6), n = Math.ceil(rr);
        for (let j = Math.max(0, Math.round(cj) - n); j <= Math.min(M - 1, Math.round(cj) + n); j++) for (let i = Math.max(0, Math.round(ci) - n); i <= Math.min(M - 1, Math.round(ci) + n); i++) {
          const q = Math.hypot(i - ci, j - cj) / rr; if (q <= 1) Ho[j * M + i] = Math.max(Ho[j * M + i], Hc[j * M + i] + h * (round ? Math.sqrt(1 - q * q) : 1));
        }
      }
      sweep(Ho, shA);
    } else shA.set(shL);
    // a sunbeam through a point, followed down to the land; where it lands, a spot of shadow
    const beam = (acc, x, y, z, k) => {
      const step = ts * 0.8; let px = x, py = y, pz = z;
      for (let n = 0; n < 600; n++) {
        px -= sx * step; pz -= sz * step; py -= step * tanE;
        const gx = (px - x0) / ts - 0.5, gz = (pz - z0) / ts - 0.5, i = Math.floor(gx), j = Math.floor(gz); if (i < 0 || j < 0 || i >= M - 1 || j >= M - 1) return;
        if (py > Hc[j * M + i]) continue;
        const fx = gx - i, fz = gz - j, q = j * M + i; acc[q] += k * (1 - fx) * (1 - fz); acc[q + 1] += k * fx * (1 - fz); acc[q + M] += k * (1 - fx) * fz; acc[q + M + 1] += k * fx * fz; return;
      }
    };
    const P = new V3(), fr = { R: new V3(), T: new V3(), U: new V3() };
    for (let i = 0; i < lp.N; i++) if (lp.surf[i]) for (let x = -lp.w[i]; x <= lp.w[i]; x += 2.6) { lp.pos(i * lp.ds, x, -1.4, P, fr); beam(cov, P.x, P.y, P.z, 0.5); } // the deck's own shadow, a dark ribbon beside it
    for (const [x, y, z, k] of points) beam(thin, x, y, z, k);
    // tone: slow patches of darker and lighter dust, bright rays and walls at fresh craters, then whatever was painted
    const tone = new Float32Array(M * M), pave = new Float32Array(M * M), lamp = new Float32Array(M * M), T = 64, coarse = new Float32Array((T + 1) * (T + 1));
    for (let j = 0; j <= T; j++) for (let i = 0; i <= T; i++) coarse[j * (T + 1) + i] = (fbm2((x0 + (i / T) * SIZE) * 0.0015 + 4, (z0 + (j / T) * SIZE) * 0.0015 + 1) - 0.5) * 0.7;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const gx = ((i + 0.5) / M) * T, gz = ((j + 0.5) / M) * T, a = Math.floor(gx), b = Math.floor(gz), k = b * (T + 1) + a; tone[j * M + i] = lerp(lerp(coarse[k], coarse[k + 1], gx - a), lerp(coarse[k + T + 1], coarse[k + T + 2], gx - a), gz - b); }
    const paint = (x, z, r, fn) => {
      const ci = (x - x0) / ts - 0.5, cj = (z - z0) / ts - 0.5, n = Math.ceil(r / ts) + 1;
      for (let j = Math.max(0, Math.round(cj) - n); j <= Math.min(M - 1, Math.round(cj) + n); j++) for (let i = Math.max(0, Math.round(ci) - n); i <= Math.min(M - 1, Math.round(ci) + n); i++) fn(j * M + i, (Math.hypot(i - ci, j - cj) * ts) / r, i - ci, j - cj);
    };
    for (const c of craters) {
      const young = smooth(0.55, 0.95, c.fresh), seed = c.x * 0.37 + c.z * 0.11;
      paint(c.x, c.z, c.r * 4.5, (k, q, dx, dz) => {
        if (q > 1) return; const qq = q * 4.5; // qq: distance in crater radii
        if (qq < 1) tone[k] += 0.1 * smooth(c.floor + 0.05, 0.9, qq) * (0.5 + young); // bare rock shows on the walls
        else if (young > 0) { const ang = Math.atan2(dz, dx), ray = Math.pow(noise2(ang * 5 + seed, 1.5), 2) + 0.35 * Math.pow(noise2(ang * 17 + seed, 7.5), 2); tone[k] += young * 0.55 * ray * Math.exp(-(qq - 1) * 0.9) + young * 0.25 * Math.exp(-(qq - 1) * 3); }
      });
    }
    for (const [x, z, r, t, p] of marks) paint(x, z, r, (k, q) => { const e = 1 - smooth(0.6, 1, q); tone[k] += t * e; pave[k] = Math.max(pave[k], p * e); });
    for (const [x, z, r, a] of pools) paint(x, z, r, (k, q) => { if (q < 1) lamp[k] += a * (1 - q * q) * (1 - q * q); });
    // pack
    const half = shd.image.data, bytes = mac.image.data, toHalf = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < M * M; k++) {
      half[k * 2] = toHalf(shL[k]); half[k * 2 + 1] = toHalf(Math.max(shA[k], Hc[k] + (Math.min(thin[k], 1) - 0.5) * 3));
      bytes[k * 4] = 255 * Math.min(cov[k], 1); bytes[k * 4 + 1] = 255 * clamp(0.5 + tone[k], 0, 1); bytes[k * 4 + 2] = 255 * Math.min(lamp[k], 1); bytes[k * 4 + 3] = 255 * pave[k];
    }
    shd.needsUpdate = true; mac.needsUpdate = true;
  };
  return land;
}

// ------------------------------------------------------------------------------------------------ sky
function buildSky(w, kit) {
  kit.sky(w, look);
  // the sun: a small disc far brighter than anything else, so the bloom gives it a tight glare and nothing more
  const sunDisc = kit.add(w.far, new THREE.CircleGeometry(21, 28), new THREE.MeshBasicMaterial({ color: kit.hdr('#fff1dc', 4), fog: false, depthWrite: false }));
  sunDisc.position.copy(new V3(...SUN).normalize().multiplyScalar(5200)); sunDisc.lookAt(0, 0, 0); sunDisc.renderOrder = -8;
  const earth = kit.body(w, { k: 'earth', dir: EARTH, r: 640 });
  // the thin blue line of air round Earth's sunlit limb
  const dir = new V3(...EARTH).normalize(), sun = new V3(...SUN).normalize(), lit = sun.clone().multiplyScalar(0.9).addScaledVector(dir, -0.75).normalize();
  const halo = kit.add(w.far, new THREE.PlaneGeometry(640 * 2.6, 640 * 2.6), kit.glowMat(w, `vec2 p = (vUv - .5) * 2.6; float r = length(p);
    float day = smoothstep(-.35, .55, dot(p / max(r, .001), uLit));
    float a = exp(-max(r - 1., 0.) * 26.) * smoothstep(.93, 1., r) * (.12 + .88 * day);
    gl_FragColor = vec4(vec3(.25, .55, 1.) * a * 1.5, 1.);`, { uLit: { value: new THREE.Vector2() } }, { pre: 'uniform vec2 uLit;', p: { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false } }));
  halo.position.copy(earth.position); halo.lookAt(0, 0, 0); halo.renderOrder = -7; halo.updateMatrix();
  const X = new V3(), Y = new V3(), Z = new V3(); halo.matrix.extractBasis(X, Y, Z); halo.material.uniforms.uLit.value.set(lit.dot(X), lit.dot(Y)).normalize();
  // Glossy things mirror the sky map, and on the Moon half of what they mirror is sunlit ground. This disc is only for
  // that map: it is drawn once when the map is made, and hidden from the first frame on.
  const floor = kit.add(w.far, new THREE.CircleGeometry(6500, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8f887b', fog: false })); floor.position.y = -30;
  w.tick.push(() => { floor.visible = false; });
}

// ------------------------------------------------------------------------------------------------ a kit of parts
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (top, bottom, h, n = 12, open = false) => new THREE.CylinderGeometry(top, bottom, h, n, 1, open);
const ball = (r, n = 18, m = 12) => new THREE.SphereGeometry(r, n, m);
const cap = (r, n = 20, m = 7) => new THREE.SphereGeometry(r, n, m, 0, Math.PI * 2, 0, Math.PI / 2); // the upper half of a ball
const hoop = (r, t, n = 28, m = 6) => new THREE.TorusGeometry(r, t, m, n);
const blob = (r) => new THREE.IcosahedronGeometry(r, 1);
const flat = (g) => g.rotateX(-Math.PI / 2); // lay a shape drawn in the xy plane on the ground
const UP = new V3(0, 1, 0), HALF = Math.PI / 2, TAU = Math.PI * 2;
// whites are kept a little grey so that in full sun they stay under the bloom threshold: only lights glow
const WHITE = '#d3cfc5', GREY = '#8e9196', DARK = '#33363c', ORANGE = '#e8571f', GOLD = '#c9952f', STEEL = '#f2f4f7', WARM = '#ffd9a0', RED = '#ff3b2f', BLUE = '#46b7ff';
const TO_EARTH = new THREE.Quaternion().setFromUnitVectors(UP, new V3(...EARTH).normalize());
// a thin shell seen from both sides: the same faces again, turned over
function twoSided(g) {
  const a = g.index ? g.toNonIndexed() : g, b = a.clone(), p = b.attributes.position, t = new V3();
  for (let i = 0; i < p.count; i += 3) { t.fromBufferAttribute(p, i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, t.x, t.y, t.z); }
  b.computeVertexNormals();
  const g2 = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) { const x = a.attributes[k].array, y = b.attributes[k].array, arr = new Float32Array(x.length + y.length); arr.set(x); arr.set(y, x.length); g2.setAttribute(k, new THREE.BufferAttribute(arr, a.attributes[k].itemSize)); }
  return g2;
}

// Collects the pieces of buildings into a few merged meshes, one per material, so a whole settlement costs a few draw calls.
class Works {
  constructor(kit) { this.kit = kit; this.bins = new Map(); this.base = new THREE.Matrix4(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new V3(); this.one = new V3(1, 1, 1); this.c = new THREE.Color(); }
  // run fn with the origin moved to (x, y, z) and turned ry about the vertical: pieces are then placed in local metres
  site(x, y, z, ry, fn) { const keep = this.base.clone(); this.base.multiply(this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), this.one)); fn(); this.base.copy(keep); }
  // where a local point is in the world
  world(x, y, z) { return new V3(x, y, z).applyMatrix4(this.base); }
  // one piece: geometry g into a bin, coloured c (times k: lights go above 1), at p, turned r = [rx, ry, rz] or a quaternion
  put(bin, g, c, p, r, k = 1) {
    this.q.identity(); if (r) { if (r.isQuaternion) this.q.copy(r); else this.q.setFromEuler(this.e.set(r[0], r[1], r[2])); }
    this.m.compose(p ? this.v.set(p[0], p[1], p[2]) : this.v.set(0, 0, 0), this.q, this.one).premultiply(this.base);
    if (g.index) g = g.toNonIndexed(); g.applyMatrix4(this.m); this.kit.tint(g, this.c.set(c).multiplyScalar(k));
    if (!this.bins.has(bin)) this.bins.set(bin, []); this.bins.get(bin).push(g); return this;
  }
  // a round bar from a to b ([x, y, z] each): pipes, legs, masts, cables
  bar(bin, a, b, r, c, n = 6, k = 1) {
    const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    return this.put(bin, cyl(r, r, len, n), c, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(len)), k);
  }
  // a bin as one mesh
  mesh(bin, mat, cast = true) { const list = this.bins.get(bin); if (!list) return null; const m = new THREE.Mesh(this.kit.mergeGeometries(list), mat); m.castShadow = cast; m.receiveShadow = cast; return m; }
}

const GLINT = 'outgoingLight = min(outgoingLight, vec3(2.6));'; // the sun's glint on polished things: bright enough to sparkle, not to flood the bloom
function materials(w, kit, land) {
  return {
    hull: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.6, metalness: 0.2 }, land.lit({ key: 'moon-hull' })), // painted panels, trusses, concrete
    chrome: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.15, metalness: 1 }, { key: 'moon-chrome', final: GLINT }), // polished skin: shows Earth, the sun and the ground
    foil: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.3, metalness: 1 }, { key: 'moon-foil', normal: 'normal = normalize(normal + (vec3(ns(vOp * 2.6), ns(vOp * 2.6 + 7.), ns(vOp * 2.6 + 13.)) - .5) * .9);', final: GLINT }), // crinkled gold blanket
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }), // lit windows and light strips
    // gardens: lit by the sun through the glass, and by their own grow-lights where the sun does not reach
    garden: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.85, metalness: 0 }, land.lit({ key: 'moon-garden', emissive: 'totalEmissiveRadiance += diffuseColor.rgb * mix(.14, .8, lsSh);' })),
    // dome glass: a diagonal grid of thin struts drawn in the shader, clear glass between that turns solid where it mirrors something bright
    glass: kit.std(w, '#ffffff', { roughness: 0.05, metalness: 0.45, transparent: true, depthWrite: false }, land.lit({ key: 'moon-glass', fpars: 'float dgL;',
      color: `{ vec3 dgP = normalize(vOp); float dgU = atan(dgP.z, dgP.x) / 6.28318, dgV = acos(clamp(dgP.y, 0., 1.)) / 1.5708;
        float dgA = dgU * 24. + dgV * 3., dgB = dgU * 24. - dgV * 3., dgC = dgV * 6. + .5;
        dgL = max(smoothstep(.028 + fwidth(dgA), .028, abs(fract(dgA) - .5)), smoothstep(.028 + fwidth(dgB), .028, abs(fract(dgB) - .5))) * smoothstep(.1, .22, dgV);
        dgL = max(dgL, smoothstep(.02 + fwidth(dgC), .02, abs(fract(dgC) - .5)) * step(dgV, .95));
        diffuseColor.rgb = mix(vec3(.35, .6, .7), vec3(.5, .52, .54), dgL); diffuseColor.a = mix(.07, .95, dgL); }`,
      rough: 'roughnessFactor = mix(.05, .45, dgL);', metal: 'metalnessFactor = mix(.45, .6, dgL);',
      final: '{ vec3 dgS = totalSpecular - reflectedLight.directSpecular * lsSh; diffuseColor.a = clamp(diffuseColor.a + max(dgS.r, max(dgS.g, dgS.b)) * 1.3, 0., 1.); }' + GLINT })),
    // solar cells: dark blue glass with silver busbars, drawn from the panel's own coordinates
    panel: kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.32, metalness: 0.35 }, land.lit({ key: 'moon-panel', final: GLINT,
      color: 'if (diffuseColor.b > diffuseColor.r * 1.6) { vec2 pc = abs(fract(vOp.yz * vec2(.8, .5)) - .5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5), smoothstep(.46, .49, max(pc.x, pc.y))); }' })),
    // the telescope's reflector: rings and spokes of pale panels
    reflector: kit.std(w, '#bdbdb8', { roughness: 0.5, metalness: 0.3 }, land.lit({ key: 'moon-reflector', uniforms: { uCen: { value: new THREE.Vector2(land.scope.x, land.scope.z) } }, fpars: 'uniform vec2 uCen;',
      color: `{ vec2 rp = vWp.xz - uCen; float rr = length(rp) / 8., ra = atan(rp.y, rp.x) * 32. / 6.28318;
        diffuseColor.rgb *= (1. - .4 * max(smoothstep(.45, .49, abs(fract(rr) - .5)), smoothstep(.46, .495, abs(fract(ra) - .5)))) * (.88 + .24 * hs(vec3(floor(rr), floor(ra), 3.))); }` })),
    // radiator fins of the power station: dark plates with heat pipes glowing orange, hottest at the foot
    fin: kit.glowMat(w, `float pipe = pow(abs(sin(vUv.x * 44.)), 8.), heat = mix(1., .22, vUv.y) * (.85 + .15 * sin(uT * 1.7 + vW.x * .05));
      gl_FragColor = vec4(vec3(.035, .03, .03) + vec3(1., .27, .05) * (pipe * 2.4 * heat + .22 * heat * heat), 1.);`),
  };
}

// ------------------------------------------------------------------------------------------------ rocks
// A boulder: a ball cut by random planes, so it has flat faces and hard edges like broken rock.
function boulder(rand, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, planes = [], v = new V3();
  for (let i = 0; i < 11; i++) planes.push([new V3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), 0.55 + 0.4 * rand()]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let r = 1.15;
    for (const [n, h] of planes) { const d = v.dot(n); if (d > 0.05) r = Math.min(r, h / d); }
    p.setXYZ(i, v.x * r, v.y * r * 0.75, v.z * r);
  }
  g.computeVertexNormals(); return g; // the ball is not indexed, so every face keeps its own normal: crisp facets
}
function buildRocks(w, kit, land) {
  const mat = kit.std(w, look.rock, { roughness: 0.95 }, land.lit({ key: 'moon-rock', uniforms: { uDust: { value: kit.C('#b7ae9d') } }, fpars: 'uniform vec3 uDust;',
    color: 'diffuseColor.rgb = mix(diffuseColor.rgb * (.7 + .6 * ns(vWp * .9)), uDust, smoothstep(.5, .9, normalize(vWn).y) * .75);' })); // dust lies on the faces that look up
  const set = (o, s) => { o.scale.set(s.k * (0.8 + s.b * 0.5), s.k * (0.6 + s.c * 0.5), s.k); o.position.y += s.k * 0.18; o.rotation.set((s.a - 0.5) * 0.7, s.rot, (s.b - 0.5) * 0.7); if (s.k > 2.2) land.streak(s.x, s.y, s.z, s.k * 0.85); };
  // rubble beside the deck, in drifts rather than evenly
  const near = kit.spots(w, { every: 7, tries: 3, off: [5, 320], pow: 2.3, keep: (s) => { s.k = 0.5 + s.a * s.a * s.a * 7; if (s.off < 30) s.k = Math.min(s.k, (s.py - s.y - 4) / 1.4); return s.k > 0.4 && (noise2(s.x * 0.012, s.z * 0.012) > 0.42 || s.c > 0.82); } }); // (near the deck: small enough to lie under it)
  // blocks thrown out of the younger craters lie round their rims
  const thrown = [];
  for (const c of land.craters) {
    if (c.fresh < 0.5 && c !== land.city) continue;
    for (let i = 0, n = Math.round(c.r * 0.27); i < n; i++) {
      const a = w.rand() * TAU, q = 0.8 + 1.3 * w.rand() * w.rand(), x = c.x + Math.cos(a) * c.r * q, z = c.z + Math.sin(a) * c.r * q, d = w.field.dist(x, z); if (d < 34) continue;
      thrown.push({ x, z, y: land.ground(x, z), s: 0, rot: w.rand() * TAU, a: w.rand(), b: w.rand(), c: w.rand(), k: 0.8 + Math.pow(w.rand(), 3) * Math.min(c.r * 0.06, d * 0.06, 11) });
    }
  }
  // small stones are coarse shapes, big boulders finer ones; three of each
  for (let i = 0; i < 3; i++) {
    const coarse = boulder(w.rand, 1), fine = boulder(w.rand, 2), mine = (list, big) => list.filter((s, n) => n % 3 === i && s.k > 3.4 === big);
    kit.instances(w, coarse, mat, mine(near, false), set, { range: 900, cast: true }); kit.instances(w, fine, mat, mine(near, true), set, { range: 2600, cast: true });
    kit.instances(w, coarse, mat, mine(thrown, false), set, { range: 1100, chunk: 1e9 }); kit.instances(w, fine, mat, mine(thrown, true), set, { cast: true, chunk: 1e9 });
  }
}

// ------------------------------------------------------------------------------------------------ buildings
// a habitat: a polished capsule on cradles with a band of lit windows and an airlock at one end
function habitat(works, land, x, z, ry, len = 26, r = 4.2) {
  works.site(x, land.ground(x, z) - 0.4, z, ry, () => {
    works.put('chrome', new THREE.CapsuleGeometry(r, len - 2 * r, 8, 24), STEEL, [0, r + 1.6, 0], [0, 0, HALF]);
    for (const dx of [-len * 0.3, 0, len * 0.3]) works.put('hull', box(1.2, 2.4, r * 1.9), DARK, [dx, 1.2, 0]);
    for (let i = -3; i <= 3; i++) for (const sd of [-1, 1]) works.put('lamp', box(1.5, 0.55, 0.12), WARM, [(i * (len - 2.8 * r)) / 6, r + 2.6, sd * r * 0.972], [sd * -0.24, 0, 0], 2);
    works.put('hull', box(3.2, 3.6, 3), WHITE, [len / 2 + 0.6, 2.9, 0]).put('lamp', box(0.1, 1.9, 1.2), WARM, [len / 2 + 2.25, 2.7, 0], null, 1.6);
    works.bar('hull', [-len * 0.2, r * 2 + 1.4, 0], [-len * 0.2, r * 2 + 6.5, 0], 0.1, GREY, 5);
    for (const dx of [-len * 0.3, 0, len * 0.3]) { const p = works.world(dx, 0, 0); land.solid(p.x, p.z, r + 0.5, r * 2 + 1.2); }
  });
}
// a sphere tank on a ring of legs
function tank(works, land, x, z, r, c = WHITE, bin = 'hull') {
  works.site(x, land.ground(x, z) - 0.3, z, 0, () => {
    works.put(bin, ball(r, 20, 14), c, [0, r + 1.5, 0]).put('hull', hoop(r * 0.75, 0.3, 20, 5), GREY, [0, r * 0.45 + 1.5, 0], [HALF, 0, 0]);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; works.bar('hull', [Math.cos(a) * r * 0.75, r * 0.45 + 1.5, Math.sin(a) * r * 0.75], [Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9], 0.22, GREY, 5); }
  });
  land.solid(x, z, r, r * 2 + 1.5, true);
}
// a dish aerial on a pedestal, looking at Earth
function dish(works, land, x, z, r, lamps) {
  const pts = []; for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector2((r * i) / 10, 0.3 * r * (i / 10) ** 2));
  works.site(x, land.ground(x, z) - 0.3, z, 0, () => {
    const h = r * 1.25, e = new V3(...EARTH).normalize();
    works.put('hull', cyl(r * 0.1, r * 0.2, h, 8), GREY, [0, h / 2, 0]).put('hull', box(r * 0.5, r * 0.3, r * 0.5), GREY, [0, h, 0]);
    works.put('hull', twoSided(new THREE.LatheGeometry(pts, 28)), WHITE, [0, h, 0], TO_EARTH);
    works.bar('hull', [0, h, 0], [e.x * r * 0.75, h + e.y * r * 0.75, e.z * r * 0.75], r * 0.03, GREY, 5).put('hull', box(r * 0.14, r * 0.14, r * 0.14), DARK, [e.x * r * 0.75, h + e.y * r * 0.75, e.z * r * 0.75]);
    lamps.red.push(works.world(e.x * r * 0.8, h + e.y * r * 0.8, e.z * r * 0.8));
  });
  land.solid(x, z, r * 0.8, r * 1.5, true);
}
// a lattice mast: four legs drawing together, rings and braces, a light on top
function mast(works, land, x, z, h, foot, lamps) {
  const y = land.ground(x, z) - 0.3;
  works.site(x, y, z, 0.4, () => {
    const at = (t, i) => { const wd = lerp(foot, foot * 0.16, t), a = (i * Math.PI) / 2 + Math.PI / 4; return [Math.cos(a) * wd, h * t, Math.sin(a) * wd]; }, levels = Math.round(h / 10);
    for (let i = 0; i < 4; i++) works.bar('hull', at(0, i), at(1, i), 0.3, WHITE, 5);
    for (let l = 1; l <= levels; l++) for (let i = 0; i < 4; i++) { works.bar('hull', at(l / levels, i), at(l / levels, i + 1), 0.16, WHITE, 4); works.bar('hull', at((l - 1) / levels, i), at(l / levels, i + 1), 0.14, ORANGE, 4); }
    works.bar('hull', [0, h, 0], [0, h + 7, 0], 0.14, GREY, 5);
    lamps.red.push(works.world(0, h + 7.3, 0), works.world(0, h * 0.5, 0));
  });
  land.streak(x, y, z, h, 2.2); return y + h;
}
// a landing pad: a dark slab with a painted ring, lights round the edge, and the dust blown clear around it
function pad(works, land, x, z, lamps, r = 22) {
  works.site(x, land.ground(x, z), z, 0, () => {
    works.put('hull', cyl(r, r + 1.2, 0.9, 40), '#4d5056', [0, 0.25, 0]).put('hull', flat(new THREE.RingGeometry(r * 0.62, r * 0.7, 40)), WHITE, [0, 0.74, 0]).put('hull', flat(new THREE.RingGeometry(0, r * 0.12, 20)), ORANGE, [0, 0.74, 0]);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; lamps.blue.push(works.world(Math.cos(a) * (r + 0.4), 1.1, Math.sin(a) * (r + 0.4))); }
  });
  land.mark(x, z, r + 16, 0.16, 0); land.mark(x, z, r + 5, 0, 0.9);
}
// a cargo lander: a gold-wrapped stage on four legs with a white cargo pod on top. Built at the origin of whatever works it is given.
function landerParts(works, k = 1) {
  works.put('foil', cyl(4 * k, 4 * k, 3.4 * k, 8), GOLD, [0, 4.3 * k, 0]).put('hull', cyl(1.1 * k, 1.9 * k, 2.2 * k, 12, true), DARK, [0, 1.6 * k, 0]);
  works.put('hull', cyl(2.6 * k, 3.2 * k, 3.4 * k, 10), WHITE, [0, 7.7 * k, 0]).put('hull', cyl(1.2 * k, 2.6 * k, 1.2 * k, 10), WHITE, [0, 10 * k, 0]).put('lamp', cyl(2.72 * k, 2.95 * k, 0.5 * k, 10, true), WARM, [0, 8.3 * k, 0], null, 1.7);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    works.bar('chrome', [c * 3.4 * k, 5.2 * k, s * 3.4 * k], [c * 7.4 * k, 0.3 * k, s * 7.4 * k], 0.24 * k, STEEL, 6).bar('chrome', [c * 3.4 * k, 2.8 * k, s * 3.4 * k], [c * 6.2 * k, 1.8 * k, s * 6.2 * k], 0.15 * k, STEEL, 5);
    works.put('hull', cyl(1 * k, 1.1 * k, 0.3 * k, 10), GREY, [c * 7.4 * k, 0.15 * k, s * 7.4 * k]).put('chrome', ball(1.3 * k, 12, 8), STEEL, [Math.cos(a + 0.785) * 4.3 * k, 4.3 * k, Math.sin(a + 0.785) * 4.3 * k]);
  }
}
function lander(works, land, x, z, ry, lamps, k = 1) {
  works.site(x, land.ground(x, z) + 0.7, z, ry, () => { landerParts(works, k); lamps.red.push(works.world(0, 11 * k, 0)); });
  land.solid(x, z, 5 * k, 10 * k);
}
// the ship: a polished steel rocket on its launch mount, with a service tower beside it
function rocket(works, land, x, z, lamps) {
  const y = land.ground(x, z);
  works.site(x, y, z, 0.5, () => {
    const body = [[3.3, 0], [4.5, 2.5], [4.5, 44], [4.25, 50], [3.3, 56], [1.7, 60.5], [0.45, 62.6], [0, 62.8]].map(([r, h]) => new THREE.Vector2(r, h));
    works.put('hull', cyl(8, 9.5, 3.4, 12), GREY, [0, 1.7, 0]).put('chrome', new THREE.LatheGeometry(body, 32), STEEL, [0, 4.4, 0]).put('hull', cyl(4.56, 4.56, 4, 32, true), DARK, [0, 6.6, 0]);
    for (const [a, h0, h1, wd] of [[0, 5, 17, 5.5], [Math.PI, 5, 17, 5.5], [0, 49, 58, 3.6], [Math.PI, 49, 58, 3.6]]) works.put('hull', box(wd, h1 - h0, 0.5), DARK, [Math.cos(a) * (4 + wd / 2), (h0 + h1) / 2, Math.sin(a) * (4 + wd / 2)], [0, -a, 0]);
    // service tower: an open frame with three arms reaching to the hull
    const tx = -13, tw = 3, H = 66, corners = [[-tw, -tw], [tw, -tw], [tw, tw], [-tw, tw]];
    for (const [dx, dz] of corners) works.bar('hull', [tx + dx, 0, dz], [tx + dx, H, dz], 0.32, ORANGE, 5);
    for (let l = 1; l <= 9; l++) for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4], h = (H * l) / 9; works.bar('hull', [tx + a[0], h, a[1]], [tx + b[0], h, b[1]], 0.18, ORANGE, 4).bar('hull', [tx + a[0], h - H / 9, a[1]], [tx + b[0], h, b[1]], 0.13, GREY, 4); }
    for (const h of [22, 40, 55]) { works.put('hull', box(7, 1.1, 2.2), GREY, [tx + 6.5, h, 0]); lamps.warm.push(works.world(tx + 3.2, h + 1.6, 2.4)); }
    lamps.red.push(works.world(tx, H + 1.5, 0), works.world(0, 67.6, 0));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; lamps.warm.push(works.world(Math.cos(a) * 13, 1.2, Math.sin(a) * 13)); }
  });
  land.streak(x, y, z, 66, 3); land.solid(x, z, 5, 30); land.mark(x, z, 40, 0.14, 0); land.mark(x, z, 24, 0, 0.9);
}
// control tower: a shaft with a lit cab
function tower(works, land, x, z, lamps) {
  const y = land.ground(x, z) - 0.4;
  works.site(x, y, z, 0, () => {
    works.put('hull', cyl(2.1, 3, 30, 10), WHITE, [0, 15, 0]).put('hull', cyl(6.6, 5, 1.3, 10), GREY, [0, 30.6, 0]).put('lamp', cyl(6, 5.6, 2.8, 10, true), WARM, [0, 32.6, 0], null, 1.5);
    works.put('hull', cyl(7, 6.4, 0.8, 10), WHITE, [0, 34.4, 0]).bar('hull', [0, 34.8, 0], [0, 43, 0], 0.16, GREY, 5);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.314; works.bar('hull', [Math.cos(a) * 6.05, 31.2, Math.sin(a) * 6.05], [Math.cos(a) * 6.05, 34, Math.sin(a) * 6.05], 0.16, DARK, 4); }
    lamps.red.push(works.world(0, 43.4, 0));
  });
  land.streak(x, y, z, 35, 2.4); land.solid(x, z, 3.2, 14);
}
// a hangar: half a tube with a lit doorway at the +z end
function hangar(works, land, x, z, ry, len = 46, r = 14) {
  works.site(x, land.ground(x, z) - 0.5, z, ry, () => {
    works.put('hull', new THREE.CylinderGeometry(r, r, len, 24, 1, true, -HALF, Math.PI), WHITE, [0, 0, 0], [HALF, 0, 0]);
    works.put('hull', new THREE.CircleGeometry(r, 24, 0, Math.PI), GREY, [0, 0, len / 2]).put('hull', new THREE.CircleGeometry(r, 24, 0, Math.PI), GREY, [0, 0, -len / 2], [0, Math.PI, 0]);
    works.put('lamp', box(r * 1.1, r * 0.55, 0.2), WARM, [0, r * 0.3, len / 2 + 0.1], null, 1.3);
    for (let i = -2; i <= 2; i++) works.put('hull', new THREE.TorusGeometry(r + 0.15, 0.35, 4, 16, Math.PI), ORANGE, [0, 0, (i * len) / 5]);
    for (const dz of [-len * 0.3, 0, len * 0.3]) { const p = works.world(0, 0, dz); land.solid(p.x, p.z, r * 0.9, r * 0.9, true); }
  });
}
// a pressurised rover: cabin, six wheels, a gold visor. Built at the origin of whatever works it is given, nose toward +x.
function roverParts(works) {
  works.put('hull', box(6.4, 0.5, 2.6), DARK, [0, 1.3, 0]).put('hull', new THREE.CapsuleGeometry(1.35, 2.6, 6, 12), WHITE, [-0.3, 2.9, 0], [0, 0, HALF]).put('foil', box(0.3, 1.1, 2), GOLD, [1.75, 3.1, 0], [0, 0, -0.3]);
  for (const dx of [-2.4, 0, 2.4]) for (const dz of [-1.6, 1.6]) works.put('hull', cyl(0.85, 0.85, 0.7, 12), '#24262a', [dx, 0.85, dz], [HALF, 0, 0]);
  works.bar('hull', [-2.6, 1.6, 0], [-2.6, 5.4, 0], 0.07, GREY, 4).put('lamp', box(0.12, 0.3, 1.9), WARM, [3.24, 1.75, 0], null, 3);
}
// a pipeline: polished pipe on short trestles, following the ground along a line of [x, z] points
function pipeline(works, land, pts, r = 0.55) {
  let prev = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[i + 1], n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 11);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = lerp(x1, x2, k / n), z = lerp(z1, z2, k / n), g = land.ground(x, z), p = [x, g + 1.7, z];
      if (prev) works.bar('chrome', prev, p, r, STEEL, 8);
      works.put('hull', box(0.5, 1.7, 0.5), GREY, [x, g + 0.85, z]); prev = p;
    }
  }
}

// ------------------------------------------------------------------------------------------------ domes
// A biodome is drawn as instances of three unit shapes: the glass, a base ring, and (for all but the great dome) a garden.
function domeShapes(kit) {
  const garden = [kit.tint(cyl(0.965, 0.965, 0.03, 32).translate(0, 0.02, 0), '#2f7a36'), kit.tint(cyl(0.5, 0.56, 0.1, 24).translate(0.12, 0.08, 0.06), '#3f8f3f'), kit.tint(box(0.22, 0.12, 0.16).translate(-0.5, 0.09, -0.3), WHITE)];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + i, r = 0.2 + (0.68 * ((i * 7) % 6)) / 6, h = 0.2 + (0.2 * ((i * 3) % 4)) / 4, x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.hypot(x - 0.12, z - 0.06) < 0.5 ? 0.13 : 0.03;
    garden.push(kit.tint(cyl(0.012, 0.02, h * 0.55, 5).translate(x, y + h * 0.27, z), '#5a4634'), kit.tint(blob(h * 0.32).translate(x, y + h * 0.66, z), ['#1f7a3e', '#2f9a48', '#187046'][i % 3]));
  }
  const base = [kit.tint(cyl(1.015, 1.05, 0.16, 40, true).translate(0, -0.02, 0), WHITE), kit.tint(cyl(1.05, 1.07, 0.25, 40, true).translate(0, -0.2, 0), GREY), kit.tint(flat(new THREE.RingGeometry(0.96, 1.05, 40)).translate(0, 0.06, 0), WHITE)];
  return { glass: cap(1, 40, 14), base: kit.merged(base), garden: kit.merged(garden) };
}
// the great dome in the city crater has a park of its own: terraces, a ring pond like a mirror, tall trees, a light spire
function park(works, x, y, z, r, rand, lamps) {
  works.site(x, y, z, 0, () => {
    works.put('garden', cyl(r * 0.965, r * 0.965, 0.6, 48), '#2f7a36', [0, 0.3, 0]).put('garden', cyl(r * 0.66, r * 0.7, 3, 40), '#37843a', [0, 2.1, 0]).put('garden', cyl(r * 0.4, r * 0.44, 3, 32), '#3f8f3f', [0, 5.1, 0]).put('garden', cyl(r * 0.17, r * 0.2, 2.6, 24), '#4a9a46', [0, 7.9, 0]);
    works.put('chrome', flat(new THREE.RingGeometry(r * 0.74, r * 0.86, 56)), '#7fc4e8', [0, 0.66, 0]); // the pond
    const level = (q) => (q < r * 0.17 ? 9.2 : q < r * 0.4 ? 6.6 : q < r * 0.66 ? 3.6 : 0.6);
    for (let i = 0; i < 54; i++) {
      const a = rand() * TAU, q = r * (0.2 + 0.72 * Math.sqrt(rand())); if (q > r * 0.72 && q < r * 0.88) continue;
      const h = 5 + 7 * rand(), tx = Math.cos(a) * q, tz = Math.sin(a) * q, ty = level(q), green = ['#1f7a3e', '#2f9a48', '#187046', '#46a84e'][i % 4];
      works.put('garden', cyl(0.22, 0.4, h * 0.55, 5), '#5a4634', [tx, ty + h * 0.27, tz]).put('garden', blob(h * 0.34), green, [tx, ty + h * 0.68, tz]).put('garden', blob(h * 0.22), green, [tx + h * 0.16, ty + h * 0.5, tz + h * 0.1]);
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; works.put('hull', box(5, 3, 4), WHITE, [Math.cos(a) * r * 0.54, 5.1, Math.sin(a) * r * 0.54], [0, -a, 0]).put('lamp', box(0.15, 1.3, 3), WARM, [Math.cos(a) * (r * 0.54 + 2.55), 5.2, Math.sin(a) * (r * 0.54 + 2.55)], [0, -a, 0], 1.8); }
    works.put('hull', cyl(0.6, 1.1, 24, 8), WHITE, [0, 21, 0]).put('lamp', ball(1.2, 12, 8), WARM, [0, 33.6, 0], null, 2);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; lamps.warm.push(works.world(Math.cos(a) * r * 0.9, 2.2, Math.sin(a) * r * 0.9)); }
  });
}

// ------------------------------------------------------------------------------------------------ the settlement
// Tranquility city: the great dome on the floor of the first crater, a ring of lesser domes joined to it by tubes
function buildCity(w, kit, land, works, domes, lamps) {
  const c = land.city, f = w.field, lp = w.loop, R = w.rand, y0 = land.ground(c.x, c.z) - 0.5;
  const free = (x, z, r) => !lp.surf[f.idx(x, z)] || f.dist(x, z) > r + 15; // not where the deck's legs come down
  domes.push({ x: c.x, y: y0, z: c.z, r: 46, own: true }); park(works, c.x, y0, c.z, 46, R, lamps); land.mark(c.x, c.z, 120, -0.04, 0.55);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.5, r = 15 + 10 * R(), d = 46 + 18 + r + 8 * R(), ca = Math.cos(a), sa = Math.sin(a), x = c.x + ca * d, z = c.z + sa * d; if (!free(x, z, r)) continue;
    const y = Math.min(land.ground(x, z), land.ground(x + ca * r, z + sa * r)) - 0.5; domes.push({ x, y, z, r });
    // a tube back to the great dome, with a strip of skylight along its top
    const p0 = [c.x + ca * 45, y0 + 2.6, c.z + sa * 45], p1 = [x - ca * (r - 1), y + 2.6, z - sa * (r - 1)];
    works.bar('hull', p0, p1, 2.3, WHITE, 10).bar('lamp', [p0[0], p0[1] + 2.25, p0[2]], [p1[0], p1[1] + 2.25, p1[2]], 0.22, WARM, 4, 1.8);
  }
  // light masts round the crater floor
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.1, x = c.x + Math.cos(a) * 118, z = c.z + Math.sin(a) * 118; if (!free(x, z, 4)) continue; const y = land.ground(x, z); works.bar('hull', [x, y, z], [x, y + 16, z], 0.25, GREY, 5); lamps.flood.push(new V3(x, y + 16.5, z)); land.pool(x, z, 46, 0.8); }
  // on the far rim, where Earth hangs, an array of big dishes listens to it
  for (let i = 0; i < 4; i++) { const a = -1.92 + i * 0.3, x = c.x + Math.cos(a) * (c.r + 46 + (i % 2) * 34), z = c.z + Math.sin(a) * (c.r + 46 + (i % 2) * 34); if (f.dist(x, z) > 60) dish(works, land, x, z, 15, lamps); }
}

// The base at the start line: the mirror village to the west of the deck, the launch field to the east.
function buildBase(w, kit, land, works, domes, lamps) {
  const lp = w.loop, P = new V3(), fr = { R: new V3(), T: new V3(), U: new V3() };
  // a place beside the start straight: s metres past the line, x metres right of the deck's centre; ry turns local x to point right
  const at = (s, x) => { lp.pos(s, x, 0, P, fr); return { x: P.x, z: P.z, ry: Math.atan2(-fr.R.z, fr.R.x) }; };
  // west: rows of habitats end-on to the track, so their polished flanks catch Earth; a spine tube joins the rows
  let last = null;
  for (let i = 0; i < 5; i++) {
    const s = 60 + i * 46, a = at(s, -47.5), b = at(s, -88), h = at(s, -67.5), hy = land.ground(h.x, h.z) - 0.4;
    habitat(works, land, a.x, a.z, a.ry, 27); habitat(works, land, b.x, b.z, b.ry + Math.PI, 27);
    works.site(h.x, hy, h.z, 0, () => works.put('hull', cyl(3.6, 4, 6.8, 12), WHITE, [0, 3.4, 0]).put('lamp', cyl(3.72, 3.84, 0.7, 12, true), WARM, [0, 4.7, 0], null, 1.7));
    if (last) works.bar('hull', [last.x, last.y + 3.2, last.z], [h.x, hy + 3.2, h.z], 1.7, WHITE, 8).bar('lamp', [last.x, last.y + 4.85, last.z], [h.x, hy + 4.85, h.z], 0.18, WARM, 4, 1.7);
    last = { x: h.x, y: hy, z: h.z }; land.solid(h.x, h.z, 4, 7); land.mark(h.x, h.z, 46, -0.05, 0.75); land.pool(h.x, h.z, 44, 0.5);
  }
  const t = at(16, -50); tower(works, land, t.x, t.z, lamps);
  for (const [s, x, r] of [[110, -138, 9], [170, -152, 7], [232, -130, 8], [58, -158, 6], [284, -168, 10]]) { const q = at(s, x); dish(works, land, q.x, q.z, r, lamps); }
  const m = at(322, -118); mast(works, land, m.x, m.z, 84, 7, lamps);
  const hg = at(-92, -76); hangar(works, land, hg.x, hg.z, hg.ry + HALF);
  // east: the ship on its mount, landing pads, tanks, the old lander under glass
  const rk = at(172, 104); rocket(works, land, rk.x, rk.z, lamps);
  const pads = [[72, 78, 1], [124, 154, 0], [262, 92, 1.25]].map(([s, x, k]) => { const q = at(s, x); pad(works, land, q.x, q.z, lamps); if (k) lander(works, land, q.x, q.z, s, lamps, k); return q; });
  for (let i = 0; i < 6; i++) { const q = at(2 + Math.floor(i / 2) * 17, 62 + (i % 2) * 17); tank(works, land, q.x, q.z, 6, i === 3 ? STEEL : WHITE, i === 3 ? 'chrome' : 'hull'); }
  const old = at(-74, 68), oy = land.ground(old.x, old.z); domes.push({ x: old.x, y: oy - 0.3, z: old.z, r: 12, own: true });
  works.site(old.x, oy, old.z, 0.7, () => { landerParts(works, 0.5); works.bar('hull', [5, 0, 3], [5, 4.2, 3], 0.05, GREY, 4).put('hull', box(1.7, 1, 0.04), ORANGE, [5.85, 3.7, 3]); });
  land.mark(old.x, old.z, 12, 0.1, 0);
  // a pipeline along the east side of the deck, a ring road for the rovers, parked rovers
  const line = []; for (let s = -170; s <= 300; s += 47) { const q = at(s, 31); line.push([q.x, q.z]); } pipeline(works, land, line);
  const road = [at(-120, 44), at(300, 44), at(300, 204), at(-120, 204)].map((q) => [q.x, q.z]);
  for (let i = 0; i < 4; i++) land.line(...road[i], ...road[(i + 1) % 4], 6, -0.07, 0.85);
  for (const [s, x, turn] of [[-30, 52, 0.2], [-18, 54, 0.1], [40, -36, 2.6], [150, 60, 1.2], [226, 60, 1.9], [-112, -44, 0.8], [-124, -48, 0.9]]) { const q = at(s, x); works.site(q.x, land.ground(q.x, q.z), q.z, turn, () => roverParts(works)); }
  // wheel tracks: faint dark lines from the base out to the far works
  const hub = at(140, 204);
  for (const [x, z] of [[land.city.x + 150, land.city.z + 240], [430, 180], [600, 520], [land.scope.x - 200, land.scope.z - 40], [760, -260]]) land.line(hub.x, hub.z, x, z, 3.2, -0.08, 0.25);
  return { pad: pads[1], road };
}

// Floodlight masts along the deck (close together through the base) and pennants at the start
function buildDeckside(w, kit, land, works, lamps) {
  const lp = w.loop, P = new V3(), fr = { R: new V3(), T: new V3(), U: new V3() };
  for (let s = -150; s < lp.L - 200; s += s < 380 ? 58 : 150) for (const sd of s < 380 ? [-1, 1] : [Math.round(s / 150) % 2 ? 1 : -1]) {
    const i = lp.idx(s); if (!lp.surf[i] || !lp.surf[lp.idx(s + 12)] || !lp.surf[lp.idx(s - 12)] || Math.abs(lp.bk[i]) > 0.25) continue; // (an upright mast would lean in over a banked deck)
    lp.pos(s, sd * (lp.w[i] + 8), 0, P, fr); const g = land.ground(P.x, P.z), top = P.y + 15; if (top - g > 55) continue;
    works.bar('hull', [P.x, g, P.z], [P.x, top, P.z], 0.28, GREY, 6).bar('hull', [P.x, top, P.z], [P.x - fr.R.x * sd * 3, top + 0.5, P.z - fr.R.z * sd * 3], 0.16, GREY, 5);
    lamps.flood.push(new V3(P.x - fr.R.x * sd * 3, top + 0.2, P.z - fr.R.z * sd * 3)); land.streak(P.x, g, P.z, top - g, 1.2); land.pool(P.x, P.z, 30, 0.7);
  }
  // a pipeline keeps the deck company wherever the ground is near enough under it
  let run = [];
  for (let s = 400; s < lp.L - 190; s += 22) {
    const i = lp.idx(s); lp.pos(s, -(lp.w[i] + 14), 0, P);
    if (lp.surf[i] && P.y - land.ground(P.x, P.z) < 24) run.push([P.x, P.z]); else { if (run.length > 2) pipeline(works, land, run, 0.5); run = []; }
  }
  if (run.length > 2) pipeline(works, land, run, 0.5);
  for (let s = -66; s <= 126; s += 24) for (const sd of [-1, 1]) {
    lp.pos(s, sd * (lp.w[lp.idx(s)] + 5.5), 0, P, fr); const g = land.ground(P.x, P.z), top = P.y + 9;
    works.bar('hull', [P.x, g, P.z], [P.x, top, P.z], 0.09, GREY, 4).put('hull', box(0.05, 1.5, 2.6), (s / 24) % 2 ? WHITE : ORANGE, [P.x - fr.T.x * 1.35, top - 0.8, P.z - fr.T.z * 1.35], [0, Math.atan2(fr.T.x, fr.T.z), 0]);
  }
}

// The second crater is a radio telescope: the bowl is lined with reflector panels, and three masts on the rim hold the
// receiver over the middle on cables. The deck runs along its eastern rim after the second leap.
function buildScope(w, kit, land, works, lamps, mats) {
  const c = land.scope, R = 112, y0 = land.ground(c.x, c.z), rings = 30, segs = 72, pos = [], idx = [];
  for (let k = 0; k <= rings; k++) for (let s = 0; s <= segs; s++) { const r = (R * k) / rings, a = (s / segs) * TAU, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; pos.push(x, land.ground(x, z) + 1.3, z); }
  for (let k = 0; k < rings; k++) for (let s = 0; s < segs; s++) { const a = k * (segs + 1) + s, b = a + segs + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  kit.add(w.scene, g, mats.reflector).receiveShadow = true;
  // a rim beam round the reflector, with a light at every other post
  for (let s = 0; s < segs; s++) {
    const at = (n) => { const a = (n / segs) * TAU, x = c.x + Math.cos(a) * (R + 1.5), z = c.z + Math.sin(a) * (R + 1.5); return [x, land.ground(x, z) + 2.6, z]; }, p = at(s);
    works.bar('hull', p, at(s + 1), 0.5, WHITE, 5).put('hull', box(0.7, 2.6, 0.7), GREY, [p[0], p[1] - 1.3, p[2]]); if (s % 2 === 0) lamps.blue.push(new V3(p[0], p[1] + 0.9, p[2]));
  }
  // the receiver: a three-cornered platform with the instrument drum hanging under it
  const F = y0 + 128;
  works.site(c.x, F, c.z, 0, () => {
    works.put('hull', cyl(12, 12, 1.4, 3), GREY, [0, 0, 0]).put('chrome', cyl(4.2, 4.2, 7, 18), STEEL, [0, -4.2, 0]).put('hull', cyl(1.4, 3, 5.5, 14, true), DARK, [0, -10.4, 0]).put('lamp', cyl(4.26, 4.26, 0.5, 18, true), WARM, [0, -2.4, 0], null, 1.8);
    for (let i = 0; i < 3; i++) lamps.red.push(works.world(Math.cos((i / 3) * TAU) * 11.5, 1.6, Math.sin((i / 3) * TAU) * 11.5));
  });
  land.streak(c.x, y0, c.z, 128, 0.9);
  for (const a of [1.57, 3.58, 4.8]) { // clear of the deck, which passes to the east
    const x = c.x + Math.cos(a) * (c.r + 14), z = c.z + Math.sin(a) * (c.r + 14), top = mast(works, land, x, z, 118, 9, lamps);
    works.bar('hull', [x, top, z], [c.x + Math.cos(a) * 11, F + 0.7, c.z + Math.sin(a) * 11], 0.4, GREY, 5);
  }
  land.mark(c.x, c.z, R + 30, -0.03, 0.5);
}

// The young crater under the second leap: a drilling camp on its shadowed floor, floodlit, with a track winding down to it
function buildPit(w, kit, land, works, lamps) {
  const c = land.pit, y = land.ground(c.x, c.z);
  works.site(c.x, y, c.z, 0.6, () => {
    works.put('hull', box(9, 4, 6), WHITE, [8, 2, -6]).put('lamp', box(9.1, 1, 4), WARM, [8, 2.4, -6], null, 1.6).put('hull', cyl(2.6, 2.6, 7, 14), ORANGE, [-4, 3.5, -12]).put('chrome', cyl(1.1, 1.1, 16, 10), STEEL, [10, 1.4, 8], [0, 0.4, HALF]);
    works.bar('hull', [-3, 0, 3], [0, 15, 0], 0.3, ORANGE, 5).bar('hull', [3, 0, 3], [0, 15, 0], 0.3, ORANGE, 5).bar('hull', [0, 0, -4], [0, 15, 0], 0.3, ORANGE, 5).bar('chrome', [0, 0, 0], [0, 13, 0], 0.35, STEEL, 6); // the drill
    for (const [x, z] of [[18, 10], [-16, -8], [4, 20], [-10, 16]]) { works.bar('hull', [x, 0, z], [x, 9, z], 0.2, GREY, 5); const q = works.world(x, 9.4, z); lamps.flood.push(q); land.pool(q.x, q.z, 34, 0.9); }
  });
  works.site(c.x + 14, land.ground(c.x + 14, c.z + 12), c.z + 12, 2.2, () => roverParts(works));
  land.mark(c.x, c.z, 30, -0.05, 0.6);
  for (let i = 0; i < 40; i++) { const a = 0.6 + i * 0.16, r = 20 + i * 4.2; land.mark(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 5, -0.09, 0.3); } // the track spirals up the wall
}

// The dome stretch: greenhouses in twos and threes beside the climb to the plateau
function buildGardens(w, kit, land, works, domes, lamps) {
  const spots = kit.spots(w, { every: 58, tries: 2, off: [30, 180], pow: 1.1, zone: 'domes' });
  const room = (x, z, r) => domes.every((d) => Math.hypot(d.x - x, d.z - z) > d.r + r + 5) && w.field.dist(x, z) > r + 26;
  const seat = (x, z, r) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < 6; i++) { const y = land.ground(x + Math.cos(i) * r, z + Math.sin(i) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo < r * 0.3 ? lo - 0.3 : null; };
  for (const s of spots) {
    const r = 15 + 17 * s.a * s.a, y = seat(s.x, s.z, r); if (y === null || !room(s.x, s.z, r)) continue;
    domes.push({ x: s.x, y, z: s.z, r }); land.mark(s.x, s.z, r + 16, -0.04, 0.5);
    // a smaller house beside it, joined by a tube
    const a = s.rot, r2 = r * 0.5, d = r + r2 + 7, x2 = s.x + Math.cos(a) * d, z2 = s.z + Math.sin(a) * d, y2 = seat(x2, z2, r2); if (y2 === null || !room(x2, z2, r2)) continue;
    domes.push({ x: x2, y: y2, z: z2, r: r2 });
    works.bar('hull', [s.x + Math.cos(a) * (r - 1), y + 2.2, s.z + Math.sin(a) * (r - 1)], [x2 - Math.cos(a) * (r2 - 1), y2 + 2.2, z2 - Math.sin(a) * (r2 - 1)], 1.9, WHITE, 8);
  }
}

// A solar field inside the lap, east of the base: tables of blue cells all turned to the low sun, so from the start
// straight you look at their lit faces
function buildSolar(w, kit, land, mats) {
  const sun = land.sun, turn = Math.atan2(sun.z, -sun.x), sx = sun.x / Math.hypot(sun.x, sun.z), sz = sun.z / Math.hypot(sun.x, sun.z);
  const table = kit.merged([kit.tint(box(0.2, 5, 12).rotateZ(-0.62).translate(0, 3.5, 0), '#2a4b9c'), kit.tint(box(0.3, 5.3, 0.3).rotateZ(-0.62).translate(0.14, 3.45, 0), GREY), kit.tint(cyl(0.2, 0.26, 3.4, 5).translate(0.7, 1.7, 0), GREY)]).rotateY(turn);
  const list = [];
  for (let i = -8; i < 34; i++) for (let j = -22; j < 30; j++) {
    const x = 300 + i * 15 * -sx - j * 13.6 * sz, z = 180 + i * 15 * -sz + j * 13.6 * sx; if (x < 285 || x > 640 || z < -70 || z > 450 || w.field.dist(x, z) < 70) continue;
    if (Math.floor((j + 22) / 6) % 2 && (i + 8) % 7 === 3) continue; // service lanes
    const y = land.ground(x, z); if (Math.abs(land.ground(x + 7, z) - land.ground(x - 7, z)) + Math.abs(land.ground(x, z + 7) - land.ground(x, z - 7)) > 3.2) continue;
    list.push({ x, y: y - 0.2, z, s: 0, rot: 0 }); land.streak(x, y, z - 3, 5.6, 1.1); land.streak(x, y, z + 3, 5.6, 1.1);
  }
  kit.instances(w, table, mats.panel, list, null, { cast: true });
}

// The plain: a fission power station. Squat reactor domes, two banks of radiator fins glowing dull orange beside the
// deck (you drive toward their hot faces, into the sun), and pylons carrying the power to the base.
function buildPower(w, kit, land, works, lamps, mats) {
  const fins = [];
  for (const [x0, z0, n] of [[560, 606, 13], [520, 772, 11]]) for (let i = 0; i < n; i++) {
    const x = x0 + i * 15, y = land.ground(x, z0); if (w.field.dist(x, z0) < 58) continue;
    fins.push({ x, y: y + 8.1, z: z0, s: 0, rot: 0 }); works.put('hull', box(0.8, 2.2, 1), GREY, [x, y + 1, z0 - 8]).put('hull', box(0.8, 2.2, 1), GREY, [x, y + 1, z0 + 8]); land.streak(x, y, z0 - 6, 14, 1.3); land.streak(x, y, z0 + 6, 14, 1.3);
  }
  kit.instances(w, box(0.5, 12, 22), mats.fin, fins, null, { receive: false });
  for (const [x, z, r] of [[690, 545, 17], [636, 538, 13]]) {
    const y = land.ground(x, z) - 1;
    works.site(x, y, z, 0, () => { works.put('hull', cap(r, 28, 8).scale(1, 0.62, 1), WHITE).put('hull', cyl(r * 1.02, r * 1.08, 2.4, 28), GREY, [0, 1.2, 0]).put('lamp', cyl(r * 1.03, r * 1.03, 0.4, 28, true), ORANGE, [0, 2.9, 0], null, 2).put('hull', cyl(1.6, 2, 7, 10), GREY, [0, r * 0.62 + 2.5, 0]); lamps.red.push(works.world(0, r * 0.62 + 6.6, 0)); });
    land.solid(x, z, r, r * 0.62, true); land.mark(x, z, r + 24, -0.05, 0.7);
    pipeline(works, land, [[x - r, z + 4], [x - r - 30, 590], [560 + 80, 598]], 0.8);
  }
  // pylons to the base: lattice masts with a cross-arm, three cables sagging between them
  let prev = null;
  for (let i = 0; i <= 6; i++) {
    const x = lerp(596, 296, i / 6), z = lerp(520, 268, i / 6), y = land.ground(x, z) - 0.3, h = 30;
    works.site(x, y, z, 0.7, () => {
      for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4, b = a + Math.PI / 2; works.bar('hull', [Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2], [Math.cos(a) * 0.5, h, Math.sin(a) * 0.5], 0.2, WHITE, 4); for (let l = 0; l < 3; l++) works.bar('hull', [Math.cos(a) * lerp(3.2, 0.5, l / 3), (h * l) / 3, Math.sin(a) * lerp(3.2, 0.5, l / 3)], [Math.cos(b) * lerp(3.2, 0.5, (l + 1) / 3), (h * (l + 1)) / 3, Math.sin(b) * lerp(3.2, 0.5, (l + 1) / 3)], 0.11, WHITE, 4); }
      works.put('hull', box(15, 0.5, 0.5), WHITE, [0, h - 3, 0]);
    });
    const tips = [-7, 0, 7].map((d) => new V3(d, h - 3.4, 0).applyAxisAngle(UP, 0.7).add(new V3(x, y, z)));
    if (prev) tips.forEach((p, k) => { const q = prev[k], mid = [(p.x + q.x) / 2, (p.y + q.y) / 2 - 3.5, (p.z + q.z) / 2]; works.bar('hull', [q.x, q.y, q.z], mid, 0.07, DARK, 3).bar('hull', mid, [p.x, p.y, p.z], 0.07, DARK, 3); });
    prev = tips; lamps.red.push(new V3(x, y + h + 0.6, z)); land.streak(x, y, z, h, 1.3);
  }
}

// The mass driver: a launch rail that starts inside the lap, crosses high over the deck on the ridge stretch and climbs
// to the saddle of the northern range, aimed at Earth. Rings of light chase up it, and now and then a cargo pod goes.
function buildDriver(w, kit, land, works, lamps) {
  const f = w.field, e = new V3(...EARTH), az = new V3(e.x, 0, e.z).normalize(), B = new V3(990, 0, -1745), A = B.clone().addScaledVector(az, -1120);
  A.y = land.ground(A.x, A.z) + 20; B.y = land.ground(B.x, B.z) + 9;
  let lift = 0; // raise the far end until the rail clears the land by 7 m and the deck by 24 m all the way
  for (let t = 0; t <= 1; t += 0.01) { const x = lerp(A.x, B.x, t), z = lerp(A.z, B.z, t), need = Math.max(land.ground(x, z) + 7, f.dist(x, z) < 40 ? f.y(x, z) + 24 : -1e9), have = lerp(A.y, B.y, t); if (t > 0.05) lift = Math.max(lift, (need - have) / t); }
  B.y += lift;
  const dir = B.clone().sub(A), len = dir.length(); dir.divideScalar(len); const side = new V3(-dir.z, 0, dir.x).normalize(), pt = (d, off = 0, dy = 0) => { const p = A.clone().addScaledVector(dir, d).addScaledVector(side, off); return [p.x, p.y + dy, p.z]; };
  for (const off of [-2.7, 2.7]) works.bar('hull', pt(-14, off), pt(len, off), 0.5, WHITE, 4);
  works.bar('hull', pt(-14, 0, -0.9), pt(len, 0, -0.9), 0.32, DARK, 4);
  const coils = [];
  for (let d = 0; d <= len; d += 22) {
    const p = pt(d), g = land.ground(p[0], p[2]); coils.push({ x: p[0], y: p[1], z: p[2], s: 0, rot: 0 });
    if (Math.round(d / 22) % 2 === 0 && f.dist(p[0], p[2]) > 44 && p[1] - g > 3) { for (const off of [-1, 1]) { const q = pt(d, off * 2.7), b = pt(d, off * (2.7 + (p[1] - g) * 0.16)); works.bar('hull', q, [b[0], land.ground(b[0], b[2]) - 0.5, b[2]], 0.34, WHITE, 5); } land.streak(p[0], g, p[2], p[1] - g, 1.3); }
    for (let k = 0; k < 4; k++) { const q = pt(d + k * 5.5); land.point(q[0], q[1], q[2], 0.8); } // the rail's own thin shadow
  }
  const coilU = { uA: { value: A }, uD: { value: dir }, uLen: { value: len }, uC: { value: kit.hdr(BLUE, 1) } };
  const coilM = kit.glowMat(w, 'float ph = dot(vW - uA, uD) / uLen; float k = smoothstep(.82, 1., fract(ph * 5. - uT * .5)); gl_FragColor = vec4(uC * (.3 + 2.6 * k), 1.);', coilU, { pre: 'uniform vec3 uA, uD, uC; uniform float uLen;' });
  const turn = new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), dir);
  kit.instances(w, hoop(6.4, 0.42, 32, 6), coilM, coils, (o) => { o.quaternion.copy(turn); }, { receive: false });
  // the breech house at the foot, and a light at the muzzle
  const foot = pt(-26, 0, 0), fy = land.ground(foot[0], foot[2]);
  works.site(foot[0], fy, foot[2], Math.atan2(-dir.z, dir.x), () => { works.put('hull', box(30, A.y - fy + 5, 16), WHITE, [0, (A.y - fy + 5) / 2, 0]).put('lamp', box(30.2, 1.2, 12), WARM, [0, (A.y - fy) * 0.5, 0], null, 1.5).put('chrome', cyl(4.5, 4.5, 14, 20), STEEL, [18, A.y - fy, 0], [0, 0, HALF]); });
  land.solid(foot[0], foot[2], 14, A.y - fy + 5); lamps.red.push(new V3(B.x, B.y + 9, B.z));
  // the pod: a point of light that gathers speed up the rail every eight seconds
  const pod = kit.glow('#bfe4ff', 11, 4); w.scene.add(pod);
  w.tick.push((t) => { const k = (t % 8) / 2.6; pod.visible = k < 1; if (k < 1) pod.position.copy(A).addScaledVector(dir, k * k * len).y += 1.5; });
}

// Things that move: rovers going round the base's ring road, a lander coming down to the open pad and leaving again,
// and two satellites crossing the sky
function buildTraffic(w, kit, land, mats, base) {
  // rovers: one small mesh per material, drawn six times
  const rw = new Works(kit); roverParts(rw);
  const n = 6, hull = new THREE.InstancedMesh(rw.mesh('hull', mats.hull).geometry, mats.hull, n), gold = new THREE.InstancedMesh(rw.mesh('foil', mats.foil).geometry, mats.foil, n), lit = new THREE.InstancedMesh(rw.mesh('lamp', mats.lamp).geometry, mats.lamp, n);
  for (const m of [hull, gold, lit]) { m.frustumCulled = false; m.castShadow = m !== lit; w.scene.add(m); }
  const road = base.road.map(([x, z]) => new V3(x, 0, z)), legs = road.map((p, i) => p.distanceTo(road[(i + 1) % road.length])), total = legs.reduce((a, b) => a + b, 0), o = new THREE.Object3D();
  w.tick.push((t) => {
    for (let i = 0; i < n; i++) {
      let d = (t * 11 + (i * total) / n) % total, k = 0; while (d > legs[k]) { d -= legs[k]; k++; }
      const a = road[k], b = road[(k + 1) % road.length]; o.position.lerpVectors(a, b, d / legs[k]); o.position.y = land.ground(o.position.x, o.position.z);
      o.rotation.set(0, Math.atan2(-(b.z - a.z), b.x - a.x), 0); o.updateMatrix(); hull.setMatrixAt(i, o.matrix); gold.setMatrixAt(i, o.matrix); lit.setMatrixAt(i, o.matrix);
    }
    hull.instanceMatrix.needsUpdate = gold.instanceMatrix.needsUpdate = lit.instanceMatrix.needsUpdate = true;
  });
  // the lander: down from the east on its flame, a rest on the pad, away again
  const lw = new Works(kit), ship = new THREE.Group(); landerParts(lw, 1.1);
  for (const bin of ['hull', 'chrome', 'foil']) ship.add(lw.mesh(bin, mats[bin])); ship.add(lw.mesh('lamp', mats.lamp, false));
  const flameU = { uO: { value: 0 } }, flame = kit.add(ship, new THREE.ConeGeometry(2.4, 26, 16, 1, true).rotateX(Math.PI).translate(0, -12, 0), kit.glowMat(w, 'float n = fb(vec3(vUv.x * 6., vUv.y * 3. + uT * 9., 1.)); gl_FragColor = vec4(vec3(.6, .8, 1.) * (1.2 + 2. * n) * vUv.y * vUv.y * uO, 1.);', flameU, { pre: 'uniform float uO;', p: { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide } }));
  const burn = kit.glow('#bfe0ff', 30, 2.6); burn.position.y = -1; ship.add(burn); w.scene.add(ship);
  const px = base.pad.x, pz = base.pad.z, py = land.ground(px, pz) + 1;
  w.tick.push((t) => {
    const c = t % 52, up = c < 18 ? 1 - c / 18 : c < 30 ? 0 : (c - 30) / 22, h = up * up * 620, fire = h > 0.3 ? 1 : 0; // 18 s down, 12 s on the pad, 22 s up
    ship.position.set(px + h * (c < 30 ? 0.55 : -0.2), py + h, pz + h * 0.25); flameU.uO.value = fire; flame.visible = burn.visible = fire > 0; flame.scale.y = 0.7 + 0.3 * Math.sin(t * 31);
  });
  // satellites: steady points sliding over
  for (const [tilt, speed, phase] of [[0.5, 0.045, 0], [-0.9, 0.03, 2]]) {
    const sat = kit.glow('#ffffff', 9, 2.2); w.far.add(sat);
    w.tick.push((t) => { const a = t * speed + phase; sat.position.set(Math.cos(a), 0.25 + 0.75 * Math.abs(Math.sin(a)), Math.sin(a) * Math.cos(tilt)).normalize().multiplyScalar(5000); });
  }
}

export function build(w, kit) {
  buildSky(w, kit);
  const land = buildLand(w, kit), mats = materials(w, kit, land), works = new Works(kit), domes = [], lamps = { warm: [], flood: [], red: [], blue: [] };
  buildRocks(w, kit, land);
  buildCity(w, kit, land, works, domes, lamps);
  const base = buildBase(w, kit, land, works, domes, lamps);
  buildDeckside(w, kit, land, works, lamps);
  buildScope(w, kit, land, works, lamps, mats);
  buildPit(w, kit, land, works, lamps);
  buildGardens(w, kit, land, works, domes, lamps);
  buildSolar(w, kit, land, mats);
  buildPower(w, kit, land, works, lamps, mats);
  buildDriver(w, kit, land, works, lamps);
  buildTraffic(w, kit, land, mats, base);

  // the buildings, one mesh a material
  for (const bin of ['hull', 'chrome', 'foil', 'garden']) { const m = works.mesh(bin, mats[bin]); if (m) w.scene.add(m); }
  const glow = works.mesh('lamp', mats.lamp, false); if (glow) w.scene.add(glow);
  // the domes
  const shapes = domeShapes(kit), spots = domes.map((d) => ({ ...d, s: 0, rot: 0 })), size = (o, d) => { o.scale.setScalar(d.r); };
  kit.instances(w, shapes.base, mats.hull, spots, size, { cast: true });
  kit.instances(w, shapes.garden, mats.garden, spots.filter((d) => !d.own), size, {});
  kit.instances(w, shapes.glass, mats.glass, spots, size, { receive: false }).forEach((m) => (m.renderOrder = 2));
  for (const d of domes) { land.solid(d.x, d.z, d.r, d.r, true); land.pool(d.x, d.z, d.r * 2.3, 0.75); lamps.warm.push(new V3(d.x, d.y + d.r * 0.4, d.z)); }
  // lamps and beacons
  kit.lights(w, lamps.warm, WARM, 2.6, 1.8); kit.lights(w, lamps.flood, '#fff0c8', 3, 3); kit.lights(w, lamps.red, RED, 3.2, 3.2, 1); kit.lights(w, lamps.blue, BLUE, 2.2, 2.6);

  land.bake();
}

// (The sun is low here and the deck is glossy: its glint is held to a sheen by look.deckGlint, in the deck shader.)

// a floodlit lattice gantry over the deck, in place of the plain arch
export function arch(w, g, wd, kit) {
  const parts = [], H = 22, X = wd + 7.5, Q = new THREE.Quaternion();
  const bar = (a, b, r) => { const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(), c = cyl(r, r, len, 5); c.applyQuaternion(Q.setFromUnitVectors(UP, d.divideScalar(len))); c.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); parts.push(c); };
  for (const sd of [-1, 1]) { // legs: two posts each, laced together
    for (const dz of [-1.6, 1.6]) bar([sd * X, -4, dz], [sd * X, H, dz], 0.34);
    for (let y = -2; y < H - 2; y += 4) bar([sd * X, y, (y / 4) % 2 ? 1.6 : -1.6], [sd * X, y + 4, (y / 4) % 2 ? -1.6 : 1.6], 0.16);
  }
  for (const [y, dz] of [[H, -1.6], [H, 1.6], [H - 3.4, -1.6], [H - 3.4, 1.6]]) bar([-X, y, dz], [X, y, dz], 0.3); // the span: four chords
  for (let i = 0, n = Math.round(X / 2.6); i < n; i++) { const x0 = lerp(-X, X, i / n), x1 = lerp(-X, X, (i + 1) / n), up = i % 2; for (const dz of [-1.6, 1.6]) bar([x0, up ? H : H - 3.4, dz], [x1, up ? H - 3.4 : H, dz], 0.14); bar([x0, H, -1.6], [x0, H, 1.6], 0.12); }
  const frame = kit.add(g, kit.merged(parts), kit.std(w, WHITE, { roughness: 0.6, metalness: 0.2 })); frame.castShadow = true;
  kit.add(g, box(X * 2 - 3, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: kit.hdr(w.look.glow, 2.6) })).position.set(0, H - 4.1, 0); // a bar of the deck's own colour
  g.updateMatrixWorld(true); const lampsAt = []; for (let i = 0; i < 6; i++) lampsAt.push(new V3(lerp(-X + 5, X - 5, i / 5), H - 4.6, 2).applyMatrix4(g.matrixWorld));
  kit.lights(w, lampsAt, '#fff0c8', 3, 3);
}
