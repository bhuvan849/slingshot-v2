// Drawing less. A lap is kilometres long and most of it is out of sight or too far away to show its detail, so:
//   Pieces      a long or wide mesh (the deck, the land) cut into pieces that share one draw command. For every view
//               (the picture, each mirror, the shadows) only the pieces in sight are drawn, each just as finely as
//               its distance needs.
//   simplify    a coarse copy of any shape, made by welding vertices that fall in the same cell of a grid
//   gather      things that never move and share a material, drawn together with one command
import * as THREE from 'three';

const _pl = new Float32Array(24), V = THREE.Vector3, _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _e = new V();
const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// pieces: [{ geos: [finest, coarser, ...], err: [0, how far (m) the coarser ones stray from the real shape] }]
export class Pieces extends THREE.BatchedMesh {
  constructor(pieces, mat, tol = 0.003) {
    for (const p of pieces) while (p.geos.length > 1 && p.err[p.geos.length - 1] > tol * 3 * 16000) { p.geos.pop().dispose(); p.err.length = p.geos.length; } // (so rough that no distance would ever allow it)
    let nv = 0, ni = 0; for (const p of pieces) for (const g of p.geos) { nv += g.attributes.position.count; ni += g.index.count; }
    super(Math.max(1, pieces.length), nv, ni, mat); this.tol = tol; this.sortObjects = false; this.frustumCulled = false; this.eye = new V(); this.list = [];
    // Kept level by level, and within a level so that neighbours lie next to each other: pieces side by side that are
    // drawn equally finely are then one unbroken stretch and go out as one draw (see below).
    if (pieces.length > 24) { const at = pieces.map((p) => { const g = p.geos[0]; if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.center; }), x0 = Math.min(...at.map((c) => c.x)), z0 = Math.min(...at.map((c) => c.z)), k = 1023 / Math.max(1, Math.max(...at.map((c) => c.x)) - x0, Math.max(...at.map((c) => c.z)) - z0);
      const spread = (v) => { let r = 0; for (let i = 0; i < 10; i++) r += ((v >> i) & 1) * 4 ** i; return r; }, key = new Map(pieces.map((p, i) => [p, spread(((at[i].x - x0) * k) | 0) + 2 * spread(((at[i].z - z0) * k) | 0)])); pieces = [...pieces].sort((a, c) => key.get(a) - key.get(c)); }
    const idOf = new Map(), deep = Math.max(0, ...pieces.map((p) => p.geos.length)); for (let l = 0; l < deep; l++) for (const p of pieces) if (p.geos[l]) idOf.set(p.geos[l], this.addGeometry(p.geos[l]));
    for (const p of pieces) { const ids = p.geos.map((g) => idOf.get(g)); if (!this.list.length) this.addInstance(ids[0]); const g = p.geos[0]; if (!g.boundingSphere) g.computeBoundingSphere(); this.list.push({ c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius + (p.err[p.err.length - 1] || 0), ids, err: p.err }); for (const q of p.geos) q.dispose(); }
    this._indirectTexture.needsUpdate = true; const N = this.list.length; this.at = new Float32Array(N * 4); this.list.forEach((p, i) => this.at.set([p.c.x, p.c.y, p.c.z, p.r], i * 4));
    // neighbours come in blocks of 8: if a block as a whole is out of sight, none of it is looked at
    this.blocks = new Float32Array(Math.ceil(N / 8) * 4); for (let b = 0; b * 8 < N; b++) { const l = this.list.slice(b * 8, b * 8 + 8), c = new V(); for (const p of l) c.add(p.c); c.multiplyScalar(1 / l.length); this.blocks.set([c.x, c.y, c.z, Math.max(...l.map((p) => p.c.distanceTo(c) + p.r))], b * 4);
      // and far enough off, all of it is drawn at its coarsest: those stretches are known beforehand
      const run = [], per = this.geometry.index.array.BYTES_PER_ELEMENT; for (const g of l.map((p) => this._geometryInfo[p.ids[p.ids.length - 1]]).filter((g) => g.count).sort((a, c) => a.start - c.start)) { const e = run[run.length - 1]; if (e && e[0] + e[1] * per === g.start * per) e[1] += g.count; else run.push([g.start * per, g.count]); } (this.runs ||= []).push({ run, e: Math.max(...l.map((p) => p.err[p.ids.length - 1] || 0)) }); }
  }
  onBeforeRender(gl, scene, camera, geometry, material, group, shadow) {
    if (!camera?.projectionMatrix) return; const eye = this.eye, per = this.geometry.index.array.BYTES_PER_ELEMENT, info = this._geometryInfo, st = this._multiDrawStarts, ct = this._multiDrawCounts, mirror = !shadow && camera.layers.mask === 1;
    if (!shadow) eye.setFromMatrixPosition(camera.matrixWorld); _e.copy(eye); if (this.moved) _e.applyMatrix4(this.moved);
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld)); const tol = this.tol * (mirror || shadow ? 3 : 1); let n = 0;
    const at = this.at, list = this.list, ex = _e.x, ey = _e.y, ez = _e.z; for (let j = 0; j < 6; j++) { const q = _f.planes[j]; _pl[j * 4] = q.normal.x; _pl[j * 4 + 1] = q.normal.y; _pl[j * 4 + 2] = q.normal.z; _pl[j * 4 + 3] = q.constant; }
    const bl = this.blocks; outer: for (let i = 0, o = 0; i < list.length; i++, o += 4) {
      if ((i & 7) === 0 && list.length > 64) { const b = i >> 1, x = bl[b], y = bl[b + 1], z = bl[b + 2], r = bl[b + 3]; let inside = true; for (let j = 0; j < 24; j += 4) { const h = _pl[j] * x + _pl[j + 1] * y + _pl[j + 2] * z + _pl[j + 3]; if (h < -r) { i += 7; o += 28; continue outer; } if (h < r) inside = false; }
        if (inside) { const R = this.runs[i >> 3], d = Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r; if (d > 0 && R.e <= tol * d) { for (const [s, c] of R.run) if (n && st[n - 1] + ct[n - 1] * per === s) ct[n - 1] += c; else { st[n] = s; ct[n++] = c; } i += 7; o += 28; continue; } } }
      const x = at[o], y = at[o + 1], z = at[o + 2], r = at[o + 3]; for (let j = 0; j < 24; j += 4) if (_pl[j] * x + _pl[j + 1] * y + _pl[j + 2] * z + _pl[j + 3] < -r) continue outer;
      const p = list[i], d = Math.max(0, Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r); let k = p.ids.length - 1; while (k > 0 && p.err[k] > tol * d) k--;
      const g = info[p.ids[k]]; if (!g.count) continue; if (n && st[n - 1] + ct[n - 1] * per === g.start * per) ct[n - 1] += g.count; else { st[n] = g.start * per; ct[n++] = g.count; }
    }
    // Land hides land: a near hill, then the valley and the range behind it. Drawn nearest first, what is hidden is thrown
    // away before its light is worked out, which is a quarter of the picture on a hilly world.
    if (this.front && !shadow && n > 1 && gl.extensions.has('WEBGL_multi_draw')) n = this.nearest(n, per);
    this._multiDrawCount = n; // (every piece uses matrix 0, which is what the index texture holds)
  }
  // put the n stretches to be drawn in order of distance from _e, piece by piece
  nearest(n, per) {
    const st = this._multiDrawStarts, ct = this._multiDrawCounts, W = (this.where ||= this.byStart(per)), S = W.s, N = S.length, F = (this.far0 ||= new Float32Array(this.list.length * 8)), I = (this.ord ||= new Uint16Array(this.list.length * 8)); let k = 0;
    for (let i = 0; i < n; i++) { const end = st[i] + ct[i] * per; let lo = 0, hi = N - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= st[i]) lo = m; else hi = m - 1; } for (; lo < N && S[lo] < end; lo++) { const c = W.p[lo] * 4, at = this.at, d = Math.sqrt((at[c] - _e.x) ** 2 + (at[c + 1] - _e.y) ** 2 + (at[c + 2] - _e.z) ** 2) - at[c + 3]; let j = k++; while (j > 0 && F[j - 1] > d) { F[j] = F[j - 1]; I[j] = I[j - 1]; j--; } F[j] = d; I[j] = lo; } }
    n = 0; for (let i = 0; i < k; i++) { const s = S[I[i]], c = W.c[I[i]]; if (n && st[n - 1] + ct[n - 1] * per === s) ct[n - 1] += c; else { st[n] = s; ct[n++] = c; } } return n;
  }
  byStart(per) { const l = []; this.list.forEach((p, i) => p.ids.forEach((id) => { const g = this._geometryInfo[id]; if (g.count) l.push([g.start * per, g.count, i]); })); l.sort((a, b) => a[0] - b[0]); return { s: l.map((x) => x[0]), c: l.map((x) => x[1]), p: l.map((x) => x[2]) }; }
  onBeforeShadow(gl, object, camera, shadowCamera, geometry, depthMaterial) { this.onBeforeRender(gl, null, shadowCamera, geometry, depthMaterial, null, true); }
}
const sub = (g, verts, idx) => { // a new geometry from some of the vertices of another
  const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const n = a.itemSize, src = a.array, d = new Float32Array(verts.length * n); let j = 0; for (let i = 0; i < verts.length; i++) { let q = verts[i] * n; for (let c = 0; c < n; c++) d[j++] = src[q++]; } o.setAttribute(k, new THREE.BufferAttribute(d, n)); }
  o.setIndex(idx); return o;
};
function picker() { const map = new Map(), verts = [], idx = []; return { verts, idx, add(i) { let k = map.get(i); if (k === undefined) { map.set(i, (k = verts.length)); verts.push(i); } idx.push(k); } }; }

