// Earth, Home Stretch: the one blue sky on the calendar. Meadows and pine woods under snowy peaks, a village at the start,
// a lake that gives it all back, a dam to run along, wind turbines turning on the hills and balloons up for the race.
import * as THREE from 'three';
import { fbm2, noise2, smooth } from '../../util.js';

export const look = {
  top: '#1d5bc8', mid: '#5aa4ec', hor: '#d6ecfb', low: '#86aecb', sun: '#fff0d0', sunDir: [-0.6, 0.5, -0.6], sunK: 3.1, amb: 0.95, skyFill: '#a8ccf4', groundFill: '#6d7f4a',
  stars: 0, haze: 0.3, cloud: 0.62, cloudc: '#ffffff', disc: 0.5, fog: 0.0003, fogc: '#b4d4ee', fogY: 14, fogH: 0.006, envK: 0.85, expo: 0.82, rays: 0.5, glowK: 0.8,
  track: '#1f242e', edge: '#ffffff', glow: '#ff7b3a', pad: '#22d8ff', prop: '#e9edf0', rock: '#8a857c', dust: '#c8b890', deckMirror: 0.5, deckRough: 0.34, deckGlint: 0.6, streak: '#ffffff',
  ambient: { color: '#fffbe0', size: 0.08, count: 300, drift: [2, 0.4, 1], twinkle: 1, glow: 1, box: 100 }, // seeds on the wind
  ui: '#103a70', ink: '#f5fbff', accent: '#ff7b3a', on: '#2a0d00',
};
const LAKE = 6;

