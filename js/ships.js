// The four ships. Each is a group whose nose points down -z (x is right, y is up), built from simple bevelled
// shapes, with glossy clearcoat paint, engine flames, moving flaps and air brakes, and a shield bubble.
// createShip(kind, colour) returns { o, update(dt, state), dispose() }; the game never reaches inside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const COLORS = ['#ff4b2e', '#19b8d6', '#ffc531', '#f4efe4', '#3ddc84', '#ff5fa2', '#7c6bff', '#ff8a1f'];
const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k), PI = Math.PI, BOOST = new THREE.Color('#ffb04a');
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

// ---- shape helpers (all return geometry in ship space)
// a box with chamfered edges (they catch the light and make the hull read as solid); small boxes stay plain
function box(w, h, d, x = 0, y = 0, z = 0) {
  const b = Math.min(w, h, d) * 0.22; if (b < 0.02) return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const s = new THREE.Shape(), hw = w / 2 - b, hd = d / 2 - b; s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(-hw, hd); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 }).rotateX(PI / 2).translate(x, y + h / 2 - b, z);
}
// a tube along z: radius rf at the front (-z end), rb at the back
const tube = (rf, rb, len, x = 0, y = 0, z = 0, seg = 14, sy = 1) => new THREE.CylinderGeometry(rb, rf, len, seg).rotateX(PI / 2).scale(1, sy, 1).translate(x, y, z);
const ball = (rx, ry, rz, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(1, 18, 12).scale(rx, ry, rz).translate(x, y, z);
// a flat bevelled plate from a top-view outline [[x, z], ...], t thick, centred on height y
function plate(pts, t = 0.14, y = 0, bevel = 0.04) {
  const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z))); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: t - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).rotateX(PI / 2).translate(0, y + t / 2 - bevel, 0);
}
// an upright fin from a side-view outline [[height, z], ...], t thick, standing at x and leaning out by `cant`
const fin = (pts, t = 0.08, x = 0, cant = 0) => plate(pts, t, -t / 2).rotateZ(PI / 2 - cant).translate(x, 0, 0);
const mirrorX = (g) => { const m = g.clone().scale(-1, 1, 1); const i = m.index; if (i) { const a = i.array; for (let k = 0; k < a.length; k += 3) { const t = a[k]; a[k] = a[k + 2]; a[k + 2] = t; } } else { const p = m.attributes; for (const n of Object.keys(p)) { const A = p[n], s = A.itemSize, a = A.array; for (let k = 0; k < a.length; k += 3 * s) for (let c = 0; c < s; c++) { const t = a[k + c]; a[k + c] = a[k + 2 * s + c]; a[k + 2 * s + c] = t; } } } m.computeVertexNormals(); return m; };
const both = (g) => [g, mirrorX(g)];
const join = (list) => { const g = mergeGeometries(list.map((q) => { const n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; })); return g; };

