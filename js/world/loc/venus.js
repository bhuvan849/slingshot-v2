// Venus, Maxwell Pass: a mountain road under a ceiling of gold cloud. The air is so thick that the far ranges melt into it;
// the summits carry a frost of metal; below, rock runs slowly in long canals, and round flat domes swell out of the plain.
import * as THREE from 'three';
import { fbm2, noise2, smooth } from '../../util.js';

export const look = {
  top: '#a35f1c', mid: '#d68a34', hor: '#ffd99a', low: '#6a3a16', sun: '#ffe9bc', sunDir: [0.46, 0.5, -0.66], sunK: 2.5, amb: 1, skyFill: '#e0a860', groundFill: '#7a3a1c',
  stars: 0, haze: 0.5, cloud: 0.85, cloudc: '#e9b362', disc: 0.12, fog: 0.00062, fogc: '#dc9a4e', fogY: 34, fogH: 0.007, envK: 0.8, expo: 0.84, glowK: 0.9,
  track: '#17130f', edge: '#eaff9a', glow: '#b6f53a', pad: '#39e6ff', prop: '#4a3d30', rock: '#6b4a33', dust: '#d8a862', wash: '#c99a5c', deckMirror: 0.6, deckRough: 0.3, deckGlint: 0.8, streak: '#fff0c4',
  ambient: { color: '#f4ffb0', size: 0.09, count: 620, drift: [9, -22, 3], twinkle: 0, glow: 1.2, box: 110 }, // acid drizzle
  ui: '#46240c', ink: '#fff4dc', accent: '#c4f53a', on: '#161f00',
};
const MELT = 6;

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, f = w.field;
  kit.sky(w, look);
  // ---- land: folded plateaus. Two sets of ridges cross each other, as they do there, and the whole is cut into steps
  const fold = (x, z) => { const a = 1 - Math.abs(2 * noise2(x * 0.0062 + z * 0.0021, z * 0.0035) - 1), b = 1 - Math.abs(2 * noise2(x * 0.0026 + 9, z * 0.0068 - x * 0.002) - 1); return a * a * 0.6 + b * b * 0.55; };
  kit.terrain(w, { base: '#7a5136', near: 26, far: 230, rimLift: 1.9, clear: (u) => 11 + 20 * smooth(0.58, 0.63, u) * (1 - smooth(0.79, 0.83, u)),
    height: (x, z, d) => { const u = f.u(x, z), pass = smooth(0.08, 0.16, u) * (1 - smooth(0.46, 0.54, u)), h = fbm2(x * 0.0017 + 4, z * 0.0017) * 150 - 58 + fold(x, z) * (58 + 95 * pass * smooth(60, 260, d)) + pass * smooth(90, 420, d) * 120, q = h / 17, i = Math.floor(q), t = q - i; return (i + smooth(0.25, 0.9, t)) * 17; },
    uniforms: { uA: { value: C('#3c241a') }, uB: { value: C('#a86a3a') }, uM: { value: C('#fff0cc') }, uS: { value: C('#d9b43c') } }, fpars: 'uniform vec3 uA, uB, uM, uS; float fr = 0.;',
    color: `float a = fb(vec3(vWp.xz * .011, 1.)), b = ns(vec3(vWp.xz * .42, 3.)), up = normalize(vWn).y; vec3 c = mix(uA, uB, smoothstep(.28, .72, a + (up - .8) * .5)); c *= .78 + .4 * b;
      c = mix(c, uS, smoothstep(.62, .78, a) * smoothstep(.8, .95, up) * .55); // sulphur settles on the flats
      fr = smoothstep(78., 128., vWp.y + (a - .5) * 60.) * smoothstep(.62, .86, up + (b - .5) * .2); c = mix(c, uM, fr * .85);
      c = mix(c, uA * .5, smoothstep(${(MELT + 9).toFixed(1)}, ${(MELT + 1).toFixed(1)}, vWp.y)); diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = mix(roughnessFactor, .28, fr);', emissive: `totalEmissiveRadiance += vec3(1.1, .3, .04) * smoothstep(${(MELT + 7).toFixed(1)}, ${MELT.toFixed(1)}, vWp.y) * (.35 + .65 * b) * .7;` });
  // ---- the canals: melted rock under a skin that keeps cracking
  w.sea = MELT; const melt = kit.add(w.scene, new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), kit.glowMat(w, `vec2 p=vW.xz*.03+vec2(uT*.02,-uT*.05);float a=ns(vec3(p,uT*.03)),b=ns(vec3(p*2.7+a*1.5,uT*.06+4.));float cr=smoothstep(.2,.0,abs(2.*a-1.))+.7*smoothstep(.16,.0,abs(2.*b-1.));float d=distance(vW,cameraPosition);
      vec3 c=mix(vec3(.07,.022,.012),vec3(.24,.05,.012),b)+mix(vec3(1.3,.3,.03),vec3(1.7,.95,.2),smoothstep(.6,1.5,cr))*cr*smoothstep(.2,.7,ns(vec3(p*.35,9.)));gl_FragColor=vec4(mix(c,uH,1.-exp(-d*d*4.4e-7)),1.);`, { uH: { value: C(look.fogc) } }, { pre: 'uniform vec3 uH;', p: { fog: false } })); melt.position.set(f.mid.x, MELT, f.mid.z); melt.frustumCulled = false; melt.material.userData.turn = 9;

  // ---- pancake domes: flat, steep-sided, cracked across the top
  const prof = [[0, 0.17], [0.35, 0.185], [0.7, 0.17], [0.9, 0.12], [1, 0.03], [1.02, -0.2]].map(([x, y]) => new T.Vector2(x, y)), cake = new T.LatheGeometry(prof, 40), rock = kit.std(w, '#8a5a3a', { roughness: 0.9 }, { key: 've-cake', color: 'float r = length(vOp.xz), an = atan(vOp.z, vOp.x), k1 = ns(vec3(vOp.xz * 5., 1.)); diffuseColor.rgb *= .62 + .6 * k1; float crk = smoothstep(.07, .0, abs(ns(vec3(cos(an) * 3., sin(an) * 3., r * 1.2)) - .5)) * step(vOp.y, .19) * smoothstep(1.02, .8, r); diffuseColor.rgb *= 1. - .7 * crk; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.85, .66, .2), smoothstep(.55, .75, k1) * smoothstep(.95, .6, r) * .5);', emissive: 'totalEmissiveRadiance += vec3(1.5, .4, .05) * smoothstep(.03, .0, abs(ns(vec3(cos(atan(vOp.z, vOp.x)) * 3., sin(atan(vOp.z, vOp.x)) * 3., length(vOp.xz) * 1.2)) - .5)) * smoothstep(.62, .2, length(vOp.xz)) * 1.2;' });
  kit.instances(w, cake, rock, kit.spots(w, { every: 150, tries: 2, off: [70, 520], pow: 1.1, tall: 14 }), (o, s) => { const k = Math.min(36 + s.a * 120, (kit.toTrack(lp, s.x, s.z) - 28) * 0.9); if (k < 24 || s.y < MELT + 2) return false; o.scale.set(k, k * (0.7 + s.b * 0.5), k); }, { range: 2600, chunk: 900 });

  // ---- leaning stacks of slabs, tipped the way the wind blows
  const slab = kit.merged([0, 1, 2, 3, 4].map((i) => kit.lump(1, 1, 0.5, true, i * 3.1).scale(1 - i * 0.13, 0.17, 0.8 - i * 0.1).rotateY(i * 0.8).translate(i * 0.13, i * 0.27 - 0.05, i * 0.04)));
  kit.along(w, slab, kit.std(w, look.rock, { roughness: 0.92 }, { key: 've-slab', color: 'diffuseColor.rgb *= .68 + .55 * ns(vWp * .45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .84, .62), smoothstep(80., 125., vWp.y) * smoothstep(.5, .85, normalize(vWn).y) * .8);' }), { every: 10, tries: w.q > 1 ? 3 : 2, off: [6, 210], pow: 1.8, range: 1300, cast: true, place: (o, s) => { const k = 1.6 + s.a * s.a * 12; if (s.off < k + 4 || s.y < MELT + 1) return false; o.scale.set(k, k * (0.8 + s.b * 0.7), k); o.position.y -= k * 0.1; } });

  // ---- the works: tall pressure towers with a lit window ring, joined to nothing; they sieve the air
  const tower = kit.merged([new T.CylinderGeometry(0.16, 0.26, 0.5, 14).translate(0, 0.25, 0), new T.SphereGeometry(0.3, 20, 14).translate(0, 0.62, 0), new T.CylinderGeometry(0.1, 0.16, 0.35, 12).translate(0, 1, 0), new T.TorusGeometry(0.36, 0.03, 6, 26).rotateX(Math.PI / 2).translate(0, 0.62, 0), ...[0, 1, 2, 3].map((i) => new T.CylinderGeometry(0.02, 0.03, 0.62, 6).rotateX(0.35).translate(0, 0.3, 0.3).rotateY(i * 1.571))]);
  const at = kit.spots(w, { every: 120, tries: 2, off: [34, 170], pow: 1.1, zone: ['base', 'domes', 'canal', 'tessera'], tall: 60 }), up = (o, s) => { const k = Math.min(30 + s.a * 46, s.off * 1.1); if (s.y < MELT) o.position.y = MELT - 2; o.scale.setScalar(k); };
  kit.instances(w, tower, kit.std(w, '#5a4a3a', { metalness: 0.75, roughness: 0.42 }, { key: 've-tower', color: 'diffuseColor.rgb *= .7 + .5 * ns(vOp * vec3(9., 3., 9.));' }), at, up, { range: 2200, cast: true });
  kit.instances(w, kit.merged([new T.CylinderGeometry(0.303, 0.303, 0.05, 24, 1, true).translate(0, 0.62, 0), new T.CylinderGeometry(0.105, 0.105, 0.03, 12).translate(0, 1.15, 0)]), kit.glowMat(w, 'float p=step(.22,fract(vUv.x*22.));gl_FragColor=vec4(uC*(.25+1.7*p),1.);', { uC: { value: C(look.accent) } }, { pre: 'uniform vec3 uC;' }), at, up, { range: 2200, receive: false });
  // ---- cities afloat in the upper air, where it is cool enough to open a window: discs under clusters of gasbags
  const city = kit.merged([new T.CylinderGeometry(1, 0.5, 0.16, 28), new T.CylinderGeometry(0.4, 0.16, 0.3, 14).translate(0, -0.2, 0), ...[0, 1, 2, 3, 4, 5].map((i) => new T.SphereGeometry(0.36, 16, 12).translate(Math.cos(i * 1.047) * 0.66, 0.62, Math.sin(i * 1.047) * 0.66)), new T.SphereGeometry(0.5, 18, 14).translate(0, 0.86, 0)]), aloft = [[-0.7, 0.5, 1250, 0.2], [0.8, -0.6, 1500, 0.8], [0.15, 1, 1350, 0.5], [-0.9, -0.7, 1700, 0.9]].map(([x, z, r, a], i) => ({ s: i * 900, x: f.mid.x + x * r, y: 330 + a * 120, z: f.mid.z + z * r, rot: a * 6, a }));
  kit.instances(w, city, kit.std(w, '#f0dfc0', { roughness: 0.45 }, { key: 've-city', emissive: 'float wd = step(.4, fract(atan(vOp.z, vOp.x) * 14.)) * step(abs(vOp.y - .01), .045) * step(.52, length(vOp.xz)); totalEmissiveRadiance += vec3(1.2, .95, .55) * wd;' }), aloft, (o, s) => { o.scale.setScalar(90 + s.a * 60); }, { range: 6000, chunk: 9000, receive: false }); void hdr;
}

// a gate of two leaning slabs with a bar of acid-green light between
export function arch(w, g, wd, kit) {
  const Q = wd + 6, m = kit.std(w, '#4a3a2c', { roughness: 0.7, metalness: 0.4 }), lit = new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.5) });
  for (const sd of [-1, 1]) { const l = kit.add(g, new THREE.CylinderGeometry(1.6, 4.4, 40, 5), m); l.position.set(sd * (Q + 1), 4, 0); l.rotation.z = sd * 0.16; l.castShadow = true; const s = kit.add(g, new THREE.BoxGeometry(0.3, 22, 0.4), lit); s.position.set(sd * (Q - 2.5), 9, 1.6); s.rotation.z = sd * 0.16; }
  const t = kit.add(g, new THREE.BoxGeometry(Q * 2 + 6, 2.6, 4.4), m); t.position.y = 22.5; t.castShadow = true; const b = kit.add(g, new THREE.BoxGeometry(Q * 2 - 4, 0.3, 0.4), lit); b.position.set(0, 20.9, 1.9);
}
