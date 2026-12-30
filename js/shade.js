// The outline of every ship seen from above, as one small picture: the road uses it to draw each ship's shadow in the
// shape of the ship. Top row: the ships as they are. Bottom row: in their ultimate forms.
import * as THREE from 'three';
import { outline } from './ships.js';
import { SHIPS } from './physics.js';
export const CELL_W = 15, CELL_L = 20; // metres of road one cell covers, across and along
let tex = null;
export function shipShapes() {
  if (tex) return tex; const W = 120, H = 160, N = SHIPS.length, c = document.createElement('canvas'); c.width = W * N + 64; c.height = H * 2; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 1; const kx = W / CELL_W, kz = H / CELL_L;
  for (let k = 0; k < N; k++) for (const f of [0, 1]) { const X = (k + 0.5) * W, Y = (f + 0.5) * H; for (const a of outline(k, f)) for (let i = 0; i < a.length; i += 9) { // (one triangle at a time: in one path those facing up and down would cancel out)
    const x0 = a[i] * kx, z0 = a[i + 2] * kz, x1 = a[i + 3] * kx, z1 = a[i + 5] * kz, x2 = a[i + 6] * kx, z2 = a[i + 8] * kz; if (Math.abs((x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0)) < 0.25) continue; x.beginPath(); x.moveTo(X + x0, Y + z0); x.lineTo(X + x1, Y + z1); x.lineTo(X + x2, Y + z2); x.fill(); } }
  tex = new THREE.CanvasTexture(c); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.flipY = false; tex.anisotropy = 2; tex.userData.w = (W * N) / c.width; return tex;
}
