// A sharp picture from few pixels. Every frame is drawn small, and each time with its grid of pixels shifted by a part of
// a pixel. What earlier frames have found is kept in a picture at the screen's full size (the history). For each spot of
// the new picture this pass works out where that same spot was a frame ago, takes what is known of it from there, and adds
// what the new frame has seen. So over a few frames every spot has been looked at in many places: edges come out
// smoother than by drawing each pixel four times over, for less than half the work.
//   where a spot was: from its depth and how the camera moved. Ships move by themselves: spots inside a ship's own box
//   follow that ship.
//   what no longer holds (something came out from behind something else, a light went on): what is known is held within
//   the range of colours that the new frame shows round that spot, which throws the old away wherever it is wrong.
import * as THREE from 'three';

const N = 4, M4 = THREE.Matrix4;
export const taaMat = (mat) => mat({
  tC: { value: null }, tD: { value: null }, tH: { value: null }, tAO: { value: null }, uAO: { value: 0 }, uR: { value: new THREE.Vector4() }, uO: { value: new THREE.Vector4() }, uJ: { value: new THREE.Vector2() }, uM: { value: new M4() }, uSky: { value: new M4() }, uKeep: { value: 0 }, uBase: { value: 0.1 },
  uBox: { value: Array.from({ length: N }, () => new M4()) }, uWas: { value: Array.from({ length: N }, () => new M4()) }, uHalf: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uShips: { value: 0 }, uFar: { value: 0 },
}, `precision highp sampler2D;uniform sampler2D tC,tD,tH,tAO;uniform vec4 uR,uO;uniform vec2 uJ;uniform mat4 uM,uSky,uBox[${N}],uWas[${N}];uniform vec4 uHalf[${N}];uniform float uKeep,uBase,uAO;uniform int uShips;uniform float uFar;varying vec2 vUv;
  // one pixel of the new frame: its colour (brought into 0..1), counted by how near its middle is, and how far away it is
  void S(ivec2 o,ivec2 i,ivec2 top,vec2 d0,inout vec3 sum,inout vec3 mean,inout vec3 sqr,inout vec2 w,inout float near,inout ivec2 at){
    ivec2 p=clamp(i+o,ivec2(0),top);vec3 c=min(texelFetch(tC,p,0).rgb,vec3(60.));c/=1.+max(c.r,max(c.g,c.b));vec2 d=d0+vec2(o);float k=max(0.,1.-.42*dot(d,d));k*=k;mean+=c*k;sqr+=c*c*k;w.y+=k;k*=k;sum+=c*k;w.x+=k;
    float z=texelFetch(tD,p,0).r;if(z<near){near=z;at=p;}} // (what stands in front decides how the edge moves)
  void main(){
    vec2 q=vUv*uR.xy+uJ;ivec2 i=ivec2(q),top=ivec2(uR.xy)-1;vec2 d0=vec2(i)+.5-q;vec3 sum=vec3(0.),mean=vec3(0.),sqr=vec3(0.);vec2 w=vec2(0.);float near=1.;ivec2 at=i;
    S(ivec2(0,0),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(-1,0),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(1,0),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(0,-1),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(0,1),i,top,d0,sum,mean,sqr,w,near,at);
    #ifdef FULL
    S(ivec2(-1,-1),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(1,-1),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(-1,1),i,top,d0,sum,mean,sqr,w,near,at);S(ivec2(1,1),i,top,d0,sum,mean,sqr,w,near,at);
    #endif
    vec3 now=sum/w.x,m=mean/w.y,r=sqrt(abs(sqr/w.y-m*m));
    if(uAO>.01){float l=max(now.r,max(now.g,now.b)),ao=mix(1.,mix(textureLod(tAO,vUv,0.).r,1.,smoothstep(.4,.62,l)),uAO);now*=ao;m*=ao;r*=ao;} // contact shadow (not on what shines)
    // where it was
    vec2 off=vec2(at-i)*uR.zw;vec4 clip=vec4((off+vUv)*2.-1.,near*2.-1.,1.),was=(near<1.?uM:uSky)*clip;
    if(near<uFar)for(int s=0;s<uShips;s++){vec4 b=uBox[s]*clip;vec3 l=abs(b.xyz/b.w-vec3(0.,uHalf[s].w,0.));if(l.x<uHalf[s].x&&l.y<uHalf[s].y&&l.z<uHalf[s].z){was=uWas[s]*clip;break;}}
    // a: how much this frame has to say about this very spot. More where its nearest pixel lies close by, and where things rush past
    vec2 hv=was.xy/was.w*.5+.5-off,go=(hv-vUv)*uO.xy,e=d0*uO.xy*uR.zw;float v=length(go),a=uBase*(.3+.7*max(0.,1.-.6*dot(e,e)));a*=1.+.9*clamp((v-12.)*.014,0.,1.);
    if(hv.x<0.||hv.y<0.||hv.x>1.||hv.y>1.||was.w<=0.||uKeep<.5)a=1.;
    vec3 h=now;if(a<1.){
      // the history, read with a curve through its pixels so that it stays sharp however often it is moved
      vec2 P=hv*uO.xy,c1=floor(P-.5)+.5,f=P-c1,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2,p0=(c1-1.)*uO.zw,p3=(c1+2.)*uO.zw,p12=(c1+w2/w12)*uO.zw;
      float g0=w12.x*w0.y,g1=w0.x*w12.y,g2=w12.x*w12.y,g3=w3.x*w12.y,g4=w12.x*w3.y;
      h=(textureLod(tH,vec2(p12.x,p0.y),0.).rgb*g0+textureLod(tH,vec2(p0.x,p12.y),0.).rgb*g1+textureLod(tH,p12,0.).rgb*g2+textureLod(tH,vec2(p3.x,p12.y),0.).rgb*g3+textureLod(tH,vec2(p12.x,p3.y),0.).rgb*g4)/(g0+g1+g2+g3+g4);h=clamp(h,0.,1.);h*=h;
      r=r*(1.6-.5*clamp(v*.026-.05,0.,1.))+3e-4;vec3 o=h-m,t=abs(o)/r;float k=max(t.x,max(t.y,t.z));if(k>1.)h=m+o/k; // held within what the new frame shows here
      // thin bright things (rails, stars) are not in every frame: let what is known of them fade, not blink
      float dl=abs(now.g-h.g)/max(max(now.g,h.g),.12);a*=1.-.45*clamp(dl*1.4,0.,1.)*(1.-clamp(v*.04,0.,1.));}
    // kept as square roots in ten bits a colour: half the memory of the usual way. A different rounding every frame, so that nothing sticks.
    float nz=fract(52.9829189*fract(dot(gl_FragCoord.xy+uJ*37.,vec2(.06711056,.00583715))));gl_FragColor=vec4(sqrt(max(mix(h,now,a),0.))+(nz-.5)/1023.,1.);}`);

