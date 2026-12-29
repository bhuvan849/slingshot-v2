// Uranus, Sideways: the planet that was knocked over. It fills half the sky lying on its side, its dark rings standing
// upright like a hoop, and everything out here lies down with it: needles of ice grow sideways, stations are built
// sideways, and the road rolls over and over until up is only a habit.
import * as THREE from 'three';

export const look = {
  top: '#03131c', mid: '#0e4a58', hor: '#8fe8dc', low: '#0a3a48', sun: '#bff5ea', sunDir: [-0.52, 0.36, -0.72], sunK: 2.6, amb: 1, skyFill: '#7adcd4', groundFill: '#2a7f92',
  stars: 1, band: 0.3, haze: 0.22, aurora: 0.4, aurc: '#4affd0', aurc2: '#ff7ad8', disc: 0.4, fog: 0.00016, fogc: '#5cc0bc', fogY: -140, fogH: 0.005, envK: 1, expo: 0.98, rays: 0.4,
  track: '#0a1c22', edge: '#ecfffb', glow: '#ff8ad2', pad: '#ffe14a', prop: '#dcefee', rock: '#3a6a74', dust: '#d4fff6', deckMirror: 0.74, deckRough: 0.2, deckGlint: 1, streak: '#e2fff8',
  ambient: { color: '#e4fff8', size: 0.12, count: 460, drift: [8, 0.3, 2], twinkle: 1, glow: 1.8, box: 140 },
  ui: '#0a3f4a', ink: '#f0fffc', accent: '#ff8ad2', on: '#2c0019',
};

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, sun = new V(...look.sunDir).normalize(), mid = new T.Box3().setFromPoints(lp.P).getCenter(new V());
  kit.sky(w, look);
  // ---- the planet: pale and almost without a mark, lying with its axis along the horizon; bands run top to bottom
  const world = new T.Group(); world.position.copy(new V(0.56, 0.16, -0.8).normalize().multiplyScalar(5200)); world.rotation.set(0.12, 0.3, 1.38); w.far.add(world); const R0 = 1500;
  const ball = kit.add(world, new T.SphereGeometry(R0, 72, 44), kit.glowMat(w, `vec3 n=normalize(vO),wn=normalize(vN),v=normalize(cameraPosition-vW);float b=ns(vec3(n.y*9.+.2*ns(n*4.),1.,2.));vec3 c=mix(vec3(.3,.72,.76),vec3(.66,.95,.93),b);c=mix(c,vec3(.92,1.,.98),smoothstep(.42,.95,n.y)*.8);c+=vec3(1.)*smoothstep(.72,.86,ns(vec3(n.y*30.,atan(n.z,n.x)*3.,uT*.01)))*.18*smoothstep(.75,.3,abs(n.y));
      float day=smoothstep(-.16,.62,dot(wn,uL)),f=pow(clamp(1.-dot(wn,v),0.,1.),3.);c*=.035+day;c+=vec3(.55,1.,.95)*f*.55*day;gl_FragColor=vec4(mix(c,uHor,smoothstep(.16,-.06,normalize(vW-cameraPosition).y)*.55),1.);`, { uL: { value: sun.clone().multiplyScalar(0.95).add(new V(0.1, 0.25, 0.55)).normalize() }, uHor: w.skyU.uHor }, { pre: 'uniform vec3 uL,uHor;', p: { depthWrite: false, fog: false } })); ball.renderOrder = -8;
  const hoop = kit.add(world, new T.RingGeometry(R0 * 1.32, R0 * 2.1, 160, 1), kit.glowMat(w, `float r=length(vO.xy)/${R0.toFixed(1)};float a=0.;a+=smoothstep(.012,.004,abs(r-1.40))*.5+smoothstep(.010,.003,abs(r-1.50))*.45+smoothstep(.012,.004,abs(r-1.59))*.5+smoothstep(.008,.003,abs(r-1.68))*.4+smoothstep(.03,.008,abs(r-1.86))*1.;a+=.05*smoothstep(1.34,1.5,r)*smoothstep(2.08,1.9,r);
      vec3 p=normalize(vW-cameraPosition);gl_FragColor=vec4(mix(vec3(.5,.8,.82),vec3(1.,.72,.92),smoothstep(1.55,1.86,r))*a*(.7+.5*ns(vec3(vO.xy*.02,1.)))*smoothstep(-.12,.06,p.y),1.);`, {}, { p: { transparent: true, blending: kit.ADD, side: T.DoubleSide, depthWrite: false, fog: false } })); hoop.rotation.x = -Math.PI / 2; hoop.renderOrder = -7;
  kit.body(w, { k: 'ice', dir: [-0.75, 0.42, 0.4], r: 120, c: '#cfd8da', c2: '#7f8f96' }); kit.body(w, { k: 'rock', dir: [-0.5, 0.2, -0.85], r: 66, c: '#b8c4c6', c2: '#ffffff' }); // Miranda and Ariel

  // ---- haze below: one soft sheet, a slow swell in it, bright toward the sun
  const sheet = kit.add(w.scene, new T.CircleGeometry(12000, 64).rotateX(-Math.PI / 2), kit.glowMat(w, `vec3 v=normalize(cameraPosition-vW);float d=distance(vW,cameraPosition);float a=ns(vec3(vW.xz*.0021+uT*.006,1.)),b=ns(vec3(vW.x*.0016-uT*.01,vW.z*.011,4.));vec3 c=mix(vec3(.03,.2,.25),vec3(.24,.62,.62),smoothstep(.25,.85,a*.6+b*.5));c+=vec3(.7,1.,.95)*pow(clamp(dot(normalize(vec3(-v.x,abs(v.y),-v.z)),uS),0.,1.),10.)*.5;gl_FragColor=vec4(mix(c,uH,1.-exp(-d*d*3.4e-8)),1.);`, { uS: { value: sun }, uH: { value: C('#7fd8ce') } }, { pre: 'uniform vec3 uS,uH;', p: { fog: false } })); sheet.position.set(mid.x, -260, mid.z); sheet.frustumCulled = false;

  // ---- needles: bundles of six-sided ice growing sideways, all combed one way, pink light held in the roots
  const lay = (h, r, a, x, y, z) => kit.crystal(h, r, 6).rotateZ(-Math.PI / 2 + a).translate(x, y, z), tuft = kit.merged([lay(1.5, 0.1, 0, 0, 0, 0), lay(1.1, 0.08, 0.13, 0, 0.09, 0.06), lay(1.25, 0.07, -0.1, 0.03, -0.1, -0.05), lay(0.8, 0.06, 0.05, 0.02, 0.02, 0.17), lay(0.9, 0.06, -0.04, 0, -0.03, -0.18), lay(0.6, 0.05, 0.25, 0, 0.17, -0.06), kit.crystal(0.45, 0.13, 6).rotateZ(Math.PI / 2).translate(0.03, 0, 0)]);
  const ice = kit.surface(w, new T.MeshPhysicalMaterial({ color: '#c4f2ee', roughness: 0.07, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.8 }), { key: 'ur-ice', uniforms: { uS: { value: sun } }, fpars: 'uniform vec3 uS;', color: 'diffuseColor.rgb = mix(vec3(.05, .3, .36), vec3(.78, .98, .96), smoothstep(-.1, 1.3, vOp.x)); diffuseColor.rgb *= .8 + .35 * ns(vOp * vec3(3., 14., 14.));',
    final: '{ vec3 v = normalize(cameraPosition - vWp), n = normalize(vWn); float f = pow(1. - abs(dot(n, v)), 3.); outgoingLight += vec3(.4, 1., .95) * f * .55 + vec3(1.) * pow(max(dot(reflect(-v, n), uS), 0.), 70.) * 3.5 + vec3(1.3, .32, .85) * smoothstep(.3, -.15, vOp.x) * (.45 + .35 * sin(uT * 1.3 + vWp.x * .02)); }' });
  kit.instances(w, tuft, ice, kit.around(w, { every: 26, tries: [1, 2, 2][w.q], r: [38, 400], pow: 1.35, flat: 0.75, zone: ['spires', 'station'] }), (o, s) => { const k = Math.min(9 + s.a * s.a * 84, (kit.toTrack(lp, s.x, s.z, s.y) - 28) * 0.62); if (k < 6) return false; o.scale.set(k * (1 + s.b * 0.7), k, k); o.rotation.set(s.rot, 0.35 + (s.c - 0.5) * 0.5, (s.b - 0.5) * 0.3); }, { range: 1900, cast: w.q > 1 });

  // ---- cities built lying down: long blocks side by side, floors running upright, lamps along the keel
  const blk = (l, h, d, x, y, z) => new T.BoxGeometry(l, h, d).translate(x + l / 2 - 1, y, z), town = kit.merged([blk(2.2, 0.26, 0.26, 0, 0, 0), blk(1.7, 0.2, 0.2, 0, 0.27, 0.05), blk(1.35, 0.22, 0.18, 0, -0.27, -0.04), blk(1.9, 0.16, 0.2, 0, 0.04, 0.29), blk(1.1, 0.18, 0.16, 0, 0.1, -0.28), new T.CylinderGeometry(0.62, 0.62, 0.1, 24).rotateZ(1.571).translate(-1.02, 0, 0), new T.CylinderGeometry(0.05, 0.05, 0.9, 6).rotateZ(1.571).translate(1.6, 0, 0)]);
  kit.instances(w, town, kit.std(w, '#2b4a52', { roughness: 0.38, metalness: 0.5 }, { key: 'ur-town', emissive: `if (abs(vWn.x) < 2. && vOp.x > -.95) { vec2 hq = vec2(vOp.x * 17., (abs(vWn.y) > .5 ? vOp.z : vOp.y) * 26.), id = floor(hq), hf = fract(hq), fw = fwidth(hq); float far = smoothstep(.25, .8, max(fw.x, fw.y)), h = hs(vec3(id, 3.)), pane = step(.2, hf.x) * step(hf.x, .8) * step(.25, hf.y) * step(hf.y, .75); totalEmissiveRadiance += mix(mix(vec3(1., .9, .75), vec3(1.4, .4, .95), step(.84, h)) * step(.5, h) * pane, vec3(.3, .25, .24), far) * 1.1; }` }), kit.around(w, { every: 165, tries: 2, r: [72, 420], pow: 1, flat: 0.6 }), (o, s) => { const k = Math.min(26 + s.a * 60, (kit.toTrack(lp, s.x, s.z, s.y) - 30) * 0.42); if (k < 15) return false; o.scale.setScalar(k); o.rotation.set((s.b - 0.5) * 0.4, 0.35 + (s.c - 0.5) * 0.25, 0); }, { range: 2800, cast: w.q > 1 });

  // ---- the standing ring at close quarters: the free flight goes straight through a sheet of ice and dust
  { const fl = lp.flights[0], P = new V(), fr = { R: new V(), T: new V(), U: new V() }, s0 = fl.s + fl.len * 0.5, Rn = w.rand; lp.pos(s0, 0, 0, P, fr); const g = new T.Group(); g.position.copy(P); g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(fr.R.clone().setY(0).normalize(), new V(0, 1, 0), fr.T.clone().setY(0).normalize().negate()));
    const dust = kit.add(g, new T.PlaneGeometry(2600, 2600), kit.glowMat(w, 'float r=length(vO.xy-vec2(0.,-1900.));float b=ns(vec3(r*.03,1.,2.))*.6+ns(vec3(r*.11,4.,1.))*.4;float e=smoothstep(1300.,500.,length(vO.xy)),nr=smoothstep(14.,170.,distance(vW,cameraPosition));gl_FragColor=vec4(mix(vec3(.4,.85,.85),vec3(1.,.55,.85),smoothstep(.4,.8,ns(vec3(r*.006,7.,1.))))*b*b*e*nr*.42*abs(normalize(vN).z*0.+1.),1.);', {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide, fog: false } })); dust.renderOrder = 3; w.scene.add(g); g.updateMatrixWorld(true);
    const list = []; for (let i = 0; i < [220, 420, 700][w.q]; i++) { const a = Rn() * 6.283, r = 40 + Rn() ** 0.8 * 900, v = new V(Math.cos(a) * r, Math.sin(a) * r * 0.8, (Rn() - 0.5) * 44).applyMatrix4(g.matrixWorld); if (v.y < -240) continue; list.push({ s: Math.floor(((a / 6.283) * 5)) * 700, x: v.x, y: v.y, z: v.z, rot: Rn() * 6, a: Rn(), b: Rn(), r }); }
    kit.instances(w, kit.lump(1, 2, 0.8, true, 2), kit.std(w, '#bfe6e6', { roughness: 0.25, metalness: 0.05 }, { key: 'ur-rub', color: 'diffuseColor.rgb *= .55 + .6 * ns(vOp * 2.6);' }), list, (o, s) => { const k = Math.min(1 + s.a ** 4 * 26, (kit.toTrack(lp, s.x, s.z, s.y) - 34) * 0.8); if (k < 0.8) return false; o.scale.set(k, k * (0.7 + s.b * 0.5), k * 0.8); o.rotation.set(s.a * 6, s.rot, s.b * 6); }, { range: 2600, receive: false }); }
  void hdr;
}

// a square gate standing on one corner, turned on its side like everything else
export function arch(w, g, wd, kit) {
  const Q = (wd + 10) * 1.32, m = kit.std(w, look.prop, { roughness: 0.3, metalness: 0.4 }), a = kit.add(g, new THREE.TorusGeometry(Q, 1.5, 4, 4), m); a.position.y = 5; a.castShadow = true;
  const b = kit.add(g, new THREE.TorusGeometry(Q - 2.6, 0.28, 4, 4), new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.8) })); b.position.y = 5;
}
