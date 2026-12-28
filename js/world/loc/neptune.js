// Neptune, Sapphire Deep: a deck slung between balloon stations above an ocean of blue cloud. Thunderheads stand up
// out of it and flicker from inside, and it rains diamonds.
import * as THREE from 'three';
import { fbm2, noise2 } from '../../util.js';

export const look = {
  top: '#02071f', mid: '#0b3aa6', hor: '#8ed2ff', low: '#0a2f8e', sun: '#fff4dc', sunDir: [0.5, 0.42, -0.62], sunK: 3, amb: 1, skyFill: '#5c9dff', groundFill: '#2a5fd6',
  stars: 0.75, haze: 0.35, cloud: 0.36, cloudc: '#d6ecff', disc: 0.35, fog: 0.00022, fogc: '#5aa4ee', fogY: -120, fogH: 0.006, envK: 0.95, expo: 0.96, rays: 0.6,
  track: '#0c1a3c', edge: '#c9f7ff', glow: '#a9f2ff', pad: '#ffe14a', prop: '#dfe8f5', rock: '#5f8ae0', dust: '#d8ecff', deckMirror: 0.72, deckRough: 0.24, deckGlint: 1.2, accent: '#ffd83d',
  ambient: { color: '#f2fbff', size: 0.17, count: 620, drift: [3, -9, 2], twinkle: 1, glow: 2.4, box: 130 },
  ui: '#0c2a72', ink: '#f2f8ff', on: '#1c1400',
};
const SEA = -130;

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, sun = new V(...look.sunDir).normalize(), R = w.rand;
  kit.sky(w, look); kit.body(w, { k: 'rock', dir: [-0.5, 0.36, -0.75], r: 330, c: '#d8b8bc', c2: '#fbeeee', haze: 0.35 }); kit.body(w, { k: 'ice', dir: [0.75, 0.55, 0.3], r: 110, c: '#cfe6ff', c2: '#7aa6e6' });
  for (const [r, k, tw] of [[5600, 0.5, 26], [5750, 0.3, 14], [5950, 0.22, 40]]) { const q = kit.add(w.far, new T.TorusGeometry(r, tw, 3, 200), kit.glowMat(w, 'gl_FragColor=vec4(uC*smoothstep(-.05,.35,normalize(vW-cameraPosition).y),1.);', { uC: { value: hdr('#bfe4ff', k) } }, { pre: 'uniform vec3 uC;', p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } })); q.scale.z = 0.08; q.rotation.set(0.5, 0.35, 0); q.renderOrder = -7; } // the planet's thin rings, seen from inside them

  // ---- the cloud sea: a wide rolling sheet, lit softly from above and glowing where the sun gets through
  const box = new T.Box3().setFromPoints(lp.P), c0 = box.getCenter(new V()), seg = [90, 130, 180][w.q], g = new T.PlaneGeometry(15000, 15000, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position;
  const hill = (x, z) => fbm2(x * 0.0022 + 5, z * 0.0022, 4) * 190 + (1 - Math.abs(2 * noise2(x * 0.0048, z * 0.0048) - 1)) * 46 - 140;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + c0.x, z = p.getZ(i) + c0.z; p.setXYZ(i, x, SEA + hill(x, z), z); } g.computeVertexNormals();
  const vapour = `float vp(vec3 q){return fb(q*.012+vec3(uT*.02,0.,uT*.012));}`;
  const cloud = (key) => kit.glowMat(w, `vec3 g0=normalize(vN+vec3(1e-4)),n=g0,v=normalize(cameraPosition-vW);float a=vp(vW),b=fb(vW*.045-vec3(uT*.05,0.,0.));n=normalize(n+vec3(a-.5,(b-.5)*.6,b-.5)*1.5);
      float wrap=clamp(dot(n,uS)*.55+.45,0.,1.),up=clamp(n.y*.5+.5,0.,1.);float high=smoothstep(uY.x,uY.y,vW.y);
      vec3 c=mix(uDeep,uMid,smoothstep(.1,.75,up*.6+a*.5));c=mix(c,uTop,smoothstep(.35,1.,wrap*(.45+.75*a))*mix(.45,1.,high));
      c+=uSunC*pow(clamp(dot(-v,uS),0.,1.),6.)*pow(max(1.-abs(dot(n,v)),0.),2.)*.9; // edges against the sun light up
      c+=vec3(.55,.7,1.)*uZap*smoothstep(.45,.75,a)*1.6;
      float d=length(vW-cameraPosition);c=clamp(mix(c,uHor,1.-exp(-d*d*4.2e-8)),0.,6.);gl_FragColor=vec4(c,1.);`,
  { uS: { value: sun }, uDeep: { value: C('#1a46b4') }, uMid: { value: C('#5b95ee') }, uTop: { value: C('#e6f3ff') }, uSunC: { value: C('#ffe9c0') }, uHor: { value: C('#8ed2ff') }, uZap: key.zap, uY: { value: new T.Vector2(...key.y) } }, { pre: 'uniform vec3 uS,uDeep,uMid,uTop,uSunC,uHor;uniform float uZap;uniform vec2 uY;' + vapour, p: { fog: false } });
  const zap = { value: 0 }, sea = kit.add(w.scene, g, cloud({ zap: { value: 0 }, y: [SEA - 80, SEA + 70] })); sea.frustumCulled = false;
  // ---- thunderheads: heaps of lumps standing in the sheet, two of them in a storm of their own
  // Each lump is a ball swollen into billows on two scales: rounded crowns with tight creases between them.
  const n3 = (x, y, z) => (noise2(x + z * 1.7 + 11, y - z * 0.9 + 7) + noise2(y + x * 0.6 + 31, z - x * 0.8 + 3)) / 2, crown = (x, y, z) => 1 - Math.abs(2 * n3(x, y, z) - 1) ** 0.75, swell = (v, sd) => 0.72 + 0.34 * crown(v.x * 2.1 + sd, v.y * 2.1, v.z * 2.1) + 0.06 * crown(v.x * 5.3 + sd, v.y * 5.3, v.z * 5.3 + 4);
  const billow = (r, det, sd) => { const q = new T.IcosahedronGeometry(1, det), p0 = q.attributes.position, nm = q.attributes.normal, v = new V(), a = new V(), b = new V(), t1 = new V(), t2 = new V(), at = (d, o) => o.copy(d).normalize().multiplyScalar(r * swell(o, sd)), c = new V(), e = 0.05;
    for (let i = 0; i < p0.count; i++) { v.fromBufferAttribute(p0, i).normalize(); t1.set(-v.z, 0.01, v.x).normalize(); t2.crossVectors(v, t1); at(v, c); at(t1.clone().multiplyScalar(e).add(v), a).sub(c); at(t2.clone().multiplyScalar(e).add(v), b).sub(c); a.cross(b).normalize(); if (a.dot(v) < 0) a.negate(); a.lerp(v, 0.5).normalize(); // light falls softly on cloud: no hard facets
       p0.setXYZ(i, c.x, c.y, c.z); nm.setXYZ(i, a.x, a.y, a.z); } return q; };
  const puff = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 0.5 + 0.12 * (i % 3) : 0, y = (i * 0.37) % 1.3; puff.push(billow(0.56 + 0.16 * ((i * 0.618) % 1) - y * 0.1, [2, 3, 4][w.q], i * 3.7).translate(Math.cos(a) * r * (1 - y * 0.45), y, Math.sin(a) * r * (1 - y * 0.45))); }
  const heap = kit.merged(puff), all = kit.around(w, { every: 130, tries: 2, r: [150, 1000], pow: 1, flat: 0.25 }).filter((s) => s.py < 200), storm = all.filter((s) => s.zone === 'storm' || s.c > 0.8), calm = all.filter((s) => !(s.zone === 'storm' || s.c > 0.8));
  const set = (o, s) => { const k = Math.min(60 + s.a * 130, (kit.toTrack(lp, s.x, s.z) - 45) / 1.35); if (k < 30) return false; o.position.y = SEA - 10 + s.b * 40; o.scale.set(k, k * (0.8 + s.c * 0.9), k); };
  kit.instances(w, heap, cloud({ zap: { value: 0 }, y: [SEA, SEA + 200] }), calm, set, { range: 4200, chunk: 900, receive: false }); kit.instances(w, heap, cloud({ zap, y: [SEA, SEA + 200] }), storm, set, { range: 4200, chunk: 900, receive: false });
  // a thin outer layer of vapour round each heap near the road, so its outline is soft
  const mist = kit.glowMat(w, `vec3 g0=normalize(vN+vec3(1e-4)),v=normalize(cameraPosition-vW);float e=abs(dot(g0,v));if(e<.06)discard;float a=e*sqrt(e)*smoothstep(.34,.72,ns(vW*.034+vec3(uT*.05,0.,uT*.03))*.62+ns(vW*.11)*.38)*.55;
      float d=length(vW-cameraPosition);gl_FragColor=vec4(mix(mix(vec3(.36,.58,.93),vec3(.95,.98,1.),clamp(dot(g0,uS)*.5+.5,0.,1.)),vec3(.27,.64,1.),smoothstep(200.,900.,d)*.4),a*smoothstep(20.,120.,d));`, { uS: { value: sun } }, { pre: 'uniform vec3 uS;', p: { fog: false, transparent: true, depthWrite: false } });
  if (w.q > 1) w.trim = kit.instances(w, heap, mist, all, (o, s) => { if (set(o, s) === false) return false; o.scale.multiplyScalar(1.16); o.rotation.y += 0.5; }, { range: 650, chunk: 500, receive: false }).map((m) => ({ m }));
  w.tick.push((t) => { const k = Math.floor(t * 0.45), r = Math.abs(Math.sin(k * 91.7) * 43.1) % 1, a = (t * 0.45 - k) * 2.2 - r * 0.8; zap.value = r > 0.35 && a > 0 && a < 0.5 ? Math.exp(-a * 9) + 0.55 * Math.exp(-(((a - 0.22) / 0.04) ** 2)) : 0; }); // a flash and its echo, never more than one pair in two seconds

  // ---- diamonds, from pebbles to things the size of a house, turning the light over as you pass
  const gem = new T.CylinderGeometry(0.62, 1, 0.42, 8, 1).toNonIndexed().translate(0, 0.21, 0), tip = new T.ConeGeometry(1, 1.15, 8, 1).rotateX(Math.PI).toNonIndexed().translate(0, -0.575, 0), stone = kit.mergeGeometries([gem, tip]); stone.computeVertexNormals();
  const ice = kit.surface(w, new T.MeshPhysicalMaterial({ color: '#dff1ff', roughness: 0.03, metalness: 0.15, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0 }), { key: 'ne-gem', uniforms: { uS: { value: sun } }, fpars: 'uniform vec3 uS;',
    final: '{ vec3 v = normalize(cameraPosition - vWp), n = normalize(vWn), r1 = refract(-v, n, .55); float f = pow(1. - abs(dot(n, v)), 3.), k = ns(r1 * 9. + vOp * 2.); vec3 fire = .5 + .5 * cos(6.283 * (k + vec3(0., .33, .67))); outgoingLight += fire * (.18 + .5 * f) + vec3(1.) * pow(max(dot(reflect(-v, n), uS), 0.), 60.) * 6. + vec3(.5, .8, 1.) * f * .8; }' });
  const gems = kit.around(w, { every: 26, tries: 2, r: [31, 230], pow: 1.7 }); kit.instances(w, stone, ice, gems, (o, s) => { const k = Math.min(1 + s.a * s.a * 9, (kit.toTrack(lp, s.x, s.z, s.y) - 26) * 0.6); if (k < 0.8) return false; o.scale.setScalar(k); o.rotation.set((s.b - 0.5) * 1.6, s.rot, (s.c - 0.5) * 1.6); }, { range: 1100, receive: false });
  kit.lights(w, gems.filter((s) => s.b > 0.7).map((s) => new V(s.x, s.y, s.z)), '#e8f8ff', 2.6, 1.4, 0.6);

  // ---- balloon stations: a striped envelope, a lit gondola, cables down to it
  const env = kit.merged([new T.SphereGeometry(1, 24, 18).scale(1, 1.12, 1).translate(0, 2.1, 0), new T.CylinderGeometry(0.28, 0.46, 0.5, 16).translate(0, 0.98, 0)]), rig = kit.merged([new T.CylinderGeometry(0.42, 0.3, 0.34, 10), new T.BoxGeometry(1.1, 0.08, 1.1).translate(0, 0.2, 0), ...[0, 1, 2, 3].map((i) => new T.CylinderGeometry(0.012, 0.012, 1.1, 4).translate(Math.cos(i * 1.57) * 0.4, 0.7, Math.sin(i * 1.57) * 0.4))]);
  const list = kit.around(w, { every: 190, tries: 2, r: [75, 330], pow: 1.1, flat: 0.5 }), hang = (o, s) => { const k = Math.min(10 + s.a * 20, (kit.toTrack(lp, s.x, s.z) - 34) * 0.7); if (k < 5) return false; o.scale.setScalar(k); o.position.y -= k; };
  kit.instances(w, env, kit.std(w, '#ffffff', { roughness: 0.35 }, { key: 'ne-env', color: 'float st = step(.5, fract(atan(vOp.z, vOp.x) * 1.9099)); diffuseColor.rgb = mix(vec3(.95, .97, 1.), vec3(1., .72, .08), st * step(1.05, vOp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .12, .34), smoothstep(.02, .0, abs(vOp.y - 2.1) - .09));' }), list, hang, { range: 2600, cast: true });
  kit.instances(w, rig, kit.std(w, '#24407e', { roughness: 0.45, metalness: 0.5 }), list, hang, { range: 1500 }); kit.instances(w, new T.TorusGeometry(0.44, 0.04, 5, 20).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: hdr('#ffd83d', 2.6) }), list, hang, { range: 1800, receive: false });
}

// a ring of ice-white struts with a gold line
export function arch(w, g, wd, kit) {
  const R = wd + 9, m = kit.std(w, look.prop, { roughness: 0.3, metalness: 0.4 }); const a = kit.add(g, new THREE.TorusGeometry(R, 1.1, 6, 8), m); a.rotation.z = Math.PI / 8; a.position.y = 3; a.castShadow = true;
  const b = kit.add(g, new THREE.TorusGeometry(R - 1.6, 0.25, 5, 8), new THREE.MeshBasicMaterial({ color: kit.hdr('#ffd83d', 2.6) })); b.rotation.z = Math.PI / 8; b.position.y = 3;
}