// Each hull is { paint, dark, chrome, glass, glow } lists of shapes, engines [x, y, z, radius], flaps, brakes, pads.
const HULLS = [
  () => ({ // Kestrel: a balanced dart with a delta wing and twin engines
    paint: [tube(0.14, 0.62, 3.4, 0, 0.12, -1.6, 10, 0.72), tube(0.62, 0.5, 2.6, 0, 0.12, 1.4, 10, 0.72), ...both(plate([[0.35, -1.3], [3.25, 1.75], [3.25, 2.35], [0.35, 2.1]], 0.15, 0.02)), ...both(fin([[0.2, 1.5], [1.15, 2.6], [1.15, 3.05], [0.2, 2.95]], 0.09, 0.5, 0.42))],
    dark: [...both(tube(0.4, 0.46, 2.3, 1.05, 0.08, 1.75, 12)), box(0.5, 0.1, 1.6, 0, -0.26, 0.2), ...both(plate([[3.1, 1.5], [3.4, 1.9], [3.4, 2.6], [3.1, 2.45]], 0.5, 0.16))],
    chrome: [...both(new THREE.TorusGeometry(0.44, 0.06, 6, 18).translate(1.05, 0.08, 2.92)), tube(0.02, 0.14, 0.9, 0, 0.12, -3.7, 8)],
    glass: [ball(0.36, 0.3, 1.0, 0, 0.42, -1.0)],
    glow: [box(0.07, 0.04, 2.2, 0, 0.56, 0.9), box(0.58, 0.035, 0.1, 0, 0.72, -1.08), ...both(box(1.6, 0.03, 0.08, 1.9, 0.19, 2.2))],
    engines: [[-1.05, 0.08, 2.95, 0.36], [1.05, 0.08, 2.95, 0.36]], pads: [[-1.7, -0.08, 0.9], [1.7, -0.08, 0.9], [0, -0.3, -1.6]],
    flaps: [[1.9, 0.02, 2.3, 2.2], [-1.9, 0.02, 2.3, 2.2]], brakes: [[0.8, 0.5, 1.0], [-0.8, 0.5, 1.0]],
  }),
  () => ({ // Anvil: heavy twin booms, a raised pod, a high rear wing
    paint: [...both(box(0.85, 0.6, 6.0, 1.55, 0.05, 0.1)), ...both(tube(0.12, 0.44, 1.1, 1.55, 0.05, -3.4, 8)), box(1.3, 0.62, 2.9, 0, 0.42, -0.2), tube(0.2, 0.6, 1.2, 0, 0.42, -2.2, 8, 0.6), box(4.9, 0.16, 1.15, 0, 1.25, 2.45), ...both(plate([[1.2, -1.0], [1.2, 1.2], [0.5, 1.0], [0.5, -0.8]], 0.14, 0.25))],
    dark: [...both(tube(0.5, 0.58, 1.9, 1.55, 0.05, 2.6, 12)), ...both(box(0.2, 0.9, 0.9, 1.55, 0.78, 2.45)), box(1.0, 0.3, 0.2, 0, 0.42, -1.72), ...both(box(0.95, 0.12, 1.8, 1.55, -0.3, -1.2))],
    chrome: [...both(new THREE.TorusGeometry(0.56, 0.07, 6, 20).translate(1.55, 0.05, 3.58)), ...both(box(0.1, 0.1, 4.6, 1.99, 0.3, 0.1))],
    glass: [ball(0.46, 0.3, 0.95, 0, 0.82, -0.7)],
    glow: [...both(box(0.06, 0.06, 3.8, 1.55, 0.37, 0.3)), box(0.72, 0.04, 0.12, 0, 1.12, -0.78), box(4.4, 0.04, 0.08, 0, 1.35, 3.0)],
    engines: [[-1.55, 0.05, 3.6, 0.48], [1.55, 0.05, 3.6, 0.48]], pads: [[-1.55, -0.3, -1.6], [1.55, -0.3, -1.6], [-1.55, -0.3, 1.9], [1.55, -0.3, 1.9]],
    flaps: [[0, 1.25, 3.0, 4.6]], brakes: [[1.55, 0.4, 1.2], [-1.55, 0.4, 1.2]],
  }),
  () => ({ // Mayfly: slim and light, forward-swept wings, one big engine
    paint: [tube(0.1, 0.42, 3.6, 0, 0.1, -1.5, 10, 0.8), tube(0.42, 0.52, 2.4, 0, 0.1, 1.5, 10, 0.8), ...both(plate([[0.3, 0.7], [3.1, -1.1], [3.2, -0.5], [0.3, 1.95]], 0.12, 0.06)), ...both(plate([[0.2, -2.6], [1.15, -2.9], [1.15, -2.55], [0.2, -2.0]], 0.08, 0.1)), fin([[0.3, 1.5], [1.5, 2.7], [1.5, 3.15], [0.3, 3.05]], 0.08)],
    dark: [tube(0.5, 0.56, 1.5, 0, 0.1, 2.55, 14), ...both(box(0.14, 0.3, 0.7, 3.12, 0.1, -0.78)), box(0.4, 0.08, 1.8, 0, -0.26, 0)],
    chrome: [new THREE.TorusGeometry(0.55, 0.06, 6, 20).translate(0, 0.1, 3.32), tube(0.015, 0.1, 1.0, 0, 0.1, -3.75, 8)],
    glass: [ball(0.3, 0.26, 0.95, 0, 0.36, -0.9)],
    glow: [...both(box(0.05, 0.05, 1.7, 0.33, 0.33, 1.2)), box(0.5, 0.035, 0.1, 0, 0.63, -0.98), ...both(box(0.1, 0.34, 0.08, 3.12, 0.1, -0.4))],
    engines: [[0, 0.1, 3.35, 0.47]], pads: [[-1.6, -0.05, 0.4], [1.6, -0.05, 0.4], [0, -0.28, -1.8]],
    flaps: [[1.7, 0.06, 1.5, 2.4], [-1.7, 0.06, 1.5, 2.4]], brakes: [[0.55, 0.5, 0.6], [-0.55, 0.5, 0.6]],
  }),
  () => ({ // Halo: a fuselage flying through its own ring wing
    paint: [tube(0.1, 0.5, 3.0, 0, 0, -1.7, 10), tube(0.5, 0.44, 2.6, 0, 0, 1.1, 10), new THREE.TorusGeometry(2.45, 0.2, 10, 44).scale(1, 1, 2.6).translate(0, 0, 0.9)],
    dark: [tube(0.46, 0.54, 1.5, 0, 0, 2.6, 14), ...[0.6, 2.18, 3.76, 5.34].map((a) => box(0.14, 2.0, 0.9, 0, 1.45, 0.9).rotateZ(a)), new THREE.TorusGeometry(2.45, 0.1, 6, 44).translate(0, 0, 0.36)],
    chrome: [new THREE.TorusGeometry(0.54, 0.06, 6, 20).translate(0, 0, 3.36), new THREE.TorusGeometry(2.5, 0.05, 5, 44).translate(0, 0, 1.45)],
    glass: [ball(0.33, 0.28, 0.9, 0, 0.3, -1.1)],
    glow: [new THREE.TorusGeometry(2.3, 0.035, 5, 44).translate(0, 0, 0.9), box(0.52, 0.035, 0.1, 0, 0.59, -1.18), box(0.06, 0.05, 1.6, 0, 0.5, 0.8)],
    engines: [[0, 0, 3.38, 0.46]], pads: [[0, -2.5, 0.9], [-1.9, -1.6, 0.9], [1.9, -1.6, 0.9]],
    flaps: [[2.45, 0, 1.5, 1.0], [-2.45, 0, 1.5, 1.0]], brakes: [[0.6, 0.42, 0.9], [-0.6, 0.42, 0.9]],
  }),
];
const geoCache = [];
function hull(kind) { if (!geoCache[kind]) { const h = HULLS[kind](); for (const k of ['paint', 'dark', 'chrome', 'glass', 'glow']) h[k] = join(h[k]); geoCache[kind] = h; } return geoCache[kind]; }

