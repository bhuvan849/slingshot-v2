// K2-18b, Tidal Rush: a warm ocean world under two low suns. The sea is one reflecting sheet whose colour comes from
// the depth of the water under it (white sand shallows, coral gardens, the blue deep); islands, an atoll and sea
// stacks rise out of it; cumulus towers stand all round the horizon.
import * as THREE from 'three';
import { fbm2, noise2, smooth, lerp, clamp, rng } from '../../util.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const SEA = -5.5; // sea level. The banked entry to the bowl dips to -4.5, so the water lies just under the lowest edge of the deck.
const SUN_A = [0.82, 0.42, -0.4], SUN_B = [0.95, 0.17, -0.14]; // both low over the water beyond the arch (the larger just high enough to warm the beaches)

export const look = {
  top: '#1253b4', mid: '#3d99df', hor: '#a6d6ea', low: '#2c7fb0',
  sun: '#fff0cf', sunDir: SUN_A, sunK: 2.7, amb: 0.7, skyFill: '#8fbfe8', groundFill: '#a9b9ad',
  stars: 0, haze: 0.25, disc: 0.2, // (no cloud from the sky shader: the cumulus towers are built below)
  fog: 0.00016, fogc: '#a9d6e8', fogY: 0, fogH: 0.006, envK: 0.8, expo: 0.84,
  // the deck is white ceramic: pale grey paint reads as white in this light without flaring, and a good share of
  // mirror lets it pick up the sky, the clouds and the colour of the water beside it
  track: '#aab3bb', edge: '#ff5a6e', glow: '#ff5a6e', pad: '#ffac1c', prop: '#eef2f4', rock: '#d9c7a8', wash: '#d8eef5',
  deckMirror: 0.5, deckRough: 0.38, deckMetal: 0,
  ambient: { color: '#ffd3dc', size: 0.16, count: 240, drift: [2.2, 0.25, 1.1], twinkle: 0.4, glow: 1.1, box: 130 }, // petals on the wind
  ui: '#0d3b66', ink: '#fdf6e3', accent: '#ff5f6d', on: '#2b0508',
};
const CORAL = ['#ff5a5e', '#ff8fb3', '#ffa23a', '#9a6bdc', '#ffe3b8'];

// ------------------------------------------------------------------------------------------------ shapes
// Skins a stack of rings (arrays of Vector3, all the same length). col(t, k, colour) paints ring t (0..1) at side
// k (0..1). Smooth by default; flat = true gives every facet its own normal.
function loft(rings, col, flat) {
  const n = rings.length, m = rings[0].length, pos = [], rgb = [], idx = [], c = new THREE.Color();
  for (let j = 0; j < n; j++) for (let k = 0; k < m; k++) { const p = rings[j][k]; pos.push(p.x, p.y, p.z); col(j / (n - 1), k / m, c); rgb.push(c.r, c.g, c.b); }
  for (let j = 0; j < n - 1; j++) for (let k = 0; k < m; k++) { const a = j * m + k, b = j * m + ((k + 1) % m); idx.push(a, a + m, b, b, a + m, b + m); }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
// a tube along a curve: rad(t) is its radius, col(t, k, colour) its paint
function tube(curve, segs, sides, rad, col, flat) {
  const fr = curve.computeFrenetFrames(segs, false), rings = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, p = curve.getPoint(t), ring = [];
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, r = rad(t, k / sides); ring.push(p.clone().addScaledVector(fr.normals[j], Math.cos(a) * r).addScaledVector(fr.binormals[j], -Math.sin(a) * r)); } // wound so the faces look outward
    rings.push(ring);
  }
  return loft(rings, col, flat);
}
// loose triangles as a geometry; colour, when given, paints the whole of it
function soup(pos, rgb) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
const mix3 = (a, b, c, t, out) => (t < 0.5 ? out.copy(a).lerp(b, t * 2) : out.copy(b).lerp(c, t * 2 - 1));