// A ribbon round the whole lap (rows of `cols` vertices, one row a sample; on[i]: is there surface between rows i and
// i + 1) cut into lengths, each with a version that keeps every fourth row and a third of the columns.
export function cutRibbon(g, rows, cols, on, ds, mat) {
  const len = Math.max(8, Math.round(200 / ds / 4) * 4), P = g.attributes.position.array, out = [], cs = cols > 5 ? [0, Math.round((cols - 1) / 3), Math.round(((cols - 1) * 2) / 3), cols - 1] : [0, cols - 1], at = (r, c) => (r * cols + c) * 3;
  for (let i0 = 0; i0 < rows - 1; i0 += len) {
    const i1 = Math.min(rows - 1, i0 + len), hi = picker(), lo = picker(); let err = 0;
    const quad = (t, r0, r1, c0, c1) => { const q = r0 * cols, w = r1 * cols; t.add(q + c0); t.add(q + c1); t.add(w + c0); t.add(q + c1); t.add(w + c1); t.add(w + c0); };
    for (let i = i0; i < i1; i++) if (on[i]) for (let c = 0; c < cols - 1; c++) quad(hi, i, i + 1, c, c + 1);
    for (let i = i0; i < i1; i += 4) { const e = Math.min(i1, i + 4); let all = true; for (let k = i; k < e; k++) all = all && on[k];
      if (!all) { for (let k = i; k < e; k++) if (on[k]) for (let c = 0; c + 1 < cs.length; c++) quad(lo, k, k + 1, cs[c], cs[c + 1]); continue; }
      for (let c = 0; c + 1 < cs.length; c++) { quad(lo, i, e, cs[c], cs[c + 1]);
        for (let r = i; r <= e; r += 2) for (let k = cs[c]; k <= cs[c + 1]; k++) { const u = (r - i) / (e - i), v = (k - cs[c]) / (cs[c + 1] - cs[c]); let d = 0; for (let a = 0; a < 3; a++) d += (P[at(r, k) + a] - ((P[at(i, cs[c]) + a] * (1 - v) + P[at(i, cs[c + 1]) + a] * v) * (1 - u) + (P[at(e, cs[c]) + a] * (1 - v) + P[at(e, cs[c + 1]) + a] * v) * u)) ** 2; if (d > err) err = d; } } }
    if (hi.idx.length) out.push({ geos: [sub(g, hi.verts, hi.idx), sub(g, lo.verts, lo.idx)], err: [0, Math.sqrt(err)] });
  }
  return new Pieces(out, mat, 0.0016); // (the deck's edge is a straight line the eye follows, so it is held to a finer measure)
}

