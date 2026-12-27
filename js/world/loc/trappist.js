// TRAPPIST-1e, Canopy Run: a twilight jungle under a red dwarf. Giant trees with glowing canopies, a dark mirror
// river in a gorge that the half-pipe follows, mushrooms, ferns, glowing flowers, mist and fireflies.
import * as THREE from 'three';
import { fbm2, noise2, smooth } from '../../util.js';

export const look = {
  top: '#170d2b', mid: '#5c2748', hor: '#ff9358', low: '#2c1830', sun: '#ff9466', sunDir: [0.72, 0.2, -0.5], sunK: 3.1, amb: 1.05, skyFill: '#a04a6a', groundFill: '#0e3a3c',
  stars: 0.4, band: 0.3, haze: 0.8, cloud: 0.45, cloudc: '#ff9a7a', disc: 0.2, fog: 0.00085, fogc: '#7d3b55', fogY: 4, fogH: 0.014, envK: 0.9, expo: 1.05,
  track: '#15101a', edge: '#5ff5e0', glow: '#5ff5e0', pad: '#ffd166', prop: '#33212c', rock: '#3a2c36', wash: '#8fd8cc', deckMirror: 0.5,
  ambient: { color: '#c8ff9a', size: 0.2, count: 700, drift: [0.5, 0.15, 0.2], twinkle: 1, glow: 2.2, box: 150 },
  ui: '#123034', ink: '#f6efe2', accent: '#5ff5e0', on: '#04201c',
};
const TEAL = ['#0c3a3a', '#114a44', '#0a2f35', '#16574c'], GLOW = ['#5ff5e0', '#ffb45a', '#b8ff5a', '#7fd8ff'];

// ---- plant shapes (all about 1 unit tall, scaled when placed)
function giantTree(kit, seed) {
  const R = (i) => (Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1, r = (i) => Math.abs(R(i));
  const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.03 * (1 + 3.2 * Math.pow(1 - t, 6)) * (1 - 0.4 * t), t * 0.74)); } // flared, buttressed foot
  const parts = [kit.tint(new THREE.LatheGeometry(pts, 9), '#2a1b24')], glow = [];
  for (let i = 0; i < 6; i++) { // umbrella caps, stacked and staggered
    const a = r(i) * 6.283, d = i ? 0.1 + r(i + 9) * 0.16 : 0, y = 0.68 + r(i + 20) * 0.3, rad = 0.16 + r(i + 30) * 0.12 - i * 0.008, x = Math.cos(a) * d, z = Math.sin(a) * d;
    parts.push(kit.tint(new THREE.SphereGeometry(rad, 12, 5, 0, 6.283, 0, 1.5).scale(1, 0.42, 1).translate(x, y, z), TEAL[i % 4]));
    parts.push(kit.tint(new THREE.CylinderGeometry(0.007, 0.012, y - 0.55, 5).translate(x * 0.6, (y + 0.55) / 2, z * 0.6).rotateZ(0), '#2a1b24'));
    glow.push(kit.tint(new THREE.CircleGeometry(rad * 0.93, 14).rotateX(Math.PI / 2).translate(x, y - 0.004, z), GLOW[(i + Math.floor(seed)) % 2 ? 0 : 1])); // lit underside
    for (let k = 0; k < 4; k++) { const va = r(i * 7 + k) * 6.283, vl = 0.08 + r(i * 5 + k + 40) * 0.2, vx = x + Math.cos(va) * rad * 0.8, vz = z + Math.sin(va) * rad * 0.8; // hanging vines with a bead of light
      parts.push(kit.tint(new THREE.CylinderGeometry(0.0022, 0.0022, vl, 4).translate(vx, y - vl / 2, vz), '#143c3a')); glow.push(kit.tint(new THREE.SphereGeometry(0.008, 6, 4).translate(vx, y - vl, vz), GLOW[k % 4])); }
  }
  return [kit.merged(parts), kit.merged(glow)];
}
function mushroom(kit) {
  const stalk = kit.tint(new THREE.CylinderGeometry(0.05, 0.09, 0.8, 8).translate(0, 0.4, 0), '#d9c8c0'), cap = kit.tint(new THREE.SphereGeometry(0.5, 14, 6, 0, 6.283, 0, 1.45).scale(1, 0.55, 1).translate(0, 0.74, 0), '#5a2148');
  const spots = [0, 1.3, 2.6, 3.9, 5.2].map((a) => kit.tint(new THREE.SphereGeometry(0.06, 6, 4).translate(Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3), '#ff9ad8'));
  return [kit.merged([stalk, cap, ...spots]), kit.tint(new THREE.RingGeometry(0.1, 0.47, 16).rotateX(Math.PI / 2).translate(0, 0.76, 0), '#ff5fd0')];
}
function fern(kit) { // arching fronds from one root, dark at the base and bright at the tip
  const parts = [];
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * 6.283 + b, pos = [], col = [], idx = [], n = 5, c0 = new THREE.Color('#0b3330'), c1 = new THREE.Color(b % 3 ? '#1f8a6e' : '#7fe08a');
    for (let i = 0; i <= n; i++) { const t = i / n, out = t * 0.9, up = Math.sin(t * 2.2) * 0.55, wd = 0.11 * (1 - t) + 0.01, c = c0.clone().lerp(c1, t); for (const sd of [-1, 1]) { pos.push(Math.cos(a) * out - Math.sin(a) * wd * sd, up, Math.sin(a) * out + Math.cos(a) * wd * sd); col.push(c.r, c.g, c.b); } if (i < n) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); parts.push(g);
  }
  return kit.merged(parts);
}

