// One World per sector of a race: a scene holding one location (sky, light, land, scenery) and its circuit.
// The game shows the world that the camera's ship is in.
import * as THREE from 'three';
import { rng, clamp, smooth } from '../util.js';
import { lightStrip } from './lights.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { roadTile, roadToPaint, dropTile } from './roads.js';
import { night } from './night.js';
import { paintTiles, toPaint, dropTiles } from './tiles.js';
import * as kit from './kit.js';
import { LOOKS } from './looks.js';
import { buildTrack } from './trackmesh.js';
import { occupancy, dress } from './dressing.js';
import { fringe } from './fringe.js';
import { events } from './events.js';
import { gather, depths } from './batch.js';
import { herd } from './herd.js';

let pmrem = null, blank = null; const sky = (gl) => (pmrem ||= new THREE.PMREMGenerator(gl));
// before a sky is ready its world is given an empty one of the same kind, so that its shaders can be compiled at once
const noSky = () => { if (!blank) { blank = new THREE.WebGLRenderTarget(768, 1024, { type: THREE.HalfFloatType, depthBuffer: false }); blank.texture.mapping = THREE.CubeUVReflectionMapping; blank.texture.name = 'PMREM.cubeUv'; } return blank.texture; };
// The sky map once more as the small table that most surfaces read (see SKY in kit.js).
let foldM = null, foldQ = null; const fold = () => (foldM ||= new THREE.ShaderMaterial({ uniforms: { t: { value: null }, uP: { value: new THREE.Vector4() } }, depthTest: false, depthWrite: false, toneMapped: false, defines: { ENVMAP_TYPE_CUBE_UV: '', CUBEUV_TEXEL_WIDTH: '(1./768.)', CUBEUV_TEXEL_HEIGHT: '(1./1024.)', CUBEUV_MAX_MIP: '8.' }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D t;uniform vec4 uP;\n#include <common>\n#include <cube_uv_reflection_fragment>\nvoid main(){float i=floor(gl_FragCoord.x/${kit.SKY_N}.),r=${kit.SKY_R.slice(0, -1).map((v, i) => `i<${i}.5?${v.toFixed(6)}:`).join('')}${kit.SKY_R[kit.SKY_T - 1].toFixed(6)};vec2 q=(vec2(gl_FragCoord.x-i*${kit.SKY_N}.,gl_FragCoord.y)-.5)/${kit.SKY_N - 1}.*2.-1.;if(uP.x>0.){q=(gl_FragCoord.xy-uP.yz-.5)/(uP.x-1.)*2.-1.;r=uP.w;}float y=1.-abs(q.x)-abs(q.y);vec3 n=vec3(q.x,y,q.y);if(y<0.)n.xz=(1.-abs(q.yx))*vec2(q.x>=0.?1.:-1.,q.y>=0.?1.:-1.);gl_FragColor=vec4(textureCubeUV(t,normalize(n),r).rgb,1.);}` }));
const drawSky = (gl, rt, at) => { const was = gl.getRenderTarget(), au = gl.autoClear; foldQ ||= new FullScreenQuad(); foldQ.material = fold(); gl.autoClear = false; at(rt); gl.setRenderTarget(was); gl.autoClear = au; return rt; };
function foldSky(gl, map) { return drawSky(gl, new THREE.WebGLRenderTarget(kit.SKY_N * kit.SKY_T, kit.SKY_N, { type: THREE.HalfFloatType, depthBuffer: false }), (rt) => { foldM.uniforms.t.value = map; foldM.uniforms.uP.value.set(0, 0, 0, 0); gl.setRenderTarget(rt); foldQ.render(gl); }); }
// the sharper squares, for polished things
function foldPolish(gl, map) { return drawSky(gl, kit.lean.of(new THREE.WebGLRenderTarget(kit.POL_W, kit.POL_H, { type: THREE.HalfFloatType, depthBuffer: false })), (rt) => { foldM.uniforms.t.value = map; for (const [n, x, y, m] of kit.POL) { foldM.uniforms.uP.value.set(n, x, y, 2 ** (-m / 2) / 1.16); rt.viewport.set(x, y, n, n); rt.scissor.set(x, y, n, n); rt.scissorTest = true; gl.setRenderTarget(rt); foldQ.render(gl); } }); }
// have the blur shader compiled in the background, with the rest
export function warmSky(gl) { const p = sky(gl); p._setSize(256); p._allocateTargets().dispose(); p._compileMaterial(p._blurMaterial); const was = gl.getRenderTarget(), m = fold(), rt = (warmSky.rt ||= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })); gl.setRenderTarget(rt); gl.compile(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), new THREE.PerspectiveCamera()); gl.setRenderTarget(was); return [p._blurMaterial, m]; }

