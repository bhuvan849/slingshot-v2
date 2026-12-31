// Effects: particles (simulated on the GPU), shock rings, ship trails, the air around the camera, and the
// camera-riding overlays (speed streaks, the wormhole tunnel, the light-speed tunnel).
import * as THREE from 'three';

const V = THREE.Vector3, ADD = THREE.AdditiveBlending;
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 X=fract(vec2(i.x,i.x+1.)*.3183099+.1)*17.,Y=fract(vec2(i.y,i.y+1.)*.3183099+.1)*17.,Z=fract(vec2(i.z,i.z+1.)*.3183099+.1)*17.;vec4 P=X.xyxy*Y.xxyy,S=X.xyxy+Y.xxyy,c=mix(fract(P*Z.x*(S+Z.x)),fract(P*Z.y*(S+Z.y)),f.z);vec2 e=mix(c.xz,c.yw,f.x);return mix(e.x,e.y,f.y);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// A ring buffer of particles. Each is written once when it is born; the vertex shader moves it from then on
// (start + velocity with drag + gravity), so thousands cost nothing on the CPU.
class Particles {
  constructor(n, additive) {
    this.n = n; this.i = 0; this.lo = n; this.hi = -1; const g = (this.g = new THREE.BufferGeometry());
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.b = new Float32Array(n * 4).fill(-99); this.c = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aV', new THREE.BufferAttribute(this.v, 3)); g.setAttribute('aB', new THREE.BufferAttribute(this.b, 4)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4));
    for (const a of Object.values(g.attributes)) a.setUsage(THREE.DynamicDrawUsage);
    this.u = { uT: { value: 0 }, uPx: { value: 1 } };
    this.o = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: additive ? ADD : THREE.NormalBlending,
      vertexShader: `attribute vec3 aV;attribute vec4 aB,aC;uniform float uT,uPx;varying vec4 vC;varying float vSeed;
        void main(){vSeed=fract(aB.x*17.31+position.x*.37);float age=uT-aB.x,life=aB.y;float k=clamp(age/life,0.,1.);float dr=aC.a;float tt=dr>0.?(1.-exp(-dr*age))/dr:age;
          vec3 p=position+aV*tt+vec3(0.,-.5*aB.w*age*age,0.);vec4 q=modelViewMatrix*vec4(p,1.);
          float on=step(0.,age)*step(age,life);float sz=on*min(aB.z*(${additive ? '.35+.65*(1.-k)' : '.45+.9*sqrt(k)'})*900.*uPx/-q.z,190.*uPx);gl_PointSize=sz;${additive ? '' : 'q.y+=sz*-q.z/(projectionMatrix[1][1]*720.*uPx)*.8;'}vC=vec4(aC.rgb,(1.-k)*on${additive ? '' : '*smoothstep(3.,14.,-q.z)'});gl_Position=projectionMatrix*q;}`, // dust right in front of the lens fades: up close a puff is a big flat grey disc. And a puff rests on the road: centred there, its lower half would be under it, cut off in a hard straight line
      fragmentShader: additive ? `varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC.rgb*vC.a*pow(max(1.-r,0.),1.6),1.);${OUT}}`
        : `varying vec4 vC;varying float vSeed;${NOISE}void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.,cs=cos(vSeed*6.28),sn=sin(vSeed*6.28);p=mat2(cs,sn,-sn,cs)*p;float n=ns(vec3(p*4.5,vSeed*40.+(1.-vC.a)*1.4))*.65+ns(vec3(p*10.,vSeed*9.))*.35;float a=vC.a*smoothstep(.95,.1,r+(n-.5)*.75)*.6;gl_FragColor=vec4(vC.rgb*(.7+.6*n+.25*p.y),a);${OUT}}` }));
    this.o.frustumCulled = false; this.o.renderOrder = additive ? 9 : 8;
  }
  // size in metres, life in seconds, k = brightness, grav m/s2 downward, drag 1/s
  spawn(pos, vel, col, size, life, grav = 0, drag = 0) {
    const i = (this.i = (this.i + 1) % this.n); this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([vel.x, vel.y, vel.z], i * 3);
    this.b.set([this.u.uT.value, life, size, grav], i * 4); this.c.set([col.r, col.g, col.b, drag], i * 4); if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  update(dt, px) {
    this.u.uT.value += dt; this.u.uPx.value = px; if (this.hi < 0) return;
    for (const a of Object.values(this.g.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo + 1) * a.itemSize); a.needsUpdate = true; }
    this.lo = this.n; this.hi = -1;
  }
}