// A square grid of land (seg x seg cells) cut into tiles, each at several finenesses, with a skirt hanging from the
// edge of every tile so that no gap shows where a fine one meets a coarse one.
export function cutGrid(g, seg, mat) {
  const T = [24, 25, 20, 32, 16, 18, 28, 21, 30].find((n) => seg % n === 0) || 0; if (!T || seg / T < 3) return null; const N = seg + 1, P = g.attributes.position.array, H = (x, z) => P[(z * N + x) * 3 + 1], out = [], steps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 15, 16].filter((s) => T % s === 0 && T / s >= 2).reduce((l, s) => (s >= (l[l.length - 1] || 0) * 1.9 ? [...l, s] : l), []);
  for (let tz = 0; tz < seg; tz += T) for (let tx = 0; tx < seg; tx += T) {
    const geos = [], err = [];
    for (const st of steps) {
      let e = 0; if (st > 1) for (let z = 0; z <= T; z++) for (let x = 0; x <= T; x++) { const a = Math.min(T - st, x - (x % st)), b = Math.min(T - st, z - (z % st)), u = (x - a) / st, v = (z - b) / st, h00 = H(tx + a, tz + b), h10 = H(tx + a + st, tz + b), h01 = H(tx + a, tz + b + st), h11 = H(tx + a + st, tz + b + st), h = u + v < 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v); e = Math.max(e, Math.abs(h - H(tx + x, tz + z))); }
      const seen = new Int32Array((T + 1) * (T + 1)).fill(-1), verts = [], idx0 = [], t = { verts, idx: idx0 }, id = (x, z) => (tz + z) * N + tx + x, put = (x, z) => { const k = z * (T + 1) + x; if (seen[k] < 0) { seen[k] = verts.length; verts.push(id(x, z)); } idx0.push(seen[k]); }; for (let z = 0; z < T; z += st) for (let x = 0; x < T; x += st) { put(x, z); put(x, z + st); put(x + st, z); put(x, z + st); put(x + st, z + st); put(x + st, z); }
      const s = sub(g, t.verts, t.idx), n0 = t.verts.length, idx = t.idx, edge = []; // the skirt: the border again, a little lower
      const p0 = s.attributes.position.array, find = new Map(t.verts.map((v, i) => [v, i])), drop = 2 + Math.max(e, 6); let nv = n0; const walk = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const a = find.get(pts[i]), b = find.get(pts[i + 1]); edge.push(a, b); idx.push(a, nv, b, b, nv, nv + 1); nv += 2; } };
      const line = (f) => Array.from({ length: T / st + 1 }, (_, i) => f(i * st)); walk(line((i) => id(i, 0)).reverse()); walk(line((i) => id(0, i))); walk(line((i) => id(i, T))); walk(line((i) => id(T, i)).reverse());
      const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(s.attributes)) { const m = a.itemSize, d = new Float32Array(nv * m); d.set(a.array); edge.forEach((v, i) => { for (let c = 0; c < m; c++) d[(n0 + i) * m + c] = a.array[v * m + c]; if (k === 'position') d[(n0 + i) * m + 1] = p0[v * 3 + 1] - drop; }); o.setAttribute(k, new THREE.BufferAttribute(d, m)); }
      o.setIndex(idx); geos.push(o); err.push(st === 1 ? 0 : e + 0.02);
    }
    out.push({ geos, err });
  }
  const land = new Pieces(out, mat); land.front = true; return land;
}