const CARD = new THREE.PlaneGeometry(2, 2), V = THREE.Vector3, P0 = new V(), MA = new THREE.Matrix4(), MB = new THREE.Matrix4();
const mods = new Map(); // location modules, loaded on demand
export async function loadLocation(id) { if (!mods.has(id)) mods.set(id, await import(`./loc/${id}.js`)); return mods.get(id); }
export const lookOf = (id) => LOOKS[id];

export class World {
  // loop: the circuit (track.js Loop). loc: its module from world/loc. q: quality tier 0..2.
  // opt: { gate: there is a light-speed gate (routes), finish: draw the chequered line (first sector) }
  constructor(loop, loc, q = 2, opt = {}) {
    const l = (this.look = loc.look);
    this.id = loop.id; this.loop = loop; this.q = q; this.opt = opt; this.rand = rng(9173 + loop.N);
    this.scene = new THREE.Scene(); this.far = new THREE.Group(); this.scene.add(this.far);
    this.tick = []; this.cull = []; this.mirrors = []; this.frame = 0;
    // Reused scratch state for chunk visibility. Instanced scenery is grouped into
    // bounded meshes, so rejecting a whole chunk is much cheaper than visiting its
    // instances in the renderer.
    this.viewProj = new THREE.Matrix4(); this.frustum = new THREE.Frustum(); this.bounds = new THREE.Sphere();
    this.u = { uT: { value: 0 }, uNight: { value: 0 }, tSky: { value: null }, tSkyP: { value: null }, uMir: { value: 0 }, uHue: { value: new THREE.Color(1, 1, 1) }, uFogY: { value: l.fogY ?? 0 }, uFogH: { value: l.fogH ?? 0.004 }, uPx: { value: 1 }, uAirK: { value: l.airK ?? 1 }, uAirD: { value: new V(...l.sunDir).normalize() }, uAirG: { value: kit.C(l.sun).multiplyScalar(Math.min(1.1, (l.haze ?? 0.25) * 1.5) * Math.min(1, (l.fog || 0) * 6000)) }, uRimL: { value: kit.C(l.hor) } }; { const c = this.u.uRimL.value; let m = Math.max(c.r, c.g, c.b, 1e-3); if (m < 0.05) { c.setRGB(0.6, 0.66, 0.8); m = 2.2; } // against a black sky the edge light is faint and nearly white
      c.lerp(new THREE.Color(0.35 * m, 0.55 * m, m), 0.5).multiplyScalar(0.075 / m); } // the thin light along every silhouette takes the colour of this world's horizon
    this.lampU = kit.lampSet(); // passing lights near the road (kit.js, LAMPS)
    this.fr = { R: new V(), T: new V(), U: new V() }; this.m4 = new THREE.Matrix4(); this.focus = new V();
    this.scene.fog = new THREE.FogExp2('#090a14', l.fog);
    // key light with one shadow map that follows the camera's ship
    const sun = (this.sun = new THREE.DirectionalLight(l.sun, l.sunK ?? 3)); this.sunDir = new V(...l.sunDir).normalize(); sun.position.copy(this.sunDir).multiplyScalar(300);
    if (q > 0) { sun.castShadow = true; const s = sun.shadow, r = q > 1 ? 85 : 60; s.mapSize.setScalar(q > 1 ? 2048 : 1024); Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 20, far: 700 }); s.camera.updateProjectionMatrix(); s.bias = -0.0005; s.normalBias = 0.35; this.shadowR = r; }
    this.scene.add(sun, sun.target, new THREE.HemisphereLight(l.skyFill || l.hor, l.groundFill || l.low, l.amb ?? 1));
    // A soft light that rides with the camera (main.js moves it) so ships never go dark from behind. It lives in the
    // world, not in the game, so that every world has the same set of lights whether it is on screen or being
    // prepared: three.js builds its shader programs for a given set of lights, and a light arriving with the ships
    // would make every material compile again in the first frame after a light-speed jump.
    this.fill = new THREE.DirectionalLight('#fff4e6', 0.5); this.scene.add(this.fill, this.fill.target);
    if (!loop.space || loc.needsField) this.field = kit.field(loop);
    loc.build(this, kit); // sky, far bodies, land, scenery
    this.scene.traverse((o) => { o.userData.loc = 1; }); // what the location put there, as opposed to the circuit's own parts (for tools/audit.mjs)
    const taken = occupancy(this); buildTrack(this, { ...opt, arch: loc.arch });
    if (loc.look !== undefined && loc.build && !opt.bare) { const n = this.scene.children.length; dress(this, taken); fringe(this, taken); night(this); (this.trim ||= []).push(...this.scene.children.slice(n).map((m) => ({ m, c: this.cull.find((q) => q.m === m) }))); events(this); }
    if (!opt.loose) gather(this, new THREE.PerspectiveCamera()); this.lods ||= []; if (!opt.loose) herd(this); if (q > 0 && this.stripU) this.stripU.value = lightStrip(this); depths(this); this.backdrop(); this.scene.environment = noSky(); this.scene.environmentIntensity = this.look.envK ?? 0.8;
  }
  // put an object at track coordinates, oriented with the deck there (z along the track, y up from the surface)
  place(o, s, x, h) { const fr = this.fr; this.loop.pos(s, x, h, o.position, fr); this.m4.makeBasis(fr.R, fr.U, fr.T.clone().negate()); o.quaternion.setFromRotationMatrix(this.m4); return o; }
  // a swirling disc: rifts, wormholes
  portal(color, r = 5, role = 'entry') {
    const exit = role === 'exit', tint = exit ? '#57d9ff' : color;
    const g = new THREE.Group(), u = { uC: { value: kit.C(color) }, uExit: { value: exit ? 1 : 0 }, uO: { value: 1 } }; g.uO = u.uO; g.userData.portalRole = role;
    kit.add(g, new THREE.CircleGeometry(r, 48), kit.glowMat(this, `
      vec2 p=(vUv-.5)*2.;float rr=length(p),a=atan(p.y,p.x),dir=mix(1.,-1.,uExit);
      float spiral=ns(vec3(cos(a+rr*6.+uT*2.7*dir)*2.7,sin(a+rr*6.+uT*2.7*dir)*2.7,rr*5.-uT*3.2*dir));
      float strands=pow(max(spiral,0.),2.2)*smoothstep(.08,.68,rr);
      float rings=1.-smoothstep(.02,.13,abs(sin(rr*28.-uT*4.2*dir)));
      float core=1.-smoothstep(0.,.32,rr),rim=smoothstep(.78,.98,rr);
      vec3 entry=mix(vec3(.008,.012,.04),uC*(.35+2.1*strands+1.3*rings),smoothstep(.02,.9,rr));
      vec3 exitC=mix(vec3(.012,.028,.06),mix(uC,vec3(.4,.88,1.2),.62)*(.55+1.5*strands+1.1*rings),smoothstep(.02,.9,rr));
      vec3 c=mix(entry,exitC,uExit);c+=mix(uC,vec3(.72,.94,1.4),uExit)*(core*(.9+1.7*uExit)+rim*1.8);
      float alpha=1.-smoothstep(.96,1.,rr);gl_FragColor=vec4(c,uO*alpha);`, u, { pre: 'uniform vec3 uC;uniform float uExit,uO;', p: { transparent: true, side: kit.D2, depthWrite: false } }));
    kit.add(g, new THREE.TorusGeometry(r + 0.3, 0.35, 6, 40), new THREE.MeshBasicMaterial({ color: kit.hdr(tint, exit ? 3 : 2.4) }));
    if (exit) { const halo = kit.add(g, new THREE.TorusGeometry(r + 1.05, 0.12, 5, 48), new THREE.MeshBasicMaterial({ color: kit.hdr('#b8f2ff', 1.8), transparent: true, opacity: 0.72 })); halo.rotation.z = Math.PI / 12; }
    return g;
  }
  // The sky is the dearest thing there is per pixel and most of it ends up behind something. So the sky and the far
  // bodies are drawn after everything solid, in their own order, pushed to the very back of the depth range: only
  // the spots where nothing stands in front are worked out. (See-through things come later still, as always.)
  backdrop() {
    const back = (gl) => gl.getContext().depthRange(1, 1), front = (gl) => gl.getContext().depthRange(0, 1);
    this.far.traverse((o) => { const m = o.material; if (!m || Array.isArray(m) || m.transparent || m.depthWrite) return; o.renderOrder += 1000; m.depthTest = true; o.onBeforeRender = back; o.onAfterRender = front; });
  }
  // The sky and far bodies as an environment map, so every glossy surface reflects this place.
  // (Taken from the world's own scene with everything else hidden, so that the sky is drawn by the very shaders the race
  // uses, and with one generator for all worlds: a new one each time would have its slow blur shader compiled again.)
  bake(gl) {
    if (this.road) this.road.u.tRoad.value = roadTile(gl, this.road.kind, this.q); paintTiles(gl, this); while (this.paint?.next(gl)); // (whatever is still to be painted of the sky)
    const out = this.scene.children.filter((o) => o !== this.far && !o.isLight && o.visible), sh = gl.shadowMap.needsUpdate; for (const o of out) o.visible = false; gl.shadowMap.needsUpdate = false; this.scene.matrixWorldAutoUpdate = true;
    this.far.position.set(0, 0, 0); this.env = sky(gl).fromScene(this.scene, 0.02, 1, 12000); for (const o of out) o.visible = true; gl.shadowMap.needsUpdate = sh; this.scene.environment = this.env.texture; this.table = foldSky(gl, this.env.texture); this.u.tSky.value = this.table.texture; this.polish = foldPolish(gl, this.env.texture); this.u.tSkyP.value = this.polish.texture;
  }
  // t: race clock. cam: the camera. f: what the camera's ship is doing { s, x, gateDist } (or null in menus).
  update(t, cam, f) {
    this.u.uT.value = t; this.far.position.copy(cam.position); if (this.veiled) return;
    for (const fn of this.tick) fn(t, cam);
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProj);
    for (const l of this.lods) if (l.m2) l.m2.visible = false;
    for (const c of this.cull) {
      const inRange = c.c.distanceToSquared(cam.position) < c.r * c.r;
      // The distance sphere is a broad-phase bound; the camera frustum is the
      // second test. Three.js still performs its normal per-object frustum test.
      this.bounds.center.copy(c.c); this.bounds.radius = c.b;
      c.m.visible = inRange && this.frustum.intersectsSphere(this.bounds);
    }
    // scenery far away is drawn with its coarse shape: by how large it looks, so a tower changes later than a stone
    const near = this.q > 1 ? 17 : this.q > 0 ? 10 : 7; for (const l of this.lods) { if (!l.m.visible) continue; const d = l.c.distanceTo(cam.position) - l.b; l.on = d > (l.k * near + 40) * (l.on ? 0.94 : 1); l.m.geometry = l.on ? l.lo : l.hi; if (!l.m2) continue;
      if (l.on) { l.m2.visible = false; if (l.m.count !== l.mats.length) { l.mats.forEach((q, i) => l.m.setMatrixAt(i, q)); l.m.count = l.mats.length; l.m.instanceMatrix.needsUpdate = true; l.at = null; } continue; }
      if (!l.at || l.at.distanceToSquared(cam.position) > 144) { (l.at ||= new V()).copy(cam.position); let a = 0, b = 0; const lim = (l.k * near + 40) ** 2; for (const q of l.mats) { const e = q.elements, x = e[12] - l.at.x, y = e[13] - l.at.y, z = e[14] - l.at.z; if (x * x + y * y + z * z < lim) l.m.setMatrixAt(a++, q); else l.m2.setMatrixAt(b++, q); } l.m.count = a; l.m2.count = b; l.m.instanceMatrix.needsUpdate = l.m2.instanceMatrix.needsUpdate = true; }
      l.m2.visible = l.m2.count > 0; }
    if (this.herds) for (const h of this.herds) h.look(cam, this.frustum, near, this.q);
    if (f) this.loop.pos(f.s, f.x, 0, this.focus, this.fr); else this.focus.copy(cam.position);
    if (this.sun.castShadow) { // keep the shadow box on the ship, moving in whole texels so shadows do not shimmer
      const k = (this.shadowR * 2) / this.sun.shadow.mapSize.x, p = this.sun.target.position.copy(this.focus); p.set(Math.round(p.x / k) * k, Math.round(p.y / k) * k, Math.round(p.z / k) * k);
      this.sun.position.copy(p).addScaledVector(this.sunDir, 300);
    }
    if (this.deckMirror) { this.deckMirror.point.copy(this.focus); this.deckMirror.normal.copy(f ? this.fr.U : this.fr.U.set(0, 1, 0)); }
    if (this.gateU) { const d = f?.gateDist ?? 1e9, want = d < 900 ? smooth(900, 350, d) : 0; this.gateU.uO.value += (want - this.gateU.uO.value) * 0.08; }
  }
  // Mirrors are drawn before the main picture. The deck's is fresh every frame, because the ships in it move; water is
  // redrawn every second frame (every fourth on the middle tier): its picture is looked up by place, so it stays put.
  // Scenery far down the road is left out of both: at a glancing angle it would be a few smeared pixels.
  // The rear-view window looks the other way: put what it sees into the lists for one picture (the next update puts them back).
  glance(cam) { if (!this.herds) return; cam.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const h of this.herds) h.look(cam, this.frustum, 5, this.q); }
  prerender(gl, cam) {
    this.u.uPx.value = (gl.domElement.height / 720) * (this.pxK || 1); if (this.q < 1 || this.veiled) return; this.frame++;
    const M = this.deckMirror, n = this.q > 1 ? 2 : 4, due = (m, i) => !m.drawn || (this.frame + i * 2) % n === (n > 2 ? 2 : 0), kept = !this.finer && M && !(this.frame & 1) && this.carry(M, cam); if (kept && !this.mirrors.some(due)) return; // (the road's turn is the odd pictures, a sea's the even ones)
    const phone = this.phone && this.q < 2, mid = this.q === 1, far = this.q > 1 ? (this.finer ? 750 : 520) : phone ? 260 : 360, off = (this.hid ||= []); off.length = 0; for (const c of this.cull) { if (!c.m.visible) continue; const d = c.c.distanceTo(cam.position); if (d - c.b > far || c.b < d * (phone ? 0.05 : mid ? 0.032 : this.finer ? 0.02 : 0.028)) { c.m.visible = false; off.push(c.m); } } // (too far, or too small to make out in a reflection)
    // the rest: single things that are in no list. The small ones far off are not worth drawing twice
    for (const o of (this.odd ||= this.oddOnes())) { if (!o.visible) continue; const g = o.geometry, r = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(), d = P0.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld).distanceTo(cam.position); if (d - r > far || r < d * (this.q > 1 ? (this.finer ? 0.025 : 0.045) : phone ? 0.09 : 0.06)) { o.visible = false; off.push(o); } }
    if (!this.finer) for (const o of (this.fine1 ||= this.fineOnes())) if (o.visible) { o.visible = false; off.push(o); }
    // trackside dressing: near things show in the deck, none of it in the sea
    const drop = (c, d) => { if (c.m.visible && (!c.c || c.c.c.distanceTo(cam.position) - c.c.b > d)) { c.m.visible = false; off.push(c.m); } }; if (this.trim) for (const c of this.trim) drop(c, this.q > 1 ? (this.finer ? 170 : 120) : phone ? 35 : 65);
    const low = (this.low ||= []); low.length = 0; for (const l of this.lods) if (!l.on && l.m.visible && (this.q < 2 || l.c.distanceTo(cam.position) - l.b > 60)) { l.m.geometry = l.lo; low.push(l); } // reflections are small and blurred: the coarse shapes do
    if (phone && this.fleet) for (const e of this.fleet.values()) { const o = e.ship?.o; if (!o?.visible || !e.pos || o.parent !== this.scene) continue; const d = e.pos.distanceTo(cam.position); if (d > 75) { o.visible = false; off.push(o); } else if (d > 34 && e.ship.flame.visible) { e.ship.flame.visible = false; off.push(e.ship.flame); } } // (ships well ahead are a smudge in the road, their flames not even that)
    this.u.uMir.value = 1; if (M && !kept) { M.render(gl, this.scene, cam, this.deckHide, null); this.hold(M, cam); }
    if (this.mirrors.length) { if (this.trim) for (const c of this.trim) drop(c, -1e9); if (this.herds) for (const h of this.herds) if (h.trim && h.mir) { h.mir.visible = false; off.push(h.mir); } } this.mirrors.forEach((m, i) => { if (due(m, i)) { m.drawn = true; m.mir.render(gl, this.scene, cam, m.hide); } });
    this.u.uMir.value = 0; for (const m of off) m.visible = true; for (const l of low) l.m.geometry = l.hi;
  }
  // The road's mirror is drawn for every second picture (every one on Ultra). In between, the last one is used again, moved along with the ship you follow: what
  // is near and matters (the ships) all travels at about your speed, so it stays where it belongs.
  spot(m) { const f = this.fr; return m.makeBasis(f.R, f.U, f.T).setPosition(this.focus); }
  hold(M, cam) { if (!M.ok) { M.at = null; return; } M.at = this.spot(M.at || new THREE.Matrix4()); M.was = (M.was || new THREE.Matrix4()).copy(M.m); (M.eye ||= new V()).copy(cam.position).applyMatrix4(MA.copy(M.at).invert()); (M.to ||= new V()).set(0, 0, -1).transformDirection(cam.matrixWorld).transformDirection(MA); M.shot = this.frame; }
  carry(M, cam) {
    if (!M.at || !M.ok || M.shot !== this.frame - 1) return false; const inv = MA.copy(this.spot(MB)).invert(); // only while the camera stands where it stood, seen from the ship
    if (P0.copy(cam.position).applyMatrix4(inv).distanceToSquared(M.eye) > 1.5 || P0.set(0, 0, -1).transformDirection(cam.matrixWorld).transformDirection(inv).dot(M.to) < 0.9985) return false;
    M.m.copy(M.was).multiply(M.at).multiply(inv); return true;
  }
  // Everything that is painted once for this world, as things to get the shaders of: { o, in the scene it will be painted in }
  painters() { const out = [...(this.paint?.sitters || []), ...(this.paint?.also || [])]; for (const m of [this.road && roadToPaint(this.road.kind, this.q), ...toPaint(this)]) if (m) out.push(new THREE.Mesh(CARD, m)); return out; }
  // What a phone's small, soft reflection cannot show anyway: tufts, flags, drifting specks, thin see-through things, the road's own underside
  fineOnes() {
    const out = [], go = (o) => { if (o.userData.keep || o === this.far) return; const m = o.material; if (m && !Array.isArray(m)) { const k = String(m.customProgramCacheKey?.() || ''); if (o.isPoints || o.isSprite || (o.isInstancedMesh && m.transparent) || (m.isShaderMaterial && m.transparent) || (k.length < 40 && (this.q > 1 ? /^(fringe-(?!rock)|ev-)/ : /^(fringe|under|kerb|dress-|stone|ev-)/).test(k))) out.push(o); } for (const c of o.children) go(c); }; go(this.scene); return out;
  }
  oddOnes() {
    const known = new Set([...this.cull.map((c) => c.m), ...(this.trim || []).map((t) => t.m), ...this.lods.map((l) => l.m), ...(this.deckHide || []), this.far]), out = []; const go = (o) => { if (known.has(o) || o.userData.keep) return; if ((o.isMesh || o.isPoints) && !o.isBatchedMesh && !o.isInstancedMesh && o.geometry?.attributes.position && !o.children.length) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere?.radius > 0) out.push(o); } for (const c of o.children) go(c); }; go(this.scene); return out;
  }
  // At light speed the world is hidden: only the ship, the effects and the lights stay (they are marked userData.keep).
  veil(on) {
    if (!!this.veiled === on) return; this.veiled = on;
    for (const o of this.scene.children) { if (o.isLight || o.userData.keep) continue; if (on) { o.userData.was = o.visible; o.visible = false; } else if ('was' in o.userData) { o.visible = o.userData.was; delete o.userData.was; } }
  }
  // Ultra: reflections half as sharp again
  fine(on) { this.finer = on; if (this.q < 2) return; const k = on ? 1.5 : 1; this.deckMirror?.rt.setSize(...(on ? [1152, 648] : [672, 378])); this.deckMirror?.soft?.setSize(...(on ? [1152, 648] : [672, 378])); for (const m of this.mirrors) m.mir.rt.setSize(896 * k, 504 * k); }
  // change quality while running: mirrors and shadows switch on or off
  setQ(q) { this.q = q; this.shadows = q > 0; this.sun.shadow.intensity = q > 0 ? 1 : 0; // (faded out, not switched off: turning a light's shadow off makes every material compile again, a long freeze in mid-race)
    if (q < 1) for (const m of [this.deckMirror, ...this.mirrors.map((x) => x.mir)]) if (m) m.u.uReflOn.value = 0; }
  dispose() {
    this.stripU?.value?.dispose(); if (this.road) dropTile(this.road.u.tRoad.value); dropTiles(this);
    for (const l of this.lods) l.lo.dispose(); this.scene.traverse((o) => { if (o.isBatchedMesh || o.isInstancedMesh) o.dispose(); o.geometry?.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose(); }); });
    this.gone = true; this.lut?.dispose(); this.paint?.box.dispose(); this.paint?.brush.dispose(); this.paint?.cards.forEach((c) => c.dispose()); this.env?.dispose(); this.table?.dispose(); this.polish?.dispose(); this.deckMirror?.dispose(); for (const m of this.mirrors) m.mir.dispose(); this.sun.shadow?.map?.dispose(); this.lods = [];
  }
}
export { clamp };