export function build(w, kit) {
  const { C } = kit, T = THREE, V = T.Vector3, lp = w.loop, f = w.field;
  kit.sky(w, look); kit.body(w, { k: 'rock', dir: [0.5, 0.42, -0.76], r: 170, c: '#c9d6e4', c2: '#f4f8fc', pale: 1 }); // the Moon, pale by day

  // ---- land: rolling pasture near the road, then foothills, then a ring of real mountains with snow on them
  kit.terrain(w, { base: '#5d8a3a', near: 24, far: 220, rimLift: 1.5, clear: (u, z) => (z === 'lake' ? 40 : z === 'dam' ? 34 : 9),
    height: (x, z, d) => { const far = smooth(180, 900, d), r = 1 - Math.abs(2 * fbm2(x * 0.0021 + 7, z * 0.0021, 4) - 1), lake = 1 - smooth(120, 420, Math.hypot(x - 860, z - 820) - 120 * noise2(x * 0.004, z * 0.004)); return (fbm2(x * 0.0032, z * 0.0032) - 0.28) * 92 + far * (r * r * r * 460 - 40) + noise2(x * 0.02, z * 0.02) * 6 * (1 - far) - lake * 90 * (1 - far * 0.8); },
    uniforms: { uG: { value: C('#3d6b22') }, uY: { value: C('#97a83e') }, uF: { value: C('#1f4423') }, uR: { value: C('#7f7a74') } }, fpars: 'uniform vec3 uG, uY, uF, uR; float snow = 0.;',
    color: `float a = fb(vec3(vWp.xz * .006, 1.)), b = ns(vec3(vWp.xz * .35, 3.)), up = normalize(vWn).y, near = smoothstep(170., 20., distance(vWp, cameraPosition));
      vec3 c = mix(uG, uY, smoothstep(.35, .72, a)); c *= .74 + .5 * b; c = mix(c, uF, smoothstep(.5, .32, a) * smoothstep(20., 60., vWp.y) * .75);
      float fl = hs(floor(vec3(vWp.xz * 1.6, 1.))); if (near > 0.) { vec2 q = fract(vWp.xz * 1.6) - .5; c = mix(c, fl > .97 ? vec3(.95, .3, .22) : fl > .94 ? vec3(1., .9, .35) : vec3(.95), step(.9, fl) * smoothstep(.3, .12, length(q)) * near * smoothstep(.45, .6, a)); }
      c = mix(c, uR * (.6 + .6 * b), smoothstep(.84, .68, up + (b - .5) * .12)); // rock where it is steep
      snow = smoothstep(150., 215., vWp.y + (a - .5) * 130.) * smoothstep(.5, .74, up); c = mix(c, vec3(.93, .96, 1.), snow);
      c = mix(c, vec3(.72, .64, .46) * (.8 + .3 * b), smoothstep(${(LAKE + 5).toFixed(1)}, ${(LAKE + 1.5).toFixed(1)}, vWp.y)); diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = mix(roughnessFactor, .55, snow);' });
  kit.water(w, { y: LAKE, deep: '#0a3a55', shallow: '#2a94a0', ripple: 0.5, speed: 0.8, rough: 0.05, k: 0.95 });

  // ---- woods: pines by the thousand and round-headed trees among them, leaning with the wind
  const bend = kit.sway(0.012, 1.1), leaf = (key, extra = '') => ({ ...bend, key, color: `diffuseColor.rgb *= (.6 + .62 * smoothstep(.1, 1., vOp.y)) * (.8 + .4 * hs(vec3(floor(vWp.xz * .06), 1.)));${extra}` });
  const pine = kit.merged([new T.ConeGeometry(0.27, 0.46, 7, 1, true).translate(0, 0.37, 0), new T.ConeGeometry(0.21, 0.4, 7, 1, true).rotateY(0.4).translate(0, 0.6, 0), new T.ConeGeometry(0.14, 0.34, 7, 1, true).rotateY(0.9).translate(0, 0.83, 0), new T.CylinderGeometry(0.03, 0.045, 0.22, 5, 1, true).translate(0, 0.08, 0)]), round = kit.merged([kit.lump(0.34, 1, 0.5).scale(1, 0.92, 1).translate(0, 0.66, 0), kit.lump(0.22, 1, 0.5, false, 4).translate(0.2, 0.52, 0.1), (() => { const q = new T.CylinderGeometry(0.035, 0.06, 0.44, 6, 1, true).translate(0, 0.2, 0); q.deleteAttribute('uv'); return q; })()]);
  const dry = (s) => s.y > LAKE + 2 && s.y < 190, wood = kit.spots(w, { every: 7, tries: [2, 3, 4][w.q], off: [9, 330], pow: 1.35, tall: 16, keep: (s) => dry(s) && noise2(s.x * 0.009, s.z * 0.009) > (s.zone === 'forest' ? 0.28 : 0.55) });
  const grow = (o, s) => { const k = Math.min(9 + s.a * 15, s.off * 1.1); if (k < 6) return false; o.scale.set(k * (0.8 + s.b * 0.4), k, k * (0.8 + s.b * 0.4)); o.position.y -= 0.4; };
  kit.instances(w, pine, kit.std(w, '#2f5a30', { roughness: 0.92, side: T.DoubleSide }, leaf('ea-pine')), wood.filter((s) => s.c < 0.78), grow, { range: 1500, cast: true }); kit.instances(w, round, kit.std(w, '#5d8c2e', { roughness: 0.9 }, leaf('ea-round', 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.7, .95, .5), step(.8, hs(vec3(floor(vWp.xz * .11), 5.))) * .7);')), wood.filter((s) => s.c >= 0.78), grow, { range: 1200, cast: true });
  kit.along(w, kit.lump(1, 1, 0.6, true), kit.std(w, look.rock, { roughness: 0.95 }), { every: 26, tries: 2, off: [6, 150], pow: 1.6, keep: dry, range: 800, cast: true, place: (o, s) => { const k = 0.7 + s.a * s.a * 4.5; if (s.off < k + 3) return false; o.scale.set(k, k * 0.7, k * 0.85); } });

  // ---- the village: white walls, timber gables, warm windows, a church among them; barns out in the fields
  const roof = (wd, h, d, y) => { const s = new T.Shape([new T.Vector2(-wd / 2, 0), new T.Vector2(wd / 2, 0), new T.Vector2(0, h)]); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, -d / 2); }, wall = kit.std(w, '#f4ecdc', { roughness: 0.85 }, { key: 'ea-wall', color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .26, .15), step(3.1, vOp.y) * .85);', emissive: 'vec2 hq = vec2(abs(vWn.x) > .5 ? vOp.z : vOp.x, vOp.y); vec2 hf = abs(fract(hq / vec2(2.4, 3.)) - .5); float pane = step(hf.x, .17) * step(hf.y, .22); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08, .1, .14), pane); totalEmissiveRadiance += vec3(1., .72, .38) * pane * step(.45, hs(vec3(floor(hq / vec2(2.4, 3.)), floor(vWp.x * .1)))) * .8;' });
  const home = kit.spots(w, { every: 26, tries: 3, off: [16, 120], pow: 1.1, zone: ['village'], tall: 12, keep: dry }).concat(kit.spots(w, { every: 210, tries: 2, off: [22, 160], pow: 1, zone: ['meadow', 'lake', 'forest'], tall: 12, keep: dry })), face = (o, s) => { o.rotation.y = Math.round(s.rot * 2) * 0.785 + 0.2; o.scale.setScalar(0.95 + s.a * 0.45); o.position.y -= 0.6; };
  kit.instances(w, kit.merged([new T.BoxGeometry(9, 6.4, 11).translate(0, 3.2, 0), roof(8.8, 3.6, 10.8, 6.3)]), wall, home, face, { range: 1100, cast: true }); kit.instances(w, kit.merged([new T.BoxGeometry(7.3, 0.4, 13).rotateZ(0.68).translate(-2.6, 8.1, 0), new T.BoxGeometry(7.3, 0.4, 13).rotateZ(-0.68).translate(2.6, 8.1, 0), new T.BoxGeometry(1, 2.4, 1).translate(1.8, 9.2, 2)]), kit.std(w, '#a3432c', { roughness: 0.8 }, { key: 'ea-roof', color: 'diffuseColor.rgb *= .7 + .5 * step(.35, fract(vOp.z * 1.3)) * hs(vec3(floor(vWp.xz * .05), 3.));' }), home, face, { range: 1100, cast: true });
  { const s = kit.spots(w, { every: 60, tries: 4, off: [46, 90], pow: 1, zone: 'village', tall: 40, keep: dry })[0]; if (s) { const c = new T.Group(); kit.add(c, kit.merged([new T.BoxGeometry(12, 11, 22).translate(0, 5.5, 0), new T.BoxGeometry(7, 26, 7).translate(0, 13, -13)]), wall).castShadow = true; kit.add(c, kit.merged([roof(13.4, 7, 23, 11), new T.ConeGeometry(5.6, 15, 4).rotateY(0.785).translate(0, 33.4, -13)]), kit.std(w, '#4a5a68', { roughness: 0.6 })).castShadow = true; c.position.set(s.x, s.y - 1, s.z); c.rotation.y = s.rot; w.scene.add(c); } }

  // ---- the dam: a long pale wall beside the half-pipe, from its rail down to the valley floor
  { const pos = [], uv = [], idx = [], P = new V(), Q = new V(), a = 0.405 * lp.L, b = 0.565 * lp.L; let n = 0; for (const sd of [-1, 1]) for (let s = a; s <= b; s += 9) { const k = lp.sample(s), e = Math.min(1, (s - a) / 90, (b - s) / 90); lp.pos(s, sd * (k.w + 0.6), -1.2, P); lp.pos(s, sd * k.w, 0, Q); const c = lp.P[lp.idx(s)], dx = P.x - c.x, dz = P.z - c.z, l = Math.hypot(dx, dz) || 1, y0 = P.y - 1.5, g = w.ground(P.x + (dx / l) * 24, P.z + (dz / l) * 24) - 8, out = 5 + 17 * e; pos.push(P.x, y0, P.z, P.x + (dx / l) * out, Math.min(g, y0 - 4), P.z + (dz / l) * out); uv.push(s, y0, s, g); if (s > a) idx.push(...(sd > 0 ? [n - 2, n - 1, n, n - 1, n + 1, n] : [n - 2, n, n - 1, n - 1, n, n + 1])); n += 2; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = kit.add(w.scene, g, kit.std(w, '#cfcac0', { roughness: 0.85, side: T.DoubleSide }, { key: 'ea-dam', color: 'float st = ns(vec3(vU.x * .35, vU.y * .02, 1.)); diffuseColor.rgb *= .72 + .35 * st; vec2 jq = abs(fract(vec2(vU.x / 12., vU.y / 6.)) - .5); diffuseColor.rgb *= 1. - .3 * smoothstep(.47, .49, max(jq.x, jq.y)); diffuseColor.rgb *= mix(1., .62, smoothstep(.55, .8, ns(vec3(vU.x * .16, vU.y * .05, 7.))));' })); m.castShadow = m.receiveShadow = true; }

  // ---- wind turbines on the hills: one draw for every mast and one for every rotor, turned in the shader
  const mills = kit.spots(w, { every: 120, tries: 2, off: [60, 420], pow: 1, zone: ['meadow', 'lake', 'forest', 'dam'], tall: 90, keep: (s) => dry(s) && s.b > 0.3 }), aim = (o, s) => { o.rotation.y = 0.6; o.scale.setScalar(0.85 + s.a * 0.5); o.position.y -= 2; }, white = '#f3f6f8';
  kit.instances(w, kit.merged([new T.CylinderGeometry(0.9, 2, 74, 10, 1, true).translate(0, 37, 0), new T.BoxGeometry(3, 3, 8).translate(0, 75, 0)]), kit.std(w, white, { roughness: 0.45 }), mills, aim, { range: 3200, chunk: 900, cast: true }); const blade = (a) => new T.BoxGeometry(2.3, 33, 0.35).translate(0, 18, 0).rotateZ(a);
  kit.instances(w, kit.merged([blade(0), blade(2.094), blade(4.189), new T.SphereGeometry(2, 10, 8)]), kit.std(w, white, { roughness: 0.4 }, { key: 'ea-rotor', vert: 'float ra = uT * 1.5 + instanceMatrix[3].x; float rc = cos(ra), rs = sin(ra); transformed.xy = mat2(rc, rs, -rs, rc) * transformed.xy * vec2(1.) ; transformed += vec3(0., 75., 5.);' }), mills, aim, { range: 3200, chunk: 900, lod: false });

  // ---- balloons over the valley, striped in the colours of the day
  const env = kit.merged([new T.SphereGeometry(1, 22, 16).scale(1, 1.14, 1).translate(0, 2.1, 0), new T.CylinderGeometry(0.3, 0.5, 0.5, 14).translate(0, 0.96, 0)]), basket = kit.merged([new T.BoxGeometry(0.34, 0.26, 0.34), ...[0, 1, 2, 3].map((i) => new T.CylinderGeometry(0.01, 0.01, 0.7, 4).translate(Math.cos(i * 1.57 + 0.78) * 0.2, 0.45, Math.sin(i * 1.57 + 0.78) * 0.2))]), up = [];
  for (const s of kit.spots(w, { every: 210, tries: 2, off: [50, 420], pow: 1, tall: 2 })) up.push(s); const rise = (o, s) => { o.position.y = Math.max(s.y, 0) + 62 + s.b * 130; o.scale.setScalar(9 + s.a * 9); };
  kit.instances(w, env, kit.std(w, '#ffffff', { roughness: 0.6 }, { key: 'ea-env', color: 'float sd = hs(vec3(floor(vWp.xz * .012), 2.)), st = floor(atan(vOp.z, vOp.x) * 2.5465 + 8.); vec3 c1 = sd > .66 ? vec3(1., .3, .12) : sd > .33 ? vec3(.08, .4, .85) : vec3(.95, .72, .08), c2 = sd > .5 ? vec3(1., .95, .85) : vec3(1., .82, .2); diffuseColor.rgb = mod(st, 2.) < 1. ? c1 : c2; diffuseColor.rgb = mix(diffuseColor.rgb, c1 * .5, step(abs(vOp.y - 2.1), .07));' }), up, rise, { range: 3600, chunk: 1500, cast: true }); kit.instances(w, basket, kit.std(w, '#5a3a22', { roughness: 0.9 }), up, rise, { range: 1300 });
}

// a timber gate hung with a strip of orange light
export function arch(w, g, wd, kit) {
  const Q = wd + 5, m = kit.std(w, '#f1f3f4', { roughness: 0.5 }), lit = new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.4) });
  for (const sd of [-1, 1]) { const l = kit.add(g, new THREE.CylinderGeometry(1.3, 1.9, 44, 10), m); l.position.set(sd * Q, 1, 0); l.castShadow = true; }
  const t = kit.add(g, new THREE.TorusGeometry(Q * 1.7, 1.5, 7, 28, 1.26).rotateZ(Math.PI / 2 - 0.63), m); t.position.y = 23 - Q * 1.39; t.castShadow = true; const b = kit.add(g, new THREE.TorusGeometry(Q * 1.7 - 2, 0.24, 5, 28, 1.2).rotateZ(Math.PI / 2 - 0.6), lit); b.position.y = 23 - Q * 1.39;
}