export function build(w, kit) {
  const { C, hdr, std } = kit, f = w.field, lp = w.loop;
  kit.sky(w, look);
  kit.body(w, { k: 'star', dir: [0.72, 0.13, -0.5], r: 620, c: '#ff5226', c2: '#ffb27a' }); // the red dwarf, huge and low
  kit.body(w, { k: 'ocean', dir: [-0.45, 0.42, -0.62], r: 420, c: '#2f8fa8', c2: '#bfefff' });
  kit.body(w, { k: 'rock', dir: [-0.05, 0.68, -0.55], r: 190, c: '#b08a7a', c2: '#f0d6bc' });
  kit.body(w, { k: 'gas', dir: [0.2, 0.5, 0.7], r: 240, c: '#7a4a8a', c2: '#e0b0d8' });

  // land: rolling jungle hills; the gorge is cut down to the river, the canopy stretch stands high on its supports
  const height = (x, z, d) => {
    let h = fbm2(x * 0.0026, z * 0.0026) * 190 - 60 + noise2(x * 0.017, z * 0.017) * 10;
    const u = f.u(x, z), gorge = smooth(0.56, 0.6, u) * (1 - smooth(0.8, 0.85, u));
    h = Math.max(h, -8) + gorge * (smooth(34, 170, d) * 105 - 14); // canyon walls rise either side of the river
    return h;
  };
  kit.terrain(w, {
    height, near: 34, far: 230, base: '#123f3a',
    clear: (u) => 13 + 52 * smooth(0.27, 0.34, u) * (1 - smooth(0.5, 0.57, u)), // forest floor far below the canopy stretch
    uniforms: { uA: { value: C('#2a1a26') }, uB: { value: C('#0c3a38') }, uM: { value: C('#16624e') }, uL: { value: C('#5fd6a0') } }, fpars: 'uniform vec3 uA,uB,uM,uL;float tMoss;',
    color: `float sl = normalize(vWn).y, a = fb(vec3(vWp.xz * .016, 1.)), b = fb(vec3(vWp.xz * .11, 4.));
      vec3 c = mix(uA, uB, smoothstep(.5, .88, sl)); tMoss = smoothstep(.45, .7, a) * smoothstep(.75, .97, sl); c = mix(c, uM, tMoss);
      c *= .7 + .6 * b; c = mix(c, uA * .6, smoothstep(2.5, -1., vWp.y) * .7); // dark wet banks at the waterline
      diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = mix(.95, .45, smoothstep(3., -.5, vWp.y));',
    emissive: 'totalEmissiveRadiance += uL * tMoss * smoothstep(.72, .8, ns(vec3(vWp.xz * .35, 2.))) * (.25 + .2 * sin(uT * 1.3 + vWp.x * .2));', // moss that glows faintly in patches
  });
  // the river and its lakes: dark, still, and a mirror
  kit.water(w, { y: 0, deep: '#061c24', shallow: '#0d4a4a', ripple: 0.45, speed: 0.6, rough: 0.05, k: 0.95,
    fpars: 'float wGl;', color: 'wGl = smoothstep(.62, .8, fb(vec3(vWp.xz * .03 + uT * .02, 2.)));', final: 'outgoingLight += vec3(.1, .9, .75) * wGl * .12;' }); // drifting plankton glow

  const dry = 1.2, T = THREE;
  // ---- giant trees: thick round the canopy stretch, scattered everywhere else
  for (let v = 0; v < 3; v++) {
    const [body, lit] = giantTree(kit, 3.7 + v * 5.1), tm = std(w, '#ffffff', { vertexColors: true, roughness: 0.85 }, { key: 'tr-tree', ...kit.sway(0.012, 0.7) }), gm = kit.glowMat(w, 'float r=length(vO.xz-floor(vO.xz*0.+0.))*0.;vec2 q=vUv-.5;float rr=length(q)*2.,a=atan(q.y,q.x);float gill=.55+.45*sin(a*38.);float k=(.25+.75*gill*smoothstep(.15,.9,rr))*smoothstep(1.,.86,rr);gl_FragColor=vec4(vCol*k*(.55+.12*sin(uT*1.1+vW.x*.05)),1.);', {}, { pre: 'varying vec3 vCol;', vpars: 'attribute vec3 color;varying vec3 vCol;', vmain: 'vCol=color;', p: { side: T.DoubleSide } });
    const near = kit.spots(w, { every: 46, tries: 2, off: [16, 190], pow: 1.3, land: dry, keep: (s) => Math.floor(s.a * 3) === v }), far = kit.spots(w, { every: 210, tries: 2, off: [200, 900], pow: 1, land: dry, keep: (s) => Math.floor(s.a * 3) === v });
    const set = (o, s) => { const tall = s.zone === 'canopy' ? 150 + s.b * 80 : 80 + s.b * 75; o.scale.set(tall * (0.85 + s.c * 0.4), tall, tall * (0.85 + s.c * 0.4)); o.position.y -= 3; };
    kit.instances(w, body, tm, near, set, { range: 2600, cast: true }); kit.instances(w, lit, gm, near, set, { range: 2600, receive: false });
    kit.instances(w, body, tm, far, set, { range: 5200, chunk: 900 }); kit.instances(w, lit, gm, far, set, { range: 5200, chunk: 900, receive: false });
  }
  // ---- giant mushrooms in the clearings and along the river
  // (keep: a mushroom's cap never reaches over the deck; a wide one stands further back)
  { const [body, gills] = mushroom(kit), list = kit.spots(w, { every: 22, off: [7, 110], pow: 1.6, land: dry, keep: (s) => s.off > 0.5 * (4 + s.a * s.a * 20) * (0.8 + s.b * 0.5) + 2.5 }), set = (o, s) => { const k = 4 + s.a * s.a * 20; o.scale.set(k * (0.8 + s.b * 0.5), k, k * (0.8 + s.b * 0.5)); o.rotation.set((s.c - 0.5) * 0.25, s.rot, (s.b - 0.5) * 0.25); };
    kit.instances(w, body, std(w, '#ffffff', { vertexColors: true, roughness: 0.6 }), list, set, { range: 1500, cast: true });
    kit.instances(w, gills, new T.MeshBasicMaterial({ color: hdr('#ff5fd0', 1.8), side: T.DoubleSide }), list, set, { range: 1500, receive: false }); }
  // ---- ferns: thousands, swaying, thickest by the deck
  kit.along(w, fern(kit), std(w, '#ffffff', { vertexColors: true, roughness: 0.55, side: T.DoubleSide }, { key: 'tr-fern', ...kit.sway(0.1, 1.6) }), { every: 2.4, tries: w.q > 1 ? 3 : w.q, off: [3.5, 95], pow: 2.2, land: dry, range: 520, chunk: 300, place: (o, s) => { const k = 2.2 + s.a * 5; o.scale.set(k, k * (0.7 + s.b * 0.7), k); } });
  // ---- glowing flowers: bulbs on stalks, and the same points again as soft lights
  { const list = kit.spots(w, { every: 6, tries: 2, off: [4, 70], pow: 1.8, land: dry, tall: 5 }), bulb = kit.merged([new T.SphereGeometry(0.22, 8, 6).translate(0, 1, 0), new T.CylinderGeometry(0.02, 0.03, 1, 4).translate(0, 0.5, 0)]);
    GLOW.forEach((col, i) => { const mine = list.filter((s) => Math.floor(s.c * 4) === i), set = (o, s) => { const k = 1.2 + s.a * 3.2; o.scale.setScalar(k); };
      kit.instances(w, bulb, new T.MeshBasicMaterial({ color: hdr(col, 2.2) }), mine, set, { range: 700, receive: false }); kit.lights(w, mine.filter((s) => s.b > 0.45).map((s) => new T.Vector3(s.x, s.y + 1.2 + s.a * 3.2, s.z)), col, 2.4, 1.1); }); }
  // ---- mossy boulders
  kit.along(w, kit.lump(1, 2, 0.55), std(w, look.rock, { roughness: 0.9 }, { key: 'tr-rock', uniforms: { uM: { value: C('#17604c') } }, fpars: 'uniform vec3 uM;', color: 'diffuseColor.rgb = mix(diffuseColor.rgb, uM, smoothstep(.2, .7, normalize(vWn).y) * (.5 + .5 * ns(vWp * .4)));' }),
    { every: 13, tries: 2, off: [5, 170], pow: 2, range: 1400, cast: true, place: (o, s) => { const k = 1 + s.a * s.a * 9; o.scale.set(k * (0.8 + s.b * 0.5), k * (0.5 + s.c * 0.5), k); o.rotation.set(s.a * 6, s.rot, s.b * 6); o.position.y += k * 0.15; } });
  // ---- waterfalls down the gorge walls beside the jump, and mist where they land
  { const fall = kit.glowMat(w, `float n=fb(vec3(vUv.x*9.,vUv.y*5.+uT*2.6,1.)),m=ns(vec3(vUv.x*40.,vUv.y*14.+uT*6.,3.));float e=smoothstep(0.,.18,vUv.x)*smoothstep(1.,.82,vUv.x);
      vec3 c=mix(vec3(.35,.75,.8),vec3(1.),smoothstep(.45,.8,n+.3*m));gl_FragColor=vec4(c*(.55+.5*n),e*(.55+.4*m)*smoothstep(1.,.9,vUv.y));`, {}, { p: { transparent: true, depthWrite: false, side: T.DoubleSide } });
    const j = lp.jumps[0]; if (j) for (const [ds, sd, wide, tall] of [[30, -1, 34, 120], [70, 1, 46, 150], [-60, 1, 26, 100], [150, -1, 30, 110]]) {
      const m = kit.add(w.scene, new T.PlaneGeometry(wide, tall), fall), wd = lp.w[lp.idx(j.s + ds)]; w.place(m, j.s + ds, sd * (wd + 60 + wide * 0.5), 0); m.position.y = tall / 2 - 4; m.rotateY(sd * 1.15); m.renderOrder = 3;
    } }
}

// natural arches: two leaning trunks meeting over the deck, hung with lights
export function arch(w, g, wd, kit) {
  const R = wd + 12, m = new THREE.MeshStandardMaterial({ color: '#2a1b24', roughness: 0.9 }), beads = [];
  for (const sd of [-1, 1]) {
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(sd * (R + 9), -14, 0), new THREE.Vector3(sd * (R + 4), 26, sd * 3), new THREE.Vector3(-sd * 5, 31 + sd * 1.5, 0));
    const t = new THREE.Mesh(new THREE.TubeGeometry(c, 18, 2.6, 8), m); t.castShadow = true; g.add(t);
    for (let i = 3; i < 16; i++) { const p = c.getPoint(i / 18), len = 3 + ((i * 7) % 5) * 2.2; beads.push(new THREE.Vector3(p.x, p.y - 2.6 - len, p.z + ((i % 3) - 1) * 1.5)); const v = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 4), m); v.position.set(p.x, p.y - 2.6 - len / 2, p.z + ((i % 3) - 1) * 1.5); g.add(v); }
  }
  g.updateMatrixWorld(true); const world = beads.filter((p) => p.y > 15.5).map((p) => p.applyMatrix4(g.matrixWorld)); // keep every bead clear of the ships
  kit.lights(w, world, '#5ff5e0', 3.2, 1.6);
}
