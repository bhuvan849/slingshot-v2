// The shapes of the ultimate forms (forms.js): what unfolds out of each ship, and the light around it.
// A form is two meshes. The first is solid: blades, armour, rings. Every piece knows the hinge it turns on and where it
// was stowed, so one number (uK, 0 to 1) unfolds them all in the vertex shader, one after another. The second is the
// aura: ribbons and sheets of light on the same hinges. Neither is drawn while the ship is its ordinary self.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, tube, plate, fin, mirrorX } from './shapes.js';
import { FORMS } from './forms.js';

const PI = Math.PI, V = THREE.Vector3;
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 X=fract(vec2(i.x,i.x+1.)*.3183099+.1)*17.,Y=fract(vec2(i.y,i.y+1.)*.3183099+.1)*17.,Z=fract(vec2(i.z,i.z+1.)*.3183099+.1)*17.;vec4 P=X.xyxy*Y.xxyy,S=X.xyxy+Y.xxyy,c=mix(fract(P*Z.x*(S+Z.x)),fract(P*Z.y*(S+Z.y)),f.z);vec2 e=mix(c.xz,c.yw,f.x);return mix(e.x,e.y,f.y);}`;

// one piece. m: 0 paint, 1 dark metal, 2 glow. at: its hinge. ax, an: the axis and angle it was folded by. off: how far it was drawn in. t: when it moves (0 to 0.5)
const flat = (g) => (g.index ? g.toNonIndexed() : g);
function piece(g, m, { at = [0, 0, 0], ax = [0, 0, 1], an = 0, off = [0, 0, 0], t = 0 } = {}) {
  g = flat(g); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); const n = g.attributes.position.count, A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), a = new V(...ax).normalize();
  for (let i = 0; i < n; i++) { A.set([...at, m], i * 4); B.set([a.x, a.y, a.z, an], i * 4); C.set([...off, t], i * 4); }
  g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4)); return g;
}
// the same piece on both sides
function pair(g, m, o = {}) {
  const { at = [0, 0, 0], ax = [0, 0, 1], an = 0, off = [0, 0, 0], t = 0 } = o; g = flat(g); const h = mirrorX(g);
  return [piece(g, m, o), piece(h, m, { at: [-at[0], at[1], at[2]], ax: [ax[0], -ax[1], -ax[2]], an, off: [-off[0], off[1], off[2]], t })];
}
// a blade: a plate from a top-view outline, raised by `up` radians about the ship's long axis at x0, with a lit trailing edge
function blade(pts, up, { x0 = 0.4, y0 = 0.1, t = 0, thick = 0.13, fold = 1.5, m = 0, lit = 0.1 } = {}) {
  const c = pts.reduce((q, p) => [q[0] + p[0] / pts.length, q[1] + p[1] / pts.length], [0, 0]), turn = (g) => g.translate(-x0, 0, 0).rotateZ(up).translate(x0, y0, 0), o = { at: [x0, y0, c[1]], ax: [0, 0, 1], an: -fold, off: [-0.2, 0, 0.5], t }, out = [...pair(turn(plate(pts, thick)), m, o)];
  if (lit) { const a = pts[pts.length - 2], b = pts[pts.length - 1], w = lit; out.push(...pair(turn(plate([[a[0], a[1]], [a[0], a[1] + w], [b[0], b[1] + w], [b[0], b[1]]], 0.07, 0, 0.012)), 2, o)); } return out;
}
// a ribbon of light from a to b, `w0` wide at the root and `w1` at the tip, lying in the plane that also holds `side`. uv.y runs from root to tip.
function ribbon(a, b, w0, w1, side = [0, 0, 1], { n = 10, bow = 0, at = a, ax = [0, 0, 1], an = 0, t = 0.15 } = {}) {
  const pos = [], uv = [], ix = [], A = new V(...a), B = new V(...b), S = new V(...side).normalize(), N = new V().subVectors(B, A).cross(S).normalize(), p = new V();
  for (let i = 0; i <= n; i++) { const u = i / n, w = w0 + (w1 - w0) * u; for (const s of [-0.5, 0, 0.5]) { p.lerpVectors(A, B, u).addScaledVector(S, s * w).addScaledVector(N, bow * Math.sin(u * PI)); pos.push(p.x, p.y, p.z); uv.push(s + 0.5, u); } if (i < n) for (const k of [0, 1]) { const q = i * 3 + k; ix.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return [g, { at, ax, an, t }];
}
const rib2 = (...q) => { const [g, o] = ribbon(...q); return pair(g, 0, o); }, rib1 = (...q) => { const [g, o] = ribbon(...q); return [piece(g, 0, o)]; };
// a flat ring of light. m 1: it runs round, not out
const halo = (r0, r1, z, o, up = false) => { const g = new THREE.RingGeometry(r0, r1, 56, 2); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, Math.atan2(p.getY(i), p.getX(i)) / 6.2832 + 0.5, (Math.hypot(p.getX(i), p.getY(i)) - r0) / (r1 - r0)); if (up) g.rotateX(-PI / 2); g.translate(0, up ? z : 0, up ? 0 : z); return piece(g, 1, o); };
const arc = (R, r, len, a, z, sz = 1) => new THREE.TorusGeometry(R, r, 8, 18, len).rotateZ(a - len / 2).scale(1, 1, sz).translate(0, 0, z);
const hex = (r, th) => new THREE.CylinderGeometry(r, r * 0.86, th, 6).rotateX(PI / 2);

const SHAPES = [
  () => { // Phoenix: three burning feathers a side, a crest, and a fan of tail feathers
    const s = [...blade([[0.4, -0.2], [5.0, 2.7], [5.5, 3.9], [0.5, 1.3]], 0.2, { t: 0 }), ...blade([[0.4, 0.7], [4.2, 3.7], [4.5, 4.8], [0.5, 1.9]], 0.52, { t: 0.1, thick: 0.11 }), ...blade([[0.35, 1.4], [2.8, 4.4], [2.9, 5.4], [0.35, 2.6]], 0.92, { t: 0.2, thick: 0.1 }),
      ...blade([[0.25, -2.9], [1.8, -2.5], [1.9, -2.0], [0.3, -1.9]], 0.3, { t: 0.25, thick: 0.08, y0: 0.18, x0: 0.25 }), ...pair(plate([[0.1, 2.4], [0.9, 5.2], [0.45, 5.4], [0.05, 3.4]], 0.08).rotateX(0.12), 0, { at: [0.2, 0.1, 2.6], ax: [0, 1, 0], an: 0.9, off: [0, 0, -1.6], t: 0.3 }), ...pair(box(0.05, 0.05, 3.4, 0.36, 0.42, -1.6), 2, { off: [0, -0.4, 0.6], t: 0.3 })];
    const a = [...rib2([0.9, 0.2, 1.2], [6.6, 1.5, 6.6], 2.4, 3.4, [0.25, 0, 1], { bow: 0.5, t: 0.1 }), ...rib2([0.8, 0.4, 1.8], [5.2, 2.7, 7.6], 1.9, 2.8, [0.2, 0, 1], { bow: 0.5, t: 0.2 }), ...rib2([0.6, 0.6, 2.2], [3.2, 3.6, 8], 1.5, 2.2, [0.1, 0, 1], { bow: 0.4, t: 0.3 }), ...rib2([0.3, 0.2, 3], [1.4, 0.6, 10], 1.2, 1.6, [1, 0, 0], { bow: 0.3, t: 0.35 })];
    return [s, a];
  },
  () => { // Juggernaut: a ram in front, slabs of armour down the flanks, four stacks
    const ram = [[0, -5.7], [1.2, -5.0], [2.6, -2.7], [2.9, -1.1], [2.2, -1.4], [1.3, -3.2], [0, -3.9], [-1.3, -3.2], [-2.2, -1.4], [-2.9, -1.1], [-2.6, -2.7], [-1.2, -5.0]];
    const s = [piece(plate(ram, 0.42, 0.28, 0.1), 0, { off: [0, 0, 2.6], t: 0 }), piece(plate(ram.map(([x, z]) => [x * 0.92, z + 0.15]), 0.42, -0.26, 0.1), 1, { off: [0, 0, 2.6], t: 0.05 }), ...pair(box(0.1, 0.12, 3.2, 0, 0, 0).rotateY(-0.5).translate(1.75, 0.02, -3.95), 2, { off: [0, 0, 2.6], t: 0.05 }),
      ...[-1.6, 0.3, 2.2].flatMap((z, i) => pair(box(0.34, 1.05, 1.7, 2.62, 0.1, z), 0, { at: [2.4, 0.6, z], ax: [0, 0, 1], an: 1.5, off: [-0.6, 0, 0], t: 0.12 + i * 0.07 })), ...[-1.6, 0.3, 2.2].flatMap((z, i) => pair(box(0.06, 0.14, 1.3, 2.82, 0.1, z), 2, { at: [2.4, 0.6, z], ax: [0, 0, 1], an: 1.5, off: [-0.6, 0, 0], t: 0.12 + i * 0.07 })),
      piece(box(1.5, 0.28, 1.5, 0, 0.95, 0.9), 0, { off: [0, -0.6, 0], t: 0.25 }), ...[0.62, 1.55].flatMap((x, i) => pair(tube(0.2, 0.32, 2.0, 0, 0, 0, 12).rotateX(-0.62).translate(x, 1.35, 1.9), 1, { at: [x, 0.6, 1.4], ax: [1, 0, 0], an: 0.7, off: [0, -1.0, -0.4], t: 0.28 + i * 0.06 }))];
    const a = [...[0.62, 1.55].flatMap((x, i) => rib2([x, 1.9, 2.7], [x + 0.6, 4.3, 7.4], 0.6, 1.8, [1, 0, 0], { bow: 0.4, t: 0.3 + i * 0.05 })), ...rib2([0.1, 0.1, -6.0], [4.4, 0.3, 1.6], 0.5, 2.6, [0, 1, 0], { bow: 0.9, t: 0.1, n: 14 }), ...rib1([0, 0.9, -5.2], [0, 2.2, 1.8], 1.6, 3.4, [1, 0, 0], { bow: 0.6, t: 0.15, n: 12 })];
    return [s, a];
  },
  () => { // Swarm: two pairs of long, thin wings that never keep still (its copies are drawn by createForm)
    const s = [...blade([[0.3, -1.1], [5.6, -2.7], [5.9, -2.1], [0.35, 0.1]], 0.24, { t: 0, thick: 0.05, y0: 0.35 }), ...blade([[0.3, 0.4], [4.9, 0.6], [5.1, 1.3], [0.35, 1.5]], 0.12, { t: 0.12, thick: 0.05, y0: 0.25 }), ...pair(tube(0.16, 0.05, 3.4, 0.24, 0.1, 5.0, 8), 1, { off: [0, 0, -2.6], t: 0.2 }), ...pair(box(0.03, 0.03, 1.8, 0.24, 0.27, 4.8), 2, { off: [0, 0, -2.6], t: 0.2 }), ...pair(tube(0.012, 0.05, 1.9, 0, 0, 0, 6).rotateY(-0.35).translate(0.5, 0.35, -3.4), 2, { at: [0.2, 0.3, -2.6], ax: [0, 1, 0], an: 1.2, t: 0.25 })];
    const a = [...rib2([0.6, 0.45, -0.4], [5.9, 1.8, 0.4], 2.6, 1.6, [0.1, 0, 1], { bow: 0.2, t: 0.1 }), ...rib2([0.6, 0.3, 1.2], [5.0, 0.95, 2.6], 2.2, 1.6, [0.1, 0, 1], { bow: 0.2, t: 0.2 })];
    return [s, a];
  },
  () => { // Eclipse: the ring wing opens into three, with a corona burning between them
    const s = [...[0.4, 1.97, 3.54, 5.11].map((a, i) => piece(arc(3.35, 0.13, 1.2, a + 0.4, 0.9, 2.4), 0, { ax: [0, 0, 1], an: 1.6, off: [0, 0, 0], t: i * 0.03 })), ...[0, 1.571, 3.142, 4.712].map((a, i) => piece(arc(4.25, 0.09, 0.95, a, 1.5, 3), 1, { ax: [0, 0, 1], an: -2.2, t: 0.12 + i * 0.03 })), ...[0, 1.571, 3.142, 4.712].map((a, i) => piece(arc(4.25, 0.045, 0.85, a, 1.85, 1), 2, { ax: [0, 0, 1], an: -2.2, t: 0.12 + i * 0.03 })), ...[0.785, 2.356, 3.927, 5.498].map((a, i) => piece(fin([[0, -0.6], [2.2, 1.6], [2.3, 2.1], [0, 1.0]], 0.08).translate(0, 2.7, 0.6).rotateZ(a - PI / 2), 0, { off: [-Math.cos(a) * 1.8, -Math.sin(a) * 1.8, 0], t: 0.2 + i * 0.03 }))];
    const a = [halo(2.5, 5.9, 1.2, { t: 0.1 }), halo(3.4, 4.2, 0.9, { t: 0.05 }), ...rib2([1.2, 0, 2.6], [2.2, 0, 11], 1.6, 0.8, [0, 1, 0], { t: 0.3 }), ...rib1([0, 1.2, 2.6], [0, 2.2, 11], 1.6, 0.8, [1, 0, 0], { t: 0.3 })];
    return [s, a];
  },
  () => { // Leviathan: wings out to twice the span with raised tips, and a long tail
    const s = [...blade([[2.6, 0.2], [5.6, 1.7], [6.3, 3.6], [2.8, 2.6]], -0.12, { x0: 2.6, t: 0, thick: 0.2, y0: 0.05, fold: 2.6 }), ...pair(fin([[0, 1.9], [1.7, 3.1], [1.9, 4.1], [0, 3.5]], 0.1, 0, -0.42).translate(5.85, -0.36, 0), 0, { at: [5.8, -0.3, 2.6], ax: [0, 0, 1], an: 2.2, off: [-2.6, 0.3, 0], t: 0.18 }),
      ...[0, 1, 2, 3, 4, 5].flatMap((i) => [piece(plate([[0, 2.6 + i * 0.85], [0.52 - i * 0.075, 2.95 + i * 0.85], [0.44 - i * 0.07, 3.4 + i * 0.85], [-0.44 + i * 0.07, 3.4 + i * 0.85], [-0.52 + i * 0.075, 2.95 + i * 0.85]], 0.22 - i * 0.02, 0.16), i % 2 ? 1 : 0, { off: [0, 0, -1.2 - i * 0.8], t: 0.1 + i * 0.04 }), piece(box(0.5 - i * 0.07, 0.05, 0.08, 0, 0.17, 3.46 + i * 0.85), 2, { off: [0, 0, -1.2 - i * 0.8], t: 0.1 + i * 0.04 })]), piece(fin([[0.2, 0.2], [1.6, 1.7], [1.7, 2.3], [0.2, 2.0]], 0.1), 0, { off: [0, -1.2, 0], t: 0.25 }), ...pair(box(0.06, 0.03, 3.0, 0, 0, 0).rotateY(0.72).translate(3.9, -0.02, 1.35), 2, { at: [2.6, 0, 1], an: 2.6, t: 0.05 })];
    const a = [...rib2([1.4, 0.1, 2.3], [2.6, 0.5, 10.5], 2.6, 3.4, [1, 0, 0], { bow: 0.8, t: 0.15, n: 14 }), ...rib2([4.2, -0.2, 2.8], [5.6, 0.4, 10], 2.6, 2.2, [1, 0, 0], { bow: 0.9, t: 0.2, n: 14 }), ...rib2([5.9, 0.6, 3.2], [6.4, 2.4, 8.4], 1.8, 0.8, [0, 1, 0], { t: 0.28 })];
    return [s, a];
  },
  () => { // Lance: everything folds to a point
    const s = [piece(tube(0.015, 0.34, 5.6, 0, 0.12, -6.4, 10, 0.8), 0, { off: [0, 0, 4.2], t: 0 }), piece(tube(0.36, 0.44, 0.4, 0, 0.12, -3.6, 12, 0.8), 1, { off: [0, 0, 2], t: 0.05 }), piece(box(0.03, 0.03, 5.2, 0, 0.32, -5.6).rotateX(-0.022), 2, { off: [0, 0, 4.2], t: 0 }), ...pair(tube(0.02, 0.2, 5.2, 0, 0, 0, 8).rotateY(-0.09).translate(1.02, 0, -4.6), 0, { off: [0.3, 0, 3.8], t: 0.08 }), ...pair(box(0.03, 0.03, 4.4, 0, 0.13, 0).rotateY(-0.09).translate(1.06, 0, -4.2), 2, { off: [0.3, 0, 3.8], t: 0.08 }),
      ...blade([[0.4, 1.4], [2.7, 4.2], [2.7, 4.9], [0.4, 3.0]], 0.1, { t: 0.18, thick: 0.09, fold: 1.2 }), ...pair(fin([[0.2, 1.4], [1.9, 3.7], [1.9, 4.3], [0.2, 3.0]], 0.09, 0.3, 0.7), 0, { at: [0.3, 0.2, 2], an: 0.9, off: [0, -0.3, -0.6], t: 0.24 })];
    const a = [...[0.9, 1.7].map((r, i) => { const g = new THREE.ConeGeometry(r, 7 + i * 2, 24, 6, true).rotateX(-PI / 2).translate(0, 0.12, -5.6 + i * 1.6), p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, uv.getX(k), 1 - uv.getY(k)); return piece(g, 2, { off: [0, 0, 3], t: 0.12 + i * 0.05 }); }), ...rib2([0.4, 0.1, 3.2], [1.0, 0.2, 14], 0.9, 0.3, [0, 1, 0], { t: 0.25, n: 12 }), ...rib2([1.5, 0.2, 3.6], [3.2, 0.5, 11], 0.9, 0.3, [1, 0, 0], { t: 0.3 })];
    return [s, a];
  },
  () => { // Citadel: a ring of armour plates standing off the hull, and four pylons
    const ring = [[0.42, 0.1], [1.18, 0.2], [1.96, 0.2], [2.4, -0.15]]; // angle round the ship from its nose, height
    const s = [...ring.flatMap(([a, y], i) => { const x = Math.sin(a) * 3.9, z = -Math.cos(a) * 4.3 + 0.3, turn = (g) => g.rotateY(-a + PI).translate(x, y + 0.35, z), o = { off: [-x * 0.42, -0.1, -z * 0.42], ax: [0, 1, 0], an: 1.2, at: [x, y, z], t: i * 0.06 }; return [...pair(turn(hex(1.12, 0.26)), 0, o), ...pair(turn(hex(0.62, 0.34)), 1, o), ...pair(turn(new THREE.TorusGeometry(0.8, 0.05, 5, 6).rotateZ(PI / 6)), 2, o)]; }),
      ...pair(plate([[1.5, 0.4], [1.9, 0.6], [1.9, 2.4], [1.5, 2.6]], 0.2).rotateZ(0).translate(0, 0.55, 0), 1, { off: [-0.6, -0.4, 0], t: 0.2 }), ...pair(fin([[0.3, 0.6], [2.7, 1.5], [2.9, 2.2], [0.3, 2.4]], 0.2, 1.75, 0.18), 0, { at: [1.75, 0.5, 1.6], an: -1.5, off: [0, -0.6, 0], t: 0.24 }), ...pair(box(0.24, 1.6, 0.08, 0, 0, 0).rotateZ(-0.18).translate(2.05, 1.9, 1.9), 2, { at: [1.75, 0.5, 1.6], an: -1.5, off: [0, -0.6, 0], t: 0.24 })];
    const a = [halo(3.0, 5.6, -0.5, { t: 0.15 }, true), halo(3.7, 4.4, 1.0, { t: 0.2 }, true), ...rib2([2.0, 2.4, 2.0], [2.9, 3.4, 7.4], 1.8, 0.6, [0, 1, 0], { t: 0.32 })];
    return [s, a];
  },
  () => { // Archangel: four more blades make eight, under a halo
    const s = [...blade([[0.35, -0.4], [4.9, 1.9], [5.5, 3.3], [0.45, 1.7]], 0.72, { t: 0, thick: 0.1 }), ...blade([[0.35, 0.4], [3.7, 2.7], [4.0, 3.9], [0.4, 2.2]], 1.14, { t: 0.1, thick: 0.09 }), ...blade([[0.35, 0.6], [3.9, 2.4], [4.2, 3.4], [0.4, 2.3]], -0.62, { t: 0.16, thick: 0.08, fold: -1.2 }), piece(new THREE.TorusGeometry(1.15, 0.06, 8, 48).rotateX(PI / 2 - 0.16).translate(0, 2.25, 0.3), 2, { off: [0, -1.8, 0], t: 0.3 }), piece(new THREE.TorusGeometry(1.42, 0.025, 6, 48).rotateX(PI / 2 - 0.16).translate(0, 2.25, 0.3), 0, { off: [0, -1.8, 0], t: 0.34 })];
    const a = [...rib2([0.7, 0.5, 1.4], [5.6, 4.7, 5.2], 2.4, 2.6, [0.1, 0, 1], { bow: 0.5, t: 0.12 }), ...rib2([0.6, 0.7, 1.7], [3.2, 5.0, 5.8], 1.9, 2.2, [0.1, 0, 1], { bow: 0.4, t: 0.2 }), ...rib2([0.7, -0.1, 1.8], [4.4, -1.4, 5.6], 1.6, 1.8, [0.1, 0, 1], { bow: -0.3, t: 0.25 }), ...rib2([0.6, 0.1, 2.9], [0.9, 0.5, 9.5], 0.8, 0.4, [1, 0, 0], { t: 0.3 })];
    return [s, a];
  },
  () => { // Hoard (Magpie): long black-and-bright wings, and a tail wedge that drags sparks
    const s = [...blade([[0.4, -1.4], [4.4, -0.6], [5.6, 1.6], [0.5, 0.9]], 0.34, { t: 0, thick: 0.12, y0: 0.3 }), ...blade([[0.4, 0.3], [3.4, 1.7], [4.3, 3.6], [0.5, 2.0]], 0.62, { t: 0.1, thick: 0.1, y0: 0.3, m: 1 }), ...pair(plate([[0.1, 2.6], [0.8, 3.0], [0.5, 7.0], [0.08, 6.4]], 0.08), 0, { at: [0.2, 0.1, 2.8], ax: [0, 1, 0], an: 0.6, off: [0, 0, -2.4], t: 0.2 }), ...pair(plate([[0.75, 2.8], [1.5, 3.1], [1.15, 5.6], [0.8, 5.2]], 0.07), 1, { at: [0.6, 0.1, 2.8], ax: [0, 1, 0], an: 0.9, off: [0, 0, -2.0], t: 0.26 }), ...pair(box(0.06, 0.06, 3.2, 0.52, 0.12, 4.6), 2, { off: [0, 0, -2.6], t: 0.24 }), piece(tube(0.02, 0.24, 1.6, 0, 0.1, -4.6, 6), 1, { off: [0, 0, 1.6], t: 0.1 })];
    const a = [...rib2([0.9, 0.5, 0.6], [5.6, 2.2, 5.8], 2.4, 2.0, [0.2, 0, 1], { bow: 0.5, t: 0.12 }), ...rib2([0.4, 0.2, 3.4], [1.0, 0.4, 11], 1.2, 0.5, [1, 0, 0], { bow: 0.3, t: 0.3 }), ...rib2([1.0, 0.6, 1.6], [4.4, 3.1, 6.4], 1.7, 1.5, [0.2, 0, 1], { bow: 0.4, t: 0.22 })];
    return [s, a];
  },
  () => { // Clipper (Caravel): more sails, mast after mast
    const leaf = (w, h, rz, x, y, z, o) => pair(plate([[0, -w / 2], [h * 0.75, -w * 0.34], [h, w * 0.12], [h * 0.8, w * 0.42], [0, w / 2]], 0.07).rotateZ(rz).translate(x, y, z), 0, o);
    const s = [...leaf(2.6, 4.4, 0.98, 0.5, 0.4, -1.6, { at: [0.5, 0.4, -1.6], an: -1.3, t: 0 }), ...leaf(3.0, 5.2, 0.7, 0.5, 0.4, 1.0, { at: [0.5, 0.4, 1.0], an: -1.1, t: 0.08 }), ...leaf(2.4, 4.6, 0.36, 0.5, 0.2, 3.1, { at: [0.5, 0.2, 3.1], an: -0.9, t: 0.16 }), ...leaf(1.7, 2.6, -0.5, 0.4, 0, 2.2, { at: [0.4, 0, 2.2], an: 1.1, t: 0.24 }), ...[[-1.6, 4.4, 0.98], [1.0, 5.2, 0.7], [3.1, 4.6, 0.36]].flatMap(([z, h, r], i) => pair(box(h, 0.07, 0.07, h / 2, 0, 0).rotateZ(r).translate(0.5, 0.42, z), 2, { at: [0.5, 0.4, z], an: -1.1, t: i * 0.08 })), piece(tube(0.01, 0.07, 2.6, 0, 0.05, -5.6, 6), 1, { off: [0, 0, 2.4], t: 0.1 })];
    const a = [...rib2([1.8, 2.6, -0.4], [3.6, 5.0, 6.4], 2.6, 3.2, [0.6, 0.8, 0], { bow: 0.7, t: 0.14 }), ...rib2([3.2, 1.6, 2.2], [5.4, 2.2, 8.8], 2.2, 2.6, [0.8, 0.5, 0], { bow: 0.5, t: 0.22 }), ...rib2([0.4, 0.1, 3.2], [0.8, 0.3, 10], 0.8, 0.4, [1, 0, 0], { t: 0.3 })];
    return [s, a];
  },
  () => { // Binary (Gemini): each hull opens its own wheel, and the two turn against each other
    const s = [...[0, 1, 2].flatMap((i) => { const q = i * 2.094 + 0.5; return pair(plate([[0.6, -0.8], [2.4, 0.4], [2.7, 1.9], [0.6, 1.3]], 0.1).rotateZ(q).translate(1.65, 0.05, 0.4), 0, { at: [1.65, 0.05, 0.4], ax: [0, 0, 1], an: 1.6, t: i * 0.06 }); }), ...pair(new THREE.TorusGeometry(2.25, 0.1, 6, 48).translate(1.65, 0.05, 1.6), 1, { at: [1.65, 0.05, 1.6], an: 2, off: [0, 0, 1.4], t: 0.14 }), ...pair(new THREE.TorusGeometry(2.25, 0.035, 5, 48).translate(1.65, 0.05, 1.45), 2, { at: [1.65, 0.05, 1.6], an: 2, off: [0, 0, 1.4], t: 0.14 }), ...pair(tube(0.02, 0.16, 2.2, 1.65, 0.05, -4.6, 6), 1, { off: [0, 0, 2.0], t: 0.2 })];
    const a = [...[-1.65, 1.65].map((x) => { const g = new THREE.RingGeometry(1.0, 2.2, 48, 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, Math.atan2(p.getY(i), p.getX(i)) / 6.2832 + 0.5, (Math.hypot(p.getX(i), p.getY(i)) - 1.0) / 1.2); return piece(g.translate(x, 0.05, 1.6), 1, { t: 0.16 }); }), ...rib2([1.65, 0.1, 3.2], [2.6, 0.4, 10.5], 1.5, 0.5, [1, 0, 0], { bow: 0.4, t: 0.26 }), ...rib2([3.6, 0.2, 1.4], [4.8, 0.9, 7.2], 1.0, 1.6, [0, 1, 0], { bow: 0.4, t: 0.22 })];
    return [s, a];
  },
  () => { // Lighthouse (Lamplighter): shutters open round the lens, and beams sweep
    const s = [...[0, 1, 2, 3, 4, 5].map((i) => { const q = (i / 6) * 2 * PI; return piece(flat(plate([[1.3, -0.4], [3.1, 0.5], [3.3, 1.5], [1.4, 1.0]], 0.1)).rotateZ(q).translate(0, 0.25, -2.0), 0, { at: [0, 0.25, -2.0], ax: [0, 0, 1], an: 1.3, off: [0, 0, 1.2], t: (i % 3) * 0.05 }); }), ...[0, 1, 2, 3, 4, 5].map((i) => { const q = (i / 6) * 2 * PI + 0.02; return piece(box(1.7, 0.05, 0.05, 2.35, 0, 1.3).rotateZ(q).translate(0, 0.25, -2.0), 2, { at: [0, 0.25, -2.0], an: 1.3, off: [0, 0, 1.2], t: (i % 3) * 0.05 }); }), piece(new THREE.TorusGeometry(3.5, 0.07, 6, 72).translate(0, 0.25, 0.2), 1, { off: [0, 0, -2], t: 0.2 }), piece(new THREE.TorusGeometry(3.5, 0.03, 5, 72).translate(0, 0.25, 0.32), 2, { off: [0, 0, -2], t: 0.2 })];
    const a = [halo(1.4, 3.4, 0.25, { t: 0.18 }), ...rib2([0.5, 0.3, -2.4], [2.4, 0.9, -11], 0.5, 3.4, [0.3, 1, 0], { bow: 0.1, t: 0.24 }), ...rib1([0, 0.5, -2.4], [0, 1.6, -11.5], 0.6, 3.2, [1, 0, 0], { t: 0.24 }), ...rib2([2.0, 1.4, 1.4], [2.8, 2.2, 8.2], 1.4, 1.8, [0.7, -0.7, 0], { bow: 0.4, t: 0.28 })];
    return [s, a];
  },
  () => { // Chorus (Echo): the splinters fly apart into three rings of splinters
    const sh = (w, h, l) => new THREE.OctahedronGeometry(1).scale(w, h, l), s = [];
    for (const [n, R, z, w, m, t] of [[6, 2.7, -1.0, 0.24, 0, 0], [8, 3.7, 0.9, 0.3, 0, 0.1], [6, 2.6, 2.9, 0.22, 1, 0.2]]) for (let i = 0; i < n; i++) { const q = ((i + 0.5) / n) * 2 * PI; s.push(piece(sh(w, w * 0.6, 1.25).rotateX(0.16).translate(0, R, z).rotateZ(q).translate(0, 0.2, 0), m, { at: [0, 0.2, z], ax: [0, 0, 1], an: 1.5, off: [Math.sin(q) * R * 0.7, -Math.cos(q) * R * 0.7, 0], t: t + (i % 3) * 0.03 }), piece(sh(w * 0.3, w * 0.3, 0.8).translate(0, R - 0.5, z).rotateZ(q + 0.2).translate(0, 0.2, 0), 2, { at: [0, 0.2, z], an: -1.5, t: t + 0.05 })); }
    const a = [halo(1.6, 3.6, 0.9, { t: 0.12 }), halo(1.4, 2.5, 2.9, { t: 0.22 }), ...rib2([0.4, 0.2, 2.8], [1.3, 0.6, 10], 1.0, 0.5, [1, 0, 0], { bow: 0.5, t: 0.26 })];
    return [s, a];
  },
  () => { // Daybreak (Dawn): the whole sun is up. Rays stand out round it, and the crescent grows long wings
    const s = [...blade([[0.6, 0.2], [4.6, 0.5], [6.0, 2.4], [4.4, 1.9], [0.7, 1.7]], 0.1, { t: 0, thick: 0.1, y0: 0.05 }), piece(arc(2.55, 0.09, 2 * PI, PI / 2, 2.2).translate(0, 0.35, 0), 0, { at: [0, 0.35, 2.2], an: 1.4, off: [0, 0, -1], t: 0.1 }), piece(arc(2.55, 0.04, 2 * PI, PI / 2, 2.34).translate(0, 0.35, 0), 2, { at: [0, 0.35, 2.2], an: 1.4, off: [0, 0, -1], t: 0.1 }), ...Array.from({ length: 13 }, (_, i) => { const q = -1.75 + (i / 12) * 3.5, h = i % 2 ? 1.3 : 2.1; return piece(new THREE.OctahedronGeometry(1).scale(0.13, h * 0.5, 0.3).translate(0, 2.75 + h * 0.5, 2.2).rotateZ(q).translate(0, 0.35, 0), i % 2 ? 1 : 0, { at: [0, 0.35, 2.2], an: 0, off: [Math.sin(q) * 2.2, -Math.cos(q) * 2.2, -0.4], t: 0.18 + (Math.abs(i - 6) / 6) * 0.2 }); })];
    const a = [halo(1.7, 2.5, 2.2, { t: 0.14 }), halo(2.7, 5.4, 2.5, { t: 0.22 }), ...rib2([2.4, 0.2, 1.4], [6.4, 0.7, 7.6], 2.2, 2.4, [0.3, 0, 1], { bow: 0.5, t: 0.14 }), ...rib2([0.3, 0.2, 3.2], [0.7, 0.4, 11], 0.9, 0.4, [1, 0, 0], { t: 0.28 })];
    for (const g of a) if (g.attributes.aA.getW(0) === 1) g.translate(0, 0.35, 0);
    return [s, a];
  },
  () => { // Crown (Monarch): taller blades, a mantle down each side, and a ring over it all
    const s = [...[-1.15, -0.58, 0, 0.58, 1.15].map((q, i) => piece(flat(fin([[0.4, 1.4], [2.3, 2.0], [4.3 - Math.abs(q) * 1.2, 4.0], [2.2, 3.7], [0.4, 3.0]], 0.13, 0, 0)).rotateZ(-q).translate(0, 0.35, 0), i % 2 ? 1 : 0, { at: [0, 0.35, 1.6], ax: [1, 0, 0], an: -1.1, t: 0.05 + Math.abs(q) * 0.12 })), ...[-1.15, -0.58, 0, 0.58, 1.15].map((q) => piece(new THREE.OctahedronGeometry(0.24).translate(0, 4.5 - Math.abs(q) * 1.2, 4.05).rotateZ(-q).translate(0, 0.35, 0), 2, { at: [0, 0.35, 1.6], ax: [1, 0, 0], an: -1.1, t: 0.05 + Math.abs(q) * 0.12 })), ...blade([[1.2, -1.2], [3.9, 0.6], [4.7, 2.9], [1.3, 1.9]], -0.16, { t: 0.1, thick: 0.16, x0: 1.2 }), ...blade([[0.4, -4.3], [1.9, -2.6], [2.3, -0.9], [0.9, -1.4]], 0.05, { t: 0.2, thick: 0.18 }), piece(new THREE.TorusGeometry(1.9, 0.07, 8, 60).rotateX(PI / 2 - 0.3).translate(0, 2.5, 2.4), 2, { off: [0, -2, 0], t: 0.3 })];
    const a = [...rib2([1.6, 0.2, 1.8], [5.2, 0.2, 7.8], 2.4, 3.0, [0.2, 0, 1], { bow: 0.5, t: 0.16 }), ...rib2([0.8, 2.6, 3.4], [1.8, 5.4, 8.6], 1.3, 1.9, [1, 0, 0.2], { bow: 0.5, t: 0.24 }), ...rib1([0, 3.4, 3.8], [0, 6.0, 8.8], 1.3, 2.0, [1, 0, 0.2], { bow: 0.5, t: 0.2 }), ...rib2([0.62, 0.1, 3.2], [1.2, 0.3, 10], 0.9, 0.4, [1, 0, 0], { t: 0.3 })];
    return [s, a];
  },
];
const cache = [];
const shape = (k) => (cache[k] ||= SHAPES[k]().map((l) => { const g = mergeGeometries(l); g.boundingSphere = new THREE.Sphere(new V(0, 0, 1), 15); return g; }));

export const formSolid = (k) => shape(k)[0];

// how a piece moves: shared by both shaders. Each overshoots a little, then seats
const MOVE = `attribute vec4 aA,aB,aC;uniform float uK,uT;
float fK(){float k=clamp((uK-aC.w)/.5,0.,1.);k=k*k*(3.-2.*k);return k+sin(k*3.14159)*.1;}
vec3 fTurn(vec3 v,float a){vec3 x=aB.xyz;float c=cos(a),s=sin(a);return v*c+cross(x,v)*s+x*dot(x,v)*(1.-c);}
vec3 fMove(vec3 p,float k){return aA.xyz+fTurn(p-aA.xyz,aB.w*(1.-k))*clamp(k*1.6,.001,1.)+aC.xyz*(1.-k);}
`;
function solidMat(u) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 1, envMapIntensity: 1.5 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${MOVE}varying float vM,vF;varying vec3 vO;`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat fk = fK(); objectNormal = fTurn(objectNormal, aB.w * (1. - fk));').replace('#include <begin_vertex>', 'vec3 transformed = fMove(position, fk); vM = aA.w; vF = fk; vO = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uPaint,uC1,uC2;uniform float uT,uK,uHot;varying float vM,vF;varying vec3 vO;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat isP = step(vM, .5), isG = step(1.5, vM); diffuseColor.rgb = isP > .5 ? uPaint * (.86 + .14 * step(.06, abs(fract(vO.z * .9 + abs(vO.x) * .25) - .5))) : vec3(.022, .024, .03);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = isP > .5 ? .24 : .36;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = isP > .5 ? .5 : .85;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float sweep = pow(.5 + .5 * sin(vO.z * 1.6 + abs(vO.x) * .8 - uT * 7.), 6.); totalEmissiveRadiance += isG * mix(uC1, uC2, .35 + .65 * sweep) * 3.4 + (1. - isG) * (uC1 * uHot * 2.2 + mix(uC1, uC2, .5) * sweep * .16); }'); };
  m.userData.turn = 0; m.customProgramCacheKey = () => 'shipForm1'; return m;
}
const auraMat = (u) => new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `${MOVE}varying vec2 vUv;varying float vM,vF,vD;${NOISE}void main(){float k=fK();vUv=uv;vM=aA.w;vF=clamp(k,0.,1.);vec3 q=fMove(position,k);if(aA.w<.5){float w=uv.y*uv.y;q.y+=sin(uT*9.+uv.y*5.+aA.x*2.)*.34*w;q.x+=(ns(vec3(uv.y*3.-uT*5.,aA.x,uv.x))-.5)*.9*w;}vec4 p=modelViewMatrix*vec4(q,1.);vD=-p.z;gl_Position=projectionMatrix*p;}`,
  fragmentShader: `uniform vec3 uC1,uC2;uniform float uT,uHot,uGlow;varying vec2 vUv;varying float vM,vF,vD;${NOISE}
    void main(){float u=vUv.x,v=vUv.y,a;vec3 c;
      if(vM<.5){float e=1.-abs(u*2.-1.);float n=ns(vec3(u*5.,v*5.-uT*7.,3.))*.6+ns(vec3(u*13.,v*9.-uT*13.,8.))*.4;float strand=pow(.5+.5*sin(u*26.+n*7.),3.);a=pow(e,.8)*smoothstep(0.,.12,v)*pow(1.-v,1.25)*smoothstep(.18+.5*v,.75,n+.35*(1.-v));a*=.5+.9*strand;c=mix(uC2,uC1,smoothstep(0.,.55,v+.25*(1.-e)));}
      else if(vM<1.5){float n=ns(vec3(cos(u*6.2832)*3.5,sin(u*6.2832)*3.5,v*2.6-uT*2.6))*.65+ns(vec3(cos(u*6.2832)*9.,sin(u*6.2832)*9.,v*5.-uT*5.))*.35;a=smoothstep(0.,.1,v)*pow(1.-v,1.7)*smoothstep(.25,.8,n+.4*(1.-v));c=mix(uC2,uC1,smoothstep(.0,.5,v));}
      else{float n=ns(vec3(u*16.,v*6.+uT*12.,2.));a=.55*pow(1.-v,1.4)*smoothstep(.35,.85,n+.25)*smoothstep(0.,.08,v)+.5*exp(-v*14.);c=mix(uC2,uC1,smoothstep(0.,.6,v));}
      gl_FragColor=vec4(c*a*vF*(1.25+uHot*2.)*uGlow*smoothstep(2.,8.,vD),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
// Mayfly's copies: its own hull as light, flying beside it
const copyMat = (u) => new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec3 vN,vE,vO;void main(){vO=position;mat4 mv=modelViewMatrix*instanceMatrix;vec4 q=mv*vec4(position,1.);vN=normalize(mat3(mv)*normal);vE=normalize(-q.xyz);gl_Position=projectionMatrix*q;}',
  fragmentShader: 'uniform vec3 uC1,uC2;uniform float uT,uK;varying vec3 vN,vE,vO;void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vE))),1.5),s=.6+.4*sin(vO.z*7.-uT*16.);gl_FragColor=vec4(mix(uC1*.22,uC2,f)*s*uK*.85,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });

// The form of one ship, added to its body. update(dt, on): on while it lasts. k: how far it has opened (0 to 1).
export function createForm(kind, color, body, hullGeo) {
  const F = FORMS[kind], [solidG, auraG] = shape(kind), u = { uK: { value: 0 }, uT: { value: 0 }, uHot: { value: 0 }, uGlow: { value: [1.9, 1.3, 1.1, 1, 1.3, 1, 1, 1.3, 1.3, 1.1, 1.1, 1.2, 1.1, 1.3, 1.3][kind] }, uPaint: { value: new THREE.Color(color) }, uC1: { value: new THREE.Color(F.c) }, uC2: { value: new THREE.Color(F.c2) } };
  const solid = new THREE.Mesh(solidG, solidMat(u)), aura = new THREE.Mesh(auraG, auraMat(u)), all = [solid, aura]; aura.renderOrder = 6; let copies = null; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new V(), S = new V();
  if (F.ghost) { copies = new THREE.InstancedMesh(hullGeo, copyMat(u), 4); copies.frustumCulled = false; copies.renderOrder = 5; all.push(copies); } for (const m of all) { m.visible = false; body.add(m); }
  const f = { k: 0, c: new THREE.Color(F.c), c2: new THREE.Color(F.c2),
    update(dt, on, cast) {
      const was = f.k; f.k = on ? Math.min(1, f.k + dt / 0.75) : Math.max(0, f.k - dt / 0.4); if (on && was === 0) u.uHot.value = 1.6; u.uHot.value *= Math.exp(-dt * 2.6); u.uK.value = f.k; u.uT.value = (u.uT.value + dt) % 600; const v = f.k > 0; if (solid.visible !== v) for (const m of all) m.visible = v; solid.castShadow = !!cast;
      if (copies && v) for (let i = 0; i < 4; i++) { const t = u.uT.value * 1.7 + i * 1.571, s = i % 2 ? 1 : -1, r = f.k * (i < 2 ? 6.2 : 10.5); E.set(0, 0, Math.sin(t * 1.3) * 0.2 - s * 0.12); Q.setFromEuler(E); M.compose(P.set(s * r + Math.sin(t) * 0.8, 0.5 + Math.sin(t * 1.4) * 0.5, (i < 2 ? 2.2 : 5) + Math.cos(t * 0.9) * 1.4), Q, S.setScalar(0.62 * f.k + 0.01)); copies.setMatrixAt(i, M); copies.instanceMatrix.needsUpdate = true; }
    },
    dispose() { for (const m of all) { m.material.dispose(); if (m === copies) m.dispose(); } } };
  return f;
}
