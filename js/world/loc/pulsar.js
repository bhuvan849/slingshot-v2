// Vela, Lighthouse: a circuit round a neutron star, twenty kilometres of dead sun spinning so fast that its two beams
// sweep the road like a lighthouse. Its magnetic field shows as threads of light; pulses run out along the plane below.
import * as THREE from 'three';

export const look = {
  top: '#04020e', mid: '#0d0628', hor: '#2c0d4c', low: '#0b0420', sun: '#dfe0ff', sunDir: [0.1, 0.5, -0.86], sunK: 2.2, amb: 0.9, skyFill: '#5a4ac0', groundFill: '#8a2a90',
  stars: 1.3, band: 0.5, neb: 0.34, nebc: '#7a1f9c', nebc2: '#1c55c8', haze: 0.1, disc: 0, fog: 0.00012, fogc: '#1a0a38', envK: 1.15, expo: 1, rays: 0, glowK: 1.1, posterSky: '#7a2aa0',
  track: '#0a0716', edge: '#b88aff', glow: '#a66bff', pad: '#45f0ff', prop: '#2a2340', rock: '#33294e', deckMirror: 0.8, deckRough: 0.18, deckMetal: 0.45, deckGlint: 1, accent: '#ff5fd2', streak: '#dcc8ff',
  ambient: { color: '#d9b8ff', size: 0.13, count: 460, drift: [0.5, 0.1, 0.4], twinkle: 1, glow: 2, box: 160 },
  ui: '#1d1040', ink: '#f6efff', on: '#23001a',
};

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop; kit.sky(w, look);
  const spin = 0.85, beat = `float beat=pow(.5+.5*cos(uT*${(spin * 2).toFixed(2)}),8.);`; // the clock everything here keeps time with
  // ---- the star itself, at the middle of the circuit
  const star = new T.Group(); w.scene.add(star); star.position.y = 30;
  kit.add(star, new T.SphereGeometry(34, 40, 24), kit.glowMat(w, 'vec3 n=normalize(vO);float a=ns(n*7.+uT*.6),f=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),2.);gl_FragColor=vec4(mix(vec3(1.6,1.7,2.4),vec3(3.4,3.2,4.),a)+vec3(1.5,.5,2.6)*f,1.);', {}, { p: { fog: false } }));
  const h1 = kit.glow('#b9a8ff', 420, 1.1), h2 = kit.glow('#ff5fd2', 1100, 0.28); star.add(h1, h2);
  // ---- the beams: long soft cones from the magnetic poles, tipped away from the axis it spins on
  const L = 3200, cone = new T.CylinderGeometry(170, 7, L, 40, 1, true).translate(0, L / 2 + 20, 0).rotateX(Math.PI / 2 - 0.13);
  const ray = kit.glowMat(w, 'float y=vUv.y,e=abs(dot(normalize(vN),normalize(cameraPosition-vW)));float n=.7+.5*ns(vec3(vUv.x*12.,y*9.-uT*5.,1.));float near=smoothstep(160.,1100.,distance(vW,cameraPosition));gl_FragColor=vec4(mix(vec3(.75,.8,1.3),vec3(.95,.35,1.1),smoothstep(0.,.5,y))*pow(e,3.)*pow(1.-y,1.7)*n*.5*near,1.);', {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide, fog: false } });
  const beams = new T.Group(); star.add(beams); for (const a of [0, Math.PI]) { const m = kit.add(beams, cone, ray); m.rotation.y = a; if (a) m.rotation.set(0, a, 0); m.renderOrder = 4; m.frustumCulled = false; }
  // ---- field lines: r = L sin2(latitude), a bundle of them, with sparks running along
  const pts = [], wire = []; for (let i = 0; i < 16; i++) { const az = (i / 16) * 6.283, R = [430, 1500, 2300][i % 3]; const path = []; for (let k = 2; k <= 46; k++) { const th = (k / 48) * Math.PI, r = R * Math.sin(th) ** 2; path.push(new V(Math.cos(az) * r * Math.sin(th), r * Math.cos(th) * 1.15, Math.sin(az) * r * Math.sin(th))); } pts.push(path); wire.push(new T.TubeGeometry(new T.CatmullRomCurve3(path), 70, [0.7, 1.5, 2][i % 3], 4)); }
  const field = kit.add(star, kit.merged(wire), kit.glowMat(w, `${beat}float q=pow(.5+.5*sin(vUv.x*50.-uT*5.+vO.x*.004),14.);gl_FragColor=vec4(mix(vec3(.32,.16,.95),vec3(1.,.3,.85),vUv.x)*(.16+.12*beat+1.5*q)*smoothstep(90.,520.,distance(vW,cameraPosition)),1.);`, {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } })); field.rotation.set(0.16, 0, 0.1); field.renderOrder = 3; field.frustumCulled = false;
  w.tick.push((t, cam) => { beams.rotation.y = t * spin; const d = cam ? cam.position.distanceTo(star.position) : 900; h1.scale.setScalar(420 * (1 + 0.12 * Math.cos(t * spin * 2))); h2.material.opacity = Math.min(1, d / 700); });
  // ---- the plane below: rings of charged dust, a pulse running outward each half turn, and a grid to give the height scale
  const plane = kit.add(w.scene, new T.CircleGeometry(4200, 96).rotateX(-Math.PI / 2), kit.glowMat(w, `float r=length(vW.xz),a=atan(vW.z,vW.x),d=distance(vW,cameraPosition);
      float ph=r/260.-uT*${(spin / Math.PI).toFixed(4)}*3.2;float wave=pow(.5+.5*sin(ph*6.283),18.);float dust=fb(vec3(cos(a+r*.0016)*r*.004,sin(a+r*.0016)*r*.004,uT*.02));
      vec2 g=vec2(r/70.,a*28.),f=abs(fract(g)-.5),fw=fwidth(g)+1e-4;float ln=(1.-smoothstep(0.,1.6,(.5-f.x)/fw.x))*smoothstep(.6,.1,fw.x)+(1.-smoothstep(0.,1.6,(.5-f.y)/fw.y))*smoothstep(.6,.1,fw.y);
      vec3 c=mix(vec3(.2,.08,.62),vec3(.85,.18,.7),smoothstep(300.,2200.,r));float fade=smoothstep(4200.,1400.,r)*smoothstep(60.,240.,r);
      gl_FragColor=vec4(c*(.5*ln*(.3+dust)+wave*(.35+1.1*dust)+.22*dust*dust)*fade*exp(-d*.0002),1.);`, {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide, fog: false } })); plane.position.y = -260; plane.renderOrder = 2; plane.frustumCulled = false;

  // ---- shards of a planet that did not survive: black glass with lit cracks
  const dark = kit.surface(w, new T.MeshStandardMaterial({ color: '#0d0a18', roughness: 0.12, metalness: 0.75, envMapIntensity: 1.6 }), { key: 'pu-shard', uniforms: { uC: { value: C('#b06bff') }, uD: { value: C('#ff5fd2') } }, fpars: 'uniform vec3 uC, uD;', emissive: `{ ${beat} float cr = smoothstep(.035, .0, abs(ns(vOp * vec3(3., 1.4, 3.) + 4.) + .35 * ns(vOp * 9.) - .66)); totalEmissiveRadiance += mix(uC, uD, vOp.y) * cr * (1. + 2.2 * beat); }` });
  const shard = kit.merged([kit.crystal(1, 0.2, 5).translate(0, -0.5, 0), kit.crystal(0.7, 0.13, 4).rotateZ(0.5).translate(0.16, -0.4, 0.05), kit.crystal(1, 0.2, 5).rotateX(Math.PI).scale(1, 0.45, 1).translate(0, -0.49, 0)]);
  kit.instances(w, shard, dark, kit.around(w, { every: 30, tries: 2, r: [36, 520], pow: 1.6, flat: 0.8 }), (o, s) => { const k = Math.min(16 + s.a * s.a * 150, (kit.toTrack(lp, s.x, s.z, s.y) - 34) * 1.25); if (k < 8) return false; o.scale.set(k * (0.8 + s.b * 0.8), k, k * (0.8 + s.c * 0.8)); o.rotation.set((s.b - 0.5) * 0.9, s.rot, (s.c - 0.5) * 0.9); }, { range: 2200, cast: w.q > 1 });
  // ---- light buoys in pairs beside the deck, flashing on the beat
  kit.instances(w, new T.OctahedronGeometry(1.5, 0).scale(1, 2.6, 1), kit.glowMat(w, `${beat}gl_FragColor=vec4(mix(vec3(.6,.35,1.3),vec3(1.4,.5,1.2),.5+.5*normalize(vO).y)*(.5+2.4*beat),1.);`), Array.from({ length: Math.floor(lp.L / 90) * 2 }, (_, i) => ({ s: 45 + Math.floor(i / 2) * 90, side: i % 2 ? 1 : -1 })), (o, s) => { const q = lp.sample(s.s); if (q.fly) return false; w.place(o, s.s, s.side * (q.w + 14), 5); return true; }, { range: 1100, receive: false });
}

// a triangle of light, point up
export function arch(w, g, wd, kit) {
  const R = wd + 20, m = kit.std(w, look.prop, { roughness: 0.25, metalness: 0.8 }), a = kit.add(g, new THREE.TorusGeometry(R, 1.5, 4, 3).rotateZ(Math.PI / 2), m); a.position.y = 14; a.castShadow = true;
  const b = kit.add(g, new THREE.TorusGeometry(R - 2.6, 0.3, 4, 3).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: kit.hdr(look.accent, 2.8) })); b.position.y = 14;
}