// The same shape with far fewer triangles. Vertices in one cell of a grid (`cell` metres) become one; where a hard
// edge runs through a cell the two sides keep their own shading. Returns null if nothing much is saved.
export function simplify(g, cell) {
  const P = g.attributes.position, p = P.array, nor = g.attributes.normal, idx = g.index?.array, n = idx ? idx.length : P.count, at = new Float64Array(P.count), cells = new Map(), O = 1024;
  for (let i = 0; i < P.count; i++) { const k = (Math.floor(p[i * 3] / cell + 0.5) + O) * 4194304 + (Math.floor(p[i * 3 + 1] / cell + 0.5) + O) * 2048 + Math.floor(p[i * 3 + 2] / cell + 0.5) + O; at[i] = k; let c = cells.get(k); if (!c) cells.set(k, (c = { n: 0, x: 0, y: 0, z: 0 })); c.n++; c.x += p[i * 3]; c.y += p[i * 3 + 1]; c.z += p[i * 3 + 2]; }
  const map = new Map(), verts = [], pos = [], out = [], N = nor?.array, side = (i) => { if (!N) return 0; const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a > b && a > c ? (x > 0 ? 0 : 1) : b > c ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5; };
  const V1 = (i) => { const k = at[i] * 8 + side(i); let j = map.get(k); if (j === undefined) { map.set(k, (j = verts.length)); verts.push(i); const c = cells.get(at[i]); pos.push(c.x / c.n, c.y / c.n, c.z / c.n); } return j; };
  for (let t = 0; t < n; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; if (at[a] === at[b] || at[b] === at[c] || at[a] === at[c]) continue; out.push(V1(a), V1(b), V1(c)); }
  if (!out.length || out.length > n * 0.7) return null; const o = sub(g, verts, out); o.attributes.position.array.set(pos); o.err = cell * 0.6; return o;
}
// A coarse copy for scenery drawn many times: about a quarter of the triangles, and close to the same outline.
const coarse = new WeakMap();
export function lodOf(g) {
  if (coarse.has(g)) return coarse.get(g); let best = null; const n = triCount(g);
  if (n >= 60 && Object.values(g.attributes).every((a) => a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute)) {
    g.computeBoundingBox(); const a = g.boundingBox.getSize(new V()), size = Math.max(a.x, a.y, a.z);
    for (const k of [14, 11, 8, 6, 5, 4, 3.2]) { const s = simplify(g, size / k); if (!s) continue; const m = triCount(s); s.computeBoundingBox(); const b = s.boundingBox.getSize(new V()); if (b.x < a.x * 0.55 || b.y < a.y * 0.6 || b.z < a.z * 0.55 || m < 8) break;
      { const p = s.attributes.position.array, q = [[a.x / (b.x || 1), g.boundingBox.min.x, s.boundingBox.min.x], [a.y / (b.y || 1), g.boundingBox.min.y, s.boundingBox.min.y], [a.z / (b.z || 1), g.boundingBox.min.z, s.boundingBox.min.z]]; for (let i = 0; i < p.length; i++) { const [f, to, from] = q[i % 3]; p[i] = to + (p[i] - from) * f; } } // welding pulls the outline in: put it back
      best = s; if (m < n * 0.3) break; }
    if (best) best.computeBoundingSphere();
  }
  coarse.set(g, best); return best;
}

