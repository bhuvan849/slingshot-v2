// The fringe: a thick line of small things right past the rail (grass, stones, shards of ice, sparks of dust), which is
// what rushes by closest and gives the most of the feeling of speed. All of it is a few shapes drawn many times, only
// near you, growing out of nothing at the far end so that none of it pops up. Grass bends away from ships as they pass.
import * as THREE from 'three';
import * as kit from './kit.js';
import { mod, rng } from '../util.js';
import { ribbon } from './trackmesh.js';
import { cutRibbon } from './batch.js';
const { C, merged } = kit, T = THREE, V = THREE.Vector3, U0 = { R: new V(), T: new V(), U: new V() };

// what grows or lies beside the road: [kind, how thick (1 is one every 5 m each side), size, colours at the root and tip, light it gives off, further out only from]
const WHAT = {
  earth: [['tuft', 3.4, 1.05, '#2c5a1e', '#9cc544'], ['bloom', 0.8, 0.9, '#2f6a24', '#ffd84a'], ['rock', 0.4, 0.8, '#6d7078', '#a6a8a8']],
  mars: [['rock', 1.3, 0.9, '#7a3318', '#d07a48'], ['tuft', 1.5, 0.8, '#5c3417', '#d9a662']],
  venus: [['cinder', 1.1, 0.95, '#2a1a12', '#ff7a2a', 1], ['rock', 0.9, 0.9, '#5a3016', '#b8743a']],
  mercury: [['rock', 1.6, 0.9, '#4b443c', '#a3937e']], moon: [['rock', 1.6, 0.85, '#5c5b5a', '#b9b7b2']],
  pluto: [['shard', 0.9, 1.1, '#7f8fc4', '#f4f2ff', 0.1], ['rock', 1, 0.9, '#8c86a4', '#efe6f2']], europa: [['shard', 1.3, 1.2, '#2e8fb0', '#e6fbff', 0.14], ['rock', 0.7, 0.8, '#7ea6ba', '#eef9ff']],
  janssen: [['cinder', 1.6, 1.05, '#120d10', '#ff5a1e', 1.5], ['shard', 0.5, 1.2, '#0d0a0f', '#3a2c38']],
  trappist: [['frond', 1.9, 1.25, '#173d3a', '#38e0c0', 0.7], ['tuft', 2.2, 1.1, '#3a1c2c', '#e08a4a'], ['bloom', 0.6, 1, '#2a2438', '#ffb45a', 0.9]],
  hycean: [['tuft', 2.4, 1.05, '#1f7a58', '#d9ec86'], ['bloom', 0.7, 1, '#2c8a62', '#ff8fb0']],
  titan: [['post', 0.9, 1, '#15181f', '#38e8ff', 2.4]], rings: [['bit', 1.6, 0.8, '#8fa3b8', '#f0f6ff']], belt: [['bit', 1.6, 0.9, '#4a453f', '#9a8f82']], uranus: [['bit', 1.4, 0.8, '#4fb8a8', '#e2fff8', 0.1]],
  neptune: [['gem', 1.2, 0.6, '#5a9cff', '#e8f4ff', 0.35]], jupiter: [['bit', 0.9, 0.7, '#b87a4a', '#ffe2b8']], nebula: [['gem', 1.3, 0.7, '#c06a3a', '#ffd9a0', 0.5]], pulsar: [['gem', 1.4, 0.75, '#5a2cff', '#e0b8ff', 0.7]], horizon: [['gem', 1.1, 0.6, '#2a5a7a', '#bdf4ff', 0.6]], sun: [['cinder', 1.2, 0.9, '#3a1606', '#ffb13a', 2]],
};
const blade = (h, w, lean, turn, x, z) => { const g = new T.BufferGeometry(), p = [], n = 3; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, wa = (w * (1 - a * a)) / 2, wb = (w * (1 - b * b)) / 2, ya = a * h, yb = b * h, za = lean * a * a, zb = lean * b * b; p.push(-wa, ya, za, wa, ya, za, wb, yb, zb); if (i < n - 1) p.push(-wa, ya, za, wb, yb, zb, -wb, yb, zb); } g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); const u = []; for (let i = 0; i < p.length; i += 3) u.push(0.5, p[i + 1] / h); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); g.rotateY(turn).translate(x, 0, z); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, N.getX(i) * 0.35, 1, N.getZ(i) * 0.35); return g; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const SHAPE = {
  tuft: () => merged(many(7, (i) => blade(0.7 + ((i * 37) % 10) / 16, 0.13, 0.35 + ((i * 13) % 7) / 14, i * 0.9 + 0.3, Math.cos(i * 2.4) * 0.28, Math.sin(i * 2.4) * 0.28))),
  frond: () => merged(many(6, (i) => blade(1.5 + (i % 3) * 0.4, 0.3, 1, i * 1.05, Math.cos(i * 1.05) * 0.1, Math.sin(i * 1.05) * 0.1))),
  bloom: () => merged([...many(4, (i) => blade(0.9 + (i % 2) * 0.35, 0.07, 0.2, i * 1.6, Math.cos(i * 1.9) * 0.3, Math.sin(i * 1.9) * 0.3)), ...many(4, (i) => { const a = i * 1.6, h = 0.9 + (i % 2) * 0.35; return new T.OctahedronGeometry(0.13).scale(1, 0.7, 1).translate(Math.cos(i * 1.9) * 0.3 + Math.sin(a) * 0.2, h, Math.sin(i * 1.9) * 0.3 + Math.cos(a) * 0.2); })]),
  rock: () => merged([kit.lump(0.75, 1, 0.8, true, 3).scale(1.2, 0.72, 1), kit.lump(0.34, 0, 0.7, true, 9).translate(1.05, -0.1, 0.4), kit.lump(0.24, 0, 0.7, true, 5).translate(-0.9, -0.12, -0.6)]),
  cinder: () => merged([kit.lump(0.7, 1, 0.9, true, 7).scale(1.1, 0.8, 1), kit.lump(0.3, 0, 0.7, true, 2).translate(0.95, -0.1, -0.4)]),
  shard: () => merged([kit.crystal(1.7, 0.3, 5), kit.crystal(1.1, 0.22, 5).rotateZ(0.5).translate(0.25, 0, 0.1), kit.crystal(0.9, 0.2, 4).rotateZ(-0.6).rotateY(0.8).translate(-0.2, 0, -0.1)]),
  bit: () => merged([kit.lump(0.6, 1, 0.9, true, 4), kit.lump(0.2, 0, 0.6, true, 8).translate(0.95, 0.4, 0.2)]),
  gem: () => merged([new T.OctahedronGeometry(0.7).scale(0.6, 1.25, 0.6)]),
  post: () => merged([new T.CylinderGeometry(0.09, 0.14, 1.5, 6).translate(0, 0.75, 0), new T.BoxGeometry(0.2, 0.5, 0.2).translate(0, 1.7, 0)]),
};
const GROWS = { tuft: 1, frond: 1, bloom: 1 }, FLOATS = { bit: 1, gem: 1 };

