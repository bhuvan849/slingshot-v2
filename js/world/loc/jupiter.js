// Jupiter, Eye of the Storm: the lap runs round the inside of the Great Red Spot. The cloud floor is one enormous
// whirlpool that falls away toward a bright eye in the middle; cloud walls stand along the road, lit from within, and
// creatures the size of airships graze between them.
import * as THREE from 'three';
import { noise2 } from '../../util.js';

export const look = {
  top: '#24101e', mid: '#8c4630', hor: '#f7cf98', low: '#5c2014', sun: '#ffe6c0', sunDir: [0.58, 0.4, -0.62], sunK: 2.9, amb: 1.05, skyFill: '#e0a070', groundFill: '#a04024',
  stars: 0.35, haze: 0.4, cloud: 0.55, cloudc: '#f0cfa0', disc: 0.3, fog: 0.00022, fogc: '#d08a58', fogY: -200, fogH: 0.004, envK: 0.9, expo: 0.92, rays: 0.5,
  track: '#17100f', edge: '#fff2da', glow: '#ffc76a', pad: '#3fe4ff', prop: '#e8d8c0', rock: '#a8674a', dust: '#ecc296', deckMirror: 0.68, deckRough: 0.25, deckGlint: 0.8, streak: '#ffe9cc',
  ambient: { color: '#ffe2b8', size: 0.13, count: 560, drift: [12, -3, 6], twinkle: 0, glow: 1.3, box: 130 },
  ui: '#4c1a10', ink: '#fff3e2', accent: '#ff8a4a', on: '#260a00',
};

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, sun = new V(...look.sunDir).normalize();
  kit.sky(w, look);
  kit.body(w, { k: 'rock', dir: [-0.62, 0.34, -0.7], r: 210, c: '#d8b83e', c2: '#fff2b0', haze: 0.4 }); kit.body(w, { k: 'ice', dir: [-0.16, 0.6, -0.8], r: 95, c: '#e8ddcc', c2: '#a86a48' }); kit.body(w, { k: 'rock', dir: [0.8, 0.3, 0.52], r: 150, c: '#8d7a6c', c2: '#d8ccc0', haze: 0.4 }); // Io, Europa, Ganymede

  // ---- the storm: a wide funnel. Its colours are streaks of noise read in coordinates that wind up toward the middle, so
  // the whole floor turns as one while the bands inside it stretch into spirals.
  const dip = (r) => -150 - 560 * Math.exp(-((r / 430) ** 2)) - 60 * Math.exp(-(((r - 1700) / 500) ** 2)), rings = [44, 60, 80][w.q], around = [96, 144, 200][w.q], pos = [], idx = [];
  for (let i = 0; i <= rings; i++) { const r = 12 + 9500 * (i / rings) ** 2.6; for (let j = 0; j <= around; j++) { const a = (j / around) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, tw = a + Math.log(r + 60) * 2.6, e = Math.min(1, r / 500); pos.push(x, dip(r) + e * ((noise2(Math.cos(tw) * r * 0.004 + 40, Math.sin(tw) * r * 0.004 + 40) - 0.5) * 130 + (noise2(x * 0.011, z * 0.011) - 0.5) * 34), z); if (i && j) { const k = i * (around + 1) + j; idx.push(k - 1, k, k - around - 2, k, k - around - 1, k - around - 2); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(around * 20) < 0) { const q = g.index.array; for (let i = 0; i < q.length; i += 3) { const t = q[i]; q[i] = q[i + 1]; q[i + 1] = t; } g.computeVertexNormals(); }
  const zap = { value: 0 }, floor = kit.add(w.scene, g, kit.glowMat(w, `vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float r=length(vW.xz),tw=log(r+60.)*2.6-uT*.035,cs=cos(tw),sn=sin(tw);vec2 q=mat2(cs,sn,-sn,cs)*vW.xz;
      float lr=log(r+90.);float a=ns(vec3(q*.0042,uT*.01)),b=ns(vec3(lr*9.+a*2.2,q*.0021)),c1=ns(vec3(q*.021+a*3.,uT*.03));
      vec3 c=mix(vec3(.52,.13,.055),vec3(.92,.5,.24),smoothstep(.2,.72,b));c=mix(c,vec3(1.,.86,.66),smoothstep(.55,.86,b*.7+c1*.45));c=mix(c,vec3(.3,.055,.03),smoothstep(1500.,420.,r)*.6*smoothstep(.75,.3,b));
      float lit=clamp(dot(normalize(n+vec3(c1-.5,0.,a-.5)*.9),uS)*.6+.5,0.,1.2);c*=.42+.78*lit;c+=vec3(1.,.72,.42)*exp(-r*r*.000011)*(1.1+.5*c1);
      c+=vec3(.75,.7,1.)*uZap*smoothstep(.55,.8,a)*1.5;float d=distance(vW,cameraPosition);c=mix(c,uHor,1.-exp(-d*d*4.6e-8));gl_FragColor=vec4(c,1.);`, { uS: { value: sun }, uHor: { value: C('#e8b07a') }, uZap: zap }, { pre: 'uniform vec3 uS,uHor;uniform float uZap;', p: { fog: false, side: T.DoubleSide } })); floor.frustumCulled = false;
  { const e = kit.glow('#ffd9a0', 900, 0.55); e.position.set(0, -620, 0); w.scene.add(e); }

  // ---- cloud walls: tall heaps drawn out along the wind, thickest outside the lap so that they close it in
  const heap = kit.merged([[0, 0, 0, 0.95], [0.95, 0.05, 0.12, 0.7], [-0.92, 0, -0.1, 0.74], [0.42, 0.62, -0.1, 0.72], [-0.4, 0.7, 0.14, 0.66], [0.02, 1.16, 0, 0.62], [0.55, 1.42, 0.05, 0.4], [-0.62, 1.36, -0.05, 0.42], [1.5, -0.1, 0, 0.44], [-1.5, -0.08, 0.05, 0.48]].map(([x, y, z, r], i) => kit.billow(r, i < 6 ? [2, 4, 5][w.q] : [2, 3, 4][w.q], i * 3.1).translate(x, y, z)));
  const cloud = kit.glowMat(w, `vec3 g0=normalize(vN+vec3(1e-4)),n=g0,v=normalize(cameraPosition-vW);float d=distance(vW,cameraPosition);vec3 q=vW*.02+vec3(uT*.04,0.,0.);float a=fb(q),b=ns(vW*.13-vec3(uT*.1,0.,0.));n=normalize(n+vec3(a-.5,(b-.5)*.4,b-.5)*1.25*smoothstep(1400.,200.,d));
      float h=smoothstep(-200.,170.,vW.y),l=clamp(dot(n,uS)*.5+.5,0.,1.);float bd=ns(vec3(vW.y*.026+a*2.2,2.,1.));vec3 deep=mix(vec3(.2,.035,.02),vec3(.5,.17,.08),h),top=mix(vec3(.78,.32,.14),vec3(1.,.8,.56),smoothstep(.25,.75,bd*.6+h*.45));vec3 c=mix(deep,top,smoothstep(.12,.95,l*(.35+1.1*a)));
      float e=pow(max(1.-abs(dot(g0,v)),0.),2.);c=mix(c,uHor,e*.55);c+=vec3(1.,.62,.3)*pow(clamp(dot(-v,uS),0.,1.),5.)*e*1.1;c+=vec3(.8,.72,1.2)*uZap*smoothstep(.45,.7,a)*1.7;gl_FragColor=vec4(mix(c,uHor,1.-exp(-d*d*9.e-8)),1.);`, { uS: { value: sun }, uHor: { value: C('#d99a66') }, uZap: zap }, { pre: 'uniform vec3 uS,uHor;uniform float uZap;', p: { fog: false } });
  const walls = kit.around(w, { every: 92, tries: 2, r: [130, 760], pow: 1, flat: 0.12, keep: (s) => { const r = Math.hypot(s.x, s.z); return r > 330 && (r > 1000 || s.c > 0.55); } });
  kit.instances(w, heap, cloud, walls, (o, s) => { const k = Math.min(70 + s.a * 150, (kit.toTrack(lp, s.x, s.z) - 46) / 2.1); if (k < 34) return false; o.position.y = dip(Math.hypot(s.x, s.z)) - 30; o.scale.set(k * 1.1, k * (0.9 + s.b * 0.9), k); o.rotation.y = -Math.atan2(s.z, s.x) + 1.571; }, { range: 4400, chunk: 1000, receive: false });
  w.tick.push((t) => { const k = Math.floor(t * 0.5), r = Math.abs(Math.sin(k * 57.3) * 91.7) % 1, a = (t * 0.5 - k) * 2 - r * 0.7; zap.value = r > 0.3 && a > 0 && a < 0.5 ? Math.exp(-a * 9) + 0.5 * Math.exp(-(((a - 0.2) / 0.04) ** 2)) : 0; }); // never more than one flash and its echo in two seconds

  // ---- grazers: living balloons with a lit belly and trailing arms
  const bell = new T.SphereGeometry(1, 26, 18, 0, 6.2832, 0, 2.2).scale(1, 0.82, 1), arms = kit.merged([0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i * 0.785, r = 0.5; return new T.TubeGeometry(new T.CatmullRomCurve3([0, 1, 2, 3].map((k) => new V(Math.cos(a) * r * (1 - k * 0.16), -0.45 - k * (0.5 + 0.12 * (i % 3)), Math.sin(a) * r * (1 - k * 0.16)))), 8, 0.03, 4); }));
  const skin = kit.surface(w, new T.MeshPhysicalMaterial({ color: '#f0a878', roughness: 0.32, clearcoat: 0.6, side: T.DoubleSide }), { key: 'ju-bell', vert: 'float jp = uT * 1.1 + instanceMatrix[3].x * .02; transformed.xz *= 1. + .06 * sin(jp + position.y * 2.); transformed.y += .08 * sin(jp);', color: 'float jr = abs(fract(atan(vOp.z, vOp.x) * 2.546) - .5) * 2.; diffuseColor.rgb = mix(vec3(.62, .17, .1), vec3(1., .74, .5), smoothstep(-.4, .7, vOp.y)) * (.75 + .35 * jr);', emissive: 'totalEmissiveRadiance += mix(vec3(1.2, .45, .16), vec3(1.4, .9, .5), jr) * smoothstep(.35, -.5, vOp.y) * (.55 + .35 * sin(uT * 1.6 + vOp.y * 4.));' });
  const limb = kit.surface(w, new T.MeshStandardMaterial({ color: '#8a3a26', roughness: 0.5 }), { key: 'ju-arm', vert: 'float jp = uT * 1.1 + instanceMatrix[3].x * .02, jd = max(-.4 - position.y, 0.); transformed.x += sin(jp - jd * 1.6) * .1 * jd; transformed.z += cos(jp * .8 - jd * 1.4) * .1 * jd;', emissive: 'totalEmissiveRadiance += vec3(1.5, .7, .3) * smoothstep(.75, 1., sin(vOp.y * 9. + uT * 3.)) * .8;' });
  const herd = kit.around(w, { every: 74, tries: 2, r: [44, 330], pow: 1.3, flat: 0.5 }), hang = (o, s) => { const k = Math.min(9 + s.a * s.a * 34, (kit.toTrack(lp, s.x, s.z, s.y) - 27) * 0.5); if (k < 6) return false; o.position.y += 14; o.scale.setScalar(k); o.rotation.z = (s.b - 0.5) * 0.3; };
  kit.instances(w, bell, skin, herd, hang, { range: 1700, receive: false, cast: w.q > 1 }); kit.instances(w, arms, limb, herd, hang, { range: 900, receive: false });

  // ---- gas works on long keels, their flares streaming away on the wind
  const works = kit.merged([new T.CylinderGeometry(0.5, 0.3, 0.5, 10), new T.CylinderGeometry(0.06, 0.12, 2.6, 8).translate(0, -1.3, 0), new T.BoxGeometry(2.4, 0.09, 0.5).translate(0, 0.3, 0), ...[-1, 1].flatMap((x) => [new T.CapsuleGeometry(0.24, 0.9, 6, 12).rotateX(1.571).translate(x * 0.86, 0.02, 0), new T.CylinderGeometry(0.03, 0.05, 1.3, 6).translate(x * 0.45, 0.9, 0)]), new T.CylinderGeometry(0.16, 0.2, 0.7, 10).translate(0, 0.6, 0)]), at = kit.around(w, { every: 230, r: [70, 300], pow: 1.1, flat: 0.4 }), sit = (o, s) => { const k = Math.min(14 + s.a * 18, (kit.toTrack(lp, s.x, s.z, s.y) - 32) * 0.6); if (k < 9) return false; o.scale.setScalar(k); };
  kit.instances(w, works, kit.std(w, look.prop, { roughness: 0.42, metalness: 0.45 }, { key: 'ju-works', color: 'diffuseColor.rgb *= .62 + .45 * ns(vOp * vec3(8., 3., 8.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .26, .1), step(.9, abs(vOp.x)) * step(fract(vOp.z * 3.), .3));' }), at, sit, { range: 2200, cast: true });
  kit.instances(w, kit.merged([new T.TorusGeometry(0.51, 0.025, 5, 22).rotateX(1.571).translate(0, 0.12, 0), new T.BoxGeometry(2.42, 0.03, 0.03).translate(0, 0.3, 0.26), new T.BoxGeometry(2.42, 0.03, 0.03).translate(0, 0.3, -0.26)]), new T.MeshBasicMaterial({ color: hdr('#ffc76a', 2.6) }), at, sit, { range: 1800, receive: false });
  for (const m of kit.instances(w, kit.merged([-1, 1].map((x) => new T.ConeGeometry(0.11, 1.1, 8, 4, true).translate(0, 0.5, 0).rotateZ(-0.9).translate(x * 0.45, 1.5, 0))), kit.glowMat(w, 'float y=vUv.y;float n=ns(vec3(vUv.x*6.,y*4.-uT*5.,vW.x*.1));gl_FragColor=vec4(mix(vec3(2.,1.1,.4),vec3(1.2,.25,.04),y)*(1.-y)*(.4+1.1*n),1.);', {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide } }), at, sit, { range: 1500, receive: false })) m.renderOrder = 3;
}

// a ring of cream plates broken by three gaps, a gold line inside
export function arch(w, g, wd, kit) {
  const Q = wd + 9, m = kit.std(w, look.prop, { roughness: 0.42, metalness: 0.35 });
  for (let i = 0; i < 6; i++) { const a = kit.add(g, new THREE.TorusGeometry(Q, 1.6, 5, 9, 0.8).rotateZ(i * 1.047 + 0.12), m); a.position.y = 3; a.scale.z = 2; a.castShadow = i < 4; }
  const b = kit.add(g, new THREE.TorusGeometry(Q - 2.2, 0.26, 5, 48), new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.6) })); b.position.y = 3;
}
