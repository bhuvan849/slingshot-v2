// Renderer set-up and the picture chain. Four steps, no more:
//   1 the scene, into a float buffer (multisampled on the upper tiers)
//   2 glow: a chain of ever smaller half-size copies, blurred down and back up, and on High the sun's shafts
//   3 one last pass that does everything else at once: speed blur, colour fringing, glow, vignette, exposure, film curve
//   4 where the picture is drawn smaller than the screen: enlarged along its edges, not across them, and sharpened
// It also holds the quality tiers (0 low, 1 medium, 2 high) and keeps the frame rate up by itself: first by drawing
// fewer pixels, then by dropping a tier.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE, lean } from './world/kit.js';
import { warmDepths } from './world/batch.js';
import { warmSky } from './world/world.js';
import { taaMat, Memory } from './taa.js';
import { page } from './util.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const mat = (uniforms, fragmentShader, p = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...p });
const deep = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), buffer = (o) => lean.of(deep(o));
// the most pixels each tier may draw, in millions: a big or very dense screen is drawn a little under its own resolution
const BUDGET = [0.62, 0.74, 2.2], FEW = [0.38, 0.44, 0.74], HOLD = [0.5, 0.66, 1.15], SCREEN = [1.1, 1.3, 2.4], SAMPLES = [0, 2, 4], LEVELS = [4, 6, 7]; // (below High the glow starts at a quarter of the picture's size, not half: the same light for a third of the work)

// The two colours a world's picture leans to, from the colours it already has: shadows to its deep sky (or against its light, where the sky is black), lights to its sun.
function gradeOf(l) {
  const pure = (h, k) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b, 1e-4); c.multiplyScalar(1 / m); const g = (c.r + c.g + c.b) / 3; return new THREE.Color((c.r - g) * k, (c.g - g) * k, (c.b - g) * k); }, G = l.grade || {}, top = new THREE.Color(l.top);
  return { k: G.k ?? (top.r + top.g + top.b < 0.02 ? 0.2 : 0.32), v: G.v ?? 0.2, dark: pure(G.dark || (top.r + top.g + top.b < 0.02 ? '#1c3a66' : l.top), G.dk ?? 0.055), lite: pure(G.lite || l.sun, G.lk ?? 0.07) };
}

// Every colour a pixel can have, already put through the film curve, the screen's curve and the grade: a little more contrast,
// the dark parts leaning to one colour of this world and the bright ones to another, dull colours lifted more than strong ones.
function lutOf(g, expo) {
  const N = 32, d = new Uint16Array(N * N * N * 4), half = THREE.DataUtils.toHalfFloat, fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081), cl = (v) => Math.min(1, Math.max(0, v)), c = [0, 0, 0]; let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (x / (N - 1)) ** 2, b = (y / (N - 1)) ** 2, e = (z / (N - 1)) ** 2, k = (Math.min(60, 1 / Math.max(1e-3, 1 - Math.max(a, b, e))) * expo) / 0.6, R = a * k, G = b * k, B = e * k;
    const r = fit(0.59719 * R + 0.35458 * G + 0.04823 * B), s = fit(0.076 * R + 0.90834 * G + 0.01566 * B), t = fit(0.0284 * R + 0.13383 * G + 0.83777 * B);
    c[0] = cl(1.60475 * r - 0.53108 * s - 0.07367 * t); c[1] = cl(-0.10208 * r + 1.10813 * s - 0.00605 * t); c[2] = cl(-0.00327 * r - 0.07276 * s + 1.07602 * t);
    for (let i = 0; i < 3; i++) { const v = c[i] <= 0.0031308 ? c[i] * 12.92 : 1.055 * c[i] ** (1 / 2.4) - 0.055; c[i] = v + (v * v * (3 - 2 * v) - v) * g.k; }
    const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], q = 1 + g.v * (1 - Math.max(...c) + Math.min(...c)), w = (1 - l) ** 2 * cl((l + 0.03) / 0.16), D = [g.dark.r, g.dark.g, g.dark.b], L = [g.lite.r, g.lite.g, g.lite.b];
    for (let i = 0; i < 3; i++) d[o++] = half(cl(l + (c[i] + D[i] * w + L[i] * l * l - l) * q)); d[o++] = 15360;
  }
  const t = new THREE.Data3DTexture(d, N, N, N); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

// The same for three.js's own shadows: sixteen reads for every lit pixel, wherever it is, become reads only where there can be a shadow.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('texture2D( depths, uv )', 'textureLod( depths, uv, 0. )').replace('texture2D( shadow, uv )', 'textureLod( shadow, uv, 0. )');