// A big still mesh (a crater wall, a city block) cut into pieces by place, with a coarse version of each.
export function cutMesh(m, cell = 260) {
  const g = m.geometry, n = triCount(g); g.computeBoundingBox(); const sz = g.boundingBox.getSize(new V()), far = Math.max(sz.x, sz.z); if (far < cell * 1.6) return null;
  cell = Math.max(cell, far / 14); /* (the far apron of a world is 26 km wide: cut into 260 m squares it was thousands of pieces of one triangle) */ const lo = simplify(g, Math.max(3, Math.sqrt((sz.x * sz.z) / n) * 3.2)), parts = new Map(), put = (h, slot) => { const p = h.attributes.position.array, ix = h.index?.array, c = ix ? ix.length : p.length / 3; for (let t = 0; t < c; t += 3) { const q = [0, 1, 2].map((k) => (ix ? ix[t + k] : t + k)), x = (p[q[0] * 3] + p[q[1] * 3] + p[q[2] * 3]) / 3, z = (p[q[0] * 3 + 2] + p[q[1] * 3 + 2] + p[q[2] * 3 + 2]) / 3, k = Math.floor(x / cell) * 4096 + Math.floor(z / cell); let s = parts.get(k); if (!s) parts.set(k, (s = [picker(), picker()])); for (const v of q) s[slot].add(v); } };
  put(g, 0); if (lo) put(lo, 1); const list = []; for (const [a, b] of parts.values()) if (a.idx.length) { const geos = [sub(g, a.verts, a.idx)], err = [0]; if (b.idx.length) { geos.push(sub(lo, b.verts, b.idx)); err.push(lo.err); } list.push({ geos, err }); }
  const o = new Pieces(list, m.material); m.updateWorldMatrix(true, false); o.matrixAutoUpdate = false; o.matrix.copy(m.matrixWorld); o.matrixWorld.copy(m.matrixWorld); o.moved = m.matrixWorld.clone().invert(); return o;
}