// Sparks: like the particles above, but each is a short bright line drawn from where it was a moment ago to where it
// is, and one that is given a floor (a direction that is up, and its height) bounces off it, twice, losing speed.
class Sparks {
  constructor(n) {
    this.n = n; this.i = 0; this.lo = n; this.hi = -1; const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (k, name, fill = 0) => { const a = new Float32Array(n * k).fill(fill), at = new THREE.InstancedBufferAttribute(a, k); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at); return at; };
    this.at = [A(3, 'aP'), A(3, 'aV'), A(4, 'aB', -99), A(4, 'aC'), A(4, 'aG')]; g.instanceCount = n; this.u = { uT: { value: 0 } };
    this.o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aP,aV;attribute vec4 aB,aC,aG;uniform float uT;varying vec4 vC;varying vec2 vQ;
        vec3 at(float t){t=max(t,0.);float dr=aC.a,tt=dr>0.?(1.-exp(-dr*t))/dr:t,g=aB.w;if(aG.w<0.||g<=0.)return aP+aV*tt+vec3(0.,-.5*g*t*t,0.);
          vec3 up=aG.xyz;float vu=dot(aV,up),h0=aG.w;vec3 flat0=aV-up*vu;float s0=sqrt(vu*vu+2.*g*h0),t1=(vu+s0)/g,h;
          if(t<t1)h=h0+vu*t-.5*g*t*t;else{float v1=s0*.5,T1=2.*v1/g,q=t-t1;if(q<T1)h=v1*q-.5*g*q*q;else{v1*=.45;q-=T1;h=max(v1*q-.5*g*q*q,0.);}}
          return aP+flat0*tt+up*(h-h0);}
        void main(){float age=uT-aB.x,life=aB.y,k=clamp(age/life,0.,1.);vec4 a=modelViewMatrix*vec4(at(age),1.),b=modelViewMatrix*vec4(at(age-.028),1.);
          vec2 d=a.xy/-a.z-b.xy/-b.z;float L=length(d);vec2 n=L>1e-5?vec2(-d.y,d.x)/L:vec2(1.,0.),f=L>1e-5?d/L:vec2(0.,1.);float sz=aB.z*(.35+.65*(1.-k))*.55;
          float on=step(0.,age)*step(age,life)*step(1.5,-a.z)*step(1.5,-b.z);vec4 q=mix(b,a,position.y);q.xy+=(n*position.x+f*(position.y*2.-1.))*sz*mix(.42,1.,smoothstep(.9,2.5,aB.z));
          vC=vec4(aC.rgb,(1.-k)*(1.-k*.3));vQ=vec2(position.x,position.y);gl_Position=on>.5?projectionMatrix*q:vec4(0.,0.,-9.,1.);}`,
      fragmentShader: `varying vec4 vC;varying vec2 vQ;void main(){float w=1.-abs(vQ.x),e=smoothstep(0.,.45,vQ.y)*smoothstep(1.,.8,vQ.y);float a=pow(w,1.7)*e;gl_FragColor=vec4((vC.rgb+vec3(.5)*pow(w,6.)*vC.rgb)*vC.a*a,1.);${OUT}}` }));
    this.o.frustumCulled = false; this.o.renderOrder = 9;
  }
  spawn(p, v, c, size, life, grav = 0, drag = 0, up = null, h = -1) {
    const i = (this.i = (this.i + 1) % this.n), [P, V3, B, C, G] = this.at; P.setXYZ(i, p.x, p.y, p.z); V3.setXYZ(i, v.x, v.y, v.z); B.setXYZW(i, this.u.uT.value, life, size, grav); C.setXYZW(i, c.r, c.g, c.b, drag); if (up) G.setXYZW(i, up.x, up.y, up.z, Math.max(0, h)); else G.setXYZW(i, 0, 1, 0, -1);
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; this.until = Math.max(this.until || 0, this.u.uT.value + life);
  }
  update(dt) { this.u.uT.value += dt; this.o.visible = this.u.uT.value < (this.until || 0); if (this.hi < 0) return; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo + 1) * a.itemSize); a.needsUpdate = true; } this.lo = this.n; this.hi = -1; }
}

// What a ship at speed does to a wet road: two sheets of spray thrown out from under the hull and a churned strip
// between them. One small shape, laid on the deck behind every ship that needs it with a single draw command; everything that moves in it is in the shader.
const CAP = 16; // ships at most
export class Wakes {
  constructor() {
    const pos = [], uv = [], sd = [], ix = [], nu = 14, nv = 5; let base = 0;
    for (const s of [-1, 0, 1]) { for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(0, 0, 0); uv.push(i / nu, j / nv); sd.push(s); if (i < nu && j < nv) { const a = base + i * (nv + 1) + j; ix.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1); } } base += (nu + 1) * (nv + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 1)); g.setIndex(ix); g.instanceCount = 0; this.g = g;
    this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP * 18), 18).setUsage(THREE.DynamicDrawUsage); [['aX', 3, 0], ['aY', 3, 3], ['aZ', 3, 6], ['aP', 3, 9], ['aU', 3, 12], ['aC', 3, 15]].forEach(([n, k, o]) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.b, k, o))); this.all = new Set();
    this.o = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      // local axes: x right, y up off the deck, z back along the road. aU: how strong, how far the road has run, boost
      vertexShader: `attribute float sd;attribute vec3 aX,aY,aZ,aP,aU,aC;varying vec2 vUv;varying float vS,vD;varying vec3 vQ,vC;void main(){vUv=uv;vS=sd;vQ=aU;vC=aC;float uK=aU.x,uRun=aU.y,u=uv.x,v=uv.y;vec3 p;float L=5.+15.*uK;
        if(sd==0.)p=vec3((v-.5)*(2.2+1.6*u),.07,1.2+u*L*1.15);else{float h=(.25+1.75*uK)*sqrt(u+.02)*(1.-.55*u);p=vec3(sd*(1.3+2.1*u+v*v*(.5+1.5*u)),.06+v*h+.12*sin(u*17.-uRun*.9)*v,.9+u*L);}
        vec4 q=viewMatrix*vec4(aX*p.x+aY*p.y+aZ*p.z+aP,1.);vD=-q.z;gl_Position=projectionMatrix*q;}`,
      fragmentShader: `varying vec2 vUv;varying float vS,vD;varying vec3 vQ,vC;${NOISE}void main(){float uK=vQ.x,uRun=vQ.y,uB=vQ.z,u=vUv.x,v=vUv.y,z=u*(5.+15.*uK)-uRun*.55;
        float drops=pow(ns(vec3(z*2.6,v*13.,vS*7.)),3.)*2.2,mist=fb(vec3(z*.55,v*2.4,vS*3.+4.));float a;
        if(vS==0.)a=(.35*mist+drops*.35)*smoothstep(0.,.25,v)*smoothstep(1.,.75,v)*.55;else a=(mist*.75*smoothstep(1.,.05,v)+drops*smoothstep(1.,.35,v))*(.3+.7*smoothstep(.0,.2,v));
        a*=smoothstep(0.,.07,u)*pow(1.-u,1.5)*uK*smoothstep(1.5,6.,vD);gl_FragColor=vec4(mix(vC,vec3(1.,.72,.4),uB*.55*(1.-u))*a,1.);${OUT}}` }));
    this.o.frustumCulled = false; this.o.renderOrder = 5; this.o.layers.set(1); this.o.visible = false;
  }
  // one ship's: place `o` and set `u`, and it is there while o.visible is
  take() { const h = { o: new THREE.Object3D(), u: { uC: { value: new THREE.Color('#cfe6ff') }, uK: { value: 0 }, uRun: { value: 0 }, uB: { value: 0 } }, dispose: () => this.all.delete(h) }; h.o.visible = false; this.all.add(h); return h; }
  lay() {
    let n = 0; const A = this.b.array; for (const h of this.all) { if (!h.o.visible || n >= CAP) continue; h.o.updateMatrix(); const e = h.o.matrix.elements, u = h.u, c = u.uC.value; A.set([e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14], u.uK.value, u.uRun.value, u.uB.value, c.r, c.g, c.b], n++ * 18); }
    this.g.instanceCount = n; this.o.visible = n > 0; if (n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, n * 18); this.b.needsUpdate = true; }
  }
}

// Light ribbons behind the engines: all of them one mesh, a slot for each ship. `one` is the same mesh again with only your own ship's slot, for the reflections.
export class Trails {
  constructor(n = 30) {
    this.n = n; const g = (this.g = new THREE.BufferGeometry()), N = CAP * n * 2, k = new Float32Array(N * 2), id = new Float32Array(N), ix = []; this.a = new Float32Array(N * 3); this.free = []; this.used = 0; this.dirty = false;
    for (let s = 0; s < CAP; s++) { this.free.unshift(s); for (let i = 0; i < n; i++) { const q = (s * n + i) * 2, f = 1 - i / (n - 1); k.set([f, 0, f, 1], q * 2); id[q] = id[q + 1] = s; if (i < n - 1) ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    this.pa = new THREE.BufferAttribute(this.a, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pa); g.setAttribute('k', new THREE.BufferAttribute(k, 2)); g.setAttribute('id', new THREE.BufferAttribute(id, 1)); g.setIndex(ix); g.setDrawRange(0, 0); this.per = (n - 1) * 6;
    this.u = { uC: { value: Array.from({ length: CAP }, () => new THREE.Vector4()) }, uT: { value: new Float32Array(CAP) } }; this.slot = Array(CAP).fill(null);
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 k;attribute float id;uniform vec4 uC[${CAP}];uniform float uT[${CAP}];varying vec2 v;varying vec3 vP;varying vec4 vC;varying float vD,vT;void main(){int s=int(id+.5);vec4 c=uC[s];v=k;vP=position;vC=c;vT=uT[s];vec4 q=viewMatrix*vec4(position,1.);vD=-q.z;gl_Position=c.a>0.?projectionMatrix*q:vec4(2.,2.,2.,1.);}`,
      fragmentShader: `varying vec2 v;varying vec3 vP;varying vec4 vC;varying float vD,vT;
        void main(){float edge=clamp(1.-abs(v.y*2.-1.),0.,1.),tail=clamp(v.x,0.,1.);
          float taper=smoothstep(0.,.16,tail)*pow(tail,1.35),core=pow(edge,5.5),soft=pow(edge,.72);
          float flow=.76+.24*sin(vP.z*.62-vT*17.+v.y*9.);float filament=pow(max(0.,sin(vP.z*.31-vT*10.+v.y*21.)),18.)*edge;
          vec3 c=mix(vC.rgb,vec3(1.,.97,.88),core*.92);c*=soft*.42+core*.95+filament*.72;
          c*=taper*flow*vC.a*smoothstep(3.,11.,vD);gl_FragColor=vec4(c,1.);${OUT}}` });
    this.o = new THREE.Mesh(g, mat); this.o.layers.set(1); const g1 = (this.g1 = new THREE.BufferGeometry()); for (const q of ['position', 'k', 'id']) g1.setAttribute(q, g.attributes[q]); g1.setIndex(g.index); g1.setDrawRange(0, 0); this.one = new THREE.Mesh(g1, mat); this.one.layers.set(3); for (const m of [this.o, this.one]) { m.frustumCulled = false; m.renderOrder = 6; m.visible = false; }
  }
  take(color) {
    const s = this.free.pop() ?? CAP - 1, n = this.n, P = [], a = this.a, at = s * n * 6, all = this;
    const h = (this.slot[s] = { pts: P, u: { uC: { value: new THREE.Color(color) }, uI: { value: 0 } }, on: true, mine: false, t: 0, reset() { P.length = 0; },
      push(p, r, w) {
        if (P.length && P[0].p.distanceTo(p) > 80) P.length = 0; const add = P.length < 2 || P[1].p.distanceTo(p) > 1.7, q = !add ? P.shift() : P.length >= n ? P.pop() : { p: new V(), r: new V() }; q.p.copy(p); q.r.copy(r); q.w = w; P.unshift(q); // points are spaced by distance, so the ribbon is as long at 30 frames a second as at 144
        for (let i = 0, j = at; i < n; i++) { const e = P[Math.min(i, P.length - 1)], x = e.p, y = e.r, k = e.w * (0.3 + 0.7 * (1 - i / (n - 1))); a[j++] = x.x - y.x * k; a[j++] = x.y - y.y * k; a[j++] = x.z - y.z * k; a[j++] = x.x + y.x * k; a[j++] = x.y + y.y * k; a[j++] = x.z + y.z * k; }
        h.t += 0.045; all.dirty = true;
      },
      dispose() { if (all.slot[s] === h) { all.slot[s] = null; all.free.push(s); } } }); return h;
  }
  lay() {
    let hi = -1, me = -1; for (let s = 0; s < CAP; s++) { const h = this.slot[s], c = this.u.uC.value[s]; if (!h || !h.on || h.pts.length < 2 || h.u.uI.value <= 0) { c.w = 0; continue; } const q = h.u.uC.value; c.set(q.r, q.g, q.b, h.u.uI.value); this.u.uT.value[s] = h.t; hi = s; if (h.mine) me = s; }
    this.o.visible = hi >= 0; this.g.setDrawRange(0, (hi + 1) * this.per); this.one.visible = me >= 0; if (me >= 0) this.g1.setDrawRange(me * this.per, this.per);
    if (this.dirty && hi >= 0) { this.dirty = false; this.pa.clearUpdateRanges(); this.pa.addUpdateRange(0, (hi + 1) * this.n * 6); this.pa.needsUpdate = true; }
  }
}