// Most roads stand clear of the land, so what grows needs somewhere to stand: a shoulder of the world's own ground that
// hangs on the outside of the rail, a few metres wide, coming and going along the lap. [colour, darker side]
const VERGE = { earth: ['#4d7a2c', '#4a3a28'], mars: ['#b05a30', '#6b2f18'], venus: ['#8a5426', '#40240f'], mercury: ['#8b7f70', '#4a433b'], moon: ['#9b9995', '#55534f'], pluto: ['#e4dcea', '#8f86a6'], europa: ['#d8f1fb', '#5f9db5'], janssen: ['#1d1518', '#0c090b'], trappist: ['#5a2c3a', '#2a1620'], hycean: ['#3f9468', '#c9b182'] };
const wave = (s, side, a) => 0.5 + 0.5 * Math.sin(s * 0.11 + side + a) * Math.sin(s * 0.037 + a * 2 + side);
// its cross-section: metres out from the road's edge and above it. f: 0 at the rail, 1 at the crest, beyond that the underside. k: 0 to 1, how much of it there is here
function bank(s, side, k, f) {
  const out = 4.4 + 1.6 * wave(s, side, 1), top = 1 + 2 * wave(s, side, 0); if (f <= 1) { const e = f * f * (3 - 2 * f); return [0.98 + out * k * f, (0.62 + top * e + 0.16 * Math.sin(s * 0.7 + f * 9) * f) * k - 0.1]; }
  const u = Math.min(1, (f - 1) / 0.43); return [0.98 + out * k * (1 - u ** 1.5 * 0.96), (0.62 + top) * k * (1 - u) ** 1.6 - (1.6 + wave(s, side, 3)) * Math.sin(u * 1.57) * k - 0.1];
}
function verge(w, taken, R) {
  const lp = w.loop, N = lp.N, ds = lp.L / N, P = new V(), fr = { R: new V(), T: new V(), U: new V() }, o = {}, sides = [];
  for (const side of [-1, 1]) {
    const on = new Uint8Array(N), t = (sides[side > 0 ? 1 : 0] = new Float32Array(N)); let want = R() < 0.5 ? 1 : 0, left = 60 + R() * 120;
    for (let i = 0; i < N; i++) {
      left -= ds; if (left < 0) { want = 1 - want; left = want ? 130 + R() * 260 : 40 + R() * 110; } const s = i * ds, k = lp.sample(s, o);
      if (!want || !k.surf || !(side < 0 ? k.rl : k.rr) || lp.U[i].y < 0.8 || k.cs * k.w > 0.25 || lp.jumps.some((q) => mod(s - q.s + 30, lp.L) < q.gap + 60)) continue;
      lp.pos(s, side * (k.w + 5), 0, P, fr); if (kit.toTrack(lp, P.x, P.z) < k.w + 3.5 || taken(P.x, P.y - 2, P.z, 0, 5) || (w.ground && w.ground(P.x, P.z) > P.y + 1.5)) continue; on[i] = 1;
    }
    const m = Math.max(1, Math.round(22 / ds)); for (let i = 0; i < N; i++) { if (!on[i]) continue; let a = 0; while (a < m && on[(i + a) % N] && on[(i - a + N) % N]) a++; const x = a / m; t[i] = x * x * (3 - 2 * x); }
  }
  const [c, d] = VERGE[w.id], top = kit.surface(w, new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { key: 'terrain-verge', rim: false, uniforms: { uV0: { value: C(d) }, uV1: { value: C(c) } }, fpars: 'uniform vec3 uV0, uV1;', color: 'diffuseColor.rgb = mix(uV0, uV1, smoothstep(.1, .75, vWn.y + (ns(vWp * .5) - .5) * .5)) * (.8 + .4 * ns(vWp * 1.7));' });
  const A = 9, n0 = new V(); for (const side of [-1, 1]) {
    const t = sides[side > 0 ? 1 : 0], g = ribbon(lp, 0, 0, () => [0, 0], () => [1, 0], (q) => t[q.i] > 0.001, A), p = g.attributes.position;
    for (let i = 0; i <= N; i++) { const s = (i % N) * ds, k = t[i % N], wd = lp.sample(s, o).w;
      for (let c = 0; c <= A; c++) { const [x, h] = bank(s, side, k, c / A / 0.7); lp.pos(s, side * (wd + x), h, P, fr); p.setXYZ(i * (A + 1) + c, P.x, P.y, P.z); } }
    g.computeVertexNormals(); const nn = g.attributes.normal; { const i = t.findIndex((v) => v > 0.9); if (i >= 0) { lp.pos(i * ds, 0, 0, P, U0); n0.fromBufferAttribute(nn, i * (A + 1) + 3); if (n0.dot(U0.U) < 0) { for (let q = 0; q < nn.count; q++) nn.setXYZ(q, -nn.getX(q), -nn.getY(q), -nn.getZ(q)); const ix = g.index.array; for (let q = 0; q < ix.length; q += 3) { const v = ix[q]; ix[q] = ix[q + 2]; ix[q + 2] = v; } } } }
    w.scene.add(cutRibbon(g, N + 1, A + 1, g.on, ds, top)); }
  return sides;
}
export function fringe(w, taken) {
  const list = WHAT[w.id]; if (!list) return; const lp = w.loop, q = w.q, R = rng(911 + lp.N), P = new V(), fr = { R: new V(), T: new V(), U: new V() }, o0 = {}, thick = [0.4, 0.8, 1.4][q], far = [130, 170, 320][q], banks = VERGE[w.id] ? verge(w, taken, R) : null;
  const spot = (s, side, off, up) => {
    const k = lp.sample(s, o0); if (!k.surf || lp.U[k.i].y < 0.75 || k.cs * k.w > 0.25) return null; let h = 0; if (!up) { const t = banks[side > 0 ? 1 : 0][k.i]; if (t < 0.55) return null; [off, h] = bank(s, side, t, 0.16 + off * 0.8); h -= 0.06; }
    lp.pos(s, side * (k.w + off), h, P, fr); if (up && (kit.toTrack(lp, P.x, P.z) < k.w + off * 0.75 - 0.5 || (off > 5 && taken(P.x, P.y, P.z, 0, 3)))) return null;
    return { s, side, x: P.x, y: P.y, z: P.z, rot: Math.atan2(-fr.T.x, -fr.T.z), a: R(), b: R(), c: R(), tilt: Math.atan2(fr.R.y, Math.hypot(fr.R.x, fr.R.z)) };
  };
  for (const [kind, n, size, c0, c1, glow = 0] of list) {
    const grows = GROWS[kind], post = kind === 'post', floats = !post && (FLOATS[kind] || !banks),  spots = []; for (const side of [-1, 1]) for (let s = 6; s < lp.L; s += (5 / (n * thick)) * (post ? 1 : 0.55 + R() * 0.9)) { const t = spot(s, side, post ? 2.6 : floats ? 3 + 11 * R() ** 1.7 : R(), floats || post); if (t) spots.push(t); }
    if (spots.length < 8) continue; const lit = glow > 0, lift = kind === 'rock' || kind === 'cinder' ? 0.12 : 0;
    const mat = kit.surface(w, new T.MeshStandardMaterial({ color: '#ffffff', roughness: kind === 'shard' || kind === 'gem' ? 0.22 : 0.85, metalness: 0, side: grows ? T.DoubleSide : T.FrontSide }), {
      key: 'fringe-' + kind + (lit ? 'g' : '') + (floats ? 'f' : ''), rim: false, uniforms: { uC0: { value: C(c0) }, uC1: { value: C(c1) }, uGl: { value: glow }, uFar: { value: far }, uShP: w.shipU.uShP },
      vpars: 'uniform float uFar;uniform vec4 uShP[' + w.shipU.uShP.value.length + '];varying float vI;', // (what has just passed pushes the grass over)
      vert: `
#ifdef USE_INSTANCING
        vec3 fo = instanceMatrix[3].xyz; vI = hs(floor(fo * 3.)); transformed *= smoothstep(uFar, uFar * .7, distance(fo, cameraPosition));
        ${grows ? `{ float gh = transformed.y * transformed.y * .35; vec3 pu = vec3(sin(uT * 1.6 + fo.x * .21 + fo.z * .13), 0., cos(uT * 1.3 + fo.z * .19)) * .22; for (int i = 0; i < 2; i++) { vec3 gd = fo - uShP[i].xyz; float gk = exp(-dot(gd, gd) / 210.); pu += normalize(vec3(gd.x, 0., gd.z) + 1e-3) * gk * (1.5 + .5 * sin(uT * 38. + fo.x * 3.)); } mat3 im = mat3(instanceMatrix); transformed += (transpose(im) * pu) / dot(im[0], im[0]) * gh; }` : floats ? `{ float ga = uT * (.25 + vI * .5) + vI * 30.; transformed.xz = mat2(cos(ga), sin(ga), -sin(ga), cos(ga)) * transformed.xz; transformed.y += sin(uT * .7 + vI * 40.) * .35; }` : ''}
#endif`,
      fpars: 'uniform vec3 uC0, uC1;uniform float uGl;varying float vI;',
      color: grows ? `float gy = clamp(vOp.y / ${kind === 'frond' ? '2.1' : '1.25'}, 0., 1.); diffuseColor.rgb = mix(uC0 * .55, uC1, gy * gy * .85 + .15 * gy) * (.7 + .5 * vI);${kind === 'bloom' ? ' if (vU.x != .5) diffuseColor.rgb = mix(uC1, vec3(1.), step(.72, vI) * .75);' : ''}` : post ? 'diffuseColor.rgb = uC0;' : kind === 'cinder' ? 'diffuseColor.rgb = uC0 * (.7 + 1.1 * clamp(vWn.y * .5 + .5, 0., 1.)) * (.7 + .5 * hs(floor(vOp * 3.) + vI));' : 'diffuseColor.rgb = mix(uC0, uC1, clamp(vWn.y * .5 + .35 + (vI - .5) * .5, 0., 1.)) * (.75 + .4 * hs(floor(vOp * 3.) + vI));',
      emissive: !lit ? '' : kind === 'cinder' ? 'float cn = abs(ns(vOp * 3.1 + vI * 9.) - .5); totalEmissiveRadiance += uC1 * uGl * (smoothstep(.05, .0, cn) + .12 * smoothstep(.16, .0, cn)) * (.6 + .4 * sin(uT * 1.3 + vI * 20.)) * smoothstep(.75, .1, vOp.y);' : post ? 'totalEmissiveRadiance += uC1 * uGl * step(1.44, vOp.y);' : kind === 'gem' ? 'totalEmissiveRadiance += uC1 * uGl * (.25 + .75 * pow(abs(1. - abs(dot(normalize(vWn), normalize(cameraPosition - vWp)))), 2.));' : 'totalEmissiveRadiance += uC1 * uGl * pow(clamp(vOp.y / 1.9, 0., 1.), 2.) * (.4 + .6 * vI);',
    });
    const made = kit.instances(w, SHAPE[kind](), mat, spots, (o, s) => {
      const k = size * (grows ? 1.25 : post ? 1 : 1.45) * (0.6 + s.a * s.a * (grows ? 0.8 : 1.5)); o.scale.set(k, k * (grows ? 0.8 + s.b * 0.5 : 1), k); o.rotation.set(0, s.b * 6.283, 0);
      if (floats) { o.position.y += -0.4 + s.c * 5.6; o.rotation.set(s.a * 3, s.b * 6, s.c * 3); } else if (post) { o.scale.setScalar(size * 1.7); o.position.y += 0.2; o.rotation.y = s.rot; } else o.position.y += lift * k - (grows ? 0.06 : 0);
    }, { chunk: 130, range: far, receive: q > 1 && !floats, lod: false });
    for (const m of made) m.castShadow = false;
  }
}
