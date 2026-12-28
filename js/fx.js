// Effects: particles (simulated on the GPU), shock rings, ship trails, the air around the camera, and the
// camera-riding overlays (speed streaks, the wormhole tunnel, the light-speed tunnel).
import * as THREE from 'three';

const V = THREE.Vector3, ADD = THREE.AdditiveBlending;
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}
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
      vertexShader: `attribute vec3 aV;attribute vec4 aB,aC;uniform float uT,uPx;varying vec4 vC;
        void main(){float age=uT-aB.x,life=aB.y;float k=clamp(age/life,0.,1.);float dr=aC.a;float tt=dr>0.?(1.-exp(-dr*age))/dr:age;
          vec3 p=position+aV*tt+vec3(0.,-.5*aB.w*age*age,0.);vec4 q=modelViewMatrix*vec4(p,1.);
          float on=step(0.,age)*step(age,life);gl_PointSize=on*min(aB.z*(.35+.65*(1.-k))*900.*uPx/-q.z,140.*uPx);vC=vec4(aC.rgb,(1.-k)*on${additive ? '' : '*smoothstep(3.,14.,-q.z)'});gl_Position=projectionMatrix*q;}`, // dust right in front of the lens fades: up close a puff is a big flat grey disc
      fragmentShader: additive ? `varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC.rgb*vC.a*pow(max(1.-r,0.),1.6),1.);${OUT}}`
        : `varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=vC.a*smoothstep(1.,.2,r)*.5;gl_FragColor=vec4(vC.rgb,a);${OUT}}` }));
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

