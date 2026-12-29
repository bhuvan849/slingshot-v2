// Pluto, Last Light: the far end of the map. The Sun is only the brightest star, blue haze lies in thin sheets over the
// horizon, and Charon hangs where it always hangs. The lap crosses the Heart, a plain of soft pale ice that has cracked
// into great tiles, winds between mountains of water ice afloat in it, and comes home over old red highlands.
import * as THREE from 'three';
import { fbm2, noise2, smooth } from '../../util.js';

export const look = {
  top: '#02030b', mid: '#0f1a3c', hor: '#6f9fe0', low: '#1c1a34', sun: '#d6e0ff', sunDir: [0.6, 0.23, -0.74], sunK: 3, amb: 0.95, skyFill: '#7f9fe0', groundFill: '#a88a9a',
  stars: 1.35, band: 0.55, haze: 0.34, disc: 0.9, fog: 0.00024, fogc: '#5a83c8', fogY: 6, fogH: 0.03, envK: 0.95, expo: 1.05, rays: 0.3,
  track: '#12131f', edge: '#ffe6d2', glow: '#ffb48a', pad: '#58ecff', prop: '#d8d4e0', rock: '#8a94ae', dust: '#f0e4e4', wash: '#e8dce4', deckMirror: 0.66, deckRough: 0.24, deckGlint: 0.9, streak: '#e6ecff',
  ambient: { color: '#eef0ff', size: 0.09, count: 420, drift: [0.5, -0.8, 0.3], twinkle: 1, glow: 1.6, box: 130 }, // the air itself, snowing out
  ui: '#20244e', ink: '#f6f3ff', accent: '#ffb48a', on: '#2a1000',
};

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, f = w.field, sun = new V(...look.sunDir).normalize();
  kit.sky(w, look);
  kit.body(w, { k: 'rock', dir: [-0.5, 0.4, -0.76], r: 860, c: '#8b8a93', c2: '#c4c0c4', haze: 0.55, tilt: 0.5 }); // Charon, three times as wide as any moon should be
  { const st = kit.glow('#fff0d4', 520, 1.6); st.position.copy(sun).multiplyScalar(5000); st.renderOrder = -6; w.far.add(st); } // the Sun, a star with a name
  // ---- haze in layers: a stack of thin bright lines above the horizon
  { const h = kit.add(w.far, new T.CylinderGeometry(5400, 5400, 1500, 64, 1, true).translate(0, 640, 0), kit.glowMat(w, 'float y=vUv.y;float l=pow(.5+.5*sin(y*46.+.6*ns(vec3(vO.xz*.0009,uT*.01))),3.)*.5+.5;float sd=max(dot(normalize(vW-cameraPosition),uS),0.);gl_FragColor=vec4(mix(vec3(.16,.3,.62),vec3(.7,.72,.9),pow(sd,3.))*l*exp(-y*5.2)*.62*smoothstep(0.,.04,y),1.);', { uS: { value: sun } }, { pre: 'uniform vec3 uS;', p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.BackSide, fog: false } })); h.renderOrder = -6.5; h.frustumCulled = false; }

  // ---- land: the Heart is nearly flat; its tiles are drawn in the shader (the nearest two of a scatter of points: where
  // they are equally near, there is a trough). Toward the highlands it breaks up and turns rust red.
  const high = (x, z) => smooth(380, 760, z + (noise2(x * 0.0024, z * 0.0024) - 0.5) * 420);
  kit.terrain(w, { base: '#d9cfd4', near: 26, far: 240, rimLift: 1.6, clear: (u) => 8 + 26 * smooth(0.7, 0.74, u) * (1 - smooth(0.83, 0.87, u)),
    height: (x, z) => { const h = high(x, z), r = 1 - Math.abs(2 * fbm2(x * 0.0026 + 3, z * 0.0026, 4) - 1); return 2 + fbm2(x * 0.003, z * 0.003) * 16 + h * (r * r * 210 - 20) + h * (noise2(x * 0.017, z * 0.017) - 0.5) * 26; },
    uniforms: { uA: { value: C('#efe2dc') }, uB: { value: C('#b9b4cc') }, uR: { value: C('#7a3626') }, uK: { value: C('#3c1a1c') } }, fpars: `uniform vec3 uA, uB, uR, uK; float trough = 0., red = 0.; vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }`,
    color: `red = smoothstep(430., 700., vWp.z + (ns(vec3(vWp.xz * .006, 2.)) - .5) * 360.); float b = ns(vec3(vWp.xz * .3, 3.)), a = ns(vec3(vWp.xz * .02, 1.)); vec3 c = mix(uB, uA, .25 + .55 * a + .2 * b);
      if (red < .99) { vec2 p = vWp.xz / 58. + (a - .5) * .5, i = floor(p), q = p - i; float d1 = 9., d2 = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + h2(i + g) * .86 + .07 - q; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
        float e = sqrt(d2) - sqrt(d1); trough = smoothstep(.13, .02, e) * (1. - red); c = mix(c, uB * vec3(.42, .5, .78), trough * .8); c *= 1. + .1 * smoothstep(.13, .3, e) * smoothstep(.55, .3, e); }
      vec3 rr = mix(uK, uR, smoothstep(.25, .75, a + (b - .5) * .4)); rr = mix(rr, uA, smoothstep(.55, .8, normalize(vWn).y * .5 + ns(vec3(vWp.xz * .035, 9.)) * .6) * .55); diffuseColor.rgb = mix(c, rr, red);`,
    rough: 'roughnessFactor = mix(.5, .95, red);', emissive: 'totalEmissiveRadiance += vec3(.14, .3, .7) * trough * .3;' });

  // ---- mountains of water ice, broken loose and floating in the softer stuff: big tilted blocks in heaps
  const chunk = (r, sd) => { const g = new T.BoxGeometry(r, r * 1.25, r * 0.85, 2, 2, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.42 * (noise2(x * 2.1 / r + sd, y * 1.7 / r + z * 2.3 / r + sd * 2) - 0.5); p.setXYZ(i, x * k * (1 - 0.32 * (y / r)), y * k, z * k * (1 - 0.28 * (y / r))); } const q = g.toNonIndexed(); q.computeVertexNormals(); q.deleteAttribute('uv'); return q; };
  const berg = kit.merged([chunk(1, 1).rotateZ(0.16).translate(0, 0.4, 0), chunk(0.66, 2).rotateZ(-0.34).rotateY(0.7).translate(0.62, 0.22, 0.2), chunk(0.52, 3).rotateX(0.4).translate(-0.5, 0.16, 0.42), chunk(0.42, 4).rotateZ(0.5).translate(0.2, 0.12, -0.58), chunk(0.34, 5).rotateY(1).translate(-0.72, 0.08, -0.3)]);
  const blue = kit.surface(w, new T.MeshPhysicalMaterial({ color: '#c6d4ec', roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.2 }), { key: 'pl-berg', color: 'float ly = ns(vec3(vWp.x * .03, vWp.y * .32, vWp.z * .03)), kk = ns(vOp * 4.); diffuseColor.rgb = mix(vec3(.36, .46, .66), vec3(.94, .95, 1.), smoothstep(.2, .8, ly * .6 + kk * .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .87, .88), smoothstep(.55, .85, normalize(vWn).y) * .8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.48, .22, .17), smoothstep(.62, .8, kk) * .4);', emissive: 'totalEmissiveRadiance += vec3(.08, .2, .5) * smoothstep(.35, 0., vOp.y) * .5;' });
  const heap = kit.spots(w, { every: 34, tries: 2, off: [26, 430], pow: 1.2, tall: 26, zone: ['bergs', 'heart', 'station'], keep: (s) => s.zone === 'bergs' || s.c > 0.62 });
  kit.instances(w, berg, blue, heap, (o, s) => { const k = Math.min(12 + s.a * s.a * 95, (kit.toTrack(lp, s.x, s.z) - 24) * 0.7); if (k < 8) return false; o.scale.set(k, k * (0.75 + s.b * 0.7), k); o.position.y -= k * 0.08; o.rotation.z = (s.c - 0.5) * 0.2; }, { range: 2400, cast: true, chunk: 700 });
  kit.along(w, kit.lump(1, 1, 0.7, true), kit.std(w, '#a59aa8', { roughness: 0.8 }, { key: 'pl-stone', color: 'float rd = smoothstep(430., 700., vWp.z); diffuseColor.rgb = mix(vec3(.72, .76, .9), vec3(.42, .19, .15), rd) * (.7 + .5 * ns(vOp * 3.));' }), { every: 13, tries: 2, off: [6, 190], pow: 1.7, range: 1000, cast: true, place: (o, s) => { const k = 0.7 + s.a * s.a * 7; if (s.off < k + 3) return false; o.scale.set(k, k * (0.6 + s.b * 0.5), k * 0.85); o.rotation.set(s.a * 6, s.rot, s.b * 6); } });

  // ---- blades: fins of frozen air on the high ground, tall as houses, all facing the same way
  const fin = kit.merged([0, 1, 2, 3].map((i) => new T.ConeGeometry(0.5, 1 - i * 0.14, 4, 1).scale(0.22, 1, 1.15).translate(i * 0.34 - 0.5, 0.45 - i * 0.07, (i % 2) * 0.3)));
  kit.along(w, fin, kit.phys(w, '#f0dcd8', { roughness: 0.3, clearcoat: 0.6 }, { key: 'pl-fin', color: 'diffuseColor.rgb = mix(vec3(.55, .28, .24), vec3(1., .94, .94), smoothstep(-.05, .55, vOp.y));' }), { every: 9, tries: w.q > 1 ? 3 : 2, off: [8, 200], pow: 1.4, zone: 'highland', tall: 10, range: 1200, cast: true, place: (o, s) => { const k = 4 + s.a * 15; if (s.off < k * 0.8 + 4) return false; o.scale.set(k, k * (0.9 + s.b), k); o.rotation.y = 0.9 + (s.c - 0.5) * 0.35; } });

  // ---- lanterns: small warm huts on legs, a long way from each other, each with a dish turned home
  const hut = kit.merged([new T.SphereGeometry(1, 16, 8, 0, 6.2832, 0, 1.571).translate(0, 1.2, 0), new T.CylinderGeometry(1, 0.8, 0.5, 16).translate(0, 0.95, 0), ...[0, 1, 2, 3].map((i) => new T.CylinderGeometry(0.06, 0.09, 1.6, 5).rotateX(0.35).translate(0, 0.1, 0.85).rotateY(i * 1.571)), new T.CylinderGeometry(0.03, 0.03, 1.5, 5).translate(0.7, 2.2, 0), new T.SphereGeometry(0.5, 14, 6, 0, 6.2832, 0, 0.9).rotateZ(2.4).translate(1, 3.2, 0)]), at = kit.spots(w, { every: 130, tries: 2, off: [16, 90], pow: 1.1, tall: 12 }), k0 = (o, s) => { o.scale.setScalar(4 + s.a * 3); o.position.y += 1; };
  kit.instances(w, hut, kit.std(w, look.prop, { roughness: 0.5, metalness: 0.2 }), at, k0, { range: 1500, cast: true }); kit.instances(w, new T.CylinderGeometry(1.005, 0.93, 0.26, 20, 1, true).translate(0, 1.06, 0), kit.glowMat(w, 'gl_FragColor=vec4(vec3(1.7,.92,.42)*(.4+.9*step(.3,fract(vUv.x*12.))),1.);'), at, k0, { range: 1500, receive: false }); for (const s of at.slice(0, 24)) if (s.b > 0.5) { const g = kit.glow('#ffb070', 46, 0.7); g.position.set(s.x, s.y + 7, s.z); w.scene.add(g); }
  void hdr; void f;
}

// a thin crescent over the road, like the last of the light on a rim
export function arch(w, g, wd, kit) {
  const Q = wd + 8, m = kit.std(w, look.prop, { roughness: 0.36, metalness: 0.35 }), s = new THREE.Shape(); s.absarc(0, 0, Q + 5, -0.32, Math.PI + 0.32, false); s.absarc(0, -4.5, Q, Math.PI + 0.12, -0.12, true);
  const a = kit.add(g, new THREE.ExtrudeGeometry(s, { depth: 2.4, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -1.2), m); a.castShadow = true; const b = kit.add(g, new THREE.TorusGeometry(Q + 0.4, 0.24, 5, 44, Math.PI + 0.1).rotateZ(-0.05), new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.7) })); b.position.set(0, -4.5, 1.5);
}
