// Titan, Kraken Nights: a neon city standing in a black methane sea under orange smog. Everything glows and
// everything is wet: lit towers crowd the deck on both sides, signs hang over it, traffic streams overhead, and the
// sea and the road give all of it back.
import * as THREE from 'three';

export const look = {
  top: '#0d0a1c', mid: '#43202f', hor: '#e07a3a', low: '#2a1420', sun: '#ffb070', sunDir: [0.62, 0.2, -0.62], sunK: 1.7, amb: 0.95, skyFill: '#7a4a78', groundFill: '#1d3a4a',
  stars: 0.1, haze: 0.5, cloud: 0.55, cloudc: '#a8553a', disc: 0.15, fog: 0.0008, fogc: '#6b3038', fogY: 4, fogH: 0.009, envK: 0.95, expo: 1.02, glowK: 1.15,
  track: '#0b0d15', edge: '#1fe3ff', glow: '#1fe3ff', pad: '#ffe14a', prop: '#1c2030', rock: '#3a2c30', wash: '#c98a6a', deckMirror: 0.72, deckRough: 0.25, railShine: 1.3, streak: '#ffd9c0',
  ambient: { color: '#ffd2a8', size: 0.12, count: 800, drift: [1.5, -11, 1], twinkle: 0, glow: 1.5, box: 120 }, // methane rain falls slowly here, in big drops
  ui: '#2a1434', ink: '#fdf0e2', accent: '#ff4fa0', on: '#22000f',
};
const NEON = ['#1fe3ff', '#ff4fa0', '#ffb53a', '#8a6bff'];

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, lp = w.loop, V = T.Vector3;
  kit.sky(w, look); kit.body(w, { k: 'ringed', dir: [-0.42, 0.5, -0.72], r: 520, c: '#c98a55', c2: '#f3d6a4', ring: [1.3, 2.3], tilt: 0.45, haze: 0.6 });
  w.ground = () => -1; // the sea bed is never seen; towers and piers stand on this
  kit.water(w, { y: 0, deep: '#070810', shallow: '#3a1c2a', ripple: 0.55, speed: 0.7, rough: 0.05, k: 1 });

  // ---- towers. The windows are worked out from the position on the wall, floor by floor, and melt to an even glow
  // with distance so that the skyline does not sparkle as you move.
  const tower = kit.surface(w, new T.MeshStandardMaterial({ color: '#12141f', roughness: 0.35, metalness: 0.55 }), {
    key: 'ti-tower', uniforms: { uN0: { value: C(NEON[0]) }, uN1: { value: C(NEON[1]) }, uN2: { value: C(NEON[2]) } }, vpars: 'flat varying float vS; varying float vTop;', vert: `
      #ifdef USE_INSTANCING
      vS = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453); vTop = position.y;
      #else
      vS = 0.; vTop = position.y;
      #endif`,
    fpars: 'flat varying float vS; varying float vTop; uniform vec3 uN0, uN1, uN2;',
    emissive: `{ vec3 an = abs(normalize(vWn)); if (an.y < .5) {
        float hx = an.x > an.z ? vWp.z : vWp.x; vec2 g = vec2(hx / 3.4, vWp.y / 4.6), id = floor(g), f = fract(g), fw = fwidth(g); float far = smoothstep(.25, .8, max(fw.x, fw.y));
        float h = hs(vec3(id, vS * 50.)), on = step(.56 - .2 * vS, h), pane = smoothstep(.12, .2, f.x) * smoothstep(.88, .8, f.x) * smoothstep(.2, .3, f.y) * smoothstep(.85, .75, f.y);
        vec3 tint = h > .93 ? uN1 * 1.6 : h > .84 ? uN0 * 1.5 : mix(vec3(1., .74, .42), vec3(.75, .86, 1.), step(.5, vS)) * (.35 + .65 * fract(h * 13.));
        totalEmissiveRadiance += mix(tint * on * pane, vec3(.3, .24, .2) * (.5 + .4 * vS), far) * smoothstep(1.02, .9, vTop) * .95;
        vec3 nc = vS < .4 ? uN0 : vS < .72 ? uN1 : uN2; float band = smoothstep(.012, .006, abs(vTop - .93)) + smoothstep(.006, .003, abs(vTop - .62)) * step(.5, vS);
        totalEmissiveRadiance += nc * band * 3.2 + nc * smoothstep(26., 0., vWp.y) * .1; } }` });
  const block = (a, b, c, d, y0, y1) => new T.BoxGeometry(a, y1 - y0, b).translate(c, (y0 + y1) / 2, d);
  const shapes = [
    kit.merged([block(1, 1, 0, 0, 0, 0.62), block(0.74, 0.74, 0.05, 0.05, 0.62, 0.88), block(0.46, 0.46, 0.08, 0.05, 0.88, 1)]),
    kit.merged([new T.CylinderGeometry(0.42, 0.55, 0.94, 8).translate(0, 0.47, 0), new T.CylinderGeometry(0.2, 0.42, 0.06, 8).translate(0, 0.97, 0)]),
    kit.merged([block(1, 0.46, 0, -0.27, 0, 0.94), block(0.86, 0.42, 0.04, 0.26, 0, 0.74), block(0.2, 0.5, -0.3, 0, 0.2, 1)]),
  ];
  // the nearer a tower stands the slimmer it is, so none ever leans over the road
  const near = kit.spots(w, { every: 17, tries: 2, off: [16, 150], pow: 1.2, tall: 200 }), mid = kit.spots(w, { every: 34, tries: 2, off: [150, 620], pow: 1, tall: 200 });
  const room = (s) => Math.max(0, s.d - 30), set = (o, s) => { const wd = Math.min(16 + s.b * 26, room(s) * 1.05); if (wd < 7) return false; const harbour = s.zone === 'harbour' ? 0.55 : 1, h = (46 + s.a * s.a * 190 + Math.min(80, s.d * 0.25)) * harbour + s.py * 0.6; o.scale.set(wd, h, wd * (0.75 + s.c * 0.5)); o.rotation.y = Math.round(s.rot) * 0.35; };
  shapes.forEach((g, i) => { kit.instances(w, g, tower, near.filter((s) => Math.floor(s.c * 3) === i), set, { range: 1500, cast: w.q > 1 }); kit.instances(w, g, tower, mid.filter((s) => Math.floor(s.c * 3) === i), set, { range: 2600, chunk: 900, receive: false }); });
  { // the far skyline, one draw call
    const c = w.field.mid, R = w.rand; kit.scatter(w, shapes[0], tower, 150, (o) => { const a = R() * 6.283, r = 1500 + R() * 1500, k = 50 + R() * 80; o.position.set(c.x + Math.cos(a) * r, -1, c.z + Math.sin(a) * r); o.scale.set(k, 120 + R() * R() * 420, k); o.rotation.y = R() * 3; return true; }, { receive: false });
  }
  // red lamps on the tallest roofs
  kit.lights(w, near.concat(mid).filter((s) => s.a > 0.72).map((s) => new V(s.x, (46 + s.a * s.a * 190 + Math.min(80, s.d * 0.25)) * (s.zone === 'harbour' ? 0.55 : 1) + s.py * 0.6 + 2, s.z)), '#ff3b3b', 5, 2.4, 1);

  // ---- signs: tall panels of made-up writing on masts beside the deck, turned to face you
  const sign = kit.glowMat(w, `vec2 q = vUv * vec2(3., 11.); vec2 id = floor(q), f = fract(q); float h = hs(vec3(id, floor(vSd * 40.)));
      float bar = step(.18, f.x) * step(f.x, .82) * (smoothstep(.1, .0, abs(f.y - .3)) + smoothstep(.1, .0, abs(f.y - .7)) * step(.4, h)) + smoothstep(.1, .0, abs(f.x - .5)) * step(.6, h) * step(.15, f.y) * step(f.y, .85);
      float edge = step(vUv.x, .05) + step(.95, vUv.x) + step(vUv.y, .014) + step(.986, vUv.y); float run = .55 + .45 * step(.25, fract(vUv.y * 1.5 - uT * .5 + vSd));
      vec3 c = vSd < .3 ? uA : vSd < .6 ? uB : vSd < .85 ? uC : uD; float far = smoothstep(.35, .1, fwidth(q.y)); float dead = step(.04, fract(sin(floor(uT * 9.) * 7. + vSd * 90.) * 43.));
      gl_FragColor = vec4(c * (.1 + mix(.5, bar, far) * run * dead * 1.7 + edge * 2.2), 1.);`, { uA: { value: C(NEON[0]) }, uB: { value: C(NEON[1]) }, uC: { value: C(NEON[2]) }, uD: { value: C(NEON[3]) } },
    { pre: 'uniform vec3 uA, uB, uC, uD; flat varying float vSd;', vpars: 'flat varying float vSd;', vmain: 'vSd = 0.;\n#ifdef USE_INSTANCING\nvSd = fract(sin(dot(instanceMatrix[3].xz, vec2(39.3, 11.1))) * 4375.85);\n#endif\n', p: { side: T.DoubleSide } });
  const posts = []; for (let s = 90, i = 0; s < lp.L; s += 74, i++) { const o = lp.sample(s, {}); if (o.surf && Math.abs(o.cs) < 1e-4 && lp.U[o.i].y > 0.8) posts.push({ s, side: i % 2 ? 1 : -1, k: (i * 0.618) % 1 }); }
  kit.instances(w, new T.PlaneGeometry(6, 21), sign, posts, (o, s) => { const q = lp.sample(s.s); w.place(o, s.s, s.side * (q.w + 8 + s.k * 3), 15 + s.k * 6); o.rotateY(-s.side * 0.55); return true; }, { range: 900, receive: false });
  kit.instances(w, new T.BoxGeometry(0.7, 46, 0.7), kit.std(w, look.prop, { metalness: 0.7, roughness: 0.4 }), posts, (o, s) => { const q = lp.sample(s.s); w.place(o, s.s, s.side * (q.w + 11.4 + s.k * 3), 4); return true; }, { range: 700, receive: false });

  // ---- traffic: evenly spaced lights sliding along straight lanes between the towers. Each lane is one mesh that
  // slides by one gap and starts again, so it runs for ever and costs a single draw.
  const car = new T.BoxGeometry(1.6, 0.8, 7);
  for (const [x, y, z, a, col, sp] of [[330, 120, 0, 0.3, NEON[2], 46], [350, 128, 10, 0.3, NEON[1], -52], [500, 165, 300, 1.35, NEON[0], 60], [420, 96, 520, -0.7, '#fff2dc', -44], [-190, 110, -100, 0.1, NEON[2], 55]]) {
    const gap = 58, n = 46, g = new T.Group(), m = new T.InstancedMesh(car, new T.MeshBasicMaterial({ color: hdr(col, 2.6) }), n), d = new T.Object3D(); for (let i = 0; i < n; i++) { d.position.set(((i * 7) % 3) * 2.2, ((i * 5) % 4) * 1.6, (i - n / 2) * gap); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
    g.position.set(x, y, z); g.rotation.y = a; m.computeBoundingSphere(); g.add(m); w.scene.add(g); w.tick.push((t) => { m.position.z = (t * sp) % gap; });
  }
  // ---- two airships with a lit belly
  for (const [r, y, ph, col] of [[520, 210, 0, NEON[1]], [760, 250, 2.6, NEON[0]]]) {
    const g = new T.Group(), hull = kit.add(g, new T.SphereGeometry(1, 28, 16).scale(18, 17, 62), kit.std(w, '#2b2633', { roughness: 0.4, metalness: 0.4 })); hull.castShadow = false;
    const band = kit.add(g, new T.CylinderGeometry(1, 1, 1, 32, 1, true).rotateX(Math.PI / 2).scale(17.8, 16.8, 26), kit.glowMat(w, `float q = step(.5, fract(vUv.x * 26. + step(.5, fract(vUv.y * 3.)) * .5 - uT * .35)); gl_FragColor = vec4(uC * (.25 + 1.5 * q), 1.);`, { uC: { value: C(col) } }, { pre: 'uniform vec3 uC;' })); band.position.z = 4;
    for (const a of [0, 1.57, 3.14, 4.71]) { const f = kit.add(g, new T.BoxGeometry(1, 16, 16), hull.material); f.position.set(Math.sin(a) * 13, Math.cos(a) * 13, 54); f.rotation.z = -a; }
    w.scene.add(g); const c = w.field.mid; w.tick.push((t) => { const a = ph + t * 0.02; g.position.set(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r); g.rotation.y = -a; });
  }
}

// a gate of three stacked bars of light on dark legs
export function arch(w, g, wd, kit) {
  const m = kit.std(w, look.prop, { roughness: 0.35, metalness: 0.7 }), R = wd + 4.5;
  for (const sd of [-1, 1]) { const l = kit.add(g, new THREE.BoxGeometry(2.4, 40, 3), m); l.position.set(sd * R, 4, 0); l.rotation.z = sd * -0.05; l.castShadow = true; const s = kit.add(g, new THREE.BoxGeometry(0.3, 22, 0.3), new THREE.MeshBasicMaterial({ color: kit.hdr(NEON[1], 2.6) })); s.position.set(sd * (R - 1.3), 9, 1.4); s.rotation.z = sd * -0.05; }
  [[21, 1.1, 0], [17.4, 0.94, 1], [14.6, 0.88, 2]].forEach(([y, k, i]) => { const b = kit.add(g, new THREE.BoxGeometry(R * 2 * k, 1.5 - i * 0.3, 2.2), m); b.position.y = y; const s = kit.add(g, new THREE.BoxGeometry(R * 2 * k, 0.28, 0.3), new THREE.MeshBasicMaterial({ color: kit.hdr(NEON[i], 2.8) })); s.position.set(0, y - 0.6, 1.2); });
}
