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

const LENS = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uCA: { value: 0.1 }, uVig: { value: 0.25 }, uSat: { value: 1 }, uFlash: { value: 0 }, uTint: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uBlur,uCA,uVig,uSat,uFlash,uTint,uT;varying vec2 vUv;
    void main(){vec2 d=vUv-.5;float r=length(d);float amt=uBlur*.13*smoothstep(.1,.7,r);vec2 f=d*uCA*.012*(.4+r*1.6);vec3 c=vec3(0.);
      for(int i=0;i<8;i++){float k=float(i)/7.;vec2 uv=vUv-d*amt*k;c.r+=texture2D(tDiffuse,uv-f).r;c.g+=texture2D(tDiffuse,uv).g;c.b+=texture2D(tDiffuse,uv+f).b;}
      c/=8.;float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uSat);c=mix(c,c*vec3(1.2,.62,.66)+vec3(.04,0.,.01),uTint*.45);
      c*=1.-uVig*smoothstep(.3,1.,r*1.3);c+=vec3(1.,.98,.95)*uFlash*3.;gl_FragColor=vec4(c,1.);}`,
};

export class Post {
  constructor(canvas, cam, touch) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false;
    this.cam = cam; this.touch = touch; this.q = touch ? 1 : 2; this.maxRatio = touch ? 1.25 : 1.6; this.ratio = Math.min(devicePixelRatio || 1, this.maxRatio);
    this.auto = true; this.lowered = false; this.slowRuns = 0; this.build(); this.slow = 0; this.frames = 0; this.onTier = () => {};
  }
  build() {
    this.comp?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q > 1 ? 4 : this.q > 0 ? 2 : 0 });
    const comp = (this.comp = new EffectComposer(this.gl, rt));
    this.rp = new RenderPass(this.scene || new THREE.Scene(), this.cam); this.ao = new SSAOPass(this.scene || new THREE.Scene(), this.cam, 256, 144);
    this.ao.kernelRadius = 8; this.ao.minDistance = 0.002; this.ao.maxDistance = 0.12; this.ao.enabled = this.q > 1;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.62, 1.0); this.lens = new ShaderPass(LENS);
    comp.addPass(this.rp); comp.addPass(this.ao); comp.addPass(this.bloom); comp.addPass(this.lens); comp.addPass(new OutputPass()); this.lens.enabled = this.q > 0; this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.comp.setPixelRatio(this.ratio); this.comp.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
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
    gl.toneMappingExposure = expo ?? 1; gl.shadowMap.needsUpdate = true; // one shadow pass a frame, shared by the mirrors and the main view
    world.prerender(gl, this.cam);
    u.uBlur.value = lens.blur; u.uCA.value = lens.ca; u.uVig.value = lens.vig; u.uSat.value = lens.sat; u.uFlash.value = lens.flash; u.uTint.value = lens.tint;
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
    const gl = this.gl, c = gl.getContext(), px = new Uint8Array(4), f = () => { this.render(world, lens, 1, null); gl.setRenderTarget(null); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
    gl.info.autoReset = false; gl.info.reset(); f(); const calls = gl.info.render.calls, triangles = gl.info.render.triangles; gl.info.autoReset = true;
    f(); const t = performance.now(); for (let i = 0; i < n; i++) f();
    return { ms: +((performance.now() - t) / n).toFixed(2), calls, triangles, tier: this.q, ratio: this.ratio, w: innerWidth, h: innerHeight };
  }
}
