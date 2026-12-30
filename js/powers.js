// What the powers of the ultimate forms look like on the track, and what is left there for a while: a trail of fire, a
// wave of water, a well of gravity, a ramming ship's bow shock. The rules are in physics.js (power, interact, shove).
import * as THREE from 'three';
import { FORMS } from './forms.js';
const V = THREE.Vector3, P1 = new V(), P2 = new V(), fr = { T: new V(), R: new V(), U: new V() }, M = new THREE.Matrix4(), Q = new THREE.Quaternion();
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const LASTS = { fire: 7.4, tide: 2.8, well: 2.3, ram: 1.5, drone: 7 }; // seconds
const LAY = 2.6, BURN = 4.4; // a trail is laid for so long, and each piece of it burns for so long

// one piece of a trail is a pair of upright flames; all pieces of a trail are one draw call
let flameG, tideG; const PIECES = 56;
function flames(F) {
  if (!flameG) { flameG = new THREE.PlaneGeometry(1, 1, 1, 3).translate(0, 0.5, 0); }
  const g = new THREE.InstancedBufferGeometry(); g.index = flameG.index; g.attributes.position = flameG.attributes.position; g.attributes.uv = flameG.attributes.uv; const a = new THREE.InstancedBufferAttribute(new Float32Array(PIECES * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aF', a); g.instanceCount = PIECES;
  const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uC1: { value: new THREE.Color(F.c) }, uC2: { value: new THREE.Color(F.c2) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 aF;attribute mat4 instanceMatrix;uniform float uT;varying vec2 vUv;varying float vA,vS,vD;void main(){vUv=uv;vS=aF.y;float age=uT-aF.x;vA=aF.x<0.?0.:smoothstep(0.,.25,age)*smoothstep(4.4,3.2,age);vec3 p=position;p.y*=(.55+.45*vA)*(.8+.3*sin(uT*11.+aF.y*9.));p.x+=sin(uT*7.+aF.y*5.+uv.y*4.)*.1*uv.y;vec4 q=modelViewMatrix*instanceMatrix*vec4(p*step(.001,vA),1.);vD=-q.z;gl_Position=projectionMatrix*q;}',
    fragmentShader: `uniform vec3 uC1,uC2;uniform float uT;varying vec2 vUv;varying float vA,vS,vD;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){float x=abs(vUv.x*2.-1.),y=vUv.y;float k=n(vec2(vUv.x*5.+vS*7.,y*3.-uT*4.))*.6+n(vec2(vUv.x*11.+vS*3.,y*7.-uT*8.))*.4;float tip=1.-y;float body=1.15-x*(1.+.9*y)-y*.95+(k-.5)*1.5;float a=smoothstep(.05,.55,body)*smoothstep(1.,.62,x)*smoothstep(0.,.35,tip)*smoothstep(0.,.14,y);float hot=smoothstep(.45,1.15,body)*tip;gl_FragColor=vec4(mix(uC1*vec3(1.,.55,.5),uC2,hot)*a*vA*(.5+.55*hot)*smoothstep(3.,14.,vD),1.);${OUT}}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; const im = (g.attributes.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(PIECES * 16), 16)); im.setUsage(THREE.DynamicDrawUsage); a.array.fill(-1); o.own = g; return o;
}
// the wave: a sheet that stands up across the road and curls over at the top
function tide(F) {
  if (!tideG) { tideG = new THREE.PlaneGeometry(2, 1, 40, 10); const p = tideG.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5, a = v * 2.3; p.setY(i, Math.sin(a) * 1); p.setZ(i, 0.95 - v * 1.5 - (1 - Math.cos(a)) * 0.35); } }
  const o = new THREE.Mesh(tideG, new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uK: { value: 0 }, uC1: { value: new THREE.Color(F.c) }, uC2: { value: new THREE.Color(F.c2) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'uniform float uT;varying vec2 vUv;varying float vY;void main(){vUv=uv;vec3 p=position;p.y*=1.+.16*sin(p.x*7.+uT*6.)+.08*sin(p.x*17.-uT*9.);p.z+=.12*sin(p.x*5.+uT*4.);vY=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: `uniform vec3 uC1,uC2;uniform float uT,uK;varying vec2 vUv;varying float vY;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){float s=n(vec2(vUv.x*46.,vY*5.-uT*3.5)),f=n(vec2(vUv.x*24.+uT,vY*9.-uT*6.));float foam=smoothstep(.62,.95,vY+f*.3)+smoothstep(.16,.0,vY-f*.1)*.7;vec3 c=mix(uC1*.35,uC1*1.05,vY*.7+s*.3)+uC2*pow(s,4.)*.5;c=mix(c,vec3(1.)*.95+uC2*.35,clamp(foam,0.,1.));float e=smoothstep(1.,.86,abs(vUv.x*2.-1.));gl_FragColor=vec4(c,e*uK*mix(.62,.95,clamp(foam,0.,1.)));${OUT}}` }));
  o.frustumCulled = false; o.renderOrder = 5; o.shared = true; return o;
}
export function meshFor(k, kind) { const F = FORMS[kind]; return k === 'fire' ? flames(F) : k === 'tide' ? tide(F) : k === 'drone' ? new THREE.Mesh(new THREE.OctahedronGeometry(0.85), new THREE.MeshBasicMaterial({ color: new THREE.Color(F.c).multiplyScalar(2.2) })) : null; }
export function dropPow(m) { m.removeFromParent(); m.material.dispose(); if (!m.shared) (m.own || m.geometry).dispose(); }

// One frame of one of them. o: the thing; e: the ship it belongs to; w: the world it is in, if that is the one in view
export function tend(o, age, dt, T, e, w, fx, ents, low) {
  const F = FORMS[o.kind], p = e?.p, with_ = p && p.sec === o.sec && !(p.hyp > 0) && !e.gone;
  if (o.k === 'fire') {
    const last = o.pts[o.pts.length - 1]; if (age < LAY && with_ && p.warp <= 0 && p.h < 7 && (!last || p.d - last.d > 8.5) && o.n < PIECES) {
      const f = { d: p.d - 3, x: p.x, t: age }; o.pts.push(f); if (o.m && w) { const j = o.n, s = T.local(f.d, o.sec); w.loop.pos(s, f.x, 0, P1, fr); const a = (j * 2.4) % 1.2 - 0.6, c = Math.cos(a), n = Math.sin(a); P2.copy(fr.R).multiplyScalar(c).addScaledVector(fr.T, n); M.makeBasis(P2.clone().multiplyScalar(5.6), fr.U.clone().multiplyScalar(4.6 + (j % 3) * 0.7), new V().crossVectors(P2, fr.U)); M.setPosition(P1); const g = o.m.geometry; M.toArray(g.attributes.instanceMatrix.array, j * 16); g.attributes.aF.setXY(j, age + 0.01, (j * 0.618) % 1); g.attributes.instanceMatrix.needsUpdate = g.attributes.aF.needsUpdate = true; }
      o.n++;
    }
    while (o.pts.length && age - o.pts[0].t > BURN) o.pts.shift(); if (o.m) o.m.material.uniforms.uT.value = age;
    if (w && o.pts.length && Math.random() < (low ? 0.3 : 0.7)) { const f = o.pts[Math.floor(Math.random() * o.pts.length)]; T.pos(f.d, o.sec, f.x + (Math.random() - 0.5) * 4, 0.6, P1, fr); fx.spark(P1, P2.copy(fr.U).multiplyScalar(6 + Math.random() * 7), F.c2, 0.4, 0.7, 2.4); }
  }
  if (o.k === 'tide') { o.d += o.v * dt; const k = Math.min(1, age / 0.3) * Math.min(1, (LASTS.tide - age) / 0.5); if (o.m && w) { w.place(o.m, T.local(o.d, o.sec), 0, 0); o.m.scale.set(16.5, 6.2 * k + 0.01, 6); const u = o.m.material.uniforms; u.uT.value = age; u.uK.value = k; o.m.visible = k > 0; if (!low || Math.random() < 0.4) { T.pos(o.d + 1, o.sec, (Math.random() - 0.5) * 30, 4.5 * k + Math.random(), P1, fr); fx.spark(P1, P2.copy(fr.T).multiplyScalar(o.v * 0.8).addScaledVector(fr.U, 5 + Math.random() * 6), '#ffffff', 0.5, 0.5, 1.4, 16); } } }
  if (o.k === 'well') { if (!with_) return; o.d = p.d; o.x = p.x; if (w && e.pos && e.ship) { if (age > (o.next || 0)) { o.next = age + 0.24; fx.ring(e.pos, e.ship.o.quaternion, (o.i = (o.i || 0) + 1) % 2 ? F.c : F.c2, 30, 2, 0.55, 1.1); }
    for (const q of ents) if (q !== e && q.pos && q.p.sec === o.sec && q.p.d > p.d + 4 && q.p.d < p.d + 140 && Math.random() < 0.7) { P1.copy(q.pos); P2.copy(e.pos).sub(P1).multiplyScalar(1.7).addScaledVector(e.fwd, p.vs * 0.9); fx.spark(P1, P2, F.c, 0.55, 0.5, 2.6); } } }
  if (o.k === 'ram') { if (!with_) return; o.d = p.d; o.x = p.x; if (w && e.pos && e.ship && age > (o.next || 0)) { o.next = age + 0.13; T.pos(p.d + 4.5, p.sec, p.x, p.h + 0.4, P1); fx.ring(P1, e.ship.o.quaternion, (o.i = (o.i || 0) + 1) % 2 ? F.c : F.c2, 1.2, 8.5, 0.26, 2.2); } }
}
