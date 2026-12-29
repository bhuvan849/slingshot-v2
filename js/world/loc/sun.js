// The Sun, Corona Run: a deck held just above the fire. Below it the surface boils in cells the size of countries, dark
// spots drift across it, and arches of glowing gas stand over the road. White ceramic shields shade the stations.
import * as THREE from 'three';
import { fbm2 } from '../../util.js';

export const look = {
  top: '#020105', mid: '#1c0504', hor: '#a8330a', low: '#ff6a16', sun: '#ffb070', sunDir: [0.42, 0.36, -0.83], sunK: 2.6, amb: 1.5, skyFill: '#7a3420', groundFill: '#ff7a2a',
  stars: 0.55, band: 0.2, haze: 0.3, disc: 0, fog: 0.00012, fogc: '#c4430e', fogY: -120, fogH: 0.006, envK: 0.95, expo: 0.9, rays: 0, glowK: 0.8, posterSky: '#ff7a1e',
  track: '#0f0c10', edge: '#fff1dc', glow: '#ffb03a', pad: '#46e0ff', prop: '#ece6dc', rock: '#5a2412', dust: '#ffb070', deckMirror: 0.75, deckRough: 0.2, deckGlint: 0.8, streak: '#ffd9a0',
  ambient: { color: '#ffb060', size: 0.13, count: 620, drift: [2, 9, 1], twinkle: 1, glow: 2.2, box: 140 }, // embers, rising
  ui: '#4a1206', ink: '#fff4e2', accent: '#ffc02e', on: '#2a0f00',
};
const FIRE = -170;

