// Your best lap of a world, kept on this device and flown again beside you as a see-through ship.
import { clamp, lerp } from './util.js';
import { ghostHull } from './ships.js';

const HZ = 10, N = 5, KEY = 'slingshot2.ghost.'; // ten samples a second of: metres into the lap, across, height, nose, roll
const SCALE = [10, 100, 100, 5000, 5000]; // each number is kept as a whole number of these parts

export function loadGhost(id) {
  try {
    const q = JSON.parse(localStorage.getItem(KEY + id)); if (!q || !(q.ms > 5000 && q.ms < 400000) || typeof q.a !== 'string') return null;
    const b = Uint8Array.from(atob(q.a), (c) => c.charCodeAt(0)), v = new DataView(b.buffer), n = Math.floor(b.length / (N * 2)); if (n < 20) return null; const a = new Float32Array(n * N);
    for (let i = 0; i < n * N; i++) a[i] = (i % N ? v.getInt16(i * 2, true) : v.getUint16(i * 2, true)) / SCALE[i % N]; return { ms: q.ms, kind: clamp(q.kind | 0, 0, 14), n, a };
  } catch { return null; }
}
function saveGhost(id, g) {
  const v = new DataView(new ArrayBuffer(g.n * N * 2)); for (let i = 0; i < g.n * N; i++) { const q = Math.round(g.a[i] * SCALE[i % N]); if (i % N) v.setInt16(i * 2, clamp(q, -32768, 32767), true); else v.setUint16(i * 2, clamp(q, 0, 65535), true); }
  let s = ''; for (const c of new Uint8Array(v.buffer)) s += String.fromCharCode(c); try { localStorage.setItem(KEY + id, JSON.stringify({ ms: g.ms, kind: g.kind, a: btoa(s) })); } catch { /* storage can be full or blocked */ }
}

export class Ghost {
  // id: the course. show: fly the stored lap too (time trial); otherwise laps are only recorded
  constructor(id, show) { this.id = id; this.g = loadGhost(id); this.tape = []; this.o = null; this.show = show; }
  // once a frame, for the ship you fly. t: seconds into this lap, d: metres into it
  note(t, d, p) { const l = this.tape, q = l[l.length - 1]; if (d >= 0 && t >= 0 && (!q || t - q[0] >= 0.07)) l.push([t, d, p.x, p.h, p.psi, p.rol]); }
  // a lap is done: keep it if it is the best there is. Returns true if so
  lap(ms, kind, L) {
    const l = this.tape; this.tape = []; if (l.length < 40 || l[0][0] > 0.5 || (this.g && ms >= this.g.ms) || ms > 400000) return false; l.push([ms / 1000, L, ...l[l.length - 1].slice(2)]);
    const n = Math.floor((ms / 1000) * HZ) + 1, a = new Float32Array(n * N); let k = 0;
    for (let i = 0; i < n; i++) { const t = i / HZ; while (k < l.length - 2 && l[k + 1][0] < t) k++; const p = l[k], q = l[k + 1], f = clamp((t - p[0]) / Math.max(1e-4, q[0] - p[0]), 0, 1); for (let j = 0; j < N; j++) a[i * N + j] = lerp(p[j + 1], q[j + 1], f); }
    this.g = { ms, kind, n, a }; saveGhost(this.id, this.g); this.drop(); return true;
  }
  // how far behind the ghost you are here, in seconds (minus: ahead)
  gap(t, d) { const g = this.g; if (!g || d < 0) return null; let lo = 0, hi = g.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.a[m * N] < d) lo = m; else hi = m; } const p = g.a[lo * N], q = g.a[hi * N]; return t - (lo + (q > p ? clamp((d - p) / (q - p), 0, 1) : 0)) / HZ; }
  pose(scene, lp, t, fr, M, on) {
    const g = this.g; if (!this.show || !g) return; if (!this.o) this.o = ghostHull(g.kind); const o = this.o; if (o.parent !== scene) scene.add(o); o.visible = on && t >= 0 && t < g.ms / 1000; if (!o.visible) return;
    const q = Math.min(g.n - 1.001, t * HZ), i = Math.floor(q), f = q - i, a = g.a, v = (j) => lerp(a[i * N + j], a[(i + 1) * N + j], f); lp.pos(v(0), v(1), v(2) + 0.35, o.position, fr);
    M.makeBasis(fr.R, fr.U, fr.T.clone().negate()); o.quaternion.setFromRotationMatrix(M); o.rotateY(-v(3) * 1.15); o.rotateZ(v(4)); o.material.uniforms.uT.value = t;
  }
  drop() { if (this.o) { this.o.removeFromParent(); this.o.material.dispose(); this.o = null; } }
}