// Things that never move, in one draw command. three.js would write the list of those in sight into a small texture and
// send it to the graphics card again for every picture, mirror and shadow. Here each keeps its own number for good, and
// one that is out of sight is simply drawn with no triangles.
class Batch extends THREE.BatchedMesh {
  constructor(...a) { super(...a); this.sortObjects = false; }
  settle() {
    const per = this.geometry.index.array.BYTES_PER_ELEMENT, m = new THREE.Matrix4(), s = new THREE.Sphere(), n = this._instanceInfo.length, I = this._indirectTexture.image.data; this.at = new Float32Array(n * 4); this.full = new Int32Array(n);
    for (let i = 0; i < n; i++) { const id = this._instanceInfo[i].geometryIndex, g = this._geometryInfo[id]; this.getMatrixAt(i, m); this.getBoundingSphereAt(id, s).applyMatrix4(m); this.at.set([s.center.x, s.center.y, s.center.z, s.radius], i * 4); I[i] = i; this._multiDrawStarts[i] = g.start * per; this.full[i] = g.count; }
    this._indirectTexture.needsUpdate = true; this._visibilityChanged = false;
  }
  onBeforeRender(gl, scene, camera) {
    if (!camera?.projectionMatrix) return; _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld)); const at = this.at, ct = this._multiDrawCounts, full = this.full; let last = 0;
    for (let i = 0, o = 0; i < full.length; i++, o += 4) { let on = true; for (let j = 0; j < 6; j++) { const q = _f.planes[j], v = q.normal; if (v.x * at[o] + v.y * at[o + 1] + v.z * at[o + 2] + q.constant < -at[o + 3]) { on = false; break; } } ct[i] = on ? full[i] : 0; if (on) last = i + 1; }
    this._multiDrawCount = last;
  }
  onBeforeShadow(gl, object, camera, shadowCamera) { this.onBeforeRender(gl, null, shadowCamera); }
}
// Can this material be drawn by a batch? Ours can (kit.js marks them); three's own can if nobody has spliced into them.
const batchable = (m) => m && !Array.isArray(m) && !m.transparent && m.visible && (m.userData.batch || ((m.isMeshBasicMaterial || m.isMeshStandardMaterial) && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile));
// Put together everything in a finished world that never moves. What moves is found by running the world's own clock
// through a few minutes and watching: whatever has shifted, turned, grown or blinked by the end is left alone.
// three.js 0.170 asks a batch for `colorTexture`, which it does not have, and takes the missing answer for a change: every
// batch then had its whole shader set-up worked out again each time it was drawn.
if (!('colorTexture' in THREE.BatchedMesh.prototype)) THREE.BatchedMesh.prototype.colorTexture = null;
// The shadow pass draws everything with one material, which would be set up again at every change between single things,
// batches and instances. One for each kind, then.
const DEPTH = [0, 1, 2].map(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
export function depths(w) { w.scene.traverse((o) => { if (o.castShadow && !o.customDepthMaterial && o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.material.alphaTest && !o.material.alphaMap) { o.customDepthMaterial = DEPTH[o.isBatchedMesh ? 0 : o.isInstancedMesh ? 1 : 2]; } }); }
// ...and have their shaders compiled ahead: one of each kind of thing that casts a shadow, wearing the shadow's material
export function warmDepths(gl, cam, scene) {
  const done = new Set(), mats = []; scene.traverse((o) => { const d = o.customDepthMaterial, m = o.material; if (!o.castShadow || !DEPTH.includes(d)) return; const side = m.shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side], k = DEPTH.indexOf(d) + '|' + side + '|' + !!o.instanceColor + '|' + !!o._colorsTexture; if (done.has(k)) return; done.add(k);
    d.side = side; d.needsUpdate = true; o.material = d; try { gl.compile(o, cam, scene); } finally { o.material = m; } mats.push(d); }); return mats;
}