export class FX {
  constructor() {
    this.o = new THREE.Group(); this.sparks = new Sparks(2400); this.dust = new Particles(1500, false); this.trails = new Trails(); this.wakes = new Wakes(); this.o.add(this.sparks.o, this.dust.o, this.trails.o, this.trails.one, this.wakes.o); this.dust.o.layers.set(1);
    this.col = new THREE.Color(); this.v = new V(); this.t = 0; this.floor = null; this.floorH = -1;
    // wreckage: a pool of torn plates that tumble, bounce and go dark
    const n0 = 44; this.sh = Array.from({ length: n0 }, () => ({ t: 9, p: new V(), v: new V(), ax: new V(), up: new V(0, 1, 0), h: 0, a: 0, s: 1 })); this.shi = 0; const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.4, 0.6, 0.12, -0.1, 0.1, 0, 0.55, -0.5, 0, -0.4, 0.1, 0, 0.55, -0.35, 0.18, 0.2], 3)); sg.computeVertexNormals();
    this.shards = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: '#6b7078', metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }), n0); this.shards.frustumCulled = false; this.shards.visible = false; for (let i = 0; i < n0; i++) this.shards.setColorAt(i, new THREE.Color(1, 1, 1)); this.o.add(this.shards); this.shM = new THREE.Matrix4(); this.shQ = new THREE.Quaternion();
    // one flash card for a blast
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: ADD, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform vec3 uC;uniform float uK;varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;float r=length(p),a=atan(p.y,p.x);float ray=pow(.5+.5*sin(a*7.+1.),6.)*.6+pow(.5+.5*sin(a*11.),9.)*.5;gl_FragColor=vec4(uC*pow(max(1.-r,0.),2.)*(1.+ray*2.5)*(1.-uK)*(1.-uK),1.);${OUT}}` })); this.flash.visible = false; this.flash.renderOrder = 10; this.o.add(this.flash); this.flT = 9;
    // shock rings: a small pool of expanding discs
    const ringM = () => new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 } }, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      // vD: distance from the eye. A ring you are about to fly through fades out, or it would veil the whole picture.
      vertexShader: 'varying vec2 vUv;varying float vD;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);vD=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader: `uniform vec3 uC;uniform float uK;varying vec2 vUv;varying float vD;void main(){float r=length(vUv-.5)*2.;float w=.045+.12*uK;float a=smoothstep(1.,1.-w*.4,r)*smoothstep(1.-w*2.,1.-w,r)*(1.-uK)*smoothstep(8.,24.,vD);gl_FragColor=vec4(uC*a*2.,1.);${OUT}}` });
    this.rings = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringM()); m.visible = false; m.frustumCulled = false; m.renderOrder = 8; this.o.add(m); return { m, t: 0, life: 0, r0: 1, r1: 1 }; }); this.ri = 0;
    // overlays that ride on the camera
    const ov = (this.ov = new THREE.Group()); this.o.add(ov);
    // The air going past: specks fixed in the world, each drawn as a short line along the way you are flying, as long
    // as the distance covered in a moment. They wrap round the camera on the GPU, so they cost one draw call and no
    // work on the CPU, and because they stay put in space they slide past at exactly the ship's speed.
    const n = 420, sp = new Float32Array(n * 12), sc = new Float32Array(n * 8), ix = [];
    for (let i = 0; i < n; i++) { const r = [Math.random(), Math.random(), Math.random()]; [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach((c, j) => { sp.set(r, i * 12 + j * 3); sc.set(c, i * 8 + j * 2); }); const q = i * 4; ix.push(q, q + 1, q + 2, q, q + 2, q + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sp, 3)); g.setAttribute('aC', new THREE.BufferAttribute(sc, 2)); g.setIndex(ix);
    this.lu = { uCam: { value: new V() }, uDir: { value: new V(0, 0, -1) }, uLen: { value: 1 }, uO: { value: 0 }, uC: { value: new THREE.Color('#dfeaff') } };
    this.lines = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.lu, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 aC;uniform vec3 uCam,uDir;uniform float uLen;varying float vA,vY;
        void main(){const float B=130.;vec3 p=mod(position*B-uCam-uDir*30.+B*.5,B)-B*.5+uDir*30.;float along=dot(p,uDir),off=length(p-uDir*along);
          vec3 q=p+uDir*uLen*(aC.y-.5);vec3 sd=normalize(cross(uDir,normalize(q)+vec3(1e-4)));q+=sd*aC.x*(.016+.0011*length(p));
          vA=smoothstep(62.,30.,abs(along-30.))*smoothstep(3.5,9.,off)*smoothstep(60.,34.,off)*(.35+.65*position.x);vY=aC.y;gl_Position=projectionMatrix*viewMatrix*vec4(uCam+q,1.);}`,
      fragmentShader: `uniform vec3 uC;uniform float uO;varying float vA,vY;void main(){gl_FragColor=vec4(uC*(vA*uO*smoothstep(0.,.35,vY)*smoothstep(1.,.8,vY)),1.);${OUT}}` })); this.lines.frustumCulled = false; this.lines.layers.set(1); this.lines.renderOrder = 10; this.o.add(this.lines);
    const tube = () => new THREE.CylinderGeometry(7, 2, 160, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, -70);
    const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    this.wu = { uT: { value: 0 }, uO: { value: 0 } };
    this.worm = new THREE.Mesh(tube(), new THREE.ShaderMaterial({ uniforms: this.wu, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, vertexShader: VS,
      fragmentShader: `uniform float uT,uO;varying vec2 vUv;${NOISE}void main(){float a=vUv.x*6.283+vUv.y*7.;float n=fb(vec3(cos(a)*2.,sin(a)*2.,vUv.y*22.-uT*16.)),m=ns(vec3(cos(a)*9.,sin(a)*9.,vUv.y*6.-uT*10.));vec3 c=mix(vec3(.05,.02,.22),vec3(.38,.3,1.),smoothstep(.3,.6,n));c=mix(c,vec3(.4,1.,.95),smoothstep(.58,.74,n));c+=vec3(1.)*pow(m,9.)*3.;c+=vec3(.8,.85,1.)*smoothstep(.3,0.,vUv.y)*.9;gl_FragColor=vec4(c*.62,uO);${OUT}}` }));
    // light speed: stars pulled into long streaks, blue ahead, warm at the rim, a white core that swells at each end
    this.hu = { uT: { value: 0 }, uO: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color('#9fd0ff') } };
    this.hyper = new THREE.Mesh(tube(), new THREE.ShaderMaterial({ uniforms: this.hu, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, vertexShader: VS,
      fragmentShader: `uniform float uT,uO,uK;uniform vec3 uC;varying vec2 vUv;${NOISE}void main(){float a=vUv.x;float y=vUv.y;
        float lane=floor(a*140.);float h=hs(vec3(lane,3.,1.));float ph=fract(y*(.6+h*1.4)-uT*(2.5+h*4.)+h*7.);
        float streak=step(.82,h)*smoothstep(0.,.08,ph)*smoothstep(.75,.12,ph)*smoothstep(.5,.2,abs(fract(a*140.)-.5));
        float lane2=floor(a*420.);float h2=hs(vec3(lane2,9.,2.));float ph2=fract(y*(1.+h2*2.)-uT*(4.+h2*5.)+h2*3.);float fine=step(.9,h2)*smoothstep(.6,.1,ph2)*.5;
        float mist=fb(vec3(cos(a*6.283)*1.5,sin(a*6.283)*1.5,y*5.-uT*7.));
        vec3 c=mix(vec3(1.,.82,.6),uC,smoothstep(.0,.6,y))*(streak*3.2+fine*1.6)+uC*.22*mist*smoothstep(.2,.8,mist+ .2);
        c+=vec3(.75,.88,1.)*smoothstep(.34,0.,y)*(1.2+3.*uK)+vec3(1.)*uK*.9;gl_FragColor=vec4(c,uO);${OUT}}` }));
    for (const m of [this.worm, this.hyper]) { m.renderOrder = 50; m.visible = false; m.frustumCulled = false; ov.add(m); }
    this.amb = null;
  }
  // take away everything in flight: for a cut to another time or place
  clear() { this.sparks.u.uT.value += 60; this.dust.u.uT.value += 60; for (const r of this.rings) r.m.visible = false; }
  // ---- one-shot effects
  spark(pos, vel, color, size = 0.5, life = 0.5, k = 2, grav = 0, drag = 0) { this.col.set(color).multiplyScalar(k); this.sparks.spawn(pos, vel, this.col, size, life, grav, drag, this.floor, this.floorH); }
  // sparks thrown after this bounce off a floor `h` metres under them, up being `up`; on(null) ends it
  on(up, h = 0) { this.floor = up ? (this.fl ||= new V()).copy(up) : null; this.floorH = h; }
  puff(pos, vel, color, size = 3, life = 1.2, drag = 1.5) { this.col.set(color); this.dust.spawn(pos, vel, this.col, size, life, 0, drag); }
  burst(pos, color, n, speed, size, life, base, k = 2.4, grav = 0) {
    const v = this.v; for (let i = 0; i < n; i++) { v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random())); if (base) v.add(base); this.spark(pos, v, color, size * (0.5 + Math.random()), life * (0.5 + Math.random()), k, grav, 1.2); }
  }
  // a ship is hit: a white flash, fire, a ring along the deck, plates torn off, sparks that skitter down the road, and
  // smoke that hangs after the ship has gone. base: the ship's velocity. up, h: the deck under it.
  blast(pos, up, h, base, color, px = 1) {
    const v = this.v; this.flash.position.copy(pos); this.flash.material.uniforms.uC.value.set('#ffb870').multiplyScalar(0.85); this.flT = 0; this.flash.visible = true; this.on(up, h);
    for (let i = 0; i < 70 * px; i++) { v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(8 + 34 * Math.random()).addScaledVector(up, 9).addScaledVector(base, 0.45 + Math.random() * 0.5); this.spark(pos, v, Math.random() < 0.7 ? '#ffb050' : '#fff0d0', 0.3 + Math.random() * 0.5, 0.7 + Math.random() * 0.9, 3.4, 30, 0.5); }
    this.on(null); for (let i = 0; i < 16 * px; i++) { v.set(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(17).addScaledVector(base, 0.35 + Math.random() * 0.3); this.spark(pos, v, i % 3 ? '#ff6a1e' : '#ffb347', 1.4 + Math.random() * 1.6, 0.25 + Math.random() * 0.25, 0.7, -4, 3); this.puff(pos, v.multiplyScalar(0.8), i % 2 ? '#1b1a1f' : '#38333a', 4 + Math.random() * 5, 1.3 + Math.random(), 1.8); }
    for (let i = 0; i < 16 * px; i++) { const s = this.sh[(this.shi = (this.shi + 1) % this.sh.length)]; s.t = 0; s.p.copy(pos); s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(26).addScaledVector(up, 9 + Math.random() * 10).addScaledVector(base, 0.42 + Math.random() * 0.5); s.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); s.up.copy(up); s.h = h; s.a = 8 + Math.random() * 16; s.s = 0.35 + Math.random() * 0.9; const c = (this.shC ||= new THREE.Color()).set(i % 3 ? color : '#5a5e66'); this.shards.setColorAt(this.sh.indexOf(s), c); }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true; this.shards.visible = true;
  }
  // a ring that grows from r0 to r1 metres, lying in the plane facing `quat`
  ring(pos, quat, color, r0, r1, life = 0.5, k = 2) { const r = this.rings[(this.ri = (this.ri + 1) % this.rings.length)]; r.m.position.copy(pos); r.m.quaternion.copy(quat); r.m.material.uniforms.uC.value.set(color).multiplyScalar(k); Object.assign(r, { t: 0, life, r0, r1 }); r.m.visible = true; }
  // ---- the air around the camera: dust, snow, embers, fireflies... cfg: { color, size, count, drift: [x, y, z], twinkle, glow }
  // Motes drifting in a world's air (dust, snow, embers, fireflies): glowing ones are added to the picture, solid ones
  // cover it. The two materials are made once and kept, with a hidden point each so that their programs are compiled
  // at start-up: made afresh for every world they would compile in the first frame after each light-speed jump.
  ambientMats() {
    if (!this.ambM) this.ambM = [false, true].map((solid) => {
      const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uCam: { value: new V() }, uC: { value: new THREE.Color() }, uS: { value: 0.25 }, uD: { value: new V() }, uTw: { value: 0 }, uBox: { value: 180 } }, transparent: true, depthWrite: false, blending: solid ? THREE.NormalBlending : ADD,
        vertexShader: `uniform float uT,uPx,uS,uTw,uBox;uniform vec3 uCam,uD;varying float vA;void main(){vec3 p=position*uBox+uD*uT+vec3(sin(uT*.7+position.y*40.),cos(uT*.5+position.x*40.),sin(uT*.6+position.z*40.))*1.5;
        p=mod(p-uCam+uBox*.5,uBox)-uBox*.5+uCam;vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=min(uS*900.*uPx/-q.z,40.*uPx);
        vA=smoothstep(uBox*.5,uBox*.3,length(p-uCam))*smoothstep(1.5,6.,-q.z)*mix(1.,.5+.5*sin(uT*3.+position.x*90.),uTw);gl_Position=projectionMatrix*q;}`,
        fragmentShader: `uniform vec3 uC;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(uC*vA*pow(max(1.-r,0.),1.5),${solid ? 'vA*smoothstep(1.,.3,r)' : '1.'});${OUT}}` });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)); const keep = new THREE.Points(g, m); keep.visible = false; keep.frustumCulled = false; this.o.add(keep);
      return m;
    });
    return this.ambM;
  }
  setAmbient(cfg) {
    if (this.amb) { this.amb.geometry.dispose(); this.amb.parent?.remove(this.amb); this.amb = null; } if (!cfg) return;
    const n = cfg.count ?? 500, a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = Math.random(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = this.ambientMats()[cfg.solid ? 1 : 0], u = (this.au = m.uniforms);
    u.uC.value.set(cfg.color).multiplyScalar(cfg.glow ?? 1.5); u.uS.value = cfg.size ?? 0.25; u.uD.value.set(...(cfg.drift || [0, 0, 0])); u.uTw.value = cfg.twinkle ?? 0; u.uBox.value = cfg.box ?? 180;
    this.amb = new THREE.Points(g, m); this.amb.frustumCulled = false; this.amb.layers.set(1); this.amb.renderOrder = 7; this.o.add(this.amb);
  }
  // s: { speed (m/s), dir: unit vector of travel, color, q, warp 0..1, hyper 0..1, hyperK 0..1 (white-out), px }
  update(dt, cam, s) {
    this.t += dt; const px = s.px || 1; this.sparks.update(dt); this.dust.update(dt, px);
    for (const r of this.rings) if (r.m.visible) { r.t += dt; const k = r.t / r.life; if (k >= 1) { r.m.visible = false; continue; } const e = 1 - (1 - k) * (1 - k); r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e); r.m.material.uniforms.uK.value = k; }
    if (this.flT < 1) { this.flT += dt / 0.24; const k = Math.min(1, this.flT); this.flash.material.uniforms.uK.value = k; this.flash.scale.setScalar(3 + 5 * Math.sqrt(k)); this.flash.quaternion.copy(cam.quaternion); if (k >= 1) this.flash.visible = false; }
    if (this.shards.visible) { let any = false; const m = this.shM; this.sh.forEach((q, i) => { if (q.t > 2.2) { this.shards.setMatrixAt(i, m.makeScale(0, 0, 0)); return; } any = true; q.t += dt; q.v.addScaledVector(q.up, -26 * dt).multiplyScalar(1 - 0.35 * dt); q.p.addScaledVector(q.v, dt); const vu = q.v.dot(q.up); q.h += vu * dt; if (q.h < 0.1 && vu < 0) { q.v.addScaledVector(q.up, -1.45 * vu); q.p.addScaledVector(q.up, 0.1 - q.h); q.h = 0.1; q.a *= 0.7; } m.compose(q.p, this.shQ.setFromAxisAngle(q.ax, q.t * q.a), this.v.setScalar(q.p.distanceToSquared(cam.position) < 64 ? 0 : q.s * Math.min(1, (2.2 - q.t) * 2))); this.shards.setMatrixAt(i, m); }); this.shards.instanceMatrix.needsUpdate = true; if (!any) this.shards.visible = false; }
    this.trails.lay(); this.wakes.lay(); this.ov.position.copy(cam.position); this.ov.quaternion.copy(cam.quaternion);
    const k = Math.max(0, Math.min(1, (s.speed - 45) / 95)), L = this.lu; this.lines.visible = k > 0.02 && !(s.hyper > 0.5) && !(s.warp > 0.5);
    if (this.lines.visible) { L.uCam.value.copy(cam.position); if (s.dir) L.uDir.value.copy(s.dir); L.uLen.value = 0.6 + s.speed * (0.018 + 0.03 * k * k); L.uO.value = k * (s.mobile ? 0.5 : 0.75); if (s.color) L.uC.value.set(s.color); this.lines.geometry.setDrawRange(0, ((s.q > 1 ? 260 : s.q > 0 ? 150 : 90) * (s.mobile ? 0.7 : 1) | 0) * 6); }
    this.wu.uT.value = this.t; this.wu.uO.value = s.warp || 0; this.worm.visible = (s.warp || 0) > 0.01;
    this.hu.uT.value = this.t; this.hu.uO.value = s.hyper || 0; this.hu.uK.value = s.hyperK || 0; this.hyper.visible = (s.hyper || 0) > 0.01;
    if (this.amb) { this.au.uT.value = this.t; this.au.uPx.value = px; this.au.uCam.value.copy(cam.position); }
  }
}
