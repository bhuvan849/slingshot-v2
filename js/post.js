// Renderer set-up and the picture chain: scene (float buffer, soft shadows) -> bloom -> lens (radial blur,
// colour fringing, vignette, saturation, flash) -> filmic tone mapping. Also the quality tiers:
// 0 low (phones, weak GPUs), 1 medium, 2 high. If frames run slow the tier steps down by itself.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Half-resolution depth-aware mist. Six inexpensive samples give the fog a soft
// density profile while SSAOPass supplies the depth buffer already rendered for AO.
class VolumetricFogPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.factor = 0.5;
    this.target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
    this.u = {
      tDepth: { value: null }, uInvProjection: { value: new THREE.Matrix4() }, uCameraWorld: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector3() }, uFogColor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uDensity: { value: 0 }, uFogY: { value: 0 }, uFogH: { value: 0.004 }, uTime: { value: 0 },
    };
    this.fogMaterial = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D tDepth;uniform mat4 uInvProjection,uCameraWorld;uniform vec3 uCameraPos,uFogColor,uSunDir;uniform float uDensity,uFogY,uFogH,uTime;varying vec2 vUv;
        float hash31(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
        float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);}
        void main(){float z=texture2D(tDepth,vUv).x;if(z>.99999){gl_FragColor=vec4(0.);return;}
          vec4 vp=uInvProjection*vec4(vUv*2.-1.,z*2.-1.,1.);vec3 viewPos=vp.xyz/vp.w;float dist=length(viewPos);vec3 ray=normalize((uCameraWorld*vec4(normalize(viewPos),0.)).xyz);
          float h=0.,n=0.;for(int i=0;i<6;i++){float t=(float(i)+.5)/6.;vec3 p=uCameraPos+ray*(dist*t);h+=exp(-max(p.y-uFogY,0.)*uFogH);n+=.72+.56*noise3(p*.009+vec3(0.,uTime*.035,0.));}
          float optical=dist*uDensity;float a=1.-exp(-optical*optical*(h/6.)*(n/6.));float sun=pow(max(dot(ray,normalize(uSunDir)),0.),8.);vec3 c=uFogColor*(1.+.16*sun);gl_FragColor=vec4(c,clamp(a,0.,.86));}` });
    this.combineMaterial = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, tFog: { value: this.target.texture } }, vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D tDiffuse,tFog;varying vec2 vUv;void main(){vec4 s=texture2D(tDiffuse,vUv),f=texture2D(tFog,vUv);gl_FragColor=vec4(mix(s.rgb,f.rgb,f.a),s.a);}` });
    this.quad = new FullScreenQuad(this.fogMaterial);
  }
  setSize(w, h) { this.target.setSize(Math.max(1, Math.ceil(w * this.factor)), Math.max(1, Math.ceil(h * this.factor))); }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.u; u.uInvProjection.value.copy(this.camera.projectionMatrixInverse); u.uCameraWorld.value.copy(this.camera.matrixWorld); u.uCameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    renderer.setRenderTarget(this.target); renderer.clear(); this.quad.material = this.fogMaterial; this.quad.render(renderer);
    this.combineMaterial.uniforms.tDiffuse.value = readBuffer.texture; this.quad.material = this.combineMaterial;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
  setWorld(world) {
    const look = world.look, u = this.u; u.tDepth.value = world.scene ? this.depthTexture : null;
    u.uFogColor.value.set(look.fogc || look.hor); u.uDensity.value = look.fog || 0; u.uFogY.value = look.fogY ?? 0; u.uFogH.value = look.fogH ?? 0.004;
    u.uTime.value = world.u.uT.value; u.uSunDir.value.copy(world.sunDir);
  }
  setDepth(texture) { this.depthTexture = texture; this.u.tDepth.value = texture; }
  dispose() { this.target.dispose(); this.fogMaterial.dispose(); this.combineMaterial.dispose(); this.quad.dispose(); }
}

