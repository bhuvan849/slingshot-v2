// When it gets dark, people switch their lights on: towns out on the land, lanterns in the air where there is no land. They come on one by
// one as w.u.uNight rises (weather.js, hour). One set of points for a whole world, drawn only when it is dark enough to see them.
import * as THREE from 'three';
import * as kit from './kit.js';
import { rng, smooth } from '../util.js';

// the colours of the lights (most of them the first), and how they lie: town: streets on the land, spore: scattered over it, air: hung in the sky
const NIGHT = {
  earth: ['town', '#ffb866', '#ffe2b0', '#9fd0ff'], mars: ['town', '#ffb27a', '#6dffd8', '#ffe6c8'], venus: ['town', '#ffc060', '#d8ff6a', '#ffe8b0'],
  hycean: ['town', '#ffcf8a', '#ff8fb0', '#8ffff0'], trappist: ['spore', '#4affc0', '#ffb45a', '#b48aff'],
  jupiter: ['air', '#ffcf8a', '#ff9a5a', '#fff0d0'], uranus: ['air', '#fff0dc', '#ff9adf', '#9ffff0'], neptune: ['air', '#ffd68a', '#8fc8ff', '#ffffff'],
};
export function night(w) {
  const N = NIGHT[w.id]; if (!N) return; const lp = w.loop, R = rng(8821 + lp.N), [how, ...cs] = N, col = cs.map(kit.C), pos = [], c = [], a = [], P = new kit.V(), many = w.q > 0 ? 1 : 0.5;
  // where: s how big (metres), on: when it comes on, 0 to 1
  const put = (x, y, z, s, on, k = 1) => { const q = col[R() < 0.72 ? 0 : R() < 0.6 ? 1 : 2]; pos.push(x, y, z); c.push(q.r * k, q.g * k, q.b * k); a.push(s, on, R()); };
  if (how === 'town') {
    let made = 0; for (let t = 0; t < 900 && made < 44 * many; t++) {
      const i = Math.floor(R() * lp.N), g = R() * 6.283, d = 80 + 780 * R() ** 1.7, x = lp.P[i].x + Math.cos(g) * d, z = lp.P[i].z + Math.sin(g) * d, y = w.ground?.(x, z); if (y === undefined || (w.sea !== undefined && y < w.sea + 3)) continue;
      const slope = Math.max(Math.abs(w.ground(x + 30, z) - y), Math.abs(w.ground(x, z + 30) - y)); if (slope > 13 || kit.toTrack(lp, x, z) < 70) continue; made++;
      const n = Math.round((16 + R() * 30) * (0.6 + 0.4 * many)), tw = R() * 3.14, rad = 26 + n * 1.5, ct = Math.cos(tw), st = Math.sin(tw), when = R() * 0.5;
      for (let j = 0; j < n; j++) { // along streets that cross
        const e = R() < 0.6, u = (R() + R() - 1) * rad, v = (Math.round((R() - 0.5) * 3) * rad) / 3 + (R() - 0.5) * 5, p = e ? u : v, q = e ? v : u, lx = x + p * ct - q * st, lz = z + p * st + q * ct, ly = w.ground(lx, lz); if (w.sea !== undefined && ly < w.sea + 1) continue; if (kit.toTrack(lp, lx, lz) < 34) continue;
        put(lx, ly + 3 + R() * 5, lz, 2.6 + R() * 2.4, when + R() * 0.4, 3.2);
      }
      put(x, y + 6, z, rad * 1.7, when + 0.1, 0.3); // the glow over the roofs
    }
  } else if (how === 'spore') {
    for (const s of kit.spots(w, { every: 7, tries: many * 2, off: [7, 240], pow: 1.6 })) put(s.x, s.y + 0.6 + s.b * 5, s.z, 0.8 + s.a * 1.9, s.c * 0.8, 2.2);
  } else for (const s of kit.around(w, { every: 90, tries: 2, r: [45, 420], pow: 1, flat: 0.6 })) { const n = 3 + Math.floor(s.a * 9 * many), when = s.b * 0.5; for (let j = 0; j < n; j++) { P.set(R() - 0.5, (R() - 0.5) * 0.7, R() - 0.5).multiplyScalar(60); if (!kit.inRaceSpace(lp, s.x + P.x, s.y + P.y, s.z + P.z, 12)) put(s.x + P.x, s.y + P.y, s.z + P.z, 2.6 + R() * 2.6, when + R() * 0.4, 2.6); } }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx, uNight: w.u.uNight, uAir: { value: how === 'town' ? 0 : 1 } }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false, toneMapped: false,
    vertexShader: `attribute vec3 aC, aS; uniform float uT, uPx, uNight, uAir; varying vec3 vC;
      void main() { vec3 p = position; float ph = aS.z * 6.283; p += uAir * vec3(sin(uT * .23 + ph) * 3., sin(uT * .31 + ph * 2.) * 2.2, cos(uT * .19 + ph) * 3.);
        vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; float d = max(-q.z, 1.), s = aS.x * PX / d, o = max(s, 2.6); gl_PointSize = min(o, 130. * uPx);
        float on = smoothstep(aS.y * .75, aS.y * .75 + .22, uNight); vC = aC * on * (.86 + .14 * sin(uT * (1.5 + aS.z * 3.) + ph)) * min(1., s / o + .35) * exp(-d * .00035); if (on < .01) gl_Position = vec4(2., 2., 2., 1.); }`.replace('PX', '(uPx * 900.)'),
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord * 2. - 1.); if (r > 1.) discard; float f = 1. - r; gl_FragColor = vec4(vC * (f * f * .55 + smoothstep(.42, .1, r) * 1.6), 1.); }' }));
  m.frustumCulled = false; m.renderOrder = 4; m.visible = false; m.userData.keep = false; w.scene.add(m); w.tick.push(() => { m.visible = w.u.uNight.value > 0.02; }); void smooth; return m;
}