// light ribbon behind an engine
export class Trail {
  constructor(color, n = 30) {
    this.n = n; this.pts = []; const g = (this.g = new THREE.BufferGeometry()); this.a = new Float32Array(n * 6); this.k = new Float32Array(n * 4); const ix = []; for (let i = 0; i < n - 1; i++) { const q = i * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.a, 3)); g.setAttribute('k', new THREE.BufferAttribute(this.k, 2)); g.setIndex(ix);
    this.u = { uC: { value: new THREE.Color(color) }, uI: { value: 1 }, uT: { value: 0 } };
    this.o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 k;varying vec2 v;varying vec3 vP;void main(){v=k;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 uC;uniform float uI,uT;varying vec2 v;varying vec3 vP;
        void main(){float edge=clamp(1.-abs(v.y*2.-1.),0.,1.),tail=clamp(v.x,0.,1.);
          float taper=smoothstep(0.,.16,tail)*pow(tail,1.35),core=pow(edge,5.5),soft=pow(edge,.72);
          float flow=.76+.24*sin(vP.z*.62-uT*17.+v.y*9.);float filament=pow(max(0.,sin(vP.z*.31-uT*10.+v.y*21.)),18.)*edge;
          vec3 c=mix(uC,vec3(1.,.97,.88),core*.92);c*=soft*.42+core*.95+filament*.72;
          c*=taper*flow*uI;gl_FragColor=vec4(c,1.);${OUT}}` }));
    this.o.frustumCulled = false; this.o.renderOrder = 6;
  }
  reset() { this.pts.length = 0; }
  push(p, r, w) {
    const P = this.pts; if (P.length && P[0].p.distanceTo(p) > 80) P.length = 0; const q = P.length >= this.n ? P.pop() : { p: new V(), r: new V() }; q.p.copy(p); q.r.copy(r); q.w = w; P.unshift(q);
    for (let i = 0; i < this.n; i++) { const e = P[Math.min(i, P.length - 1)], f = 1 - i / (this.n - 1), h = e.w * (0.3 + 0.7 * f); this.a.set([e.p.x - e.r.x * h, e.p.y - e.r.y * h, e.p.z - e.r.z * h, e.p.x + e.r.x * h, e.p.y + e.r.y * h, e.p.z + e.r.z * h], i * 6); this.k.set([f, 0, f, 1], i * 4); }
    this.u.uT.value += 0.045;
    this.g.attributes.position.needsUpdate = this.g.attributes.k.needsUpdate = true;
  }
  dispose() { this.g.dispose(); this.o.material.dispose(); this.o.removeFromParent(); }
}

export class FX {
  constructor() {
    this.o = new THREE.Group(); this.sparks = new Particles(5000, true); this.dust = new Particles(1500, false); this.o.add(this.sparks.o, this.dust.o);
    this.col = new THREE.Color(); this.v = new V(); this.t = 0;
    // shock rings: a small pool of expanding discs
    const ringM = () => new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 } }, transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
      // vD: distance from the eye. A ring you are about to fly through fades out, or it would veil the whole picture.
      vertexShader: 'varying vec2 vUv;varying float vD;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);vD=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader: `uniform vec3 uC;uniform float uK;varying vec2 vUv;varying float vD;void main(){float r=length(vUv-.5)*2.;float w=.1+.25*uK;float a=smoothstep(1.,1.-w*.4,r)*smoothstep(1.-w*2.,1.-w,r)*(1.-uK)*smoothstep(3.,18.,vD);gl_FragColor=vec4(uC*a*2.,1.);${OUT}}` });
    this.rings = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringM()); m.visible = false; m.frustumCulled = false; m.renderOrder = 8; this.o.add(m); return { m, t: 0, life: 0, r0: 1, r1: 1 }; }); this.ri = 0;
    // overlays that ride on the camera
    const ov = (this.ov = new THREE.Group()); this.o.add(ov);
    const n = 160, a = new Float32Array(n * 6); this.sl = Array.from({ length: n }, () => { const t = Math.random() * 6.28, r = 6 + Math.random() * 26; return [Math.cos(t) * r, Math.sin(t) * r, -Math.random() * 170]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false, blending: ADD })); this.lines.frustumCulled = false; this.lines.renderOrder = 10; ov.add(this.lines);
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
  // ---- one-shot effects
  spark(pos, vel, color, size = 0.5, life = 0.5, k = 2, grav = 0, drag = 0) { this.col.set(color).multiplyScalar(k); this.sparks.spawn(pos, vel, this.col, size, life, grav, drag); }
  puff(pos, vel, color, size = 3, life = 1.2, drag = 1.5) { this.col.set(color); this.dust.spawn(pos, vel, this.col, size, life, 0, drag); }
  burst(pos, color, n, speed, size, life, base, k = 2.4, grav = 0) {
    const v = this.v; for (let i = 0; i < n; i++) { v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random())); if (base) v.add(base); this.spark(pos, v, color, size * (0.5 + Math.random()), life * (0.5 + Math.random()), k, grav, 1.2); }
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
    this.amb = new THREE.Points(g, m); this.amb.frustumCulled = false; this.amb.renderOrder = 7; this.o.add(this.amb);
  }
  // s: { speed (m/s), warp 0..1, hyper 0..1, hyperK 0..1 (white-out), px }
  update(dt, cam, s) {
    this.t += dt; const px = s.px || 1; this.sparks.update(dt, px); this.dust.update(dt, px);
    for (const r of this.rings) if (r.m.visible) { r.t += dt; const k = r.t / r.life; if (k >= 1) { r.m.visible = false; continue; } const e = 1 - (1 - k) * (1 - k); r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e); r.m.material.uniforms.uK.value = k; }
    this.ov.position.copy(cam.position); this.ov.quaternion.copy(cam.quaternion);
    const a = this.lines.geometry.attributes.position, k = Math.max(0, Math.min(1, (s.speed - 95) / 80)); this.lines.material.opacity = k * (s.mobile ? 0.28 : 0.5); this.lines.visible = k > 0.02 && !(s.hyper > 0.5);
    if (this.lines.visible) { this.sl.forEach((p, i) => { p[2] += s.speed * dt * 1.3; if (p[2] > 4) p[2] -= 174; a.setXYZ(i * 2, p[0], p[1], p[2]); a.setXYZ(i * 2 + 1, p[0], p[1], p[2] - 2 - k * 12); }); a.needsUpdate = true; }
    this.wu.uT.value = this.t; this.wu.uO.value = s.warp || 0; this.worm.visible = (s.warp || 0) > 0.01;
    this.hu.uT.value = this.t; this.hu.uO.value = s.hyper || 0; this.hu.uK.value = s.hyperK || 0; this.hyper.visible = (s.hyper || 0) > 0.01;
    if (this.amb) { this.au.uT.value = this.t; this.au.uPx.value = px; this.au.uCam.value.copy(cam.position); }
  }
}
