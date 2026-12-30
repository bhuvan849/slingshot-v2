// The small set of shapes every hull is put together from (ships.js, formhull.js). All return geometry in ship space:
// the nose points down -z, x is right, y is up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const PI = Math.PI;

// a box with chamfered edges (they catch the light and make the hull read as solid); small boxes stay plain
export function box(w, h, d, x = 0, y = 0, z = 0) {
  const b = Math.min(w, h, d) * 0.22; if (b < 0.02) return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const s = new THREE.Shape(), hw = w / 2 - b, hd = d / 2 - b; s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(-hw, hd); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 }).rotateX(PI / 2).translate(x, y + h / 2 - b, z);
}
// a tube along z: radius rf at the front (-z end), rb at the back
export const tube = (rf, rb, len, x = 0, y = 0, z = 0, seg = 14, sy = 1) => new THREE.CylinderGeometry(rb, rf, len, seg).rotateX(PI / 2).scale(1, sy, 1).translate(x, y, z);
export const ball = (rx, ry, rz, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(1, 18, 12).scale(rx, ry, rz).translate(x, y, z);
// a flat bevelled plate from a top-view outline [[x, z], ...], t thick, centred on height y
export function plate(pts, t = 0.14, y = 0, bevel = 0.04) {
  const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z))); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: t - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).rotateX(PI / 2).translate(0, y + t / 2 - bevel, 0);
}
// an upright fin from a side-view outline [[height, z], ...], t thick, standing at x and leaning out by `cant`
export const fin = (pts, t = 0.08, x = 0, cant = 0) => plate(pts, t, -t / 2).rotateZ(PI / 2 - cant).translate(x, 0, 0);
export const mirrorX = (g) => { const m = g.clone().scale(-1, 1, 1); const i = m.index; if (i) { const a = i.array; for (let k = 0; k < a.length; k += 3) { const t = a[k]; a[k] = a[k + 2]; a[k + 2] = t; } } else { const p = m.attributes; for (const n of Object.keys(p)) { const A = p[n], s = A.itemSize, a = A.array; for (let k = 0; k < a.length; k += 3 * s) for (let c = 0; c < s; c++) { const t = a[k + c]; a[k + c] = a[k + 2 * s + c]; a[k + 2 * s + c] = t; } } } m.computeVertexNormals(); return m; };
export const both = (g) => [g, mirrorX(g)];
export const join = (list) => { const g = mergeGeometries(list.map((q) => { const n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; })); return g; };