export class Post {
  constructor(canvas, cam, touch) {
    // The page never shows through the picture and nothing solid is drawn straight to the screen, so the screen's own buffer
    // needs neither transparency (the browser would blend the whole page every frame) nor depth.
    const context = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance' }) || undefined;
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas, context, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true }));
    { const c = gl.getContext(); lean.on = gl.extensions.has('EXT_color_buffer_float') && (!touch || Math.max(0, ...c.getInternalformatParameter(c.RENDERBUFFER, c.R11F_G11F_B10F, c.SAMPLES)) >= 2); }
    // At the rim of a triangle the smoothing of edges asks for colours a hair outside it, where something that runs from
    // 0 to 1 can come out just under 0. A power or a root of that is no number at all, and shows as a string of black
    // dots along the edge (on real graphics chips; the software one hides it). So in every shader both start from 0.
    { const c = gl.getContext(), put = c.shaderSource.bind(c), SAFE = '#define pow(a,b) pow(max(a,0.),b)\n#define sqrt(a) sqrt(max(a,0.))\n';
      c.shaderSource = (s, t) => { const m = [...t.matchAll(/^#(version|extension)[^\n]*\n/gm)].pop(), i = m ? m.index + m[0].length : 0; put(s, t.slice(0, i) + SAFE + t.slice(i)); }; }
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 0.85; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false;
    // Solid things nearest first, by kind: ships, the road, structures, then the land under it all, then water. What is
    // hidden is then thrown away before its light is worked out. Within a kind, by material, to save switching.
    const turn = (m) => m.userData.turn ?? 4; gl.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || turn(a.material) - turn(b.material) || a.material.id - b.material.id || a.z - b.z || a.id - b.id);
    gl.debug.checkShaderErrors = /^(localhost|127\.|\[::1)/.test(location.hostname); // reading every shader's log back holds up the start of a race, so only do it while developing
    this.cam = cam; this.touch = touch; this.q = touch ? 1 : 2; this.auto = true; this.lowered = false; this.k = 1; this.quad = new FullScreenQuad(); this.sun = new THREE.Vector3(); this.reset(); this.onTier = () => {};
    this.texel = new THREE.Vector2();
    // step down: four overlapping bilinear taps and the middle. The first one also keeps only what is bright, and
    // weighs each tap by how dark it is, so one stray hot pixel cannot flicker the whole glow.
    this.part = new THREE.Vector2(1, 1); this.edge = new THREE.Vector2(1, 1); this.s = 1; this.top = 1; // how much of its buffer the picture fills
    this.first = mat({ t: { value: null }, uPx: { value: this.texel }, uS: { value: this.part }, uE: { value: this.edge } }, `uniform sampler2D t;uniform vec2 uPx,uS,uE;varying vec2 vUv;
      #ifdef TAA
      vec3 at(vec2 u){vec3 c=texture2D(t,u).rgb;c=min(c*c,vec3(.96));return c/(1.-max(c.r,max(c.g,c.b)));}
      #else
      vec3 at(vec2 u){return texture2D(t,min(u,uE)*uS).rgb;}
      #endif
      vec3 tap(vec2 o){vec3 c=min(at(vUv+o*uPx),vec3(24.));float l=max(c.r,max(c.g,c.b));float s=clamp(l-.7,0.,.6);s=s*s/1.2;c*=max(s,l-1.)/max(l,1e-4);return c;}
      void main(){vec4 s=vec4(0.);for(int i=0;i<4;i++){vec3 c=tap(vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.));float w=1./(1.+max(c.r,max(c.g,c.b)));s+=vec4(c*w,w);}gl_FragColor=vec4(s.rgb/s.w,1.);}`);
    this.down = mat({ t: { value: null }, uPx: { value: this.texel } }, `uniform sampler2D t;uniform vec2 uPx;varying vec2 vUv;
      void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=texture2D(t,vUv+uPx*vec2(-1.)).rgb+texture2D(t,vUv+uPx*vec2(1.)).rgb+texture2D(t,vUv+uPx*vec2(1.,-1.)).rgb+texture2D(t,vUv+uPx*vec2(-1.,1.)).rgb;gl_FragColor=vec4(c/8.,1.);}`);
    // step up: a small tent blur of the level below, added to this level's own light
    this.up = mat({ t: { value: null }, tSame: { value: null }, uPx: { value: this.texel }, uSpread: { value: 0.8 } }, `uniform sampler2D t,tSame;uniform vec2 uPx;uniform float uSpread;varying vec2 vUv;
      void main(){vec3 c=vec3(0.);c+=(texture2D(t,vUv+uPx*vec2(-.75,.75)).rgb+texture2D(t,vUv+uPx*vec2(.75,.75)).rgb+texture2D(t,vUv+uPx*vec2(.75,-.75)).rgb+texture2D(t,vUv+uPx*vec2(-.75,-.75)).rgb)*.17;
        c+=(texture2D(t,vUv+uPx*vec2(-1.5,0.)).rgb+texture2D(t,vUv+uPx*vec2(1.5,0.)).rgb+texture2D(t,vUv+uPx*vec2(0.,1.5)).rgb+texture2D(t,vUv+uPx*vec2(0.,-1.5)).rgb)*.08;
        gl_FragColor=vec4(texture2D(tSame,vUv).rgb+c*uSpread,1.);}`);
    // the sun's shafts: the bright copy smeared away from the sun, so anything that crosses it throws a beam
    this.rays = mat({ t: { value: null }, uSun: { value: new THREE.Vector2() }, uK: { value: 0 } }, `uniform sampler2D t;uniform vec2 uSun;uniform float uK;varying vec2 vUv;
      void main(){vec2 d=(uSun-vUv)/20.;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);vec2 p=vUv+d*j;vec3 c=vec3(0.);float w=1.;for(int i=0;i<18;i++){c+=min(texture2D(t,p).rgb,vec3(3.))*w;w*=.93;p+=d;}
        gl_FragColor=vec4(c*uK*.075*smoothstep(1.1,.1,length((vUv-uSun)*vec2(1.5,1.))),1.);}`);
    // Contact shadow (High and Ultra): how shut in each spot is by what stands close to it, found from the depth of the
    // picture alone. A few samples on a spiral within two metres of the spot, at half size, then smoothed.
    this.aoM = mat({ tD: { value: null }, uP: { value: new THREE.Vector4() }, uR: { value: new THREE.Vector2() }, uPx: { value: this.texel }, uS: { value: this.part }, uE: { value: this.edge } }, `uniform sampler2D tD;uniform vec4 uP;uniform vec2 uR,uPx,uS,uE;varying vec2 vUv;
      float zAt(vec2 u){return uP.x/(uP.y-textureLod(tD,min(u,uE)*uS,0.).r);} // metres in front of the eye
      vec3 at(vec2 u){u=(floor(u/uPx)+.5)*uPx;float z=zAt(u);return vec3((u*2.-1.)*uP.zw*z,-z);}
      void main(){vec3 p=at(vUv);float z=-p.z;if(z>FAR){gl_FragColor=vec4(1.,min(z,2000.),0.,1.);return;}
        vec3 a=at(vUv+vec2(uPx.x,0.))-p,b=p-at(vUv-vec2(uPx.x,0.)),c=at(vUv+vec2(0.,uPx.y))-p,d=p-at(vUv-vec2(0.,uPx.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float an=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,o=0.;vec2 r=min(uR/z,vec2(.09));
        for(int i=0;i<N;i++){float k=(float(i)+.5)/float(N);vec2 u=vUv+vec2(cos(an),sin(an))*r*sqrt(k);an+=2.39996;vec3 v=at(u)-p;float l2=dot(v,v),h=dot(v,n)-.012*z*.1-.03;o+=max(h,0.)/(l2+.12)*smoothstep(11.,2.5,l2);}
        gl_FragColor=vec4(clamp(1.-o*(3.78/float(N))*smoothstep(FAR,FAR*.5,z),0.,1.),z,0.,1.);}`, { defines: { N: 9, FAR: '240.' } });
    this.aoB = mat({ t: { value: null }, uPx: { value: this.texel } }, `uniform sampler2D t;uniform vec2 uPx;varying vec2 vUv;void main(){vec2 c=texture2D(t,vUv).rg;float s=0.,w=0.;for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=texture2D(t,vUv+(vec2(x,y)+.5)*uPx).rg;float k=max(0.,1.-abs(q.g-c.g)/(.05*c.g+.2));s+=q.r*k;w+=k;}gl_FragColor=vec4(w>.01?s/w:c.r,0.,0.,1.);}`);
    this.copy = mat({ t: { value: null }, toneMappingExposure: { value: 1 } }, `uniform sampler2D t;varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      void main(){gl_FragColor=linearToOutputTexel(vec4(ACESFilmicToneMapping(texture2D(t,vUv).rgb),1.));}`);
    // What a camera's glass does with strong light: bright things draw a thin streak across the picture, and the sun, while nothing
    // stands in front of it, throws a star of rays and a line of pale spots through the middle. Added to the glow at its small size.
    this.glass = mat({ t: { value: null }, uPx: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3() }, uC: { value: new THREE.Color() }, uA: { value: 1 }, uK: { value: 0 } }, `uniform sampler2D t;uniform vec2 uPx;uniform vec3 uSun,uC;uniform float uA,uK;varying vec2 vUv;
      float ns1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(fract(sin(i*91.7)*473.5),fract(sin((i+1.)*91.7)*473.5),f);}
      void main(){vec3 c=vec3(0.);for(int i=-7;i<=7;i++){float x=float(i);vec3 s=texture2D(t,vUv+vec2(x*2.6*uPx.x,0.)).rgb;c+=max(s-.55,0.)*exp(-abs(x)*.3);}c*=vec3(.5,.72,1.1)*.055;
        if(uSun.z>.01){vec2 a=vec2(uA,1.),s=(uSun.xy-.5)*a,p=(vUv-.5)*a,q=p-s;float see=0.;for(int i=0;i<5;i++){vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1.,(i==1||i==3)?-1.:1.)*1.5;see+=dot(texture2D(t,uSun.xy+o*uPx).rgb,vec3(.33));}see=clamp(see*.22,0.,1.)*uSun.z;
          float r=length(q),an=atan(q.y,q.x);c+=uC*see*(pow(ns1(an*7.+3.)*ns1(an*17.),1.6)*exp(-r*5.2)*1.5+exp(-r*13.)*.9+exp(-abs(q.y)*110.)*exp(-abs(q.x)*3.2)*.8);
          float off=1.-smoothstep(.0,.9,length(s)*.7);
          for(int i=0;i<5;i++){float k=i==0?-.42:i==1?-.78:i==2?.38:i==3?-1.25:-.16,R=i==0?.055:i==1?.12:i==2?.034:i==3?.19:.022;float d=length(p-s*k)/R;vec3 h=i==0?vec3(.5,.9,1.):i==1?vec3(.9,.6,1.):i==2?vec3(1.,.8,.5):i==3?vec3(.45,.7,1.):vec3(.7,1.,.75);c+=uC*h*see*(smoothstep(1.,.86,d)*(.35+.65*d*d))*.075*(i==3?.5:1.);}
          float hr=length(p+s*.55);c+=vec3(smoothstep(.05,0.,abs(hr-.5)),smoothstep(.05,0.,abs(hr-.52)),smoothstep(.05,0.,abs(hr-.54)))*uC*see*.03; }
        gl_FragColor=vec4(c*uK,1.);}`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // (Every picture here is read with a fixed level of detail. A plain read inside a branch makes the graphics chip work out both sides of it, always.)
    this.fin = mat({ tLut: { value: null }, tAO: { value: null }, uAO: { value: 0 }, uPx: { value: new THREE.Vector2() }, uWet: { value: 0 }, uWetC: { value: new THREE.Vector4() }, uAA: { value: 1 }, uSharp: { value: 0 }, t: { value: null }, tGlow: { value: null }, tRays: { value: null }, uGlow: { value: 0.1 }, uRays: { value: 0 }, uBlur: { value: 0 }, uCA: { value: 0.1 }, uVig: { value: 0.25 }, uSat: { value: 1 }, uFlash: { value: 0 }, uTint: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, toneMappingExposure: { value: 1 }, uT: { value: 0 }, uHeat: { value: new THREE.Vector4() }, uS: { value: this.part }, uE: { value: this.edge } }, `
      uniform vec4 uHeat,uWetC;uniform sampler2D tAO;uniform float uAO,uWet,uAA,uSharp;uniform vec2 uPx,uS,uE;uniform sampler2D t,tGlow,tRays;uniform highp sampler3D tLut;uniform float uGlow,uRays,uBlur,uCA,uVig,uSat,uFlash,uTint,uAspect,uT;uniform vec2 uFocus;varying vec2 vUv;
      #ifdef TAA
      vec4 tx(vec2 u){vec3 c=textureLod(t,u,0.).rgb;c=min(c*c,vec3(.984));return vec4(c/(1.-max(c.r,max(c.g,c.b))),1.);}
      #else
      vec4 tx(vec2 u){return textureLod(t,clamp(u,vec2(0.),uE)*uS,0.);}
      #endif
      // (the picture may fill only part of its buffer: see ease())
      #include <tonemapping_pars_fragment>
      float hsh(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
      float vno(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
      float rnd(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){
        // hot air behind the engines: the picture swims there. uHeat: centre, radius, strength
        vec2 at=vUv;
        #if TAPS > 1
        if(uHeat.w>.01){vec2 hd=(vUv-uHeat.xy)*vec2(uAspect,1.);float hm=uHeat.w*exp(-dot(hd,hd)/(uHeat.z*uHeat.z))*smoothstep(uHeat.z*.35,-uHeat.z*.35,hd.y);if(hm>.02){vec2 hp=vUv*vec2(uAspect,1.)*62.;at+=(vec2(vno(hp+vec2(0.,uT*17.)),vno(hp+vec2(31.,uT*14.)))-.5)*.0045*hm;}}
        #endif
        // on the glass: drops that land, sit a moment and are blown outward (rain, spray), or grit (uWetC.a = 1)
        float grit=0.;
        #if TAPS > 1
        if(uWet>.01){for(int L=0;L<2;L++){float sc=L==0?9.:17.;vec2 q=vUv*vec2(uAspect,1.)*sc;vec2 id=floor(q);float h=hsh(id+float(L)*37.),tt=uT*(.35+h*.5)+h*9.,ph=fract(tt);float h2=hsh(id+floor(tt)*1.7);
          vec2 dir=normalize(vUv-.5+1e-3);vec2 cp=vec2(.5)+(vec2(hsh(id+h2),hsh(id+h2+3.))-.5)*.5+dir*ph*ph*.22;vec2 v=fract(q)-cp;float R=.07+.13*h2*(1.-.5*ph),k=smoothstep(R,R*.35,length(v))*step(h2,uWet)*smoothstep(0.,.08,ph)*smoothstep(1.,.55,ph)*smoothstep(.12,.3,length(vUv-vec2(.5,.36)));at-=v*k*(1.-uWetC.a)*.16/sc*3.;grit=max(grit,k*(.25+.75*uWetC.a));}}
        #endif
        vec2 d=vUv-uFocus;vec2 a=d*vec2(uAspect,1.);float r=length(a);float j=rnd(gl_FragCoord.xy);
        // speed blur spreads from where the view is heading. The middle of the picture, where the road and the ship are, stays sharp.
        vec2 sh=(vUv-vec2(.5,.27))*vec2(uAspect*.95,1.55);float keep=smoothstep(.16,.42,length(sh));
        float amt=uBlur*.115*smoothstep(.16,.95,r)*keep;vec2 f=d*uCA*.016*smoothstep(.25,1.,r);vec3 c;
        #if TAPS > 1
        // (inside a quarter of the height from the centre f is nothing, so one look does for all three colours)
        #if TAPS < 7
        // (one look per step: the first steps count more for one colour and the last ones for another, which draws the same coloured fringe as three looks each)
        if(amt>.0006){c=vec3(0.);vec3 w=vec3(0.);for(int i=0;i<TAPS+1;i++){float k=(float(i)+j)/float(TAPS+1);vec3 e=vec3(1.35-.7*k,1.,.65+.7*k);c+=min(tx(at-d*amt*k+f*(2.*k-1.)).rgb,vec3(12.))*e;w+=e;}c/=w;}
        #else
        if(amt>.0006&&r<=.25){c=vec3(0.);for(int i=0;i<TAPS;i++)c+=min(tx(at-d*amt*(float(i)+j)/float(TAPS)).rgb,vec3(12.));c/=float(TAPS);}
        else if(amt>.0006){c=vec3(0.);for(int i=0;i<TAPS;i++){float k=(float(i)+j)/float(TAPS);vec2 uv=at-d*amt*k;c+=min(vec3(tx(uv-f).r,tx(uv).g,tx(uv+f).b),vec3(12.));}c/=float(TAPS);}
        #endif
        else if(r<=.25)c=tx(at).rgb;
        else c=vec3(tx(at-f).r,tx(at).g,tx(at+f).b);
        #else
        c=tx(vUv).rgb;
        #endif
        // thin bright lines, far rails above all, crawl from one frame to the next. Where neighbours differ sharply the
        // spot is averaged along the edge, weighing each by how dark it is, so one hot pixel cannot sparkle.
        #ifdef TAA
        if(amt<.004){vec3 n1=textureLod(t,at+vec2(uPx.x,0.),0.).rgb,n2=textureLod(t,at-vec2(uPx.x,0.),0.).rgb,n3=textureLod(t,at+vec2(0.,uPx.y),0.).rgb,n4=textureLod(t,at-vec2(0.,uPx.y),0.).rgb,n0=sqrt(c/(1.+max(c.r,max(c.g,c.b))));
          vec3 lo=min(min(n1,n2),min(n3,n4)),hi=max(max(n1,n2),max(n3,n4));vec3 room=min(lo,1.-hi)/max(hi,1e-3);float k=-uSharp*clamp(sqrt(min(room.r,min(room.g,room.b))),0.,1.)*smoothstep(.004,.001,amt); // sharpened by as much as fits between the darkest and the brightest neighbour
          vec3 s=max((n0+k*(n1+n2+n3+n4))/(1.+4.*k),0.);s=clamp(s,lo*.88,hi*1.07+.01);s=min(s*s,vec3(.984));c=s/(1.-max(s.r,max(s.g,s.b)));}
        #else
        if(uAA>.5&&amt<.004){vec3 n1=tx(at+uPx*vec2(-1.,-1.)).rgb,n2=tx(at+uPx*vec2(1.,-1.)).rgb,n3=tx(at+uPx*vec2(-1.,1.)).rgb,n4=tx(at+uPx).rgb;const vec3 W=vec3(.3,.59,.11);
          float l1=dot(n1,W),l2=dot(n2,W),l3=dot(n3,W),l4=dot(n4,W),l0=dot(c,W);l1/=1.+l1;l2/=1.+l2;l3/=1.+l3;l4/=1.+l4;l0/=1.+l0;float lo=min(l0,min(min(l1,l2),min(l3,l4))),hi=max(l0,max(max(l1,l2),max(l3,l4)));
          if(hi-lo>max(.045,hi*.11)){vec2 g=vec2((l3+l4)-(l1+l2),(l1+l3)-(l2+l4));g=clamp(g/(min(abs(g.x),abs(g.y))+max((l1+l2+l3+l4)*.03,.008)),-4.,4.)*uPx;vec3 a1=tx(at+g*.17).rgb,a2=tx(at-g*.17).rgb,b1=tx(at+g*.5).rgb,b2=tx(at-g*.5).rgb;
            float w1=1./(1.+dot(a1,W)),w2=1./(1.+dot(a2,W)),w3=1./(1.+dot(b1,W)),w4=1./(1.+dot(b2,W));vec3 A=(a1*w1+a2*w2)/(w1+w2),B=(a1*w1+a2*w2+b1*w3+b2*w4)/(w1+w2+w3+w4);float lb=dot(B,W);lb/=1.+lb;c=mix(c,lb<lo||lb>hi?A:B,smoothstep(.004,.002,amt));}
          else if(uSharp>.01)c*=1.+clamp((l0-(l1+l2+l3+l4)*.25)*uSharp/max(l0,.06),-.25,.25);} // drawn at less than the screen's own sharpness: fine detail is lifted to make up for it (edges are left to the lines above)
        #endif
        #if RAYS > 0
        if(uAO>.01){float s=textureLod(tAO,vUv,0.).r,l=dot(c,vec3(.2126,.7152,.0722));c*=mix(1.,mix(s,1.,smoothstep(.55,1.6,l)),uAO);}
        #endif
        c=mix(c,uWetC.rgb,grit*uWetC.a*.75);c+=grit*(1.-uWetC.a)*.05;
        c+=textureLod(tGlow,vUv,0.).rgb*uGlow;
        #if RAYS > 0
        c+=textureLod(tRays,vUv,0.).rgb*uRays;
        #endif
        float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,uSat),0.);c=mix(c,c*vec3(1.2,.62,.66)+vec3(.04,0.,.01),uTint*.45);
        vec2 v=vUv-.5;c*=1.-uVig*smoothstep(.2,1.05,dot(v,v)*2.6);c+=vec3(1.,.98,.95)*uFlash*3.;
        // the film curve, the screen's own curve and this world's grade, all looked up at once in a small cube of colours (lutOf)
        c/=1.+max(c.r,max(c.g,c.b));c=textureLod(tLut,sqrt(c)*(31./32.)+.5/32.,0.).rgb;
        gl_FragColor=vec4(c+(j-.5)/255.,1.);}`, { defines: { TAPS: 8, RAYS: 1 } });
    // Enlarging: find which way the edge at this spot runs from the twelve pixels round it, and blend along that way with a
    // kernel that is long along the edge and short across it. Flat places need none of that and take one look.
    this.big = mat({ t: { value: null }, uZ: { value: new THREE.Vector4(1, 1, 1, 1) }, uSh: { value: 0.35 } }, `precision highp sampler2D;uniform sampler2D t;uniform vec4 uZ;uniform float uSh;varying vec2 vUv;
      vec3 P(ivec2 q){return texelFetch(t,clamp(q,ivec2(0),ivec2(uZ.xy)-1),0).rgb;}float L(vec3 c){return c.g+.5*(c.r+c.b);}
      vec3 A;float W;void K(vec2 o,vec2 d,vec2 l,float lob,vec3 c){vec2 v=vec2(dot(o,d),dot(o,vec2(-d.y,d.x)))*l;float r=min(dot(v,v),1./lob);float a=.4*r-1.,b=lob*r-1.;float w=(1.5625*a*a-.5625)*b*b;A+=c*w;W+=w;}
      void main(){vec2 p=vUv*uZ.xy-.5,f=fract(p);ivec2 i=ivec2(floor(p));vec3 F=P(i),G=P(i+ivec2(1,0)),J=P(i+ivec2(0,1)),M=P(i+ivec2(1,1));float lf=L(F),lg=L(G),lj=L(J),lm=L(M);
        float hi=max(max(lf,lg),max(lj,lm)),lo=min(min(lf,lg),min(lj,lm));vec3 flatC=mix(mix(F,G,f.x),mix(J,M,f.x),f.y);
        if(hi-lo<.03){gl_FragColor=vec4(flatC,1.);}else{
        vec3 B=P(i+ivec2(0,-1)),C=P(i+ivec2(1,-1)),E=P(i+ivec2(-1,0)),H=P(i+ivec2(2,0)),I=P(i+ivec2(-1,1)),N=P(i+ivec2(2,1)),O=P(i+ivec2(0,2)),Q=P(i+ivec2(1,2));
        float lb=L(B),lc=L(C),le=L(E),lh=L(H),li=L(I),ln=L(N),lo2=L(O),lq=L(Q);
        vec2 g=vec2(mix(mix(lg-le,lh-lf,f.x),mix(lm-li,ln-lj,f.x),f.y),mix(mix(lj-lb,lm-lc,f.x),mix(lo2-lf,lq-lg,f.x),f.y));float gl=length(g);vec2 d=gl>1e-3?g/gl:vec2(1.,0.);
        float e=clamp(gl/(hi-lo+.06)*.62,0.,1.);e*=e;float st=1./max(abs(d.x),abs(d.y));vec2 l=vec2(1.+(st-1.)*e,1.-.5*e);float lob=.5+(.21-.5)*e;A=vec3(0.);W=0.;
        K(vec2(0.,-1.)-f,d,l,lob,B);K(vec2(1.,-1.)-f,d,l,lob,C);K(vec2(-1.,0.)-f,d,l,lob,E);K(-f,d,l,lob,F);K(vec2(1.,0.)-f,d,l,lob,G);K(vec2(2.,0.)-f,d,l,lob,H);
        K(vec2(-1.,1.)-f,d,l,lob,I);K(vec2(0.,1.)-f,d,l,lob,J);K(vec2(1.,1.)-f,d,l,lob,M);K(vec2(2.,1.)-f,d,l,lob,N);K(vec2(0.,2.)-f,d,l,lob,O);K(vec2(1.,2.)-f,d,l,lob,Q);
        vec3 c=A/W;vec3 ring=(B+C+E+H+I+N+O+Q)*.125,mn=min(min(F,G),min(J,M)),mx=max(max(F,G),max(J,M));c=clamp(c+(c-ring)*uSh*(1.-.5*e),mn-(mx-mn)*.12*uSh,mx+(mx-mn)*.12*uSh);gl_FragColor=vec4(c,1.);}}`);
    this.flat = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); // the finished picture before it is enlarged
    this.taaM = taaMat(mat); this.mem = null; this.one = new THREE.Vector2(1, 1);
    this.build();
  }
  // Is the picture drawn smaller than the screen this frame?
  // On a phone there are two ways to make the picture: gathered over several frames (new, fewer pixels each time) or all at once with extra
  // samples. The first is quicker on every chip tried so far; the speed test tries both on the phone it runs on and keeps the quicker.
  setWay(on) { if (!this.touch || this.newWay === on) return; this.newWay = on; this.build(); }
  newWay = true;
  get small() { if (this.mem) return this.mem.a.width < this.gl.domElement.width * 0.97; return !this.sharp && (this.s < 0.999 || this.w < this.gl.domElement.width * 0.97); }
  build() {
    // The picture is gathered over several frames (taa.js). On a phone that is on the Low level, or was quicker without in the speed test, edges are smoothed the plain way.
    const mem = (!this.touch || (this.newWay && this.q > 0)) && this.gl.extensions.has('EXT_color_buffer_float'); this.mem?.dispose(); this.mem = mem ? new Memory(this.taaM, () => { const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: 'UNSIGNED_INT_2_10_10_10_REV' }); t.texture.internalFormat = 'RGB10_A2'; return t; }) : null;
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.aoA?.dispose(); this.aoC?.dispose(); this.lv?.forEach((b) => b.forEach((x) => x?.dispose())); this.rayRT?.dispose();
    this.rt = buffer({ depthBuffer: true, samples: mem ? 0 : SAMPLES[this.q], stencilBuffer: false, resolveDepthBuffer: mem || this.q > 1 }); // (only the contact shadow looks at the depth afterwards; on a phone that would cost too much below High)
    if (mem || this.q > 1) this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); if (this.q > 1) { const n = 9; if (this.aoM.defines.N !== n) { this.aoM.defines.N = n; this.aoM.defines.FAR = '240.'; this.aoM.needsUpdate = true; } this.aoA = deep({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.aoC = deep(); } else this.aoA = this.aoC = null;
    const deepest = this.touch && this.q === 1 ? 5 : LEVELS[this.q]; /* (a phone pays for every change of picture it draws into) */ this.lv = Array.from({ length: deepest }, (_, i) => [buffer(), i < deepest - 1 ? buffer() : null]); this.rayRT = this.q > 0 ? buffer() : null;
    this.passed = false; this.fin.defines = { TAPS: [1, 5, 8][this.q], RAYS: this.q > 0 ? 1 : 0, ...(mem ? { TAA: 1 } : {}) }; this.fin.needsUpdate = true; if (mem) { this.taaM.defines = this.q > 1 ? { FULL: 1 } : {}; this.taaM.needsUpdate = true; } this.first.defines = mem ? { TAA: 1 } : {}; this.first.needsUpdate = true; for (const m of [this.fin, this.first]) { m.uniforms.uS.value = mem ? this.one : this.part; m.uniforms.uE.value = mem ? this.one : this.edge; } this.size();
  }
  size() {
    page.w = innerWidth; page.h = innerHeight; page.dpr = devicePixelRatio || 1; const w = page.w, h = page.h; this.ratio = this.sharp ? Math.min(2, Math.sqrt(((this.q > 0 ? 8.3 : 3.7) * 1e6) / (w * h))) : Math.max(0.5, Math.min(devicePixelRatio || 1, 2, Math.sqrt(((this.ultra ? (this.mem ? 2.6 : 8.3) : (this.mem ? FEW : BUDGET)[this.q]) * 1e6) / (w * h))) * this.k); // sharp: for a photograph
    const own = Math.min(devicePixelRatio || 1, 2), out = this.sharp || (this.ultra && !this.mem) ? this.ratio : this.ultra ? own : Math.max(this.ratio, Math.min(own, Math.sqrt((SCREEN[this.q] * 1e6) / (w * h)))); this.gl.setPixelRatio(out); this.gl.setSize(w, h, false); let a = Math.min(this.gl.domElement.width, Math.floor(w * this.ratio)), b = Math.min(this.gl.domElement.height, Math.floor(h * this.ratio)); this.rt.setSize(a, b); this.flat.setSize(a, b); this.aoA?.setSize(a >> 1, b >> 1); this.aoC?.setSize(a >> 1, b >> 1); this.w = a; this.h = b; if (this.mem) { const W = this.gl.domElement.width, H = this.gl.domElement.height, k = this.sharp || this.ultra ? 1 : Math.max(a / W, Math.min(1, Math.sqrt((HOLD[this.q] * 1e6) / (W * H)))), mw = Math.round(W * k), mh = Math.round(H * k); this.mem.size(mw, mh); this.flat.setSize(mw, mh); this.mem.len = Math.max(8, Math.min(32, Math.round((8 * mw * mh) / (a * b)))); a = mw; b = mh; }
    if (this.q < 2) { a >>= 1; b >>= 1; } this.lv.forEach((L, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); L[0].setSize(a, b); L[1]?.setSize(a, b); if (i === 1) this.rayRT?.setSize(a, b); });
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  // Draw the picture into part of its buffer: fewer pixels at once, with nothing to rebuild and no hitch. The last pass
  // stretches it back over the screen and lifts the fine detail to make up for it.
  ease(k) { this.s = k; const w = this.rt.width, h = this.rt.height, a = Math.max(2, Math.round(w * k)), b = Math.max(2, Math.round(h * k)), v = this.rt; v.viewport.set(0, 0, a, b); v.scissor.set(0, 0, a, b); v.scissorTest = a < w || b < h; this.part.set(a / w, b / h); this.edge.set(1 - 0.5 / a, 1 - 0.5 / b); this.sw = a; this.sh = b; if (this.mem) { const M = this.mem.a, W = M.width, H = M.height, o = this.gl.domElement.width / W; this.fin.uniforms.uPx.value.set(1 / W, 1 / H); this.fin.uniforms.uSharp.value = 0.1 + 0.04 * Math.min(2, W / a); this.big.uniforms.uSh.value = Math.max(0.2, Math.min(0.8, ((Math.min(page.dpr, 2) * page.w) / W - 0.9))); this.big.uniforms.uZ.value.set(W, H, W, H); return; } this.fin.uniforms.uPx.value.set(1 / a, 1 / b); const o = this.gl.domElement.width / a; this.fin.uniforms.uSharp.value = Math.max(0, Math.min(1, (o - 1) * 0.9)); this.big.uniforms.uSh.value = Math.max(0.2, Math.min(0.9, (Math.min(page.dpr, 2) * page.w) / a - 0.9)); this.big.uniforms.uZ.value.set(a, b, w, h); }
  setScene(scene) { this.scene = scene; }
  reset() { this.s = this.top = 1; this.late = this.calm = this.held = this.rest = 0; this.sum = this.n = this.wait = 0; this.tries = 0; this.capped = false; this.good = 0; this.last = 0; }
  setTier(q) { q = Math.max(0, Math.min(2, q)); if (q === this.q) return; this.q = q; this.build(); this.onTier(q); }
  // The player's Graphics preset. 'auto' starts from what suits the device (high on a computer, medium on a phone) and
  // adapts; a chosen level (3 ultra: high at the screen's own sharpness, 2 high, 1 medium, 0 low) is kept and never changes by itself. Worlds are built for a level
  // (how much scenery, whether there are mirrors), so the caller rebuilds them.
  choose(mode) { this.auto = mode === 'auto'; this.ultra = mode === 3; const q = this.auto ? (this.fit?.q ?? (this.touch ? 1 : 2)) : Math.max(0, Math.min(2, mode | 0)); this.reset(); this.k = this.auto ? this.fit?.k ?? 1 : 1; this.lowered = false; if (q !== this.q) { this.q = q; this.build(); this.onTier(q); } else this.size(); }
  // Ask for a world's shader programs without waiting for them: the browser compiles them in the background and the
  // promise resolves (true) when all are ready, so nothing stalls while the game keeps drawing. The float buffer is
  // bound while they are requested because three.js builds different programs for a buffer and for the screen, and
  // the main view draws into a buffer.
  warm(world, told, more = []) {
    const gl = this.gl, cur = gl.getRenderTarget(); let mats;
    try { gl.setRenderTarget(this.primeTarget()); mats = gl.compile(world.scene, this.cam); for (const m of warmDepths(gl, this.cam, world.scene)) mats.add(m); } catch { mats = new Set(); }
    try { // the first time: also what every world needs, all asked for at once so that it is compiled side by side
      for (const o of more) for (const m of gl.compile(o, this.cam, world.scene)) mats.add(m);
      if (!this.warmed) { this.warmed = true; for (const m of warmSky(gl)) mats.add(m); for (const m of [this.first, this.down, this.up, this.rays, this.aoM, this.aoB, this.copy, this.fin, this.big, this.taaM, this.glass]) { if ((m === this.taaM && !this.mem) || (m === this.rays && !this.rayRT) || ((m === this.aoM || m === this.aoB) && !this.aoA)) continue; const q = new THREE.Mesh(this.quad._mesh.geometry, m); if (m === this.fin) { gl.setRenderTarget(null); gl.compile(q, this.cam); } gl.setRenderTarget(m === this.big || m === this.copy ? null : this.primeTarget()); gl.compile(q, this.cam); mats.add(m); } }
    } catch (e) { console.warn('warm: ' + e); }
    gl.setRenderTarget(cur);
    const all = mats.size; return new Promise((done) => {
      const t0 = performance.now(), check = () => {
        if (world.gone || performance.now() - t0 > 25000) return done(false);
        for (const m of mats) { const p = gl.properties.get(m).currentProgram; if (!p || p.isReady()) mats.delete(m); }
        told?.(all - mats.size, all);
        if (mats.size) setTimeout(check, 16); else done(true);
      };
      check();
    });
  }
  // The same for things that are added to a world later (effects, what pilots drop on the track): their programs are
  // requested as they will be drawn in `scene`, so the first boost ring or wormhole does not stall the picture.
  warmWith(obj, scene) { (this.unseen ||= []).push(obj); const gl = this.gl, cur = gl.getRenderTarget(); try { gl.setRenderTarget(this.primeTarget()); gl.compile(obj, this.cam, scene); } catch { /* not vital */ } gl.setRenderTarget(cur); }
  // Compiling is only half of it: phones' graphics chips finish a program the first time something is drawn with it, and the picture stands still for
  // that long. So, one at a time and while nobody is looking (the lobby, the countdown, light speed), what was asked for above is drawn once, tiny and off screen.
  rehearse(world) {
    if (this.view && !this.passed) { this.passed = true; const gl = this.gl; if (this.rayRT) this.pass(this.rays, this.rayRT); gl.setRenderTarget(null); gl.setScissorTest(true); gl.setScissor(0, 0, 1, 1); this.copy.uniforms.t.value = this.lv[0][0].texture; this.pass(this.copy, null); gl.setScissorTest(false); return true; } // (two passes that are not in every picture; the picture itself is drawn over them right after)
    const obj = this.unseen?.[0]; if (!obj || !world?.scene) return false; let top = obj; while (top.parent) top = top.parent; const gl = this.gl, S = top.isScene ? top : world.scene, L = 7, undo = [], set = (o, k, v) => { const w = o[k]; if (w !== v) { undo.push(() => { o[k] = w; }); o[k] = v; } }; let wait = false;
    obj.traverse((o) => { const p = o.material && !Array.isArray(o.material) && gl.properties.get(o.material).currentProgram; if (p && !p.isReady()) wait = true; }); if (wait && (this.waits = (this.waits || 0) + 1) < 240) return false; this.waits = 0; this.unseen.shift();
    const lit = []; S.traverse((o) => { if (o.isLight && !o.layers.isEnabled(L)) { o.layers.enable(L); lit.push(o); } }); const home = obj.parent; if (top !== S) S.add(obj);
    for (let o = obj.parent; o && o !== S; o = o.parent) set(o, 'visible', true);
    obj.traverse((o) => { set(o, 'visible', true); const m = o.layers.mask; o.layers.enable(L); undo.push(() => { o.layers.mask = m; }); if (!o.geometry && !o.isSprite) return; set(o, 'frustumCulled', false); if (o.isInstancedMesh && !o.count) set(o, 'count', 1); if (o.geometry?.isInstancedBufferGeometry && !o.geometry.instanceCount) set(o.geometry, 'instanceCount', 1); const r = o.geometry?.drawRange; if (r && !r.count) set(r, 'count', o.isPoints ? 1 : 3); });
    const c = (this.showCam ||= new THREE.PerspectiveCamera(90, 1, 0.1, 5000)); c.layers.set(L); c.position.copy(this.cam.position); c.updateMatrixWorld(); const cur = gl.getRenderTarget(), sh = gl.shadowMap.needsUpdate, au = S.matrixWorldAutoUpdate; gl.shadowMap.needsUpdate = false; S.matrixWorldAutoUpdate = true;
    try { gl.setRenderTarget(this.primeTarget()); gl.render(S, c); } catch (e) { console.warn('rehearse: ' + e); }
    gl.setRenderTarget(cur); gl.shadowMap.needsUpdate = sh; S.matrixWorldAutoUpdate = au; for (const f of undo.reverse()) f(); for (const o of lit) o.layers.disable(L); if (top !== S) { S.remove(obj); home?.add(obj); } return true;
  }
  // How fast is this device, before anything is built? A fixed amount of the kind of sums the surfaces do, timed. The
  // number is about how many milliseconds the picture will take on Medium. (Building a world for one level and then again
  // for another would double the wait on the very first visit.)
  gauge() {
    const gl = this.gl, c = gl.getContext(), rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }), px = new Uint8Array(4);
    const m = mat({ s: { value: 0 } }, `uniform float s;varying vec2 vUv;${NOISE}void main(){vec3 p=vec3(vUv*5.12,s);float a=0.;for(int i=0;i<6;i++){a+=fb(p);p=p.yzx*1.3+a*.1;}gl_FragColor=vec4(a*.2);}`);
    const go = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { m.uniforms.s.value = i; this.pass(m, rt); } c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); return performance.now() - t; };
    go(1); const one = go(1); let ms = one * 12; if (one < 30) ms = Math.min(go(12), go(12)); gl.setRenderTarget(null); m.dispose(); rt.dispose(); return ms * 0.75;
  }
  // The level that suits such a device, and how much of its resolution to draw to begin with.
  fitFor(ms) { const q = ms < 5.5 ? 2 : ms < 24 ? 1 : 0, own = ms * [0.5, 1, 1.7][q]; return { q, k: Math.round(Math.max(0.6, Math.min(1, Math.sqrt(13 / own))) * 100) / 100, ms: Math.round(ms * 10) / 10 }; }
  primeTarget() { return (this.primeRT ||= new THREE.WebGLRenderTarget(48, 48, { type: THREE.HalfFloatType })); }
  // Draw a freshly built world once, off screen and tiny, looking every way from its start line. That uploads its
  // geometry and finishes any shader that warm() has not (the shadow pass, the mirrors) now, in the lobby, the
  // countdown or the light-speed tunnel, instead of in the first frames after you arrive.
  prime(world) {
    world.scene.matrixWorldAutoUpdate = true; const gl = this.gl, lp = world.loop, c = (this.primeCam ||= new THREE.PerspectiveCamera(100, 1, 0.4, 16000)), rt = this.primeTarget(), at = new THREE.Vector3(), cur = gl.getRenderTarget(); c.layers.enable(1);
    lp.pos(10, 0, 6, c.position); world.update(0, c, { s: 10, x: 0, gateDist: 1e9 }); gl.shadowMap.needsUpdate = true; gl.setRenderTarget(rt);
    for (const [x, y, z] of [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0.01], [0, -1, 0.01]]) { c.lookAt(at.copy(c.position).add({ x, y, z })); c.updateMatrixWorld(); if (!z || z === -1) world.prerender(gl, c); gl.setRenderTarget(rt); gl.render(world.scene, c); }
    gl.setRenderTarget(cur);
  }
  // A phone's graphics chip works in small tiles, and copies each one from memory before drawing and back after. drop() says
  // which of that is not worth keeping: what a pass is about to paint over, and depth and spare samples once they are used.
  drop(where, ...what) { const c = this.gl.getContext(); c.invalidateFramebuffer(c[where], what.map((k) => c[k])); }
  pass(m, to) { this.quad.material = m; this.gl.setRenderTarget(to); if (to) this.drop('FRAMEBUFFER', 'COLOR_ATTACHMENT0'); this.quad.render(this.gl); }
  // world: the active World; lens: CameraDirector.lens; inset: { cam, rect: [x, y, w, h] in CSS px from the top-left } or null
  render(world, lens, expo, inset) {
    const gl = this.gl, u = this.fin.uniforms, lv = this.lv, n = lv.length, cam = this.cam, auto = gl.autoClear; (this.view ||= []).splice(0, 3, world, lens, expo); this.ease(this.sharp ? 1 : this.s); world.pxK = (this.s * this.h) / gl.domElement.height;
    // One shadow pass, shared by the mirrors and the main view. On a phone it is made every second frame: there the ships' own
    // shadows are drawn another way (main.js), so nothing in it moves.
    gl.shadowMap.needsUpdate = world.shadows !== false && (this.q > 1 || (world.frame & 1) === 1); // (not in the frames that redraw a sea's mirror)
    world.scene.matrixWorldAutoUpdate = false; world.scene.updateMatrixWorld(); // where everything is: once for the frame, not again for every mirror and shadow
    const mem = this.mem, shots = mem && this.sharp ? 8 : 1; if (!this.skip?.mirror) world.prerender(gl, cam); for (let shot = 0; shot < shots; shot++) { gl.autoClear = auto; mem?.shift(cam, this.sw, this.sh); gl.setRenderTarget(this.rt); if (this.skip?.scene) gl.clear(); else gl.render(world.scene, cam); if (this.rt.samples > 0) this.drop('DRAW_FRAMEBUFFER', 'COLOR_ATTACHMENT0', 'DEPTH_ATTACHMENT'); gl.autoClear = false;
    const pp = cam.projectionMatrix.elements, ao = this.aoA && !world.veiled ? 1 : 0; if (ao) { // depth d in 0..1 back to metres: z = a / (b - d)
      const n0 = cam.near, f0 = cam.far, m = this.aoM.uniforms; m.tD.value = this.rt.depthTexture; m.uP.value.set((n0 * f0) / (f0 - n0), f0 / (f0 - n0), 1 / pp[0], 1 / pp[5]); m.uR.value.set(pp[0] * 1.3, pp[5] * 1.3); this.texel.set(1 / this.sw, 1 / this.sh); this.pass(this.aoM, this.aoA); this.aoB.uniforms.t.value = this.aoA.texture; this.texel.set(1 / this.aoA.width, 1 / this.aoA.height); this.pass(this.aoB, this.aoC); u.tAO.value = this.aoC.texture; } u.uAO.value = mem ? 0 : ao * 0.85; if (mem) { mem.unshift(cam); const m = this.taaM.uniforms; m.uAO.value = ao * 0.85; m.tAO.value = this.aoC?.texture || null; m.tC.value = this.rt.texture; m.tD.value = this.rt.depthTexture; mem.aim(cam, world, this.sharp ? null : this.movers, this.sw, this.sh); m.uBase.value = this.sharp ? 1 / (shot + 1) : 0.1; this.pass(this.taaM, mem.a); this.seen = mem.flip(); } } u.uWet.value = lens.wet || 0; if (lens.wetC) u.uWetC.value.copy(lens.wetC);
    // glow
    const px = this.texel, src = (m, b) => { m.uniforms.t.value = b.texture; px.set(1 / b.width, 1 / b.height); };
    src(this.first, this.seen && mem ? this.seen : this.rt); if (!mem) px.set(1 / this.sw, 1 / this.sh); this.pass(this.first, lv[0][0]);
    for (let i = 1; i < n; i++) { src(this.down, lv[i - 1][0]); this.pass(this.down, lv[i][0]); }
    let low = lv[n - 1][0]; for (let i = n - 2; i >= 0; i--) { src(this.up, low); this.up.uniforms.tSame.value = lv[i][0].texture; this.pass(this.up, lv[i][1]); low = lv[i][1]; }
    if (this.q > 0) { // the camera's glass
      const g = this.glass.uniforms, s = this.sun.copy(world.sunDir).multiplyScalar(5000).add(cam.position).project(cam), b = lv[Math.min(2, n - 1)][0]; g.t.value = b.texture; g.uPx.value.set(1 / b.width, 1 / b.height); g.uA.value = this.w / this.h; g.uC.value.set(world.look.sun); { const c = g.uC.value, m = Math.max(c.r, c.g, c.b); c.multiplyScalar(1 / m); }
      g.uSun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, s.z < 1 && !world.veiled ? Math.max(0, 1 - Math.max(Math.abs(s.x), Math.abs(s.y)) / 1.08) ** 0.35 * (world.look.flare ?? 1) || 0 : 0); g.uK.value = 1; this.quad.material = this.glass; gl.setRenderTarget(low); this.quad.render(gl);
    }
    // shafts, when the sun is in or near the picture
    let ray = 0; if (this.rayRT) {
      const s = this.sun.copy(world.sunDir).multiplyScalar(5000).add(cam.position).project(cam), k = world.look.rays ?? 0.5;
      if (s.z < 1 && !world.veiled) ray = k * Math.max(0, 1 - Math.max(Math.abs(s.x), Math.abs(s.y)) / 1.35) ** 0.7; if (!(ray > 0.01)) ray = 0;
      if (ray) { this.rays.uniforms.t.value = lv[1][0].texture; this.rays.uniforms.uSun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); this.rays.uniforms.uK.value = 1; this.pass(this.rays, this.rayRT); u.tRays.value = this.rayRT.texture; }
    }
    u.uRays.value = ray; u.t.value = mem ? this.seen.texture : this.rt.texture; u.tGlow.value = low.texture; u.uGlow.value = 0.13 * (world.look.glowK ?? 1) * (1 + (lens.bloom || 0)); u.uBlur.value = lens.blur; u.uCA.value = lens.ca; u.uVig.value = lens.vig; u.uSat.value = lens.sat * (world.look.sat ?? 1.06); u.uFlash.value = lens.flash; { const e = expo ?? 0.85; if (world.lutE !== e) { world.lutE = e; world.lut?.dispose(); world.lut = lutOf(gradeOf(world.look), e); } u.tLut.value = world.lut; } u.uTint.value = lens.tint;
    u.uFocus.value.set(lens.fx, lens.fy); if (lens.heat) u.uHeat.value.copy(lens.heat); u.uT.value = world.u.uT.value % 100; u.uAspect.value = this.w / this.h; u.toneMappingExposure.value = gl.toneMappingExposure = expo ?? 0.85; if (this.small) { const F = this.flat, W = mem ? F.width : this.sw, H = mem ? F.height : this.sh; F.viewport.set(0, 0, W, H); F.scissor.set(0, 0, W, H); F.scissorTest = W < F.width || H < F.height; this.pass(this.fin, F); this.big.uniforms.t.value = F.texture; this.pass(this.big, null); } else this.pass(this.fin, null); gl.autoClear = auto;
    if (inset && this.q > 0) { const again = this.q > 1 || !this.rearRT || (this.rearN = (this.rearN || 0) + 1) % (this.touch ? 3 : 2) === 0; // (on a phone it is a third view of the world on top of two: every third frame is enough for so small a picture) // rear view: a small picture of its own, put over the big one. (Into a buffer first: drawn straight to the screen, every surface in the world would need a second program just for this.)
      const [x, y, w, h] = inset.rect, H = page.h, r = (this.rearRT ||= buffer({ depthBuffer: true, samples: 2, resolveDepthBuffer: false })), W2 = Math.max(2, Math.round((w * this.w) / page.w)), H2 = Math.max(2, Math.round((h * this.w) / page.w)); if (r.width !== W2 || r.height !== H2) r.setSize(W2, H2);
      if (again) { inset.cam.aspect = w / h; inset.cam.updateProjectionMatrix(); world.glance?.(inset.cam); gl.autoClear = auto; gl.setRenderTarget(r); gl.render(world.scene, inset.cam); this.drop('DRAW_FRAMEBUFFER', 'COLOR_ATTACHMENT0', 'DEPTH_ATTACHMENT'); } gl.autoClear = false;
      this.copy.uniforms.t.value = r.texture; this.copy.uniforms.toneMappingExposure.value = gl.toneMappingExposure; gl.setRenderTarget(null); gl.setScissorTest(true); gl.setScissor(x, H - y - h, w, h); gl.setViewport(x, H - y - h, w, h); this.pass(this.copy, null); gl.setScissorTest(false); gl.setViewport(0, 0, page.w, H); gl.autoClear = auto;
    }
  }
  // Call once a frame with the real frame time. When half a second or so runs slow it draws fewer pixels; when that is
  // used up it drops a tier. A display or battery saver that holds the page at 30 frames a second looks just like a
  // slow graphics card, so if fewer pixels do not help, the sharpness is given back and left alone.
  watch(raw) {
    if (document.hidden || raw > 0.2 || this.capped || this.sharp) return; const mid = this.steady(raw); if (!this.auto || mid) return; // (a level the player chose never changes, but every level may draw a heavy moment a little smaller)
    if (this.wait > 0) { this.wait -= raw; return; }
    this.sum += raw; if (++this.n < 40) return; const ms = (this.sum / this.n) * 1000; this.sum = this.n = 0;
    if (ms < 19) { this.slow1 = 0; this.tries = 0; this.last = 0; if (ms < 17.4 && this.k < 1 && ++this.good > 14 && !this.upOnce) { this.upOnce = true; this.good = 0; this.k = Math.min(1, this.k + 0.14); this.size(); this.wait = 0.4; } return; }
    this.good = 0; if (++this.slow1 < (ms > 24 ? 1 : 2)) return; this.slow1 = 0;
    if (this.own() < 16) { this.wait = 8; this.last = 0; return; } // the picture is quick enough: something else holds the rate down, and a plainer picture would not help
    if (Math.abs(ms - 33.4) < 1.2 && this.last && Math.abs(ms - this.last) < 1.2 && ++this.tries >= 2) { this.capped = true; this.k = 1; this.s = this.top = 1; this.size(); return; }
    this.last = ms; this.wait = 0.5;
    if (this.k > 0.72) { this.k = Math.max(0.7, this.k * Math.max(0.78, Math.sqrt(16 / ms))); this.size(); } else if (this.q > 0) { this.lowered = true; this.k = 0.86; this.setTier(this.q - 1); } else if (this.k > 0.56) { this.k = 0.55; this.size(); }
  }
  // The quick half of Auto. A heavy moment (a pack of ships in their ultimate forms, a storm) is met within a few frames by
  // drawing the picture a little smaller, down to 0.72 of its width, and sharpness comes back as soon as there is time
  // for it. Only what stays slow at that size is left to the slow half above, which changes the level for good.
  // True while this half is dealing with it.
  steady(raw) {
    if (this.rest > 0) { this.rest -= raw; if (this.rest > 0) return this.s < 1; }
    const slow = raw > 0.0195; this.late = this.late * 0.86 + (slow ? 0.14 : 0); this.calm = slow ? Math.max(0, this.calm - 12) : this.calm + 1;
    if (this.late > 0.42 && this.s > 0.72) { if (this.since < 90) this.top = Math.max(0.72, this.s - 0.05); this.s = Math.max(0.72, this.s * 0.9); this.late = 0.1; this.calm = 0; this.rest = 0.12; this.since = 999; this.sum = this.n = 0; return true; }
    if (this.s <= 0.721 && this.late > 0.42) { if (this.own() < 14) { this.s = 1; this.top = 1; this.rest = 10; this.late = 0; if (++this.held > 1) this.capped = true; return true; } return false; } // (quick to draw, yet slow to come: something else is holding the frames back)
    this.since = (this.since ?? 999) + 1; if (this.calm > 80 && this.s < this.top) { this.s = Math.min(this.top, this.s + 0.045); this.calm = 45; this.since = 0; } if (this.calm > 900) { this.top = Math.min(1, this.top + 0.05); this.calm = 80; }
    return this.s < 1 && this.late > 0.1;
  }
  slow1 = 0;
  // How long the picture on screen really takes to draw, in milliseconds: drawn twice more and waited for, the better of the two. A battery saver
  // or a browser that holds pages at 30 frames a second makes every frame look slow; this tells the two apart.
  own() {
    if (!this.view) return 1e9; const gl = this.gl, c = gl.getContext(), px = new Uint8Array(4), wait = () => { gl.setRenderTarget(null); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
    const once = () => { const t = performance.now(); this.render(...this.view, null); wait(); return performance.now() - t; };
    wait(); return Math.min(once(), once());
  }
  // For the speed test: what the picture is made of. Each part is left out in turn and the difference timed, and on a phone both ways of
  // making the picture are tried and the quicker one kept.
  parts() {
    if (!this.view) return null; const gl = this.gl, c = gl.getContext(), px = new Uint8Array(4), wait = () => { gl.setRenderTarget(null); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
    let js = 1e9; const t = (n = 8) => { const a = []; wait(); for (let i = 0; i < n; i++) { const s = performance.now(); this.render(...this.view, null); js = Math.min(js, performance.now() - s); wait(); a.push(performance.now() - s); } const mid = (l) => l.sort((x, y) => x - y)[l.length >> 1]; return (mid(a.filter((_, i) => i & 1)) + mid(a.filter((_, i) => !(i & 1)))) / 2; }; // (on a phone only every second picture has its own reflections: the middle of the ones with, and of the ones without)
    t(4); const full = t(), own = js; this.skip = { mirror: 1 }; const mirror = full - t(); this.skip = { scene: 1 }; const scene = full - t(); this.skip = null; const o = { full, js: own, mirror, scene, rest: full - mirror - scene, way: this.mem ? 'new' : 'old' };
    if (this.touch && this.q > 0) { const was = this.newWay; this.setWay(!was); t(6); o.other = t(); const better = o.other < full * 0.97 ? !was : was; this.setWay(better); o.keep = better ? 'new' : 'old'; } t(3); return o;
  }
  // average milliseconds a frame of the current view costs on the GPU
  bench(world, lens, n = 30) {
    const gl = this.gl, c = gl.getContext(), px = new Uint8Array(4), frames = Math.max(4, n | 0), samples = [], f = () => { this.render(world, lens, 1, null); gl.setRenderTarget(null); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
    const autoReset = gl.info.autoReset; let calls = 0, triangles = 0;
    try {
      gl.info.autoReset = false;
      for (let run = 0; run < 3; run++) {
        f(); gl.info.reset(); f(); if (run === 0) { calls = gl.info.render.calls; triangles = gl.info.render.triangles; }
        const t = performance.now(); for (let i = 0; i < frames; i++) f(); samples.push((performance.now() - t) / frames);
      }
    } finally { gl.info.autoReset = autoReset; }
    samples.sort((a, b) => a - b);
    return { ms: +samples[1].toFixed(2), runsMs: samples.map((v) => +v.toFixed(2)), calls, triangles, tier: this.q, ratio: this.ratio, w: innerWidth, h: innerHeight };
  }
}
