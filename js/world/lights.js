// Two small pictures that give the road and the ground more to show for almost nothing.
// lightStrip: the light that signs, lamps, stands and arches throw on the road, worked out once when a world is built and
// laid along the lap as a strip (along: distance, across: left rail to right rail). The road looks it up once per pixel.
// grain: a tile of fine surface detail (rg: which way it leans, b: light and dark, a: height) for ground seen close up.
import * as THREE from 'three';
import { mod } from '../util.js';

const W = 2048, H = 16;
export function lightStrip(w) {
  const lp = w.loop, L = lp.L, A = new Float32Array(W * H * 3), c = new THREE.Color(), o = {};
  for (const q of w.glows || []) { // { s, side: -1, 0 (overhead) or 1, off: metres outside the rail, c, k: strength, r: reach along, d: reach across }
    c.set(q.c); const n = Math.ceil((q.r * 2.2 * W) / L), i0 = Math.round((mod(q.s, L) * W) / L), wd = lp.sample(q.s, o).w;
    for (let i = -n; i <= n; i++) { const ds = (i * L) / W, a = Math.exp(-(ds * ds) / (q.r * q.r)) * q.k; if (a < 0.004) continue; const col = mod(i0 + i, W);
      for (let j = 0; j < H; j++) { const x = (((j + 0.5) / H) * 2 - 1) * wd, dx = q.side ? wd * q.side + q.off * q.side - x : 0, b = a * (q.side ? Math.exp(-(dx * dx) / (q.d * q.d)) : 1), k = (j * W + col) * 3; A[k] += c.r * b; A[k + 1] += c.g * b; A[k + 2] += c.b * b; } }
  }
  const D = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) D[i * 4 + k] = Math.min(255, Math.sqrt(A[i * 3 + k] / 2) * 255); D[i * 4 + 3] = 255; } // (kept as a square root, so that faint light does not fall into steps)
  const t = new THREE.DataTexture(D, W, H); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
let tile = null;
export function grain() {
  if (tile) return tile; const N = 256, h = new Float32Array(N * N); let a = 0.5, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [8, 16, 32, 64, 128]) { const g = Float32Array.from({ length: n * n }, rnd), s = N / n; for (let y = 0; y < N; y++) { const v = y / s, y0 = v | 0, fy = v - y0, b = fy * fy * (3 - 2 * fy), r0 = y0 * n, r1 = ((y0 + 1) % n) * n; for (let x = 0; x < N; x++) { const u = x / s, x0 = u | 0, fx = u - x0, e = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % n, p = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * e, q = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * e; h[y * N + x] += (p + (q - p) * b) * a; } } a *= 0.62; }
  let lo = 9, hi = -9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < h.length; i++) { const v = (h[i] - lo) / (hi - lo); h[i] = v + 0.35 * Math.max(0, v - 0.62); } // a few proud stones
  const D = new Uint8Array(N * N * 4), at = (x, y) => h[(((y % N) + N) % N) * N + (((x % N) + N) % N)]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, dx = (at(x + 1, y) - at(x - 1, y)) * 5, dy = (at(x, y + 1) - at(x, y - 1)) * 5; D[i] = 127.5 - Math.max(-1, Math.min(1, dx)) * 127; D[i + 1] = 127.5 - Math.max(-1, Math.min(1, dy)) * 127; D[i + 2] = Math.min(255, 128 + (at(x, y) - 0.5) * 230 - (at(x + 2, y + 2) - at(x, y)) * 260); D[i + 3] = Math.min(255, at(x, y) * 220); }
  tile = new THREE.DataTexture(D, N, N); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.magFilter = THREE.LinearFilter; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = 4; tile.needsUpdate = true; return tile;
}