const LENS = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uCA: { value: 0.1 }, uVig: { value: 0.25 }, uBoostFactor: { value: 0 }, uSat: { value: 1 }, uFlash: { value: 0 }, uTint: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uBlur,uCA,uVig,uBoostFactor,uSat,uFlash,uTint,uT;varying vec2 vUv;
    void main(){vec2 d=vUv-.5;float r=length(d),edgeDist=max(abs(d.x),abs(d.y))*2.;float edge=smoothstep(.75,1.,edgeDist),boost=clamp(uBoostFactor,0.,1.)*edge;
      float amt=(uBlur*.13+boost*.018)*edge;vec2 f=d*(uCA*.012*(.4+r*1.6)+boost*.008)*edge;vec3 c;
      if(amt < .00001){c=vec3(texture2D(tDiffuse,vUv-f).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv+f).b);}
      else{c=vec3(0.);for(int i=0;i<4;i++){float k=float(i)/3.;vec2 uv=vUv-d*amt*k;c.r+=texture2D(tDiffuse,uv-f).r;c.g+=texture2D(tDiffuse,uv).g;c.b+=texture2D(tDiffuse,uv+f).b;}c*=.25;}
      float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uSat);c=mix(c,c*vec3(1.2,.62,.66)+vec3(.04,0.,.01),uTint*.45);
      c*=1.-edge*(uVig+boost*.16);c+=vec3(1.,.98,.95)*uFlash*3.;gl_FragColor=vec4(c,1.);}`,
};

export class Post {
  constructor(canvas, cam, touch) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 0.85; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false;
    this.cam = cam; this.touch = touch; this.q = touch ? 1 : 2; this.maxRatio = touch ? 1.25 : 2; this.ratio = Math.min(devicePixelRatio || 1, 2, this.maxRatio);
    this.auto = true; this.lowered = false; this.slowRuns = 0; this.build(); this.slow = 0; this.frames = 0; this.onTier = () => {};
  }
  build() {
    this.ao?.dispose(); this.fog?.dispose(); this.bloom?.dispose(); this.lens?.dispose(); this.fxaa?.dispose(); this.smaa?.dispose(); this.output?.dispose();
    this.comp?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q > 0 ? 2 : 0 });
    const comp = (this.comp = new EffectComposer(this.gl, rt));
    this.rp = new RenderPass(this.scene || new THREE.Scene(), this.cam); this.ao = new SSAOPass(this.scene || new THREE.Scene(), this.cam, 256, 144);
    this.ao.kernelRadius = 5; this.ao.minDistance = 0.002; this.ao.maxDistance = 0.09; this.ao.enabled = this.q > 1;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.4, 1.0); this.fog = new VolumetricFogPass(this.cam); this.lens = new ShaderPass(LENS); this.fxaa = new ShaderPass(FXAAShader); this.smaa = new SMAAPass(); this.output = new OutputPass();
    comp.addPass(this.rp); comp.addPass(this.ao); comp.addPass(this.fog); comp.addPass(this.bloom); comp.addPass(this.lens); comp.addPass(this.fxaa); comp.addPass(this.smaa); comp.addPass(this.output); this.lens.enabled = this.q > 0; this.fxaa.enabled = this.q === 0; this.smaa.enabled = this.q > 0; this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.comp.setPixelRatio(this.ratio); this.comp.setSize(w, h); this.fxaa?.material.uniforms.resolution.value.set(1 / (w * this.ratio), 1 / (h * this.ratio)); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  setScene(scene) { this.scene = scene; this.rp.scene = scene; this.ao.scene = scene; }
  setTier(q) { q = Math.max(0, Math.min(2, q)); if (q === this.q) return; this.q = q; if (q < 2) this.ratio = Math.min(this.ratio, 1); this.build(); this.onTier(q); }
  // The player's Picture setting. 'auto' starts from what suits the device (high on a computer, medium on a phone)
  // and steps down if frames run slow; a chosen level (2 high, 1 medium, 0 low) is kept and never changes by itself.
  // Worlds are built for a level (how much scenery, whether there are mirrors), so the caller rebuilds them.
  choose(mode) {
    this.auto = mode === 'auto'; const q = this.auto ? (this.touch ? 1 : 2) : Math.max(0, Math.min(2, mode | 0)), dpr = devicePixelRatio || 1;
    this.ratio = Math.min(dpr, q > 1 ? this.maxRatio : q > 0 ? 1.25 : 1); this.slow = this.frames = this.slowRuns = 0; this.lowered = false;
    if (q !== this.q) { this.q = q; this.build(); this.onTier(q); } else this.size();
  }
  // Ask for a world's shader programs without waiting for them: the browser compiles them in the background and the
  // promise resolves (true) when all are ready, so nothing stalls while the game keeps drawing. The float buffer is
  // bound while they are requested because three.js builds different programs for a buffer and for the screen, and
  // the main view draws into a buffer.
  warm(world) {
    const gl = this.gl, cur = gl.getRenderTarget(); let mats;
    try { gl.setRenderTarget(this.primeTarget()); mats = gl.compile(world.scene, this.cam); } catch { mats = new Set(); }
    gl.setRenderTarget(cur);
    return new Promise((done) => {
      const t0 = performance.now(), check = () => {
        if (world.gone || performance.now() - t0 > 12000) return done(false);
        for (const m of mats) { const p = gl.properties.get(m).currentProgram; if (!p || p.isReady()) mats.delete(m); }
        if (mats.size) setTimeout(check, 16); else done(true);
      };
      check();
    });
  }
  // The rear-view window is drawn straight to the screen, which needs its own set of programs: request them in the
  // background once the world is on its feet, so the first comet on your tail does not stall the picture.
  warmScreen(world) { if (this.q < 1 || world.gone) return; const gl = this.gl, cur = gl.getRenderTarget(); try { gl.setRenderTarget(null); gl.compile(world.scene, this.cam); } catch { /* not vital */ } gl.setRenderTarget(cur); }
  // The same for things that are added to a world later (effects, what pilots drop on the track): their programs are
  // requested as they will be drawn in `scene`, so the first boost ring or wormhole does not stall the picture.
  warmWith(obj, scene) { const gl = this.gl, cur = gl.getRenderTarget(); try { gl.setRenderTarget(this.primeTarget()); gl.compile(obj, this.cam, scene); } catch { /* not vital */ } gl.setRenderTarget(cur); }
  primeTarget() { return (this.primeRT ||= new THREE.WebGLRenderTarget(48, 48, { type: THREE.HalfFloatType })); }
  // Draw a freshly built world once, off screen and tiny, looking every way from its start line. That uploads its
  // geometry and finishes any shader that warm() has not (the shadow pass, the mirrors) now, in the lobby, the
  // countdown or the light-speed tunnel, instead of in the first frames after you arrive.
  prime(world) {
    const gl = this.gl, lp = world.loop, c = (this.primeCam ||= new THREE.PerspectiveCamera(100, 1, 0.4, 16000)), rt = this.primeTarget(), at = new THREE.Vector3(), cur = gl.getRenderTarget();
    lp.pos(10, 0, 6, c.position); world.update(0, c, { s: 10, x: 0, gateDist: 1e9 }); gl.shadowMap.needsUpdate = true; gl.setRenderTarget(rt);
    for (const [x, y, z] of [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0.01], [0, -1, 0.01]]) { c.lookAt(at.copy(c.position).add({ x, y, z })); c.updateMatrixWorld(); if (!z || z === -1) world.prerender(gl, c); gl.setRenderTarget(rt); gl.render(world.scene, c); }
    gl.setRenderTarget(cur);
  }
  // world: the active World; lens: CameraDirector.lens; inset: { cam, rect: [x, y, w, h] in CSS px from the top-left } or null
  render(world, lens, expo, inset) {
    const gl = this.gl, u = this.lens.uniforms;
    this.ao.enabled = this.q > 1;
    this.fog.enabled = this.q > 1 && (world.look.fog || 0) > 0;
    this.fog.setDepth(this.q > 1 ? this.ao.normalRenderTarget.depthTexture : null);
    this.fog.setWorld(world);
    gl.toneMappingExposure = expo ?? 0.85; gl.shadowMap.needsUpdate = true; // one shadow pass a frame, shared by the mirrors and the main view
    world.prerender(gl, this.cam);
    u.uBlur.value = lens.blur; u.uCA.value = lens.ca; u.uVig.value = lens.vig; u.uBoostFactor.value = Math.max(0, Math.min(1, lens.boostFactor || 0)); u.uSat.value = lens.sat; u.uFlash.value = lens.flash; u.uTint.value = lens.tint;
    this.bloom.strength = 0.8 + Math.min(0.75, lens.bloom || 0);
    this.comp.render();
    if (inset && this.q > 0) { // rear view: drawn straight to the screen in a small window
      const [x, y, w, h] = inset.rect, H = innerHeight; gl.setRenderTarget(null); gl.setScissorTest(true); gl.setScissor(x, H - y - h, w, h); gl.setViewport(x, H - y - h, w, h);
      inset.cam.aspect = w / h; inset.cam.updateProjectionMatrix(); gl.render(world.scene, inset.cam); gl.setScissorTest(false); gl.setViewport(0, 0, innerWidth, H);
    }
  }
  // call once a frame with the real frame time; steps quality down when it stays slow
  watch(raw) {
    if (!this.auto || document.hidden || raw > 0.2) return; this.slow += raw; if (++this.frames < 120) return; const ms = (this.slow / 120) * 1000; this.slow = this.frames = 0;
    if (ms <= 24) { this.slowRuns = 0; return; } if (++this.slowRuns < 2) return; this.slowRuns = 0; // two slow spells in a row: one can be another program borrowing the graphics card for a moment
    if (this.ratio > 1) { this.ratio = 1; this.size(); } else if (this.q > 0) { this.lowered = true; this.setTier(this.q - 1); } else if (this.ratio > 0.75) { this.ratio = 0.75; this.size(); }
  }
  // average milliseconds a frame of the current view costs on the GPU
  bench(world, lens, n = 30) {
    const gl = this.gl, c = gl.getContext(), px = new Uint8Array(4), frames = Math.max(10, n | 0), samples = [], f = () => { this.render(world, lens, 1, null); gl.setRenderTarget(null); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
    const autoReset = gl.info.autoReset; let calls = 0, triangles = 0;
    try {
      gl.info.autoReset = false;
      for (let run = 0; run < 3; run++) {
        for (let warm = 0; warm < 3; warm++) f();
        gl.info.reset(); f(); if (run === 0) { calls = gl.info.render.calls; triangles = gl.info.render.triangles; }
        gl.info.reset(); const t = performance.now(); for (let i = 0; i < frames; i++) f(); samples.push((performance.now() - t) / frames);
      }
    } finally { gl.info.autoReset = autoReset; }
    samples.sort((a, b) => a - b); const median = samples[1];
    return { ms: +median.toFixed(2), runsMs: samples.map((v) => +v.toFixed(2)), calls, triangles, tier: this.q, ratio: this.ratio, w: innerWidth, h: innerHeight };
  }
}
