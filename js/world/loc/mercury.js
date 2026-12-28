// Mercury, Dawnline: the strip where the Sun has just come up and never climbs. Fields of mirrors stand in long rows
// and throw the light at the tops of tall towers, which blaze; everything else is black sky and long shadow.
import * as THREE from 'three';
import { fbm2, noise2, smooth } from '../../util.js';

const SUN = [0.06, 0.125, -1];
export const look = {
  top: '#010103', mid: '#05040a', hor: '#1d1210', low: '#0a0706', sun: '#ffe2ae', sunDir: SUN, sunK: 4.4, amb: 0.8, skyFill: '#6b5a52', groundFill: '#a8683a',
  stars: 1.1, band: 0.35, haze: 0.06, disc: 0, fog: 0, fogc: '#000000', envK: 1.05, expo: 1.05, rays: 0.35, glowK: 0.8, posterSky: '#8a4a1c',
  track: '#101015', edge: '#ffcf5a', glow: '#ffbe3d', pad: '#35e0ff', prop: '#8b8580', rock: '#6f665f', dust: '#a59a8c', wash: '#8d8071', deckMirror: 0.8, deckRough: 0.2, deckSpec: 0.25, deckGlint: 0.9, streak: '#ffe9c4',
  ambient: { color: '#ffdf9e', size: 0.1, count: 360, drift: [0.6, 0.5, 2], twinkle: 1, glow: 1.6, box: 150 },
  ui: '#2b1a12', ink: '#fff3df', accent: '#ffb52e', on: '#231200',
};

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, sun = new V(...SUN).normalize();
  kit.sky(w, look);
  kit.body(w, { k: 'star', dir: SUN, r: 470, c: '#ffd98a', c2: '#fff6dc' });
  { const far = kit.add(w.far, new T.PlaneGeometry(9000, 2600), kit.glowMat(w, 'vec2 p=(vUv-.5)*2.;float r=length(p*vec2(1.,1.6));gl_FragColor=vec4(vec3(1.,.72,.38)*pow(max(1.-r,0.),2.6)*.2*(.8+.2*ns(vec3(atan(p.y,p.x)*9.,uT*.05,2.))),1.);', {}, { p: { blending: kit.ADD, depthWrite: false, transparent: true, fog: false } })); far.position.copy(sun).multiplyScalar(5600); far.renderOrder = -9.2; w.tick.push((t, cam) => far.lookAt(cam.position)); } // the wide, flat glow of the corona
  kit.body(w, { k: 'earth', dir: [0.5, 0.46, 0.7], r: 60 });

  // ---- land: old lava plains, craters on every scale, and one great cliff (the scarp the half-pipe clings to)
  const crater = (x, z, cell, r0) => { const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let h = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = noise2((cx + i) * 7.1 + 3, (cz + j) * 5.3 + 9), b = noise2((cx + i) * 3.7 + 1, (cz + j) * 9.1 + 5), r = r0 * (0.35 + 0.65 * noise2((cx + i) * 2.3, (cz + j) * 4.4)), d = Math.hypot(x - (cx + i + 0.2 + a * 0.6) * cell, z - (cz + j + 0.2 + b * 0.6) * cell) / r; if (d < 1.7) h += r * (d < 1 ? -0.2 + 0.32 * d * d * d : 0.12 * (1 - smooth(1, 1.7, d))); } return h; };
  const f = w.field;
  kit.terrain(w, { base: '#6f675f', near: 30, far: 260, clear: (u) => 9 + 34 * smooth(0.26, 0.3, u) * (1 - smooth(0.41, 0.45, u)), rimLift: 2.2,
    height: (x, z, d) => { const u = f.u(x, z), cliff = smooth(0.25, 0.3, u) * (1 - smooth(0.42, 0.47, u)); return fbm2(x * 0.0018, z * 0.0018) * 120 - 44 + crater(x, z, 620, 210) + crater(x + 91, z - 47, 190, 62) + cliff * smooth(40, 210, d) * (x < -860 ? 190 : -40); },
    uniforms: { uA: { value: C('#4c443e') }, uB: { value: C('#9a8d7e') }, uG: { value: C('#c98d4a') } }, fpars: 'uniform vec3 uA, uB, uG;',
    color: 'float a = fb(vec3(vWp.xz * .012, 1.)), b = ns(vec3(vWp.xz * .5, 3.)); vec3 c = mix(uA, uB, smoothstep(.3, .75, a)); c *= .8 + .35 * b; c = mix(c, uG, smoothstep(.62, .8, fb(vec3(vWp.xz * .004, 8.))) * .35); diffuseColor.rgb = c;',
    normal: '{ float e = .9; vec3 p = vec3(vWp.xz * .35, 1.); float n0 = fb(p), nx = fb(p + vec3(e * .35, 0., 0.)), nz = fb(p + vec3(0., e * .35, 0.)); float fd = smoothstep(420., 40., length(vWp - cameraPosition)); normal = normalize(normal - mat3(viewMatrix) * vec3(nx - n0, 0., nz - n0) * 1.3 * fd); }' });

  // ---- heliostats: two thousand mirrors on tall posts, each turned to the towers, so that coming down the road you see
  // their faces full of dawn
  const plate = kit.merged([new T.BoxGeometry(13, 0.24, 8.6)]), leg = kit.merged([new T.CylinderGeometry(0.3, 0.7, 40, 6).translate(0, -20.4, 0), new T.BoxGeometry(10, 0.4, 0.5).translate(0, -0.6, 0)]);
  const glass = kit.surface(w, new T.MeshStandardMaterial({ color: '#f4f7fb', roughness: 0.05, metalness: 1, envMapIntensity: 1.5 }), { key: 'me-glass', uniforms: { uS: { value: sun } }, fpars: 'uniform vec3 uS;',
    color: 'vec2 gq = abs(fract(vOp.xz / vec2(3.25, 2.87) + .5) - .5); diffuseColor.rgb *= 1. - .75 * smoothstep(.46, .49, max(gq.x, gq.y)) * smoothstep(.2, .05, fwidth(vOp.x));',
    final: '{ vec3 v = normalize(cameraPosition - vWp), n = normalize(vWn); vec3 r = reflect(-v, n); float g = max(dot(r, uS), 0.), hz = exp(-abs(r.y - .04) * 7.); outgoingLight = outgoingLight * .6 + mix(vec3(.05, .07, .14), vec3(1.1, .62, .26), hz) * (.25 + .75 * hz) * (.35 + .65 * smoothstep(-1., .6, dot(r, uS))); outgoingLight += vec3(1., .82, .5) * (pow(g, 350.) * 9. + pow(g, 24.) * .5); }' });
  const field = kit.spots(w, { every: 9, tries: w.q > 1 ? 3 : 2, off: [11, 230], pow: 1.6, zone: ['farm', 'plain'], tall: 7, keep: (s) => s.zone === 'farm' || s.a > 0.6 });
  const N = new V(), X = new V(), Z = new V(), M = new T.Matrix4(), high = (s) => Math.max(s.y + 7, s.py - 5 + s.a * 9 + s.off * 0.07);
  kit.instances(w, plate, glass, field, (o, s) => { if (s.off < 11) return false; o.position.y = high(s); const q = lp.T[lp.idx(s.s)]; N.set(-q.x, 0, -q.z).normalize().multiplyScalar(0.95); N.y = 0.55 + s.b * 0.25; N.x += (s.c - 0.5) * 0.5; N.normalize(); X.crossVectors(new V(0, 1, 0), N).normalize(); Z.crossVectors(X, N); o.quaternion.setFromRotationMatrix(M.makeBasis(X, N, Z)); }, { range: 1300, chunk: 380, cast: w.q > 1 });
  kit.instances(w, leg, kit.std(w, '#5c5a5c', { metalness: 0.7, roughness: 0.4 }), field, (o, s) => { if (s.off < 11) return false; o.position.y = high(s); }, { range: 900, chunk: 380 });

  // ---- the towers the mirrors feed: a slim stem, a cage, and a core too bright to look at
  const at = kit.spots(w, { every: 330, off: [70, 170], pow: 1, tall: 190, zone: ['farm', 'plain', 'scarp'] }), stem = kit.merged([new T.CylinderGeometry(3, 7.5, 150, 12).translate(0, 75, 0), new T.CylinderGeometry(10, 5, 8, 12).translate(0, 152, 0), new T.CylinderGeometry(5, 10, 8, 12).translate(0, 186, 0), ...[0, 1, 2, 3, 4, 5].map((i) => new T.BoxGeometry(0.8, 28, 0.8).translate(Math.cos(i * 1.047) * 9, 169, Math.sin(i * 1.047) * 9))]);
  kit.instances(w, stem, kit.std(w, '#d8d2c8', { roughness: 0.5, metalness: 0.3 }), at, (o) => { o.rotation.y = 0; }, { range: 3600, cast: true, chunk: 1200 });
  kit.instances(w, new T.CylinderGeometry(5.6, 5.6, 26, 16).translate(0, 169, 0), new T.MeshBasicMaterial({ color: hdr('#ffd892', 5) }), at, null, { range: 3600, receive: false, chunk: 1200 });
  const beam = kit.glowMat(w, 'float y = vUv.y; float e = pow(1. - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.); float n = ns(vec3(vUv.x * 40., y * 3. - uT * .2, 1.)); gl_FragColor = vec4(vec3(1., .78, .42) * pow(y, 2.2) * (.05 + .06 * n) * e, 1.);', {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide } });
  for (const m of kit.instances(w, new T.CylinderGeometry(6, 130, 165, 30, 1, true).translate(0, 86, 0), beam, at, null, { range: 2400, receive: false, chunk: 1200 })) m.renderOrder = 3; // light converging out of the mirrors
  for (const s of at) { const g = kit.glow('#ffcf80', 120, 0.9); g.position.set(s.x, s.y + 169, s.z); w.scene.add(g); }

  // ---- boulders, thickest under the cliff
  kit.along(w, kit.lump(1, 2, 0.65), kit.std(w, look.rock, { roughness: 0.95 }), { every: 11, tries: 2, off: [6, 190], pow: 1.8, zone: ['scarp', 'cliff', 'plain'], range: 1200, cast: true, place: (o, s) => { const k = 1 + s.a * s.a * 11; if (s.off < k + 3) return false; o.scale.set(k, k * (0.6 + s.b * 0.5), k * (0.8 + s.c * 0.4)); o.rotation.set(s.a * 6, s.rot, s.b * 6); } });
}

// a gate made of mirrors: a fan of panels round a gold ring
export function arch(w, g, wd, kit) {
  const R = wd + 8, m = kit.std(w, '#d8d2c8', { roughness: 0.4, metalness: 0.5 }), mir = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.06, envMapIntensity: 1.6 });
  const top = kit.add(g, new THREE.TorusGeometry(R, 0.9, 8, 44, Math.PI), m); top.castShadow = true; kit.add(g, new THREE.TorusGeometry(R - 1.2, 0.22, 6, 48, Math.PI), new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.8) }));
  const parts = []; for (let i = 0; i < 13; i++) { const a = (i / 12) * Math.PI; parts.push(new THREE.BoxGeometry(6.4, 4.4, 0.2).rotateY(0.25).rotateZ(a).translate(Math.cos(a) * (R + 4.6), Math.sin(a) * (R + 4.6), 0)); }
  kit.add(g, kit.merged(parts), mir).castShadow = true; for (const sd of [-1, 1]) { const f = kit.add(g, new THREE.CylinderGeometry(1.2, 2, 16, 8), m); f.position.set(sd * R, -7.5, 0); }
}