export function gather(w, cam) {
  const list = [], hands = new Set([...w.deckHide || [], ...w.mirrors.flatMap((m) => m.hide), ...w.cull.map((c) => c.m), ...(w.trim || []).map((t) => t.m), w.land, w.deck]), watch = new Map();
  const visit = (o, moving) => { if (o === w.far || o.userData.keep || o.userData.moves) return; for (const c of o.children) { if (c.isLight || c === w.far) continue; if (c.isMesh && !c.isInstancedMesh && !c.isBatchedMesh && !c.isSkinnedMesh && !c.children.length && c.visible && !hands.has(c) && c.geometry?.attributes.position && c.geometry.attributes.normal && batchable(c.material) && c.layers.mask === 1 && c.renderOrder === 0) list.push(c); else if (c.children.length) visit(c); } };
  visit(w.scene); const chain = (o) => { for (let q = o; q && q !== w.scene; q = q.parent) if (!watch.has(q)) watch.set(q, [q.position.x, q.position.y, q.position.z, q.quaternion.x, q.quaternion.y, q.quaternion.z, q.quaternion.w, q.scale.x, q.scale.y, q.scale.z, q.visible]); }; list.forEach(chain);
  // Materials that would draw alike are made one, so that what wears them can go together. (Plain glowing colours, and plain surfaces without any shader code of their own.)
  { const same = new Map(); for (const o of list) { const m = o.material, plain = m.type === 'MeshBasicMaterial' && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && !m.map && !m.alphaMap; if (!plain && !m.userData.twin) continue; const c = (v) => (v ? `${v.r},${v.g},${v.b}` : ''), k = [m.type, plain ? '' : m.customProgramCacheKey(), c(m.color), c(m.emissive), m.emissiveIntensity, m.roughness, m.metalness, m.specularIntensity, m.clearcoat, m.envMapIntensity, m.opacity, m.transparent, m.side, m.blending, m.depthWrite, m.depthTest, m.fog, m.toneMapped, m.vertexColors, m.flatShading].join('|'); if (same.has(k)) { if (same.get(k) !== m) { o.material = same.get(k); } } else same.set(k, m); } }
  const moved = new Set(), look = () => { for (const [q, a] of watch) if (!moved.has(q)) { const p = q.position, r = q.quaternion, s = q.scale; if (p.x !== a[0] || p.y !== a[1] || p.z !== a[2] || r.x !== a[3] || r.y !== a[4] || r.z !== a[5] || r.w !== a[6] || s.x !== a[7] || s.y !== a[8] || s.z !== a[9] || q.visible !== a[10]) moved.add(q); } };
  if (list.length > 1) { const run = (t) => { for (const f of w.tick) f(t, cam); look(); }; for (let i = 0; i < 40; i++) run(0.4 + i * 2.713 + (i % 3) * 0.9); run(0); for (const [q, a] of watch) if (moved.has(q) && a) { q.visible = a[10] || q.visible; } }
  const still = list.filter((o) => { for (let q = o; q && q !== w.scene; q = q.parent) if (moved.has(q) || !q.visible) return false; return true; }), groups = new Map(); w.scene.updateMatrixWorld(true); let saved = 0;
  for (const o of still) {
    if (triCount(o.geometry) > 5000) { const c = cutMesh(o); if (c) { c.castShadow = o.castShadow; c.receiveShadow = o.receiveShadow; c.userData.loc = o.userData.loc; w.scene.add(c); o.removeFromParent(); o.geometry.dispose(); continue; } }
    if (o.matrixWorld.determinant() < 0) continue; const k = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${Object.entries(o.geometry.attributes).map(([n, a]) => n + a.itemSize + (a.normalized ? 'n' : '')).sort()}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o);
  }
  for (const l of groups.values()) {
    if (l.length < 2) continue; const geos = new Map(); let nv = 0, ni = 0; for (const o of l) if (!geos.has(o.geometry)) { const g = o.geometry; if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); geos.set(g, -1); nv += g.attributes.position.count; ni += g.index.count; }
    const b = new Batch(l.length, nv, ni, l[0].material); b.frustumCulled = false; b.castShadow = l[0].castShadow; b.receiveShadow = l[0].receiveShadow; b.userData.loc = l[0].userData.loc; for (const g of geos.keys()) geos.set(g, b.addGeometry(g));
    for (const o of l) { b.setMatrixAt(b.addInstance(geos.get(o.geometry)), o.matrixWorld); o.removeFromParent(); } for (const g of geos.keys()) g.dispose(); b.settle(); w.scene.add(b); saved += l.length - 1;
  }
  w.gathered = saved;
}