// An alien palm, one unit tall: a ringed trunk that leans, a crown of arching fronds (teal at the stem, lime at the
// tip), a heart of young coral-pink fronds, and seed pods that glow a little. detail = false gives the far version.
function palm(kit, seed, detail) {
  const R = rng(seed), parts = [], lean = 0.14 + R() * 0.2, c0 = new THREE.Color('#0d5248'), c1 = new THREE.Color('#1fa06c'), c2 = new THREE.Color('#b9ea6c'), p0 = new THREE.Color('#c2385a'), p1 = new THREE.Color('#ff8fa3');
  const trunkC = new THREE.Color('#9a8fa6'), spine = new THREE.QuadraticBezierCurve3(new V3(0, -0.03, 0), new V3(lean * 0.15, 0.5, 0), new V3(lean, 0.86, 0));
  parts.push(tube(spine, detail ? 6 : 3, detail ? 6 : 4, (t) => 0.02 * (1 - 0.4 * t) * (1 + 0.8 * Math.pow(1 - t, 8)), (t, k, c) => c.copy(trunkC).multiplyScalar(Math.floor(t * 14) % 2 ? 0.72 : 1)));
  const top = spine.getPoint(1), n = detail ? 10 : 6, seg = detail ? 5 : 2, pos = [], rgb = [], c = new THREE.Color();
  const frond = (az, len, rise, droop, wide, young) => {
    const dx = Math.cos(az), dz = Math.sin(az), sx = -dz, sz = dx, row = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, out = len * t, y = top.y + rise * Math.sin(t * 1.9) * len - droop * t * t * len, w = wide * Math.sin(Math.min(1, t * 1.12 + 0.06) * Math.PI) ** 0.7;
      row.push([[top.x + dx * out + sx * w, y + w * 0.4, top.z + dz * out + sz * w], [top.x + dx * out, y, top.z + dz * out], [top.x + dx * out - sx * w, y + w * 0.4, top.z + dz * out - sz * w], t]);
    }
    for (let i = 0; i < seg; i++) for (const [a, b] of [[0, 1], [1, 2]]) { // two strips folded along the midrib
      for (const [r, s] of [[i, a], [i + 1, a], [i, b], [i, b], [i + 1, a], [i + 1, b]]) { pos.push(...row[r][s]); (young ? c.copy(p0).lerp(p1, row[r][3]) : mix3(c0, c1, c2, row[r][3], c)); rgb.push(c.r, c.g, c.b); }
    }
  };
  for (let i = 0; i < n; i++) frond((i / n) * TAU + R() * 0.5, 0.36 + R() * 0.12, 0.5 + R() * 0.3, 0.75 + R() * 0.5, 0.05, false);
  if (detail) for (let i = 0; i < 4; i++) frond(i * 1.57 + 0.6, 0.15 + R() * 0.05, 1.3, 0.2, 0.028, true);
  parts.push(soup(pos, rgb));
  if (detail) for (let i = 0; i < 5; i++) { const a = i * 1.26 + R(); parts.push(kit.tint(new THREE.IcosahedronGeometry(0.018, 0).translate(top.x + Math.cos(a) * 0.035, top.y - 0.035, top.z + Math.sin(a) * 0.035), '#ffb43a')); }
  return kit.merged(parts);
}
// A sea stack, one unit tall: undercut at the waterline, banded like old limestone, green on top.
function seaStack(kit, seed, crown) {
  const R = rng(seed), ys = [-0.1, 0, 0.07, 0.24, 0.48, 0.72, 0.9, 0.98, 1], ws = [0.66, 0.46, 0.55, 0.66, 0.72, 0.8, 0.72, 0.46, 0.06], sides = 11, rings = [];
  const wob = Array.from({ length: sides }, () => 0.8 + R() * 0.4), sway = [R() - 0.5, R() - 0.5];
  ys.forEach((y, j) => { const ring = []; for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, r = 0.3 * ws[j] * wob[k] * (0.88 + R() * 0.24); ring.push(new V3(Math.cos(a) * r + sway[0] * y * 0.12, y, Math.sin(a) * r + sway[1] * y * 0.12)); } rings.push(ring); });
  const bands = ['#cdbd9c', '#b68c60', '#c18d7c', '#d6c6a2', '#ad8658'].map((h) => new THREE.Color(h)), wet = new THREE.Color('#5d4f42'), green = new THREE.Color('#2f9a58');
  const parts = [loft(rings, (t, k, c) => { const y = ys[Math.round(t * (ys.length - 1))]; if (y <= 0.001) c.copy(wet); else if (y > 0.93) c.copy(green); else c.copy(bands[Math.floor(y * 9 + seed) % bands.length]).multiplyScalar(0.9 + 0.2 * ((k * 7) % 1)); })];
  for (let i = 0; i < 5; i++) { const a = R() * TAU, d = R() * 0.14; parts.push(kit.tint(kit.lump(0.05 + R() * 0.05, 1, 0.5).scale(1, 0.6, 1).translate(Math.cos(a) * d + sway[0] * 0.11, 0.97 + R() * 0.02, Math.sin(a) * d + sway[1] * 0.11), i % 2 ? '#1f8a54' : '#49b864')); } // scrub on top
  for (const g of parts) if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
  if (crown) for (let i = 0; i < 2; i++) { const a = R() * TAU; parts.push(crown.clone().scale(0.16, 0.16, 0.16).rotateY(a).translate(Math.cos(a) * 0.08 + sway[0] * 0.11, 0.96, Math.sin(a) * 0.08 + sway[1] * 0.11)); } // and a palm or two
  return kit.merged(parts);
}
// Corals, each about one unit high, white at the tips: they are tinted where they are drawn.
function corals(kit) {
  const white = (t, k, c) => c.setScalar(0.45 + 0.55 * t), R = rng(9), out = [];
  { // staghorn: branches that fork upward
    const parts = [];
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + R(), s = 0.25 + R() * 0.3, h = 0.6 + R() * 0.4;
      parts.push(tube(new THREE.QuadraticBezierCurve3(new V3(0, 0, 0), new V3(Math.cos(a) * s * 0.3, h * 0.6, Math.sin(a) * s * 0.3), new V3(Math.cos(a) * s, h, Math.sin(a) * s)), 3, 5, (t) => 0.075 * (1 - 0.7 * t), white));
      const b = a + 1.2; parts.push(tube(new THREE.QuadraticBezierCurve3(new V3(Math.cos(a) * s * 0.35, h * 0.5, Math.sin(a) * s * 0.35), new V3(Math.cos(b) * s * 0.5, h * 0.75, Math.sin(b) * s * 0.5), new V3(Math.cos(b) * s * 0.8, h * 0.95, Math.sin(b) * s * 0.8)), 2, 4, (t) => 0.05 * (1 - 0.7 * t), white)); }
    out.push(kit.merged(parts));
  }
  { // a fan: a flat pleated sheet on a short stalk
    const pos = [], rgb = [], n = 12;
    for (let i = 0; i < n; i++) { const a0 = -1.15 + (2.3 * i) / n, a1 = -1.15 + (2.3 * (i + 1)) / n, z = i % 2 ? 0.05 : -0.05, r = 0.9 + 0.1 * Math.sin(i * 2.4);
      for (const [x, y, zz, v] of [[0, 0.1, 0, 0.3], [Math.sin(a0) * r, 0.1 + Math.cos(a0) * r, z, 1], [Math.sin(a1) * r, 0.1 + Math.cos(a1) * r, -z, 1]]) { pos.push(x, y, zz); rgb.push(v, v, v); } }
    out.push(kit.merged([soup(pos, rgb), tube(new THREE.LineCurve3(new V3(0, -0.2, 0), new V3(0, 0.14, 0)), 1, 4, () => 0.05, white)]));
  }
  { // organ pipes: a cluster of open tubes
    const parts = [];
    for (let i = 0; i < 6; i++) { const a = R() * TAU, d = i ? 0.12 + R() * 0.2 : 0, h = 0.5 + R() * 0.5; parts.push(tube(new THREE.LineCurve3(new V3(Math.cos(a) * d, -0.1, Math.sin(a) * d), new V3(Math.cos(a) * d * 1.5, h, Math.sin(a) * d * 1.5)), 2, 6, (t) => 0.07 + 0.05 * t, white)); }
    out.push(kit.merged(parts));
  }
  return out;
}
// A hut on stilts over the lagoon: a round cabin with a coral-red roof. Returns [body, lights].
function hut(kit) {
  const T = THREE, t = kit.tint, wall = '#f2f4f2', dark = '#5b4a3e', roof = '#ff5a6e';
  const parts = [t(new T.CylinderGeometry(4.6, 4.6, 0.4, 12).translate(0, 0, 0), '#d9c9a8'), t(new T.CylinderGeometry(3.2, 3.4, 2.8, 12).translate(0, 1.6, 0), wall), t(new T.ConeGeometry(4.7, 2.6, 12).translate(0, 4.3, 0), roof), t(new T.CylinderGeometry(0.05, 0.05, 2.6, 4).translate(0, 6.4, 0), dark)];
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) parts.push(t(new T.CylinderGeometry(0.16, 0.16, 9, 5).translate(x, -4.5, z), dark));
  const lit = []; for (let i = 0; i < 5; i++) { const a = i * 1.26; lit.push(new T.BoxGeometry(0.9, 1, 0.12).translate(0, 1.8, 3.34).rotateY(a)); }
  return [kit.merged(parts), kit.merged(lit)];
}
// a channel buoy: a striped float with a mast
function buoy(kit) {
  const T = THREE, t = kit.tint;
  return kit.merged([t(new T.CylinderGeometry(0.9, 1.3, 1.2, 10).translate(0, 0.3, 0), '#ff5a6e'), t(new T.CylinderGeometry(0.55, 0.9, 1.1, 10).translate(0, 1.45, 0), '#f4f6f4'), t(new T.CylinderGeometry(0.3, 0.55, 0.9, 10).translate(0, 2.45, 0), '#ff5a6e'), t(new T.CylinderGeometry(0.06, 0.06, 2.2, 4).translate(0, 4, 0), '#3a3f46')]);
}
// a catamaran under one coral sail (it faces +z)
function boat(kit) {
  const T = THREE, t = kit.tint, parts = [];
  for (const x of [-1.6, 1.6]) parts.push(t(new T.CapsuleGeometry(0.5, 7, 3, 6).rotateX(Math.PI / 2).translate(x, 0.2, 0), '#f4f6f4'));
  parts.push(t(new T.BoxGeometry(3.6, 0.2, 3.2).translate(0, 0.8, -0.3), '#e4d6b6'), t(new T.CylinderGeometry(0.08, 0.1, 11, 5).translate(0, 6.2, 0.6), '#5b4a3e'));
  const sail = soup([0, 11.4, 0.6, 0, 1.6, 0.6, 0.5, 1.6, -4.2, 0.5, 1.6, -4.2, 0, 1.6, 0.6, 0, 11.4, 0.6], [1, 0.36, 0.42, 1, 0.36, 0.42, 1, 0.5, 0.52, 1, 0.5, 0.52, 1, 0.36, 0.42, 1, 0.36, 0.42]); // drawn from both sides
  return kit.merged([...parts, sail]);
}