const flameGeo = new THREE.ConeGeometry(1, 1, 20, 6, true).rotateX(PI / 2).translate(0, 0, 0.5); // base at z = 0, tip at z = 1
const shieldGeo = new THREE.SphereGeometry(4.6, 36, 24);
const padGeo = new THREE.CircleGeometry(0.42, 16).rotateX(PI / 2);
const panelGeo = new THREE.BoxGeometry(0.075, 0.025, 1.15);

export function createShip(kind, color) {
  const H = hull(kind), o = new THREE.Group(), body = new THREE.Group(); o.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.5, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.5 }), livery = new THREE.Color(color);
  const dark = new THREE.MeshStandardMaterial({ color: '#16181d', metalness: 0.75, roughness: 0.42 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e6ecf2', metalness: 1, roughness: 0.1, envMapIntensity: 1.6 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#070c16', metalness: 0.3, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2 });
  const glowM = new THREE.MeshBasicMaterial({ color: hdr(color, 2.2) });
  for (const [g, m] of [[H.paint, paint], [H.dark, dark], [H.chrome, chrome], [H.glass, glass], [H.glow, glowM]]) { const q = new THREE.Mesh(g, m); q.castShadow = m !== glowM; body.add(q); }
  // Small service panels and painted identifiers add scale cues without extra textures.
  const panelM = new THREE.MeshStandardMaterial({ color: '#aebbc6', metalness: 0.45, roughness: 0.48, emissive: color, emissiveIntensity: 2.5, toneMapped: false });
  for (const x of [-1.55, 1.55]) for (const z of [-0.15, 0.72]) { const q = new THREE.Mesh(panelGeo, panelM); q.position.set(x, 0.38, z); body.add(q); }
  // flaps follow the steering; air brakes lift when braking
  const flaps = H.flaps.map(([x, y, z, wd]) => { const f = new THREE.Mesh(new THREE.BoxGeometry(wd, 0.07, 0.55).translate(0, 0, 0.27), dark); f.position.set(x, y, z); f.sd = Math.sign(x) || 0; body.add(f); return f; });
  const brakes = H.brakes.map(([x, y, z]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.9).translate(0, 0, 0.45), paint); b.position.set(x, y, z); body.add(b); return b; });
  // hover pads glow on the belly
  const padM = new THREE.MeshBasicMaterial({ color: hdr('#7fe9ff', 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const [x, y, z] of H.pads) { const p = new THREE.Mesh(padGeo, padM); p.position.set(x, y - 0.02, z); if (kind === 3 && x) p.rotation.z = Math.sign(x) * 0.9; body.add(p); }
  // engine flames: an outer plume and a hot core, with shock diamonds
  const fu = { uT: { value: 0 }, uP: { value: 0.5 }, uC: { value: new THREE.Color('#58c8ff') } };
  const flameM = new THREE.ShaderMaterial({ uniforms: fu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT,uP;uniform vec3 uC;varying vec2 vUv;varying vec3 vP;${NOISE}void main(){float v=clamp(vP.z,0.,1.);float n=ns(vec3(vUv.x*12.,v*5.-uT*22.,uT*3.));float dia=.6+.4*sin(v*26.-uT*34.);float a=pow(1.-v,1.6)*(.5+.6*n)*dia;vec3 c=mix(uC,vec3(1.),pow(1.-v,5.))*a*(.55+uP*.75);gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const flames = H.engines.map(([x, y, z, r], i) => { const g = new THREE.Group(); g.position.set(x, y, z); const outer = new THREE.Mesh(flameGeo, flameM), core = new THREE.Mesh(flameGeo, flameM); outer.scale.set(r, r, 1); core.scale.set(r * 0.5, r * 0.5, 0.6); g.add(outer, core); g.r = r; g.phase = i * 2.17; const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 18), new THREE.MeshBasicMaterial({ color: hdr('#bfeaff', 3) })); disc.rotation.y = PI; disc.position.z = -0.06; g.add(disc); g.disc = disc; body.add(g); return g; });
  // nav lights
  const navM = new THREE.MeshBasicMaterial({ color: hdr('#ff2a2a', 3) }), navG = new THREE.SphereGeometry(0.07, 8, 6), navs = [[-1, navM], [1, new THREE.MeshBasicMaterial({ color: hdr('#2aff6a', 3) })]].map(([sd, m]) => { const q = new THREE.Mesh(navG, m); q.position.set(sd * (kind === 1 ? 2.4 : kind === 3 ? 2.6 : 3.2), 0.12, kind === 2 ? -0.8 : 2.0); body.add(q); return q; });
  // shield bubble
  const su = { uT: { value: 0 }, uO: { value: 0 } };
  const shield = new THREE.Mesh(shieldGeo, new THREE.ShaderMaterial({ uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN,vV,vO;void main(){vO=position;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform float uT,uO;varying vec3 vN,vV,vO;${NOISE}void main(){float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),2.2);vec3 q=vO*.9;float hex=smoothstep(.42,.5,abs(fract(q.x+q.y*.5)-.5))+smoothstep(.42,.5,abs(fract(q.y*1.1+q.z)-.5));float w=.5+.5*sin(vO.y*2.5-uT*5.);vec3 c=vec3(.25,.85,1.)*(f*2.2+hex*.22*(.4+.6*w))+vec3(1.)*pow(f,4.);gl_FragColor=vec4(c*uO,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  shield.visible = false; shield.renderOrder = 7; o.add(shield);
  o.traverse((m) => (m.frustumCulled = false));
  const E = new THREE.Euler(); let brake = 0, flap = 0, t0 = Math.random() * 10;
  return {
    o, kind,
    // s: { yaw, pitch, roll, steer, thrust 0..2, boost, brake, shield 0..1, stretch 0..1, visible }
    update(dt, s) {
      t0 += dt; o.visible = s.visible !== false; if (!o.visible) return;
      E.set(s.pitch || 0, s.yaw || 0, s.roll || 0, 'YXZ'); body.quaternion.setFromEuler(E);
      body.position.y = Math.sin(t0 * 5.2 + kind) * (0.018 + (s.thrust || 0) * 0.012);
      const st = 1 + (s.stretch || 0) * 7; body.scale.set(1 - (s.stretch || 0) * 0.35, 1 - (s.stretch || 0) * 0.35, st); // stretched thin at light speed
      const thrust = s.thrust || 0, boost = s.boost ? 1 : 0;
      fu.uT.value = t0; fu.uP.value = thrust + boost * 0.55; fu.uC.value.set(boost ? '#ffb04a' : '#58c8ff');
      glowM.color.copy(boost ? BOOST : livery).multiplyScalar(2.2 + thrust * 0.18 + boost * 0.55 + 0.04 * Math.sin(t0 * 4));
      for (const f of flames) { const pulse = 0.96 + 0.04 * Math.sin(t0 * (8 + thrust * 3) + f.phase), len = (0.5 + thrust * 3.4 + boost * 1.15) * pulse * (f.r / 0.4); f.children[0].scale.z = len; f.children[1].scale.z = len * 0.55; f.disc.material.color.copy(fu.uC.value).multiplyScalar(0.9 + thrust * 0.9 + boost * 0.55); }
      flap += ((s.steer || 0) - flap) * Math.min(1, dt * 10); for (const f of flaps) f.rotation.x = -flap * 0.5 * (f.sd || 1) * (f.sd ? 1 : 0) - (f.sd ? 0 : Math.abs(flap) * 0.25);
      brake += ((s.brake ? 1 : 0) - brake) * Math.min(1, dt * 9); for (const b of brakes) b.rotation.x = -brake * 0.95;
      const blink = t0 % 1.4 < 0.12; for (const n of navs) n.visible = blink;
      shield.visible = (s.shield || 0) > 0.01; if (shield.visible) { su.uT.value = t0; su.uO.value = s.shield; }
    },
    dispose() { for (const m of [paint, dark, chrome, glass, glowM, panelM, padM, flameM, navM, shield.material]) m.dispose(); for (const f of flaps) f.geometry.dispose(); for (const b of brakes) b.geometry.dispose(); o.removeFromParent(); },
  };
}

// a name floating over a rival ship
export function label(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.font = '700 64px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.lineWidth = 12; x.strokeStyle = 'rgba(0,0,0,.6)'; x.strokeText(text, 256, 56); x.fillStyle = '#fff'; x.fillText(text, 256, 56);
  const wd = Math.min(480, x.measureText(text).width + 20); x.fillStyle = color; x.fillRect(256 - wd / 2, 104, wd, 9);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true, fog: false })); s.scale.set(9, 2.25, 1); s.renderOrder = 20; return s;
}
export function disposeOf(o) { o.traverse((m) => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); o.removeFromParent(); }