// where each frame's grid of pixels stands: a sequence that fills the pixel evenly however few of it are taken
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const SEQ = Array.from({ length: 32 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

export class Memory {
  constructor(m, make) { this.m = m; this.a = make(); this.b = make(); this.n = 0; this.ok = false; this.vp = new M4(); this.was = new M4(); this.inv = new M4(); this.t = new M4(); this.old = new WeakMap(); this.at = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.d2 = new THREE.Vector3(); }
  size(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.ok = false; }
  dispose() { this.a.dispose(); this.b.dispose(); }
  // Shift the camera's grid for this frame. Call after(), then before the next frame, unshift().
  shift(cam, w, h) { const j = (this.j = SEQ[this.n++ % (this.len || 16)]), e = cam.projectionMatrix.elements; cam.updateMatrixWorld(); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.e8 = e[8]; this.e9 = e[9]; e[8] -= (2 * j[0]) / w; e[9] -= (2 * j[1]) / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
  unshift(cam) { const e = cam.projectionMatrix.elements; e[8] = this.e8; e[9] = this.e9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
  // what this frame's pass needs to know. ships: the objects that move by themselves, nearest first
  aim(cam, world, ships, w, h) {
    const u = this.m.uniforms, a = this.a; u.uR.value.set(w, h, 1 / w, 1 / h); u.uO.value.set(a.width, a.height, 1 / a.width, 1 / a.height); u.uJ.value.set(this.j[0], this.j[1]);
    cam.getWorldDirection(this.d2); if (world !== this.world || this.at.distanceTo(cam.position) > 45 || this.dir.dot(this.d2) < 0.55) this.ok = false; this.world = world; this.at.copy(cam.position); this.dir.copy(this.d2); // (a cut: nothing known holds any more)
    this.inv.copy(this.vp).invert(); u.uM.value.multiplyMatrices(this.was, this.inv); { const m = this.t.copy(this.mw || cam.matrixWorld); m.setPosition(cam.position); u.uSky.value.multiplyMatrices(this.pm || cam.projectionMatrix, m.invert()).multiply(this.inv); (this.mw ||= new M4()).copy(cam.matrixWorld); (this.pm ||= new M4()).copy(cam.projectionMatrix); } // the sky rides with the camera: only turning moves it
    u.uKeep.value = this.ok ? 1 : 0; let n = 0, far = 0;
    for (const o of ships || []) { if (n >= N) break; const p = this.old.get(o); if (p && p.f === this.n - 1 && this.ok) { u.uBox.value[n].copy(o.matrixWorld).invert().multiply(this.inv); u.uWas.value[n].multiplyMatrices(this.was, p.m).multiply(u.uBox.value[n]); const k = o.userData.taaK || 1; u.uHalf.value[n].set(4.8 * k, 2.1 * k, 6.4 * k, 1.35 * k); n++; far = Math.max(far, this.d2.setFromMatrixPosition(o.matrixWorld).distanceTo(cam.position) + 9 * k); } }
    for (const o of ships || []) { let p = this.old.get(o); if (!p) this.old.set(o, (p = { m: new M4(), f: 0 })); p.m.copy(o.matrixWorld); p.f = this.n; }
    u.uShips.value = n; { const a = cam.near, b = cam.far, z = Math.max(a, far); u.uFar.value = (b / (b - a)) * (1 - a / z); } // (nothing beyond the last ship can belong to one)
     u.tH.value = this.b.texture; this.was.copy(this.vp); this.ok = true;
  }
  flip() { const t = this.a; this.a = this.b; this.b = t; return t; }
}