export function build(w, kit) {
  const { C, hdr } = kit, T = THREE, V = T.Vector3, lp = w.loop, R = w.rand, mid = new T.Box3().setFromPoints(lp.P).getCenter(new V());
  kit.sky(w, look); kit.body(w, { k: 'rock', dir: [-0.72, 0.42, 0.2], r: 46, c: '#8a817a', c2: '#d8c8b8' }); // Mercury, a small dark dot from here

  // ---- the surface. Two layers of noise, each folded at its middle value: the folds are the thin dark lanes between the
  // boiling cells. Three spots with frayed edges, brighter ground round them.
  const seg = [70, 100, 130][w.q], g = new T.PlaneGeometry(16000, 16000, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + mid.x, z = p.getZ(i) + mid.z; p.setXYZ(i, x, FIRE + (fbm2(x * 0.0016 + 3, z * 0.0016, 3) - 0.5) * 90, z); }
  const spots = [[mid.x - 160, mid.z + 60, 190], [mid.x + 900, mid.z - 500, 260], [mid.x - 950, mid.z + 900, 330]].map((a) => new V(...a));
  const fire = kit.glowMat(w, `vec2 p=vW.xz;float d=distance(vW,cameraPosition);float w1=ns(vec3(p*.0036,uT*.03));vec2 q=p*.0125+vec2(w1*1.8,-w1*1.4);
      float a=ns(vec3(q,uT*.11)),b=ns(vec3(q*2.6+a*1.3,uT*.2+5.));float lane=smoothstep(.0,.42,abs(2.*a-1.)),fine=smoothstep(.0,.5,abs(2.*b-1.));
      float heat=lane*(.55+.45*fine)+.3*w1;if(d<900.)heat+=(ns(vec3(p*.11,uT*.6))-.5)*.35*smoothstep(900.,200.,d);
      vec3 c=mix(vec3(.2,.018,.004),vec3(.95,.2,.022),smoothstep(.05,.6,heat));c=mix(c,vec3(1.45,.72,.2),smoothstep(.55,1.15,heat));
      for(int i=0;i<3;i++){vec2 e=p-uSp[i].xy;float r=length(e)/uSp[i].z;if(r<1.7){float an=atan(e.y,e.x),fr=ns(vec3(an*14.,r*2.-uT*.05,float(i)))*.3;c*=mix(1.,.05,smoothstep(.62,.4,r+fr*.4));c=mix(c,vec3(.62,.12,.02)*(.4+1.3*fr*3.),smoothstep(1.02,.8,r+fr*.5)*smoothstep(.45,.62,r+fr*.4));c+=vec3(.7,.34,.08)*smoothstep(1.7,1.1,r)*smoothstep(.9,1.15,r)*w1;}}
      gl_FragColor=vec4(mix(c,uLim,1.-exp(-d*d*2.6e-8)),1.);`, { uSp: { value: spots }, uLim: { value: C('#c4430e') } }, { pre: 'uniform vec3 uSp[3];uniform vec3 uLim;', p: { fog: false } });
  const sea = kit.add(w.scene, g, fire); sea.frustumCulled = false;

  // ---- arches of glowing gas, held up by magnetism: a rope of strands, brightest at the feet, always flowing
  const flow = kit.glowMat(w, `float u=vUv.x;float n=ns(vec3(u*26.-uT*1.1,vUv.y*3.,vO.z*.6)),m=ns(vec3(u*70.-uT*2.4,vUv.y*5.,4.));float e=abs(dot(normalize(vN),normalize(cameraPosition-vW)));float foot=pow(abs(2.*u-1.),2.);
      float near=smoothstep(12.,90.,distance(vW,cameraPosition));gl_FragColor=vec4(mix(vec3(1.15,.24,.04),vec3(1.5,.8,.28),smoothstep(.45,.9,n)+foot*.35)*(.12+.95*smoothstep(.3,.85,n)*(.5+.7*m)+.4*foot)*e*near,1.);`, {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } });
  const strand = (k, sway) => { const c = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI, tw = a * 3 + k * 1.26; c.push(new V(-Math.cos(a) * (1 + 0.05 * Math.sin(tw)), Math.sin(a) * (0.95 + 0.05 * Math.cos(tw * 1.3)), Math.sin(a) * 0.12 * Math.sin(tw) + sway * Math.sin(a * 2))); } return new T.TubeGeometry(new T.CatmullRomCurve3(c), 40, 0.022 + 0.012 * (k % 3), 5); };
  const rope = kit.merged([0, 1, 2, 3, 4, 5].map((k) => strand(k, 0.05))), rows = [];
  for (const s of kit.around(w, { every: 230, r: [150, 900], pow: 1.2, flat: 0.1 })) rows.push(s);
  const span = (o, s) => { const k = 130 + s.a * 340; if (kit.toTrack(lp, s.x, s.z) < 70) return false; o.position.y = FIRE - 12; o.scale.set(k, k * (0.7 + s.b * 0.7), k); };
  for (const m of kit.instances(w, rope, flow, rows, span, { range: 5200, chunk: 1300, receive: false, lod: false })) m.renderOrder = 3;
  { const o = lp.sample(0, {}), P = new V(), fr = { R: new V(), T: new V(), U: new V() }, over = []; void o; // four stand right over the road: two on the deck, two over the free flight
    for (const u of [0.085, 0.47, 0.565, 0.62]) { lp.pos(u * lp.L, 0, 0, P, fr); over.push({ s: u * lp.L, x: P.x, y: P.y, z: P.z, rot: Math.atan2(-fr.T.x, -fr.T.z), a: R(), b: R() }); }
    for (const m of kit.instances(w, rope, flow, over, (d, s) => { const h = s.y - FIRE; d.position.y = FIRE - 10; d.scale.set(105 + s.a * 40, h + 75 + s.b * 40, 120); }, { range: 2600, receive: false, lod: false })) m.renderOrder = 3; }

  // ---- tongues of flame licking up off the surface near the road
  const lick = kit.glowMat(w, `float y=vUv.y,x=(vUv.x-.5)*2.;float n=ns(vec3(x*1.6+vW.x*.02,y*3.-uT*1.6,vW.z*.02));float e=smoothstep(1.-y*.95,.1,abs(x+(n-.5)*.9*y));gl_FragColor=vec4(mix(vec3(1.5,.7,.18),vec3(.85,.12,.01),smoothstep(0.,.8,y))*e*smoothstep(1.,.35,y)*smoothstep(0.,.12,y)*(.35+.8*n),1.);`, {}, { p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide, fog: false } });
  const tongue = kit.merged([new T.PlaneGeometry(1, 1).translate(0, 0.5, 0), new T.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(1.57)]);
  for (const m of kit.instances(w, tongue, lick, kit.around(w, { every: w.q > 1 ? 42 : 70, r: [60, 620], pow: 1.1, flat: 0.1 }), (o, s) => { o.position.y = FIRE - 8; o.scale.set(34 + s.a * 60, 70 + s.b * s.b * 190, 34 + s.a * 60); }, { range: 1900, receive: false, lod: false })) m.renderOrder = 2;

  // ---- heat shields: tall white tiles on dark spars, hung in ranks between the road and the fire, glowing at the lower rim
  const tile = kit.surface(w, new T.MeshStandardMaterial({ color: '#f3eee6', roughness: 0.55, metalness: 0.05 }), { key: 'su-tile',
    color: 'vec2 hp = vOp.xy * 13., ha = mod(hp, vec2(1., 1.732)) - vec2(.5, .866), hb = mod(hp - vec2(.5, .866), vec2(1., 1.732)) - vec2(.5, .866), hc = dot(ha, ha) < dot(hb, hb) ? ha : hb, hq = abs(hc); float seam = smoothstep(.44, .49, max(hq.x, dot(hq, vec2(.5, .866)))) * smoothstep(.4, .1, fwidth(hp.y)); diffuseColor.rgb *= (1. - .3 * seam) * (.9 + .12 * hs(vec3(floor((hp - hc) * 3.), 2.))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .07, .06), smoothstep(-.1, -.5, vOp.y) * .75);',
    emissive: 'totalEmissiveRadiance += vec3(1.5, .42, .07) * smoothstep(-.22, -.52, vOp.y) * (.55 + .45 * ns(vec3(vOp.xy * 7., uT * .8)));' });
  const slab = (() => { const q = new T.CircleGeometry(0.62, 6, Math.PI / 6), p2 = new T.CircleGeometry(0.62, 48), a = p2.attributes.position; q.dispose(); for (let i = 1; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), an = Math.atan2(y, x), k = Math.cos(Math.PI / 6) / Math.cos((((an + 6.2832) % (Math.PI / 3)) - Math.PI / 6)); a.setXYZ(i, x * k * 0.82, y * k * 1.15, -0.34 * (x * x + y * y)); } p2.computeVertexNormals(); return p2; })(), back = kit.merged([new T.BoxGeometry(0.03, 1.1, 0.03).translate(0, 0, -0.2), new T.BoxGeometry(0.03, 0.9, 0.03).rotateZ(1.05).translate(0, 0, -0.2), new T.BoxGeometry(0.03, 0.9, 0.03).rotateZ(-1.05).translate(0, 0, -0.2), new T.SphereGeometry(0.09, 12, 8).translate(0, 0, -0.2)]);
  tile.side = T.DoubleSide; const panel = kit.merged([slab]); const list = kit.around(w, { every: 24, tries: 2, r: [38, 270], pow: 1.5, flat: 0.7, keep: (s) => s.zone !== 'arch' || s.a > 0.6 }), hang = (o, s) => { const k = Math.min(18 + s.a * 52, (kit.toTrack(lp, s.x, s.z, s.y) - 27) * 1.05); if (k < 11) return false; o.rotation.set(0, Math.atan2(mid.x - s.x, mid.z - s.z) + (s.b - 0.5) * 1.2, (s.c - 0.5) * 0.12); o.scale.setScalar(k); };
  kit.instances(w, panel, tile, list, hang, { range: 1700, cast: w.q > 1 }); kit.instances(w, back, kit.std(w, '#33291f', { metalness: 0.8, roughness: 0.35 }), list, hang, { range: 1000 });
  kit.lights(w, list.filter((s) => s.b > 0.55).map((s) => new V(s.x, s.y + 12, s.z)), '#7fe6ff', 2.4, 2, 0.8);

  // ---- collectors: great dark rings with a bright core, drinking the light
  const ring = kit.merged([new T.TorusGeometry(1, 0.07, 8, 40), new T.TorusGeometry(0.62, 0.03, 6, 32), ...[0, 1, 2, 3, 4, 5].map((i) => new T.BoxGeometry(0.4, 0.03, 0.05).translate(0.8, 0, 0).rotateZ(i * 1.047))]), big = kit.around(w, { every: 300, r: [110, 420], pow: 1, flat: 0.5 }), sit = (o, s) => { const k = Math.min(28 + s.a * 46, (kit.toTrack(lp, s.x, s.z, s.y) - 34) * 0.85); if (k < 18) return false; o.scale.setScalar(k); o.rotation.set(1.2 + (s.b - 0.5) * 0.5, s.rot, 0); };
  kit.instances(w, ring, kit.std(w, '#1b1614', { metalness: 0.85, roughness: 0.3 }), big, sit, { range: 2600, cast: w.q > 1 }); kit.instances(w, new T.TorusGeometry(0.93, 0.018, 5, 44), new T.MeshBasicMaterial({ color: hdr('#ffc02e', 2.6) }), big, sit, { range: 2200, receive: false }); kit.instances(w, new T.IcosahedronGeometry(0.2, 2), new T.MeshBasicMaterial({ color: hdr('#fff0d0', 3) }), big, sit, { range: 2200, receive: false });
}

// two curved white shields closing over the road, their inner edge alight
export function arch(w, g, wd, kit) {
  const Q = wd + 9, white = kit.std(w, '#f1ece4', { roughness: 0.5 }), dark = kit.std(w, '#241d1a', { metalness: 0.8, roughness: 0.35 });
  for (const sd of [-1, 1]) { const a = kit.add(g, new THREE.TorusGeometry(Q, 2.1, 6, 20, 1.18).rotateZ(sd > 0 ? 0.16 : Math.PI - 1.34), white); a.scale.z = 2.2; a.castShadow = true; const f = kit.add(g, new THREE.BoxGeometry(3.4, 18, 7), dark); f.position.set(sd * Q, -6, 0); }
  kit.add(g, new THREE.TorusGeometry(Q - 2.4, 0.26, 5, 44, Math.PI), new THREE.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.8) }));
}
