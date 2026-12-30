// What chases you in an escape mission (story.js): a wall of storm, fire, snow or dark that fills the road behind you.
// Three curved sheets, one behind the other, laid across the track; everything that boils in them is in the shader.
import * as THREE from 'three';
import { FRONTS } from './story.js';
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 X=fract(vec2(i.x,i.x+1.)*.3183099+.1)*17.,Y=fract(vec2(i.y,i.y+1.)*.3183099+.1)*17.,Z=fract(vec2(i.z,i.z+1.)*.3183099+.1)*17.;vec4 P=X.xyxy*Y.xxyy,S=X.xyxy+Y.xxyy,c=mix(fract(P*Z.x*(S+Z.x)),fract(P*Z.y*(S+Z.y)),f.z);vec2 e=mix(c.xz,c.yw,f.x);return mix(e.x,e.y,f.y);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const M = new THREE.Matrix4(), P = new THREE.Vector3(), P2 = new THREE.Vector3(), fr = { R: new THREE.Vector3(), T: new THREE.Vector3(), U: new THREE.Vector3() };
export class Front {
  constructor(kind) {
    const F = (this.F = FRONTS[kind]), pos = [], uv = [], ix = []; let b = 0; for (const l of [0, 1, 2]) { for (let i = 0; i <= 20; i++) for (const v of [0, 0.5, 1]) { const a = (i / 20 - 0.5) * 2.5; pos.push(Math.sin(a) * (58 - l * 6), v * (44 + l * 8) - 6, (1 - Math.cos(a)) * -34 + l * 9 - v * 5); uv.push(i / 20 + l * 3, v); } for (let i = 0; i < 20; i++) for (const k of [0, 1]) { const q = b + i * 3 + k; ix.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); } b += 63; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    this.u = { uT: { value: 0 }, uC: { value: new THREE.Color(F.c) }, uC2: { value: new THREE.Color(F.c2) }, uH: { value: F.solid ? 0 : 1 } };
    this.o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: F.solid ? THREE.NormalBlending : THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv;varying float vD;void main(){vUv=uv;vec4 q=modelViewMatrix*vec4(position,1.);vD=-q.z;gl_Position=projectionMatrix*q;}',
      fragmentShader: `uniform float uT,uH;uniform vec3 uC,uC2;varying vec2 vUv;varying float vD;${NOISE}void main(){float l=floor(vUv.x/3.+.001),x=vUv.x-l*3.,y=vUv.y;vec3 p=vec3(x*9.,y*3.4-uT*(.35+.25*uH),uT*.55+l*4.);float n=fb(p+fb(p*1.7+3.)*1.3),r=fb(vec3(x*22.,y*8.-uT*1.6,l*7.+uT*.4));
        float edge=smoothstep(0.,.16,x)*smoothstep(1.,.84,x)*smoothstep(1.,.45,y+(n-.5)*.7),a=smoothstep(.22,.62,n+.22*(1.-y))*edge;vec3 c=mix(uC,uC2,smoothstep(.42,.86,n*.65+r*.5));c+=uC2*pow(smoothstep(.5,.9,r),3.)*(.5+uH*2.2);a=mix(a*.92,a*(.55+r),uH);a*=smoothstep(1.,9.,vD);gl_FragColor=vec4(c*mix(1.,a*1.3,uH),mix(a,1.,uH));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.o.frustumCulled = false; this.o.renderOrder = 8; this.o.userData.keep = true; this.o.layers.set(1);
  }
  update(T, sec, d, dt, scene, show) { this.u.uT.value += dt; const o = this.o; o.visible = show; if (!show) return; if (o.parent !== scene) scene.add(o); T.pos(d, sec, 0, 0, P, fr); M.makeBasis(fr.R, fr.U, P2.copy(fr.T).negate()); o.position.copy(P); o.quaternion.setFromRotationMatrix(M); }
  dispose() { this.o.geometry.dispose(); this.o.material.dispose(); this.o.removeFromParent(); }
}
