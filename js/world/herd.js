// Scenery is placed in groups along the lap (kit.instances), so that what is out of sight costs nothing. Drawn one group
// at a time, though, a forest is a hundred separate orders to the graphics driver, each often for two or three trees, and
// all of them again for every reflection: on a phone, giving the orders takes longer than drawing. Here all the groups of
// one shape and material become a herd: each frame the groups in sight are written one after another into a single
// list, one for the near shape and one for the far, and go out as one draw each. The lists are only rewritten when a
// group comes into sight, leaves it, or changes shape. Mirrors have lists of their own (they see farther up, but less far).
import * as THREE from 'three';

const MIRROR = 3; // the layer mirrors look at besides the ordinary one; the main view does not
const plain = (m, w) => m.parent === w.scene && m.visible && !m.instanceColor && !m.morphTexture && m.matrixAutoUpdate && !m.position.lengthSq() && m.scale.x === 1 && m.scale.y === 1 && m.scale.z === 1 && m.quaternion.w === 1 && m.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;

export function herd(w) {
  const hidden = new Set([...(w.deckHide || []), ...w.mirrors.flatMap((m) => m.hide)]), trim = new Set((w.trim || []).map((t) => t.m)), groups = new Map(), gone = new Set();
  for (const c of w.made || []) {
    const m = c.m; if (hidden.has(m) || m.geometry !== c.geo || !plain(m, w)) continue; c.trim = trim.has(m);
    const k = [c.geo.uuid, m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, m.layers.mask, m.customDepthMaterial?.uuid, m.customDistanceMaterial?.uuid, c.trim].join('|'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c);
  }
  w.herds = []; for (const l of groups.values()) if (l.length > 1) { w.herds.push(new Herd(w, l)); for (const c of l) { gone.add(c.m); if (c.m2) gone.add(c.m2); } }
  if (w.herds.length) { w.cull = w.cull.filter((c) => !gone.has(c.m)); w.lods = (w.lods || []).filter((l) => !gone.has(l.m)); if (w.trim) w.trim = w.trim.filter((t) => !gone.has(t.m)); }
  w.made = null;
}

class Herd {
  constructor(w, list) {
    this.w = w; this.awake = false; this.list = list; this.trim = list[0].trim; this.cast = list[0].m.castShadow; this.lo = list.find((c) => c.lo)?.lo || null; this.at = new THREE.Vector3(1e9, 0, 0); let n = 0; for (const c of list) { n += c.mats.length / 16; c.st = 0; c.ms = 0; }
    const from = list[0].m, make = (geo, layer) => { const m = new THREE.InstancedMesh(geo, from.material, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.castShadow = from.castShadow; m.receiveShadow = from.receiveShadow; m.renderOrder = from.renderOrder; m.customDepthMaterial = from.customDepthMaterial; m.customDistanceMaterial = from.customDistanceMaterial; m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.set(layer); m.userData.loc = from.userData.loc; w.scene.add(m); return m; };
    this.hi = make(list[0].geo, 1); this.far = this.lo ? make(this.lo, 1) : null; const seen = w.q > 0 && (from.layers.mask & 1); this.mir = seen ? make(shell(this.lo || list[0].geo), MIRROR) : null;
    for (const c of list) { c.m.removeFromParent(); c.m2?.removeFromParent(); c.m.dispose(); c.m2?.dispose(); c.m = c.m2 = null; }
  }
  // which groups are in sight of `cam`, and how finely each is drawn: 0 not at all, 1 near shape, 2 far shape, 3 some of each
  look(cam, fr, near, q) {
    const P = fr.planes, e = cam.position; let dirty = false, dm = false, split = false; const reach = this.trim ? (q > 1 ? 170 : 90) : q > 1 ? 750 : 420;
    for (const c of this.list) {
      const d = c.c.distanceTo(e) - c.b; let st = 0, ms = 0; if (d < c.r) {
        let side = true; for (let i = 0; i < 6 && side; i++) if (i !== 3 && P[i].distanceToPoint(c.c) < -c.b) side = false; // (3 is the top of the view: what stands above it still shows in a mirror)
        if ((side && P[3].distanceToPoint(c.c) >= -c.b) || (this.cast && d < 90)) { st = 1; if (this.lo) { const lim = c.k * near + 40; if (d > lim * (c.st === 2 ? 0.94 : 1)) st = 2; else if (c.split) { st = 3; split = true; } } }
        if (side && d < reach) ms = 1;
      }
      if (st !== c.st) { c.st = st; dirty = true; } if (ms !== c.ms) { c.ms = ms; dm = true; }
    }
    if (this.awake !== !!this.w.ready) { this.awake = !!this.w.ready; dirty = dm = true; } // (until its first drawing is over an empty list is still offered, so that its shaders are ready)
    if (split && this.at.distanceToSquared(e) > 144) dirty = true; if (dirty) this.fill(e, near); if (dm && this.mir) this.fillMirror();
  }
  fill(e, near) {
    this.at.copy(e); for (const c of this.list) c.d = c.c.distanceToSquared(e); this.list.sort((x, y) => x.d - y.d); // (nearest first, so that the near ones hide the far)
    const A = this.hi.instanceMatrix.array, B = this.far?.instanceMatrix.array; let a = 0, b = 0;
    for (const c of this.list) { const M = c.mats; if (c.st === 1) { A.set(M, a); a += M.length; } else if (c.st === 2) { B.set(M, b); b += M.length; } else if (c.st === 3) { const lim = (c.k * near + 40) ** 2; for (let i = 0; i < M.length; i += 16) { const x = M[i + 12] - e.x, y = M[i + 13] - e.y, z = M[i + 14] - e.z; if (x * x + y * y + z * z < lim) { for (let j = 0; j < 16; j++) A[a++] = M[i + j]; } else for (let j = 0; j < 16; j++) B[b++] = M[i + j]; } } }
    send(this.hi, a, this.awake); if (this.far) send(this.far, b, this.awake);
  }
  fillMirror() { const A = this.mir.instanceMatrix.array; let a = 0; for (const c of this.list) if (c.ms) { A.set(c.mats, a); a += c.mats.length; } send(this.mir, a, this.awake); }
}
// The same shape under another name: three.js remembers how a shape and a list of places are wired together once per
// shape, so two lists taking turns with one shape were wired up again for every picture and every mirror.
function shell(g) { const s = new THREE.BufferGeometry(); for (const k in g.attributes) s.setAttribute(k, g.attributes[k]); if (g.index) s.setIndex(g.index); s.boundingSphere = g.boundingSphere; s.boundingBox = g.boundingBox; return s; }
function send(m, n, awake) { m.count = n / 16; m.visible = n > 0 || !awake; if (!n) return; const at = m.instanceMatrix; at.clearUpdateRanges(); at.addUpdateRange(0, n); at.needsUpdate = true; }