// ------------------------------------------------------------------------------------------------ sky
// Cumulus towers round the horizon: painted cards that ride with the camera (they are far enough away never to
// show it), lit from the suns' side with warm undersides, their feet lost in the haze. One draw call, far to near.
function cumulus(w, kit, sun) {
  const R = rng(31), list = [], sunAz = Math.atan2(sun.x, -sun.z);
  for (let i = 0; i < 15; i++) {
    const az = (i / 15) * TAU + (R() - 0.5) * 0.3, nearSun = Math.abs(((az - sunAz + Math.PI * 3) % TAU) - Math.PI) < 0.5; // keep the suns in the clear: only low cloud there
    const dist = 4300 + R() * 700, wide = (nearSun ? 900 : 1500) + R() * (nearSun ? 700 : 1900), tall = wide * (nearSun ? 0.42 : 0.62 + R() * 0.5);
    list.push({ az, dist, wide, tall, base: (R() - 0.6) * 0.03 });
  }
  list.sort((a, b) => b.dist - a.dist);
  // The outline (a broad heap with one round-headed tower standing out of it) is worked out at the vertices, a
  // column at a time; only the billows are done per pixel. Clouds cover a lot of sky in three passes: this keeps them cheap.
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 28, 1), kit.glowMat(w, `
    vec2 p = vec2(vUv.x * 2. - 1., vUv.y); float d = min(vTop - p.y, p.y - .05) + billow(p, vSd), a = smoothstep(0., .045, d);
    if (a < .004) discard;
    vec2 q = p + vL.xy / max(length(vL.xy), .001) * .07;
    float lit = clamp(.5 + .5 * vL.z + (d - min(vTop2 - q.y, q.y - .05) - billow(q, vSd)) * 6., 0., 1.); // the flank that thins toward the light is the lit one
    vec3 c = mix(uShade, uLit, lit);
    c = mix(c, uPeach, smoothstep(.3, .04, p.y) * .6 * (1. - .5 * lit)); // warm undersides
    c += uLit * smoothstep(.1, 0., d) * clamp(-vL.z, 0., 1.) * .45; // a bright rim when the suns are behind it
    float el = normalize(vW - cameraPosition).y;
    gl_FragColor = vec4(min(mix(c, uHor, smoothstep(.1, -.01, el) * .8), vec3(1.2)), a * smoothstep(-.012, .03, el));`,
    { uSunD: { value: sun }, uLit: { value: kit.C('#fff3e0') }, uShade: { value: kit.C('#6f90c0') }, uPeach: { value: kit.C('#f4a98c') }, uHor: w.skyU.uHor },
    { pre: `uniform vec3 uLit,uShade,uPeach,uHor;varying vec3 vL;varying float vSd,vTop,vTop2;
      float billow(vec2 p, float sd) { return (fb(vec3(p * vec2(3.4, 5.5), sd)) - .5) * .26 + (ns(vec3(p * vec2(11., 16.), sd)) - .5) * .05; }`,
      vert: `uniform vec3 uSunD;varying vec3 vW,vN,vO,vL;varying vec2 vUv;varying float vSd,vTop,vTop2;${kit.NOISE}
        float topAt(float x,float sd){float heap=sqrt(max(1.-x*x,0.))*(.26+.3*fb(vec3(x*2.4+sd,sd,1.)));float tx=(x-(hs(vec3(sd,2.,5.))-.5)*.7)/.46;
          return max(heap,sqrt(max(1.-tx*tx,0.))*(.6+.34*fb(vec3(x*3.+sd,4.,sd))));}
        void main(){vUv=uv;vO=position;vec4 p=instanceMatrix*vec4(position,1.);
          vec3 r=normalize(instanceMatrix[0].xyz),u=normalize(instanceMatrix[1].xyz),f=normalize(instanceMatrix[2].xyz);vN=f;
          vL=vec3(dot(uSunD,r),dot(uSunD,u),dot(uSunD,f));vSd=fract(instanceMatrix[3].x*.0137+instanceMatrix[3].z*.0071)*40.;
          float x=uv.x*2.-1.;vTop=topAt(x,vSd);vTop2=topAt(x+vL.x/max(length(vL.xy),.001)*.07,vSd);
          p=modelMatrix*p;vW=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
      p: { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false, fog: false } }), list.length);
  const o = new THREE.Object3D();
  list.forEach((c, i) => { o.position.set(Math.sin(c.az) * c.dist, c.dist * c.base + c.tall / 2, -Math.cos(c.az) * c.dist); o.lookAt(0, o.position.y, 0); o.scale.set(c.wide, c.tall, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.renderOrder = -5; m.frustumCulled = false; w.far.add(m); // after the sky and the suns, before everything else
}

// ------------------------------------------------------------------------------------------------ the world
export function build(w, kit) {
  const { C, hdr, std } = kit, T = THREE, lp = w.loop, f = w.field, R = w.rand, mid = f.mid;
  const sunA = new V3(...SUN_A).normalize(), sunB = new V3(...SUN_B).normalize();
  kit.sky(w, look);
  kit.body(w, { k: 'star', dir: SUN_A, r: 120, c: '#8f7f58', c2: '#e6d3a4' }); // (dimmer than they sound: a sun this size at full strength floods the bloom)
  kit.body(w, { k: 'star', dir: SUN_B, r: 56, c: '#a8572c', c2: '#e6a070' });
  cumulus(w, kit, sunA);

  // ---- the lie of the land (everything is measured against the circuit, so it follows if the circuit is redrawn)
  const at = (u, x = 0) => lp.pos(u * lp.L, x, 0, new V3()), pipe = lp.def.pipes[0];
  // the bowl is an arc of a circle: find it from three points of the half-pipe; the atoll is that circle
  const [pa, pb, pc] = [pipe.a + 0.02, (pipe.a + pipe.b) / 2, pipe.b - 0.02].map((u) => at(u));
  const bd = 2 * (pa.x * (pb.z - pc.z) + pb.x * (pc.z - pa.z) + pc.x * (pa.z - pb.z)), sq = (p) => p.x * p.x + p.z * p.z;
  const bowl = { x: (sq(pa) * (pb.z - pc.z) + sq(pb) * (pc.z - pa.z) + sq(pc) * (pa.z - pb.z)) / bd, z: (sq(pa) * (pc.x - pb.x) + sq(pb) * (pa.x - pc.x) + sq(pc) * (pb.x - pa.x)) / bd };
  bowl.r = Math.hypot(pa.x - bowl.x, pa.z - bowl.z);
  const FLOOR = SEA - 46;
  // islands: x, z, radius of the shore, height of the peak, how rugged
  const isles = [[-470, -330, 300, 170, 1], [270, 30, 150, 64, 0.7], [-205, 612, 100, 15, 0.2], [100, 660, 112, 40, 0.5], [bowl.x - 80, bowl.z - 40, 46, 5, 0], [bowl.x + 70, bowl.z + 100, 36, 4, 0], [bowl.x + 30, bowl.z - 120, 30, 3.5, 0], [330, -520, 90, 30, 0.6]];
  const isle = (x, z, [cx, cz, rad, peak, rug]) => {
    const dx = x - cx, dz = z - cz, dist = Math.hypot(dx, dz);
    if (dist > rad * 2.6) return FLOOR;
    const a = Math.atan2(dz, dx), r = dist / (rad * (0.78 + 0.44 * fbm2(cx * 0.01 + Math.cos(a) * 1.3, cz * 0.01 + Math.sin(a) * 1.3))); // a wandering coastline
    if (r > 1) return SEA - 5 * smooth(1, 1.45, r) - 41 * smooth(1.45, 2.1, r); // the shelf, then the drop
    const hill = peak * Math.pow(Math.max(0, 1 - r / 0.74), 1.5) * (0.7 + 0.6 * fbm2(x * 0.009 + 4, z * 0.009)) * (1 + rug * (Math.abs(fbm2(x * 0.02, z * 0.02) * 2 - 1) - 0.5));
    return SEA + lerp(3.4, 0, smooth(0.7, 1, r)) + hill; // a beach rising gently from the waterline, then the hill
  };
  // sea stacks: the ones under the deck carry it through the stacks zone; the rest stand about in the deep
  const zs = lp.zones.find((q) => q.tag === 'stacks') || { a: 0.26, b: 0.46 }, stacks = [];
  for (let s = (zs.a + 0.012) * lp.L; s < (zs.b - 0.004) * lp.L; s += 132) { const p = lp.pos(s, (R() - 0.5) * 14, 0, new V3()); stacks.push({ x: p.x, z: p.z, r: 36 + R() * 14, top: 400, mesh: false }); }
  for (let i = 0; i < 300 && stacks.length < 62; i++) { // scenic ones: beside the stacks stretch, and far out to sea
    const near = i < 200, p = near ? lp.pos((zs.a + R() * (zs.b - zs.a)) * lp.L, (R() < 0.5 ? -1 : 1) * (70 + R() * R() * 520), 0, new V3()) : new V3(mid.x + Math.sin(i) * (1300 + R() * 1100), 0, mid.z + Math.cos(i) * (1300 + R() * 1100));
    const r = 12 + R() * 20, tall = 28 + R() * R() * 105;
    if (f.dist(p.x, p.z) < 50 + r || isles.some((q) => Math.hypot(p.x - q[0], p.z - q[1]) < q[2] * 1.5) || stacks.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < (q.r + r) * 1.3)) continue;
    stacks.push({ x: p.x, z: p.z, r, tall, mesh: true, rot: R() * TAU, v: Math.floor(R() * 3) });
  }
  for (let u = pipe.a + 0.012; u < pipe.b; u += 0.015) { // and a row of them in the deep outside the atoll, tall enough to show over the walls of the bowl
    const p = at(u), a = Math.atan2(p.z - bowl.z, p.x - bowl.x) + (R() - 0.5) * 0.08, k = bowl.r + 150 + R() * 160;
    stacks.push({ x: bowl.x + Math.cos(a) * k, z: bowl.z + Math.sin(a) * k, r: 14 + R() * 16, tall: 42 + R() * 62, mesh: true, rot: R() * TAU, v: Math.floor(R() * 3) });
  }
  // the great arch stands over the jump, a foot on the reef either side
  const jump = lp.jumps[0], js = jump.s + 8 + jump.gap / 2, jp = lp.pos(js, 0, 0, new V3()), jw = lp.w[lp.idx(js)];
  const feet = [-1, 1].map((sd) => lp.pos(js, sd * (jw + 30), 0, new V3()));

  const height = (x, z, d) => {
    // sea floor: a shelf inside and around the circuit, the deep beyond it and under the stacks
    const u = f.u(x, z), out = Math.hypot((x - mid.x) / 780, (z - mid.z) / 1060);
    const deep = Math.max(smooth(0.95, 1.3, out), smooth(zs.a - 0.012, zs.a + 0.008, u) * (1 - smooth(zs.b - 0.006, zs.b + 0.014, u)) * (1 - smooth(260, 420, d)));
    let h = lerp(SEA - 6.5 - 5 * fbm2(x * 0.004, z * 0.004), FLOOR, deep);
    // the sandbanks of the shallows, some of them dry
    const bank = 1 - smooth(170, 340, Math.hypot(x - sand.x, z - sand.z));
    if (bank > 0) h = Math.max(h, lerp(h, SEA - 1.5 + 2.7 * (fbm2(x * 0.013 + 3, z * 0.013) - 0.42), bank));
    // the atoll: a ring of reef under the bowl, a lagoon inside it, the drop outside
    const q = Math.hypot(x - bowl.x, z - bowl.z) - bowl.r;
    if (q < 140) {
      const crest = SEA - 0.7 + 3.2 * smooth(0.4, 0.6, fbm2(x * 0.011 + 5, z * 0.011)); // awash for most of its length, dry sand cays here and there
      h = Math.max(h, q < 0 ? lerp(crest, SEA - 3.6 - 1.4 * noise2(x * 0.02, z * 0.02), smooth(-12, -75, q)) : lerp(crest, SEA - 1.4, smooth(8, 40, q)) - 50 * smooth(55, 130, q));
    }
    for (const il of isles) h = Math.max(h, isle(x, z, il));
    for (const st of stacks) {
      const k = Math.hypot(x - st.x, z - st.z) / st.r;
      if (k < 1.9) h = Math.max(h, st.mesh ? SEA - 0.4 - 7 * smooth(1, 1.9, k) : k < 1 ? lerp(st.top, SEA - 0.5, smooth(0.7 + 0.25 * noise2(x * 0.05, z * 0.05), 1, k)) : SEA - 0.5 - 8 * smooth(1, 1.9, k));
    }
    for (const p of feet) { const k = Math.hypot(x - p.x, z - p.z) / 26; if (k < 2) h = Math.max(h, SEA + 2.5 - 4 * smooth(0.6, 2, k)); }
    // islands on the horizon
    const far = smooth(2000, 3300, Math.hypot(x - mid.x, z - mid.z));
    if (far > 0) h = Math.max(h, lerp(FLOOR, SEA - 20 + smooth(0.55, 0.7, fbm2(x * 0.0007 + 9, z * 0.0007)) * (30 + 250 * fbm2(x * 0.003, z * 0.003)), far));
    // nothing rises into the deck: a ceiling under it (lower where the deck banks) that lifts away to the sides
    return Math.min(h, f.y(x, z) - 10 - 17 * Math.abs(lp.bk[f.idx(x, z)]) + smooth(34, 150, d) * 500);
  };
  const sand = at(0.175, -130); // the middle of the sandbanks: inside the long left-hander of the shallows
  const seg = [128, 192, 256][w.q], size = 5800, cell = size / seg;
  kit.terrain(w, {
    height, near: -2, far: -1, clear: 12, size, seg, rimLift: 1.15, base: '#f0e6c8', // (the height function keeps its own clearance under the deck, so the kit's levelling is off)
    uniforms: { uSandC: { value: C('#f0dbaa') }, uVegA: { value: C('#1a7f50') }, uVegB: { value: C('#4fb060') }, uRkA: { value: C('#cbbb99') }, uRkB: { value: C('#b3895e') }, uRkC: { value: C('#bf8c7c') }, uSeaY: { value: SEA } },
    fpars: 'uniform vec3 uSandC,uVegA,uVegB,uRkA,uRkB,uRkC;uniform float uSeaY;float gWet;vec3 gN;',
    color: `float gA = fb(vec3(vWp.xz * .02, 1.)), gB = ns(vec3(vWp.xz * .21, 4.)) * .6 + ns(vec3(vWp.xz * .57, 9.)) * .4, gy = vWp.y - uSeaY; // (the islands fill a good part of some views, in three passes: few octaves)
      { // relief finer than the mesh, read from the noise by its slope on screen
        vec3 px = dFdx(vWp), py = dFdy(vWp), n0 = normalize(vWn), r1 = cross(py, n0), r2 = cross(n0, px); float det = dot(px, r1);
        float bh = (gA * 5. + gB * .8 * smoothstep(5., 1.2, length(px) + length(py))) * smoothstep(1., 5., gy);
        gN = normalize(abs(det) * n0 - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2) + n0 * 1e-4); }
      float gst = ns(vec3(vWp.xz * .012, vWp.y * .32 + gA * 2.));
      vec3 rock = mix(uRkA, uRkB, smoothstep(.35, .62, gst)); rock = mix(rock, uRkC, smoothstep(.5, .72, ns(vec3(vWp.xz * .02, vWp.y * .15 + 5.)))) * (.72 + .5 * gB); // banded limestone
      vec3 sandc = uSandC * (.86 + .1 * gB + .1 * sin(dot(vWp.xz, vec2(.8, .6)) * 1.7 + gA * 14.)) * mix(1., .8, smoothstep(.55, .75, ns(vec3(vWp.xz * .1, 2.))) * smoothstep(2.5, .5, gy)); // ripple marks, and damp patches low down
      float grow = smoothstep(2., 4.6, gy + (gA - .5) * 4.) * smoothstep(.5, .78, gN.y); // green above the tide line, where it is not too steep
      vec3 veg = mix(uVegA, uVegB, smoothstep(.3, .7, ns(vec3(vWp.xz * .07, 9.))));
      veg = mix(veg, mix(vec3(1., .35, .5), vec3(1., .85, .3), hs(floor(vWp * 2.) + 3.)), step(.94, hs(floor(vWp * 2.))) * smoothstep(1.2, .3, length(dFdx(vWp)) + length(dFdy(vWp)))); // flowers in it, close to
      gWet = smoothstep(1., 0., gy);
      vec3 gc = mix(mix(sandc, veg, grow), rock, smoothstep(.74, .5, gN.y) * smoothstep(.5, 2.5, gy));
      diffuseColor.rgb = mix(gc, gc * vec3(.86, .8, .7), gWet);`, // darker and wet at the waterline
    rough: 'roughnessFactor = mix(.92, .4, gWet);',
    normal: 'normal = normalize(mat3(viewMatrix) * gN);',
  });
  for (const o of w.scene.children) if (o.material === w.land.material) o.renderOrder = 1; // the land (and its far apron) after the sea, which hides most of it

  // ---- what the water needs to know about the bottom: its depth and how much coral grows there, as a texture
  // laid over the terrain's own grid (so the shoreline it draws is the shoreline of the mesh)
  const N = seg + 1, hp = w.land.geometry.attributes.position, data = new Uint16Array(N * N * 2), half = THREE.DataUtils.toHalfFloat, reef = lp.zones.find((q) => q.tag === 'reef') || { a: 0.47, b: 0.58 };
  for (let i = 0; i < N * N; i++) {
    const x = hp.getX(i), z = hp.getZ(i), h = hp.getY(i) - SEA, u = f.u(x, z), ring = Math.abs(Math.hypot(x - bowl.x, z - bowl.z) - bowl.r);
    const grows = smooth(-0.3, -1.2, h) * smooth(-11, -6, h) * (1 - (1 - smooth(170, 340, Math.hypot(x - sand.x, z - sand.z))) * 0.9); // on the shelf, not in the surf, not on the sandbanks
    data[i * 2] = half(clamp(h, -200, 400)); data[i * 2 + 1] = half(grows * clamp(0.4 + 0.6 * Math.max(smooth(reef.a - 0.02, reef.a, u) * (1 - smooth(reef.b, reef.b + 0.03, u)) * (1 - smooth(200, 380, f.dist(x, z))), 1 - smooth(60, 150, ring)), 0, 1));
  }
  const depthMap = new T.DataTexture(data, N, N, T.RGFormat, T.HalfFloatType); depthMap.magFilter = depthMap.minFilter = T.LinearFilter; depthMap.needsUpdate = true;
  const keeper = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: depthMap })); keeper.visible = false; w.scene.add(keeper); // so the world disposes the texture with the rest

  // ---- the sea
  kit.water(w, {
    y: SEA, size: 30000, deep: '#0a3f86', shallow: '#1fc4c0', ripple: 0, speed: 1, rough: 0.12, k: 'seaK', p: { envMapIntensity: 0.4 },
    uniforms: { tH: { value: depthMap }, uH0: { value: new T.Vector4(mid.x - size / 2, mid.z - size / 2, cell, N) }, uSandC: { value: C('#efe3c2') }, uCor1: { value: C(CORAL[0]) }, uCor2: { value: C(CORAL[2]) }, uCor3: { value: C(CORAL[3]) },
      uSunA: { value: sunA }, uSunB: { value: sunB }, uSunAC: { value: C('#fff3d6') }, uSunBC: { value: C('#ffb27a') } },
    fpars: `uniform sampler2D tH; uniform vec4 uH0; uniform vec3 uSandC,uCor1,uCor2,uCor3,uSunA,uSunB,uSunAC,uSunBC; float seaK; vec3 seaGl;
      float caus(vec2 p, float t) { float a = ns(vec3(p * .6 + t * .25, t * .35)); return pow(1. - abs(a - .5) * 2., 6.) * 1.1; }`,
    color: `vec2 sp = vWp.xz; vec3 svd = cameraPosition - vWp; float sdist = length(svd); vec3 sv = svd / max(sdist, .001);
      float spx = fwidth(sp.x) + fwidth(sp.y), st = uT;
      // swell and chop: only their slopes matter (the sheet itself is flat)
      vec2 a1 = vec2(.81, .59), a2 = vec2(-.37, .93), a3 = vec2(.95, -.31);
      vec2 sl = a1 * cos(dot(sp, a1) * .052 + st * .8) * .03 + a2 * cos(dot(sp, a2) * .11 - st * 1.1 + 1.7) * .034 * smoothstep(40., 10., spx) + a3 * cos(dot(sp, a3) * .23 + st * 1.6 + 4.) * .03 * smoothstep(9., 2., spx);
      vec3 rp = vec3(sp * .55 + vec2(st * .5, st * .2), st * .4); float c1 = ns(rp);
      sl += vec2(ns(rp + vec3(.35, 0., 0.)) - c1, ns(rp + vec3(0., .35, 0.)) - c1) * .5 * smoothstep(3., .6, spx); // ripples, near the camera
      wob = vec3(-sl.x, 0., -sl.y) * 22.;
      vec4 hm = texture2D(tH, ((sp - uH0.xy) / uH0.z + .5) / uH0.w); float dep = -hm.r, shoreN = ns(vec3(sp * .23, st * .3)); // metres of water here
      // the bottom, seen through the water (which shifts it): rippled sand, coral gardens, dancing light
      vec3 bed = uSandC;
      if (dep < 15.) { // (deeper than this nothing of it shows)
        vec2 bp = sp - sv.xz / max(sv.y, .25) * clamp(dep, 0., 10.) * .55;
        float bn = ns(vec3(bp * .13, 1.));
        bed *= .86 + .14 * (.5 + .5 * sin(dot(bp, vec2(.9, .42)) * 2.4 + bn * 7.)) * smoothstep(5., 1., dep);
        float cg = hm.g * smoothstep(.42, .58, fb(vec3(bp * .045, 7.)));
        vec3 cc = mix(uCor1, uCor2, smoothstep(.35, .65, ns(vec3(bp * .14, 3.)))); cc = mix(cc, uCor3, smoothstep(.62, .7, ns(vec3(bp * .3, 9.))));
        bed = mix(bed, cc * (.35 + .9 * bn), cg * .9);
        if (spx < 4.) bed *= 1. + caus(bp, st) * exp(-max(dep, 0.) * .22) * 1.1 * smoothstep(4., 1., spx);
      }
      vec3 tr = exp(-max(dep, 0.) * vec3(.46, .1, .065)); // water takes the red first, then the green: turquoise over sand, blue in the deep
      vec3 sea = bed * tr + mix(uDeep, uShal, exp(-max(dep, 0.) * .09)) * (1. - tr * .85);
      float shd = mix(.7, 1., smoothstep(.34, .66, ns(vec3(sp * .0017 + st * .006, 2.)))); // cloud shadows drifting over the sea
      float edge = dep + (shoreN - .5) * .9;
      float foam = smoothstep(.55, 0., edge) // the wash at the waterline
        + smoothstep(.8, .95, fract(edge * .85 + st * .2 + shoreN)) * smoothstep(2.6, .3, edge) * .8 // lines of foam rolling in
        + smoothstep(.8, .87, ns(vec3(sp * .12 + st * .08, st * .15))) * .16 * smoothstep(6., 2., spx); // and a little on open water
      foam = clamp(foam, 0., 1.) * step(-1.5, dep);
      sea = mix(sea, vec3(.93, .96, .95), foam) * shd;
      diffuseColor.rgb = sea * .55; seaGl = sea * .36; // the sea's colour is light scattered back out of it as much as light falling on it
      // the suns' glitter: the swell throws their image about, and single ripples flash
      vec3 sr = reflect(-sv, normalize(vec3(-sl.x * 1.6, 1., -sl.y * 1.6))), sr0 = reflect(-sv, vec3(0., 1., 0.));
      float tw = step(.86, hs(vec3(floor(sp * 1.3), floor(st * 7.)))) * smoothstep(2.5, .5, spx) + .22;
      seaGl += (uSunAC * (pow(clamp(dot(sr, uSunA), 0., 1.), 260.) * 1.8 + pow(clamp(dot(sr0, uSunA), 0., 1.), 22.) * tw * 1.)
        + uSunBC * (pow(clamp(dot(sr, uSunB), 0., 1.), 380.) * 1.5 + pow(clamp(dot(sr0, uSunB), 0., 1.), 30.) * tw * .8)) * shd * (1. - foam);
      float sf = 1. - clamp(sv.y, 0., 1.);
      seaK = mix(.05, .86, pow(sf, 3.6)) * (1. - foam) / mix(.22, 1., pow(sf, 4.));`, // how much mirror: little looking down, nearly all of it at a glancing angle
    final: 'outgoingLight = min(outgoingLight, vec3(1.05)) + seaGl;', // (the sun's own highlight is capped: the glitter above and the mirror image are what shine)
  });

  // ---- living things share a few materials. Plants sway; corals take their colour from where they stand.
  const cap = 'outgoingLight = min(outgoingLight, vec3(3.));';
  const plantM = std(w, '#ffffff', { vertexColors: true, roughness: 0.6, side: T.DoubleSide }, { key: 'hy-plant', ...kit.sway(0.03, 1.1), final: cap });
  const rockM = std(w, '#ffffff', { vertexColors: true, roughness: 0.85 }, { key: 'hy-rock', uniforms: { uSeaY: { value: SEA } }, fpars: 'uniform float uSeaY;vec3 rN;',
    color: `{ vec3 px = dFdx(vWp), py = dFdy(vWp), n0 = normalize(vWn), r1 = cross(py, n0), r2 = cross(n0, px); float det = dot(px, r1);
        float ledge = fb(vec3(vWp.xz * .03, vWp.y * .45)), bh = ledge * 2.4 + fb(vWp * .6) * .3 * smoothstep(4., 1., length(px) + length(py)); // ledges of old sea levels, and grain
        rN = normalize(abs(det) * n0 - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2) + n0 * 1e-4);
        diffuseColor.rgb *= .68 + .6 * ledge; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.45, .4, .36), smoothstep(2.4, .2, vWp.y - uSeaY)); }`, // dark where the sea wets it
    normal: 'normal = normalize(mat3(viewMatrix) * rN);', final: cap });
  const coralPars = { uniforms: { uP0: { value: C(CORAL[0]) }, uP1: { value: C(CORAL[1]) }, uP2: { value: C(CORAL[2]) }, uP3: { value: C(CORAL[3]) } }, fpars: 'uniform vec3 uP0,uP1,uP2,uP3;varying vec3 vIn;', vpars: 'varying vec3 vIn;',
    vert: '\n#ifdef USE_INSTANCING\nvIn = instanceMatrix[3].xyz;\n#else\nvIn = vec3(0.);\n#endif\n', final: cap };
  const coralM = std(w, '#ffffff', { vertexColors: true, roughness: 0.55, side: T.DoubleSide }, { key: 'hy-coral', ...coralPars,
    color: `{ float ck = hs(floor(vIn * .37)) * 4.; vec3 cp = ck < 1. ? uP0 : ck < 2. ? uP1 : ck < 3. ? uP2 : uP3; diffuseColor.rgb = mix(cp * diffuseColor.r, vec3(1., .95, .9), smoothstep(.8, 1., diffuseColor.r) * .5); }` });
  const paintM = std(w, '#ffffff', { vertexColors: true, roughness: 0.5, side: T.DoubleSide }, { key: 'hy-paint', final: cap }); // huts, buoys, boats, the arch's own corals
  w.hyRock = rockM; w.hyPaint = paintM; // the gantry arches (below) are made of the same stuff

  // ---- palms: thick on the islands, leaning over the beaches beside the deck
  const palmGeo = [palm(kit, 3, true), palm(kit, 8, true)], palmFar = palm(kit, 5, false);
  const dry = (x, z) => { const y = w.ground(x, z); return y > SEA + 1.1 && y < SEA + 70 ? y : null; };
  const sow = (n, cx, cz, rad, chunk) => { // n tries scattered over a disc; spots on dry ground only
    const out = [];
    for (let i = 0; i < n; i++) { const a = R() * TAU, k = Math.sqrt(R()) * rad, x = cx + Math.cos(a) * k, z = cz + Math.sin(a) * k, y = dry(x, z); if (y !== null && f.dist(x, z) > 34) out.push({ s: chunk * 1e5, x, z, y, rot: R() * TAU, a: R(), b: R(), c: R() }); }
    return out;
  };
  const palmSet = (o, s) => { const k = (9 + s.a * 9) * (s.cap || 1); o.position.y -= 0.3; o.scale.set(k * (0.85 + s.b * 0.3), k, k * (0.85 + s.b * 0.3)); };
  const beside = kit.spots(w, { every: [16, 9, 6][w.q], tries: 2, off: [8, 150], pow: 1.6, land: 1.1, keep: (s) => { s.cap = Math.min(1, (s.off - 4) / 8.5); return s.cap > 0.5 && s.y < SEA + 60; } }); // short near the deck: no frond reaches over it
  palmGeo.forEach((g, v) => kit.instances(w, g, plantM, beside.filter((s) => (s.c < 0.5) === !v), palmSet, { range: 1100, chunk: 700, cast: true }));
  const inland = isles.flatMap(([x, z, rad], i) => sow(Math.round(rad * rad * [0.0012, 0.0028, 0.005][w.q]), x, z, rad * 1.05, i + 1));
  kit.instances(w, palmFar, plantM, inland, palmSet, { range: 2600, chunk: 1e5 });
  // ---- flowering scrub and beach grass: the green that fills in under the palms
  const scrubM = std(w, '#2f9d5c', { roughness: 0.8 }, { key: 'hy-scrub', ...kit.sway(0.015, 1.4), final: cap,
    color: `diffuseColor.rgb *= .7 + .6 * ns(vWp * .8); { vec3 fc = floor(vWp * 2.6); if (hs(fc) > .9) diffuseColor.rgb = mix(vec3(1., .32, .46), vec3(1., .8, .25), step(.5, hs(fc + 7.))); }` }); // blossom
  kit.along(w, kit.lump(1, 1, 0.45), scrubM, { every: [9, 5, 3][w.q], tries: 2, off: [5, 130], pow: 1.8, land: 1.6, range: 620, chunk: 400,
    place: (o, s) => { const k = 1.2 + s.a * s.a * 3.2; o.position.y += k * 0.25; o.scale.set(k * (1 + s.b * 0.6), k * (0.55 + s.c * 0.4), k * (1 + s.c * 0.6)); } });
  kit.instances(w, kit.lump(1, 0, 0.45), scrubM, isles.flatMap(([x, z, rad], i) => sow(Math.round(rad * rad * [0.002, 0.004, 0.007][w.q]), x, z, rad, i + 1)), (o, s) => { const k = 2 + s.a * s.a * 6; o.position.y += k * 0.2; o.scale.set(k * (1 + s.b * 0.6), k * (0.5 + s.c * 0.4), k * (1 + s.c * 0.6)); }, { range: 2200, chunk: 1e5 });

  // ---- sea stacks standing in the deep
  { const crown = palm(kit, 5, false), geos = [0, 1, 2].map((v) => seaStack(kit, 5 + v * 4, crown)), list = stacks.filter((s) => s.mesh).map((s) => ({ s: 0, x: s.x, z: s.z, y: SEA, rot: s.rot, a: s.tall, b: s.r, v: s.v }));
    geos.forEach((g, v) => kit.instances(w, g, rockM, list.filter((s) => s.v === v), (o, s) => { o.scale.set(s.b / 0.24, s.a, s.b / 0.24); }, { range: 6000, chunk: 1e9 })); }

  // ---- corals standing out of the water on the reef, the atoll rim and the island shelves
  { const geos = corals(kit), list = kit.spots(w, { every: [10, 5, 3][w.q], tries: 2, off: [5, 170], pow: 1.6, keep: (s) => s.y < SEA + 0.3 && s.y > SEA - 3.2 && (s.zone === 'reef' || s.zone === 'bowl' || s.zone === 'arch' || s.a < 0.3) });
    geos.forEach((g, v) => kit.instances(w, g, coralM, list.filter((s) => Math.floor(s.c * 3) === v), (o, s) => { const k = 2.5 + s.b * 4.5; o.position.y = s.y - 0.3; o.scale.set(k, k * (0.8 + s.a * 0.6), k); }, { range: 900, chunk: 700 })); }

  // ---- the great arch over the jump: weathered rock, heavy with coral
  { const g = new T.Group(); w.place(g, js, 0, 0); w.scene.add(g); const [rock, growth] = archGeo(kit, jw + 30, 58, jp.y - SEA + 9, 10, 77);
    kit.add(g, rock, rockM).castShadow = true; kit.add(g, growth, paintM); }

  // ---- the lagoon by the start: huts on stilts, buoys marking the channel, boats under sail
  { const [body, lit] = hut(kit), list = kit.spots(w, { every: 34, tries: 2, off: [22, 130], pow: 1.2, zone: ['lagoon', 'islands'], keep: (s) => s.y < SEA - 0.6 && s.y > SEA - 8 }), set = (o, s) => { o.position.y = SEA + 3.2; o.scale.setScalar(0.9 + s.a * 0.5); };
    kit.instances(w, body, paintM, list, set, { range: 1800, chunk: 1e9 });
    kit.instances(w, lit, new T.MeshBasicMaterial({ color: hdr('#ffd9a0', 1.6) }), list, set, { range: 1800, chunk: 1e9, receive: false }); }
  { const bob = '\n#ifdef USE_INSTANCING\ntransformed.y += sin(uT * 1.3 + instanceMatrix[3].x * .7 + instanceMatrix[3].z * .3) * .35;\n#endif\n'; // they ride the swell
    const marks = kit.spots(w, { every: 46, tries: 2, off: [9, 9], pow: 1, keep: (s) => s.y < SEA - 0.8 && s.py < SEA + 16 });
    kit.instances(w, buoy(kit), std(w, '#ffffff', { vertexColors: true, roughness: 0.5 }, { key: 'hy-buoy', vert: bob, final: cap }), marks, (o) => { o.position.y = SEA; }, { range: 1400, chunk: 1e9 });
    kit.lights(w, marks.map((s) => new V3(s.x, SEA + 5.3, s.z)), look.glow, 1.7, 2.4, 0.5); }
  { const fleet = [[at(0.02, -150), 60, 0.05], [at(0.97, 120), 80, -0.04], [new V3(bowl.x, 0, bowl.z), 150, 0.03], [new V3(bowl.x + 60, 0, bowl.z - 30), 260, -0.022], [at(0.9, 190), 70, 0.045]]; // centre, radius, turn rate
    const m = new T.InstancedMesh(boat(kit), paintM, fleet.length), o = new T.Object3D(); m.frustumCulled = false; m.castShadow = true; w.scene.add(m);
    w.tick.push((t) => { fleet.forEach(([c, rad, rate], i) => { const a = t * rate + i * 2; o.position.set(c.x + Math.cos(a) * rad, SEA + 0.25 + Math.sin(t * 1.1 + i) * 0.15, c.z + Math.sin(a) * rad); o.rotation.set(Math.sin(t * 0.9 + i) * 0.04, -a + (rate > 0 ? 0 : Math.PI), Math.sin(t * 0.7 + i * 2) * 0.06); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; }); }

  // ---- sea birds wheeling over the lagoon, the atoll and the arch
  { const flocks = [[at(0.03, -90), 46, 60], [new V3(bowl.x, 0, bowl.z), 70, 120], [jp, 62, 70]], per = [0, 9, 14][w.q], n = flocks.length * per;
    if (n) {
      const wing = soup([0, 0, 0.5, 0, 0, -0.5, 1.6, 0, -0.1, 0, 0, -0.5, 0, 0, 0.5, -1.6, 0, -0.1], new Array(18).fill(1)); // two wings; the tips are flapped in the shader
      const m = new T.InstancedMesh(wing, kit.glowMat(w, 'gl_FragColor = vec4(mix(vec3(.95), vec3(.3, .33, .38), smoothstep(.5, 1., abs(vO.x) / 1.6)), 1.);', {}, { p: { side: T.DoubleSide },
        vert: `uniform float uT;varying vec3 vW,vN,vO;varying vec2 vUv;void main(){vUv=uv;vO=position;vN=vec3(0.,1.,0.);vec3 q=position;
          q.y+=abs(q.x)*sin(uT*7.+instanceMatrix[3].x*.3+instanceMatrix[3].z*.2)*.4;vec4 p=modelMatrix*instanceMatrix*vec4(q,1.);vW=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}` }), n), o = new T.Object3D();
      m.frustumCulled = false; w.scene.add(m);
      w.tick.push((t) => { for (let i = 0; i < n; i++) { const [c, high, rad] = flocks[i % flocks.length], k = Math.floor(i / flocks.length), a = t * (0.16 + (k % 5) * 0.02) * (k % 2 ? 1 : -1) + k * 1.7, r = rad * (0.5 + ((k * 37) % 10) / 10);
        o.position.set(c.x + Math.cos(a) * r, SEA + high + Math.sin(t * 0.4 + k) * 8 + (k % 4) * 6, c.z + Math.sin(a) * r); o.rotation.set(0, -a + (k % 2 ? 0 : Math.PI), (k % 2 ? -0.35 : 0.35)); o.scale.setScalar(1.3); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; });
    } }
}

// A natural arch in deck coordinates (x across, y up): rock from one foot to the other, heavy with coral.
// half = half its span at the feet, top = height of its crown, drop = how far below the deck the feet go.
function archGeo(kit, half, top, drop, thick, seed) {
  const R = rng(seed), ctl = (8 * top + 2 * drop) / 6; // control height that puts the crown at `top`
  const c = new THREE.CubicBezierCurve3(new V3(-half - 5, -drop, 4), new V3(-half * 0.9, ctl, -3), new V3(half * 0.8, ctl * 1.04, 5), new V3(half + 3, -drop, -4));
  const tones = ['#cbbb99', '#b3895e', '#bf8c7c', '#d4c4a0'].map((h) => new THREE.Color(h)), lump = Array.from({ length: 40 }, () => 0.82 + R() * 0.36);
  const rad = (t, k) => thick * (1 + 0.55 * Math.pow(Math.abs(t - 0.5) * 2, 2)) * lump[(Math.round(t * 26) * 7 + Math.round(k * 12) * 3) % 40];
  const rock = tube(c, 26, 12, rad, (t, k, col) => col.copy(tones[Math.floor(t * 23 + k * 3) % 4]).multiplyScalar(0.85 + 0.3 * R()));
  // growth: corals rooted all over it, the big fans along the crown
  const kinds = corals(kit), parts = [], fr = c.computeFrenetFrames(60, false), q = new THREE.Quaternion(), up = new V3(0, 1, 0), tint = new THREE.Color();
  for (let i = 0; i < 120; i++) {
    const t = 0.08 + R() * 0.84, j = Math.round(t * 60), a = (R() - 0.5) * 3.6 + Math.PI / 2, n = fr.normals[j].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[j], -Math.sin(a));
    if (n.y < -0.25) continue; // nothing hangs under the span, over the ships
    const crown = n.y > 0.6, g = kinds[crown ? i % 2 : i % 3].clone(), k = (0.25 + R() * 0.4) * thick * (crown ? 1.8 : 1), paint = g.attributes.color; tint.set(CORAL[Math.floor(R() * R() * CORAL.length)]); // mostly the reds and pinks
    for (let v = 0; v < paint.count; v++) { const s = paint.getX(v); paint.setXYZ(v, tint.r * s, tint.g * s, tint.b * s); }
    g.scale(k, k, k).rotateY(R() * TAU).applyQuaternion(q.setFromUnitVectors(up, n)).translate(...c.getPoint(t).addScaledVector(n, rad(t, 0) * 0.82).toArray());
    parts.push(g);
  }
  return [rock, kit.merged(parts)];
}
// The gantries of the lap are smaller arches of the same rock and coral.
export function arch(w, g, wd, kit) {
  const ground = w.ground ? w.ground(g.position.x, g.position.z) : g.position.y - 30;
  const [rock, growth] = archGeo(kit, wd + 15, 36, Math.min(g.position.y - Math.max(ground, SEA - 4) + 8, 95), 4.2, Math.abs(Math.round(g.position.x + g.position.z * 3)) + 2);
  const m = new THREE.Mesh(rock, w.hyRock); m.castShadow = true; g.add(m, new THREE.Mesh(growth, w.hyPaint));
}
