// The ships: the first eight are here, the rest in hulls.js. Each is a group whose nose points down -z (x is right, y is up), built from simple bevelled
// shapes, with glossy clearcoat paint, engine flames, moving flaps and air brakes, and a shield bubble. The paint works
// out for itself how the circuit's rail lights and the frames overhead slide across it (see PAINT), so a hull shows
// its speed in its reflections without a moving reflection map.
// createShip(kind, colour) returns { o, update(dt, state), dispose() }; the game never reaches inside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, tube, ball, plate, fin, mirrorX, both, join } from './shapes.js';
import { createForm, formSolid } from './formhull.js';
import { HULLS2 } from './hulls.js';
import { SKY, SKYLIT } from './world/kit.js';

export const COLORS = ['#ff4b2e', '#19b8d6', '#ffc531', '#f4efe4', '#3ddc84', '#ff5fa2', '#7c6bff', '#ff8a1f'];
const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k), PI = Math.PI, BOOST = new THREE.Color('#ffb04a'), COOL = new THREE.Color('#58c8ff');
const NOISE = `float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 X=fract(vec2(i.x,i.x+1.)*.3183099+.1)*17.,Y=fract(vec2(i.y,i.y+1.)*.3183099+.1)*17.,Z=fract(vec2(i.z,i.z+1.)*.3183099+.1)*17.;vec4 P=X.xyxy*Y.xxyy,S=X.xyxy+Y.xxyy,c=mix(fract(P*Z.x*(S+Z.x)),fract(P*Z.y*(S+Z.y)),f.z);vec2 e=mix(c.xz,c.yw,f.x);return mix(e.x,e.y,f.y);}`;

// Each hull is { paint, dark, chrome, glass, glow, tail } lists of shapes, engines [x, y, z, radius], flaps, brakes, pads,
// nav (the wing-tip light). `tail` is the light signature at the back: the side you see all race.
const HULLS = [
  () => ({ // Kestrel: a balanced dart with a delta wing and twin engines
    paint: [tube(0.14, 0.62, 3.4, 0, 0.12, -1.6, 10, 0.72), tube(0.62, 0.5, 2.6, 0, 0.12, 1.4, 10, 0.72), ...both(plate([[0.35, -1.3], [3.25, 1.75], [3.25, 2.35], [0.35, 2.1]], 0.15, 0.02)), ...both(fin([[0.2, 1.5], [1.15, 2.6], [1.15, 3.05], [0.2, 2.95]], 0.09, 0.5, 0.42))],
    dark: [box(0.86, 0.5, 0.16, 0, 0.1, 2.7), ...both(tube(0.4, 0.46, 2.3, 1.05, 0.08, 1.75, 12)), box(0.5, 0.1, 1.6, 0, -0.26, 0.2), ...both(plate([[3.1, 1.5], [3.4, 1.9], [3.4, 2.6], [3.1, 2.45]], 0.5, 0.16))],
    chrome: [...both(new THREE.TorusGeometry(0.44, 0.06, 6, 18).translate(1.05, 0.08, 2.92)), tube(0.02, 0.14, 0.9, 0, 0.12, -3.7, 8)],
    glass: [ball(0.36, 0.3, 1.0, 0, 0.42, -1.0)],
    glow: [box(0.07, 0.04, 2.2, 0, 0.56, 0.9), box(0.58, 0.035, 0.1, 0, 0.72, -1.08), ...both(box(1.6, 0.03, 0.08, 1.9, 0.19, 2.2))],
    engines: [[-1.05, 0.08, 2.95, 0.36], [1.05, 0.08, 2.95, 0.36]], pads: [[-1.7, -0.08, 0.9], [1.7, -0.08, 0.9], [0, -0.3, -1.6]],
    flaps: [[1.9, 0.02, 2.3, 2.2], [-1.9, 0.02, 2.3, 2.2]], brakes: [[0.8, 0.5, 1.0], [-0.8, 0.5, 1.0]], nav: [3.25, 0.44, 2.3],
    tail: [box(0.62, 0.05, 0.06, 0, 0.34, 2.74), ...both(box(1.5, 0.05, 0.05, 2.35, 0.1, 2.38)), ...both(box(0.05, 0.34, 0.05, 3.4, 0.2, 2.56))],
  }),
  () => ({ // Anvil: heavy twin booms, a raised pod, a high rear wing
    paint: [...both(box(0.85, 0.6, 6.0, 1.55, 0.05, 0.1)), ...both(tube(0.12, 0.44, 1.1, 1.55, 0.05, -3.4, 8)), box(1.3, 0.62, 2.9, 0, 0.42, -0.2), tube(0.2, 0.6, 1.2, 0, 0.42, -2.2, 8, 0.6), box(4.9, 0.16, 1.15, 0, 1.25, 2.45), ...both(plate([[1.2, -1.0], [1.2, 1.2], [0.5, 1.0], [0.5, -0.8]], 0.14, 0.25))],
    dark: [...both(tube(0.5, 0.58, 1.9, 1.55, 0.05, 2.6, 12)), ...both(box(0.2, 0.9, 0.9, 1.55, 0.78, 2.45)), box(1.0, 0.3, 0.2, 0, 0.42, -1.72), ...both(box(0.95, 0.12, 1.8, 1.55, -0.3, -1.2))],
    chrome: [...both(new THREE.TorusGeometry(0.56, 0.07, 6, 20).translate(1.55, 0.05, 3.58)), ...both(box(0.1, 0.1, 4.6, 1.99, 0.3, 0.1))],
    glass: [ball(0.46, 0.3, 0.95, 0, 0.82, -0.7)],
    glow: [...both(box(0.06, 0.06, 3.8, 1.55, 0.37, 0.3)), box(0.72, 0.04, 0.12, 0, 1.12, -0.78), box(4.4, 0.04, 0.08, 0, 1.35, 3.0)],
    engines: [[-1.55, 0.05, 3.6, 0.48], [1.55, 0.05, 3.6, 0.48]], pads: [[-1.55, -0.3, -1.6], [1.55, -0.3, -1.6], [-1.55, -0.3, 1.9], [1.55, -0.3, 1.9]],
    decal: [0.0, 2.45, 1.9], flaps: [[0, 1.25, 3.0, 4.6]], brakes: [[1.55, 0.4, 1.2], [-1.55, 0.4, 1.2]], nav: [2.4, 1.3, 2.4],
    tail: [box(4.5, 0.05, 0.05, 0, 1.17, 3.04), box(1.1, 0.06, 0.06, 0, 0.5, 1.28), ...both(box(0.05, 0.6, 0.05, 1.66, 0.8, 2.92))],
  }),
  () => ({ // Mayfly: slim and light, forward-swept wings, one big engine
    paint: [tube(0.1, 0.42, 3.6, 0, 0.1, -1.5, 10, 0.8), tube(0.42, 0.52, 2.4, 0, 0.1, 1.5, 10, 0.8), ...both(plate([[0.3, 0.7], [3.1, -1.1], [3.2, -0.5], [0.3, 1.95]], 0.12, 0.06)), ...both(plate([[0.2, -2.6], [1.15, -2.9], [1.15, -2.55], [0.2, -2.0]], 0.08, 0.1)), fin([[0.3, 1.5], [1.5, 2.7], [1.5, 3.15], [0.3, 3.05]], 0.08)],
    dark: [tube(0.5, 0.56, 1.5, 0, 0.1, 2.55, 14), ...both(box(0.14, 0.3, 0.7, 3.12, 0.1, -0.78)), box(0.4, 0.08, 1.8, 0, -0.26, 0)],
    chrome: [new THREE.TorusGeometry(0.55, 0.06, 6, 20).translate(0, 0.1, 3.32), tube(0.015, 0.1, 1.0, 0, 0.1, -3.75, 8)],
    glass: [ball(0.3, 0.26, 0.95, 0, 0.36, -0.9)],
    glow: [...both(box(0.05, 0.05, 1.7, 0.33, 0.33, 1.2)), box(0.5, 0.035, 0.1, 0, 0.63, -0.98), ...both(box(0.1, 0.34, 0.08, 3.12, 0.1, -0.4))],
    engines: [[0, 0.1, 3.35, 0.47]], pads: [[-1.6, -0.05, 0.4], [1.6, -0.05, 0.4], [0, -0.28, -1.8]],
    decal: [1.9, -0.05, 1.1], flaps: [[1.7, 0.06, 1.5, 2.4], [-1.7, 0.06, 1.5, 2.4]], brakes: [[0.55, 0.5, 0.6], [-0.55, 0.5, 0.6]], nav: [3.2, 0.12, -0.8],
    tail: [box(0.05, 1.0, 0.05, 0, 1.0, 3.16), ...both(box(1.1, 0.04, 0.05, 1.0, 0.1, 1.9))],
  }),
  () => ({ // Halo: a fuselage flying through its own ring wing
    paint: [tube(0.1, 0.5, 3.0, 0, 0, -1.7, 10), tube(0.5, 0.44, 2.6, 0, 0, 1.1, 10), new THREE.TorusGeometry(2.45, 0.2, 10, 44).scale(1, 1, 2.6).translate(0, 0, 0.9)],
    dark: [tube(0.46, 0.54, 1.5, 0, 0, 2.6, 14), ...[0.6, 2.18, 3.76, 5.34].map((a) => box(0.14, 2.0, 0.9, 0, 1.45, 0.9).rotateZ(a)), new THREE.TorusGeometry(2.45, 0.1, 6, 44).translate(0, 0, 0.36)],
    chrome: [new THREE.TorusGeometry(0.54, 0.06, 6, 20).translate(0, 0, 3.36), new THREE.TorusGeometry(2.5, 0.05, 5, 44).translate(0, 0, 1.45)],
    glass: [ball(0.33, 0.28, 0.9, 0, 0.3, -1.1)],
    glow: [new THREE.TorusGeometry(2.3, 0.035, 5, 44).translate(0, 0, 0.9), box(0.52, 0.035, 0.1, 0, 0.59, -1.18), box(0.06, 0.05, 1.6, 0, 0.5, 0.8)],
    engines: [[0, 0, 3.38, 0.46]], pads: [[0, -2.5, 0.9], [-1.9, -1.6, 0.9], [1.9, -1.6, 0.9]],
    flaps: [[2.45, 0, 1.5, 1.0], [-2.45, 0, 1.5, 1.0]], brakes: [[0.6, 0.42, 0.9], [-0.6, 0.42, 0.9]], nav: [2.62, 0.12, 0.9],
    tail: [new THREE.TorusGeometry(2.45, 0.045, 5, 48).translate(0, 0, 1.44)],
  }),
  () => ({ // Manta: one broad blended wing, three small engines in a row
    paint: [plate([[0, -3.5], [0.62, -2.5], [1.35, -0.7], [3.35, 1.05], [3.6, 2.15], [1.5, 2.45], [0, 2.3], [-1.5, 2.45], [-3.6, 2.15], [-3.35, 1.05], [-1.35, -0.7], [-0.62, -2.5]], 0.36, 0, 0.12), ball(0.92, 0.46, 2.5, 0, 0.12, -0.1), ...both(fin([[0, 1.1], [0.95, 2.15], [0.95, 2.7], [0, 2.3]], 0.09, 3.38, 0.5))],
    dark: [box(2.9, 0.42, 0.7, 0, 0.12, 2.35), ...both(plate([[1.5, -0.2], [2.5, 0.75], [2.4, 1.15], [1.4, 0.5]], 0.1, 0.2)), box(1.6, 0.1, 2.6, 0, -0.24, 0.2), ...[-0.95, 0, 0.95].map((x) => tube(0.3, 0.36, 0.8, x, 0.12, 2.5, 12))],
    chrome: [...[-0.95, 0, 0.95].map((x) => new THREE.TorusGeometry(0.35, 0.05, 6, 18).translate(x, 0.12, 2.92)), box(0.5, 0.05, 0.08, 0, 0.05, -3.35)],
    glass: [ball(0.44, 0.3, 1.05, 0, 0.42, -0.95)],
    glow: [...both(box(0.06, 0.03, 2.5, 0, 0, 0).rotateY(0.72).translate(2.3, 0.2, 0.15)), box(0.06, 0.04, 1.5, 0, 0.58, 0.7)],
    tail: [...both(box(1.9, 0.07, 0.05, 2.5, 0.06, 2.34).rotateY(-0.04)), box(2.7, 0.04, 0.05, 0, 0.36, 2.7)],
    engines: [[-0.95, 0.12, 2.94, 0.28], [0, 0.12, 2.94, 0.28], [0.95, 0.12, 2.94, 0.28]], pads: [[-2.1, -0.22, 1.2], [2.1, -0.22, 1.2], [0, -0.3, -1.6]],
    decal: [2.35, 1.5, 1.35], flaps: [[2.5, 0, 2.3, 1.7], [-2.5, 0, 2.3, 1.7]], brakes: [[1.2, 0.3, 0.8], [-1.2, 0.3, 0.8]], nav: [3.75, 0.9, 2.5],
  }),
  () => ({ // Stiletto: a needle between two long prongs, one big engine
    paint: [tube(0.06, 0.42, 4.5, 0, 0.12, -1.75, 8, 0.72), tube(0.42, 0.5, 2.3, 0, 0.12, 1.6, 8, 0.8), ...both(tube(0.04, 0.2, 3.3, 1.3, 0, -1.5, 8)), ...both(box(0.4, 0.3, 2.6, 1.3, 0, 1.4)), ...both(plate([[0.3, 0.4], [1.2, 0.0], [1.2, 1.7], [0.3, 2.3]], 0.13, 0.05)), box(3.9, 0.1, 0.75, 0, 1.12, 2.65)],
    dark: [tube(0.48, 0.56, 1.3, 0, 0.12, 2.45, 14), ...both(box(0.24, 0.2, 2.0, 1.3, -0.16, 0.9)), ...both(fin([[0.1, 1.7], [1.08, 2.4], [1.08, 2.95], [0.1, 2.85]], 0.1, 0.72, 0.28)), ...both(box(0.08, 0.5, 0.95, 1.95, 1.12, 2.65)), box(0.4, 0.08, 2.4, 0, -0.22, 0)],
    chrome: [new THREE.TorusGeometry(0.56, 0.06, 6, 20).translate(0, 0.12, 3.12), ...both(new THREE.TorusGeometry(0.17, 0.035, 5, 14).translate(1.3, 0, 2.74)), tube(0.01, 0.07, 0.8, 0, 0.12, -4.35, 6)],
    glass: [ball(0.3, 0.27, 1.15, 0, 0.4, -0.9)],
    glow: [...both(box(0.05, 0.05, 3.0, 1.3, 0.17, 1.0)), box(0.05, 0.05, 1.2, 0, 0.56, 0.9)],
    tail: [box(3.7, 0.05, 0.05, 0, 1.12, 3.04), ...both(box(0.05, 0.4, 0.05, 1.95, 1.12, 3.14))],
    engines: [[0, 0.12, 3.14, 0.47], [-1.3, 0, 2.76, 0.15], [1.3, 0, 2.76, 0.15]], pads: [[-1.3, -0.28, -0.4], [1.3, -0.28, -0.4], [0, -0.28, 1.8]],
    decal: [0.0, 2.65, 1.3], flaps: [[0, 1.12, 3.0, 3.6]], brakes: [[0.62, 0.42, 0.9], [-0.62, 0.42, 0.9]], nav: [2.0, 1.4, 2.65],
  }),
  () => ({ // Rook: an armoured wedge, four engines, built to shove
    paint: [plate([[0, -3.1], [1.15, -2.35], [1.95, -0.3], [2.15, 2.3], [-2.15, 2.3], [-1.95, -0.3], [-1.15, -2.35]], 0.56, 0, 0.14), plate([[0, -1.9], [0.8, -1.2], [1.25, 0.6], [1.2, 2.1], [-1.2, 2.1], [-1.25, 0.6], [-0.8, -1.2]], 0.5, 0.46, 0.14), ...both(box(0.55, 0.62, 3.5, 2.25, -0.06, 0.8)), ...both(fin([[0.4, 1.2], [1.35, 2.0], [1.35, 2.7], [0.4, 2.5]], 0.14, 1.35, 0.12))],
    dark: [box(3.9, 0.72, 0.6, 0, 0.12, 2.4), box(0.8, 0.36, 1.4, 0, 0.82, 0.9), ...both(box(0.2, 0.3, 2.2, 2.56, 0, 0.9)), ...both(box(0.7, 0.2, 0.3, 1.0, 0.1, -2.35)), box(2.2, 0.14, 3.4, 0, -0.36, 0)],
    chrome: [...both(new THREE.TorusGeometry(0.4, 0.06, 6, 18).translate(0.52, 0.26, 2.74)), ...both(new THREE.TorusGeometry(0.34, 0.06, 6, 18).translate(1.46, 0.04, 2.74)), box(0.6, 0.06, 0.1, 0, 1.02, 0.18)],
    glass: [ball(0.5, 0.28, 0.9, 0, 0.72, -0.55)],
    glow: [...both(box(0.06, 0.06, 2.8, 2.25, 0.28, 0.7)), ...both(box(0.5, 0.05, 0.06, 0.62, 0.22, -2.62).rotateY(0.0))],
    tail: [box(3.0, 0.07, 0.05, 0, 0.66, 2.36), ...both(box(0.07, 0.5, 0.05, 2.25, 0, 2.58))],
    engines: [[-0.52, 0.26, 2.76, 0.33], [0.52, 0.26, 2.76, 0.33], [-1.46, 0.04, 2.76, 0.28], [1.46, 0.04, 2.76, 0.28]], pads: [[-1.6, -0.34, -1.0], [1.6, -0.34, -1.0], [-1.9, -0.42, 1.8], [1.9, -0.42, 1.8]],
    decal: [1.55, 0.6, 0.95], flaps: [[1.6, 0.4, 2.2, 0.9], [-1.6, 0.4, 2.2, 0.9]], brakes: [[0.7, 0.72, 1.1], [-0.7, 0.72, 1.1]], nav: [2.56, 0.34, 2.2],
  }),
  () => ({ // Seraph: a slim body carried on four blades
    paint: [tube(0.08, 0.5, 3.6, 0, 0.1, -1.7, 10, 0.78), tube(0.5, 0.44, 2.6, 0, 0.1, 1.4, 10, 0.78), ...both(plate([[0.3, -0.6], [3.3, 1.45], [3.35, 2.05], [0.3, 2.0]], 0.1, 0).rotateZ(0.34)), ...both(plate([[0.3, 0.1], [2.8, 1.75], [2.85, 2.3], [0.3, 2.3]], 0.1, 0).rotateZ(-0.3))],
    dark: [...both(tube(0.3, 0.36, 2.0, 0.62, 0.1, 1.9, 12)), box(0.7, 0.44, 0.2, 0, 0.1, 2.68), ...both(tube(0.09, 0.09, 1.5, 3.14, 1.12, 1.6, 8)), ...both(tube(0.08, 0.08, 1.3, 2.7, -0.83, 1.9, 8)), box(0.44, 0.1, 2.2, 0, -0.3, 0)],
    chrome: [...both(new THREE.TorusGeometry(0.35, 0.05, 6, 18).translate(0.62, 0.1, 2.92)), ...both(tube(0.01, 0.07, 0.9, 3.14, 1.12, 0.42, 6)), tube(0.01, 0.09, 0.9, 0, 0.1, -3.9, 8)],
    glass: [ball(0.36, 0.3, 1.0, 0, 0.42, -1.0)],
    glow: [...both(box(2.5, 0.03, 0.06, 1.85, 0.07, 1.25).rotateY(-0.0).rotateZ(0.34)), box(0.06, 0.04, 1.8, 0, 0.52, 0.9)],
    tail: [...both(box(2.7, 0.045, 0.05, 1.85, 0, 2.1).rotateZ(0.34)), ...both(box(2.2, 0.045, 0.05, 1.6, 0, 2.36).rotateZ(-0.3))],
    engines: [[-0.62, 0.1, 2.94, 0.3], [0.62, 0.1, 2.94, 0.3]], pads: [[-1.5, -0.55, 1.2], [1.5, -0.55, 1.2], [0, -0.32, -1.4]],
    decal: [1.95, 1.35, 1.2], flaps: [[1.7, 0.6, 2.0, 1.6], [-1.7, 0.6, 2.0, 1.6]], brakes: [[0.6, 0.42, 0.7], [-0.6, 0.42, 0.7]], nav: [3.14, 1.24, 2.1],
  }),
  ...HULLS2,
];
// Machinery: small boxes, pipes and hatches seated on the dark parts of a hull, always the same ones for a given ship.
// They are merged into the dark mesh (a few into the lights), so they add shape without adding a draw call.
function greebles(geo, n, seed) {
  const p = geo.attributes.position.array, tri = p.length / 9, area = new Float32Array(tri), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(), m = new THREE.Matrix4(), bits = [], lit = []; let sum = 0, s = seed * 7919 + 13; const R = () => ((s = (s * 16807) % 2147483647) & 0xffffff) / 0xffffff;
  for (let i = 0; i < tri; i++) { a.fromArray(p, i * 9); b.fromArray(p, i * 9 + 3); c.fromArray(p, i * 9 + 6); area[i] = sum += b.sub(a).cross(c.sub(a)).length(); }
  for (let k = 0; k < n * 5 && bits.length < n; k++) {
    const q = R() * sum; let lo = 0, hi = tri - 1; while (lo < hi) { const h = (lo + hi) >> 1; if (area[h] < q) lo = h + 1; else hi = h; }
    a.fromArray(p, lo * 9); b.fromArray(p, lo * 9 + 3); c.fromArray(p, lo * 9 + 6); let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const at = a.clone().addScaledVector(X.copy(b).sub(a), u).addScaledVector(Z.copy(c).sub(a), v); N.crossVectors(X, Z).normalize();
    if (Math.abs(N.z) > 0.75 || N.y < -0.3 || at.x < 0.05) continue; // nothing on the noses, the nozzles or the belly; the left side mirrors the right
    Z.set(0, 0, 1).addScaledVector(N, -N.z).normalize(); X.crossVectors(N, Z); m.makeBasis(X, N, Z).setPosition(at);
    const t = R(), g = t < 0.4 ? new THREE.BoxGeometry(0.07 + R() * 0.12, 0.05, 0.12 + R() * 0.3) : t < 0.7 ? new THREE.CylinderGeometry(0.022, 0.022, 0.3 + R() * 0.5, 6).rotateX(PI / 2).translate(0, 0.035, 0) : t < 0.88 ? new THREE.CylinderGeometry(0.07, 0.08, 0.05, 8) : new THREE.BoxGeometry(0.035, 0.03, 0.035).translate(0, 0.02, 0);
    (t < 0.88 ? bits : lit).push(...both(g.applyMatrix4(m)));
  }
  return [bits, lit];
}
// Nozzle petals: a ring of tapered plates round every engine that spread as the thrust comes up (see petalMat).
function petals(engines) {
  const out = []; for (const [x, y, z, r] of engines) { const n = r > 0.25 ? 12 : 7, L = r * 0.95, w = ((2 * PI * r * 1.1) / n) * 0.86;
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI, g = new THREE.BoxGeometry(w, 0.035, L, 1, 1, 2).translate(0, r * 1.12, L / 2 - 0.02), p = g.attributes.position, h = new Float32Array(p.count * 4); for (let k = 0; k < p.count; k++) { const u = (p.getZ(k) + 0.02) / L; p.setX(k, p.getX(k) * (1 - 0.3 * u)); h.set([-Math.sin(a), Math.cos(a), z, r], k * 4); } g.rotateZ(a).translate(x, y, z); const q = g.toNonIndexed(); q.computeVertexNormals(); q.setAttribute('aP', new THREE.BufferAttribute(g.toNonIndexed().attributes.position.array.constructor.from(Array.from({ length: q.attributes.position.count * 4 }, (_, k) => [-Math.sin(a), Math.cos(a), z, r][k % 4])), 4)); out.push(q); } }
  return mergeGeometries(out);
}
const geoCache = [];
function hull(kind) { if (!geoCache[kind]) { const h = HULLS[kind](); { const [bits, lit] = greebles(join([...h.dark.map((g) => g.clone())]), 26, kind + 1); h.dark.push(...bits); h.glow.push(...lit); } h.petal = petals(h.engines); for (const k of ['paint', 'dark', 'chrome', 'glass', 'glow', 'tail']) h[k] = join(h[k]);
    // Everything of one kind is one mesh: a grid of a dozen ships is drawn up to three times a frame, and draw calls are what a phone runs out of first.
    h.pad = join(h.pads.map(([x, y, z]) => padGeo.clone().rotateZ(kind === 3 && x ? Math.sign(x) * 0.9 : 0).translate(x, y - 0.02, z)));
    h.disc = join(h.engines.map(([x, y, z, r]) => new THREE.CircleGeometry(r * 0.92, 18).translate(x, y, z - 0.04)));
    { // three meshes make a whole ship: the painted hull (with its air brakes), the hardware (dark parts, chrome, nozzle petals, flaps) and everything that shines
      const mark = (g, name, n, f) => { const c = g.attributes.position.count, a = new Float32Array(c * n); for (let i = 0; i < c; i++) a.set(f, i * n); g.setAttribute(name, new THREE.BufferAttribute(a, n)); return g; }, flatG = (g) => (g.index ? g.toNonIndexed() : g);
      const br = h.brakes.map(([x, y, z]) => mark(flatG(new THREE.BoxGeometry(0.7, 0.05, 0.9).translate(x, y, z + 0.45)), 'aH', 4, [y, z, 1, 0])); h.paintAll = mergeGeometries([mark(h.paint.clone(), 'aH', 4, [0, 0, 0, 0]), ...br]);
      const hw = (g, kind, p) => mark(mark(g, 'aM', 1, [kind]), 'aP', 4, p || [0, 0, 0, 1]), fl = h.flaps.map(([x, y, z, wd]) => hw(flatG(new THREE.BoxGeometry(wd, 0.07, 0.55).translate(x, y, z + 0.27)), 3, [Math.sign(x) || 0, y, z, 1])); const pt = h.petal.clone(); mark(pt, 'aM', 1, [2]);
      h.hard = mergeGeometries([hw(h.dark.clone(), 0), hw(h.chrome.clone(), 1), pt, ...fl]);
      h.nav0 = [-1, 1].map((sd) => new THREE.SphereGeometry(0.07, 8, 6).translate(sd * h.nav[0], h.nav[1], h.nav[2]).toNonIndexed());
      h.shine = mergeGeometries([mark(h.glow.clone(), 'aM', 1, [0]), mark(h.tail.clone(), 'aM', 1, [1]), mark(h.pad.clone(), 'aM', 1, [2]), ...h.nav0.map((g) => mark(g, 'aM', 1, [3])), mark(h.disc.clone(), 'aM', 1, [4])]); }
    h.navG = join([-1, 1].map((sd) => new THREE.SphereGeometry(0.07, 8, 6).translate(sd * h.nav[0], h.nav[1], h.nav[2])));
    { const parts = []; for (const [x, y, z, r] of h.engines) for (const [k, ln] of [[1.12, 1.15], [0.78, 0.8], [0.42, 0.5]]) { const f = flameGeo.clone().toNonIndexed(), n = f.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([x, y, z, (r / 0.4) * ln], i * 4); f.scale(r * k, r * k, 1); f.computeVertexNormals(); { const K = new Float32Array(n).fill(k); f.setAttribute('aK', new THREE.BufferAttribute(K, 1)); } { const p = f.attributes.position, nn = f.attributes.normal; for (let i = 0; i < n; i++) { const l = Math.hypot(p.getX(i), p.getY(i)) || 1; nn.setXYZ(i, p.getX(i) / l, p.getY(i) / l, 0); } } f.setAttribute('aF', new THREE.BufferAttribute(a, 4)); parts.push(f); } h.flame = mergeGeometries(parts); h.flame.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 4), 12); }
     geoCache[kind] = h; } return geoCache[kind]; }

const flameGeo = new THREE.ConeGeometry(1, 1, 18, 7, true).rotateX(PI / 2).translate(0, 0, 0.5); // base at z = 0, tip at z = 1
const shieldGeo = new THREE.SphereGeometry(4.6, 36, 24);
const padGeo = new THREE.CircleGeometry(0.42, 16).rotateX(PI / 2);

// The light a ship picks up as it passes things: the rail on each side, a frame or arch overhead (a bar of light that
// runs from nose to tail), its own engines on its tail, and the engines of the ship in front. Worked out from where
// those things are (main.js), in the ship's own axes, so it costs a few multiplications instead of real lamps.
let darkT = null; export const dark = () => { if (!darkT) { darkT = new THREE.DataTexture(new Uint8Array(4), 1, 1); darkT.needsUpdate = true; } return darkT; };
const PROBE = `uniform vec3 uPL,uPR,uPT,uPB,uPN;uniform float uPZ;
vec3 shipLight(vec3 n,vec3 p){float t=(p.z-uPZ)/2.1;return uPL*pow(max(.25-n.x*.75,0.),1.5)*(.6+.4*smoothstep(1.,-3.,p.x))+uPR*pow(max(.25+n.x*.75,0.),1.5)*(.6+.4*smoothstep(-1.,3.,p.x))+uPT*(.12+max(n.y,0.))*exp(-t*t)+uPB*smoothstep(.4,3.4,p.z)*(.35+.65*max(n.z,0.)+.25*abs(n.x))+uPN*smoothstep(.5,-3.5,p.z)*(.3+.7*max(-n.z,0.));}
`;
// The paint. On top of the usual clearcoat it adds, from the reflected view ray in the ship's own axes: the lit rail on
// each side (a thin bright line along the flank), the frames and lamps overhead (bars that sweep from nose to tail at
// the ship's real speed) and the glow of the deck below. Also the livery stripe and panel joints.
export const shipSky = { tSky: { value: dark() }, tSkyP: { value: dark() }, uHue: { value: new THREE.Color(1, 1, 1) } }; // the world they are in (main.js)
const skied = (sh) => { Object.assign(sh.uniforms, shipSky); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SKY).replace('#include <lights_fragment_maps>', SKYLIT); };
function paintMat(color, u) {
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.42, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u); skied(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp, vSn;attribute vec4 aH;uniform vec2 uBrake;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSp = position; vSn = normal; if (aH.z > .5) { float ub = position.x > 0. ? uBrake.y : uBrake.x, c = cos(ub), s = sin(ub); vec2 q = position.yz - aH.xy; transformed.yz = aH.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSp, vSn;uniform mat3 uInv;uniform float uRun;uniform vec3 uRail,uTrim;uniform sampler2D uDec;uniform vec3 uDecAt;uniform float uBack,uDmg,uFin;uniform sampler2D tStrip;uniform vec4 uStA;float pjn, pwear, pburn;
${NOISE}${PROBE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // the finish (career.js): 1 matt, 2 chrome, 3 aurora (its colour turns with the angle you see it from), 4 gold
        if (uFin > 4.5) diffuseColor.rgb = mix(vec3(.012, .01, .02), diffuseColor.rgb, .06); else if (uFin > 3.5) diffuseColor.rgb = mix(vec3(1., .6, .13), diffuseColor.rgb, .06); else if (uFin > 2.5) { float ang = dot(normalize(vNormal), normalize(vViewPosition)); diffuseColor.rgb = mix(diffuseColor.rgb, .5 + .5 * cos(6.283 * (vec3(0., .33, .67) + ang * 1.1 + vSp.z * .09)), .8); } else if (uFin > 1.5) diffuseColor.rgb = mix(vec3(.93), diffuseColor.rgb, .42); else if (uFin > .5) diffuseColor.rgb *= .8;
        { vec3 bare = diffuseColor.rgb; float fz = fwidth(vSp.z) + .002, fx = fwidth(vSp.x) + .002, ax = abs(vSp.x);
          float st = smoothstep(.15 + fx, .15 - fx, ax) * step(-3., vSp.z) + smoothstep(.1 + fz, .1 - fz, abs(vSp.z - ax * .55 - .15)) * step(.7, ax);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, clamp(st, 0., 1.) * .92);
          float jn = smoothstep(.5 - .02 - fz, .5 - .006, abs(fract(vSp.z * .8 + .13) - .5)) + smoothstep(.022 + fx, .008, abs(ax - 1.72)) + smoothstep(.022 + fx, .008, abs(ax - .52));
          // plates: every panel is a slightly different batch of paint, with a row of fasteners along its joints
          vec2 pc = vec2(floor(vSp.z * .8 + .13 + .5), floor(ax * .82)); float tone = hs(vec3(pc, 3.)); diffuseColor.rgb *= .9 + .2 * tone;
          float near = smoothstep(.05, .012, max(fx, fz)); vec2 bq = vec2(fract(vSp.z * .8 + .13) - .5, fract(ax * 7.) - .5); float bolt = smoothstep(.16, .08, length(vec2((.5 - abs(bq.x)) * 8. - .55, bq.y * 1.2)));
          diffuseColor.rgb *= 1. - .3 * bolt * smoothstep(.02, .006, max(fx, fz));
          // race number and small print on the wings
          float sd = sign(vSp.x); vec2 dq = vec2((vSp.x - sd * uDecAt.x) / uDecAt.z, (uDecAt.y - vSp.z) / (uDecAt.z * .5)) + .5; vec4 dc = texture2D(uDec, clamp(dq, 0., 1.)); float din = step(0., dq.x) * step(dq.x, 1.) * step(0., dq.y) * step(dq.y, 1.) * step(.55, vSn.y);
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, bare, din), uTrim, dc.a * din); // the stripe stops where the number is
          // wear: paint rubbed off along the sharp bends of the hull, and soot swept back from the engines
          float bend = length(fwidth(vSn)) / max(length(fwidth(vSp)), 1e-4), grit = ns(vSp * 9.) * .6 + ns(vSp * 31.) * .4; pwear = smoothstep(2.2, 5., bend * (.35 + grit)) * near;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .51, .53), pwear * .7);
          float soot = smoothstep(uBack - 1.7, uBack + .1, vSp.z + (ns(vec3(vSp.x * 9., vSp.y * 9., vSp.z * 1.2)) - .5) * .9); diffuseColor.rgb *= 1. - .62 * soot;
          // damage: scorched patches and long scrapes down to bare metal, more of them with every knock
          pburn = 0.; if (uDmg > .01) { float dn = ns(vSp * 1.15 + 3.) * .65 + ns(vSp * 4.7) * .35, sc = ns(vec3(vSp.xy * 11., vSp.z * .8)) * smoothstep(.35, .7, ns(vSp * .9 + 9.)); pburn = smoothstep(1. - uDmg * .62, 1.08 - uDmg * .55, dn + .12); float cut = smoothstep(.86 - uDmg * .42, .9 - uDmg * .4, sc);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .43, .45), cut * .85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .016, .017), pburn * .9); pwear = max(pwear, cut * .8); }
          pjn = clamp(jn, 0., 1.); diffuseColor.rgb *= 1. - .5 * pjn * near;
          float lip = smoothstep(.02 + fz, .008, abs(abs(fract(vSp.z * .8 + .13) - .5) - .462)); diffuseColor.rgb += (.05 + diffuseColor.rgb * .35) * lip * near * step(0., fract(vSp.z * .8 + .13) - .5); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + .28 * (ns(vSp * 3.) - .4) + pwear * .25 + pburn * .5, .12, .95); roughnessFactor = uFin > 1.5 ? roughnessFactor * .42 : uFin > .5 ? .74 : roughnessFactor;`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = uFin > 1.5 ? .96 : uFin > .5 ? .12 : metalnessFactor;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (uFin > .5 && uFin < 1.5) material.clearcoat = .05;')
      .replace('#include <opaque_fragment>', `
        { vec3 vd = normalize(vViewPosition), rl = uInv * inverseTransformDirection(reflect(-vd, normalize(normal)), viewMatrix); float F = .16 + .84 * pow(1. - clamp(dot(vd, normalize(normal)), 0., 1.), 3.);
          float sx = max(abs(rl.x), .04), side = exp(-pow(abs((rl.y / sx - .1) / .055), 2.)) * smoothstep(.2, .6, abs(rl.x)) * 2.2 + smoothstep(.12, 0., abs(rl.y)) * abs(rl.x) * .25;
          float up = max(rl.y, .02), z = rl.z / up * 11. + uRun, bar = pow(.5 + .5 * cos(z * .2992), 26.) * smoothstep(.12, .5, rl.y) * smoothstep(1.7, .7, abs(rl.x) / up);
          outgoingLight += uRail * (side * F * .9 + smoothstep(0., -.7, rl.y) * .05) + mix(uRail, vec3(1.), .6) * bar * (F * .9 + .12);
          { float hx = clamp(rl.x / up, -4., 4.), hz = clamp(rl.z / up, -14., 14.); vec3 sg = texture2D(tStrip, vec2((uStA.x - hz * 7.) * uStA.y, (uStA.z + hx * 7.) * uStA.w + .5)).rgb; outgoingLight += sg * sg * smoothstep(.03, .3, rl.y) * (F * 3.2 + .35); } // signs, lamps and hoops along the road (lights.js), seen in the hull as they go by
          outgoingLight += (diffuseColor.rgb * .75 + F * .1) * shipLight(normalize(vSn), vSp);
          if (uFin > 4.5) { float hv = smoothstep(.07, .0, abs(ns(vSp * 1.9) - .5)); outgoingLight += mix(vec3(.5, .22, 1.5), vec3(1., .95, 1.6), F) * (F * .35 + hv * .5); } }
        #include <opaque_fragment>`);
  };
  m.userData.turn = 0; m.customProgramCacheKey = () => 'shipPaint8'; return m;
}
// the number and lettering, as a stencil: the paint shader lays it on in the trim colour
function decal(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'italic 800 104px "Barlow Condensed", "Arial Narrow", sans-serif'; x.fillText(text, 128, 58);
  x.font = '700 17px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.fillText('SLINGSHOT  RACING', 128, 117); x.fillRect(6, 12, 30, 7); x.fillRect(220, 12, 30, 7); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
// the hardware: dark machinery, chrome, the nozzle petals (heat-stained metal that opens with thrust and glows on the
// inside) and the flaps, told apart by aM
const hardMat = (u) => { const m = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); skied(sh);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP;attribute float aM;uniform float uOpen,uFlap;varying float vU,vM;varying vec3 vSp,vSn;').replace('#include <begin_vertex>', `#include <begin_vertex>
    vSp = position; vSn = normal; vM = aM; vU = 0.; if (aM > 1.5 && aM < 2.5) { vU = clamp((position.z - aP.z) / (aP.w * .95), 0., 1.); transformed.xy += aP.xy * (uOpen * .5 - .16) * vU * aP.w; }
    else if (aM > 2.5) { float a = aP.x == 0. ? -abs(uFlap) * .25 : -uFlap * .5 * aP.x, c = cos(a), s = sin(a); vec2 q = position.yz - aP.yz; transformed.yz = aP.yz + vec2(c * q.x - s * q.y, s * q.x + c * q.y); }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uC;uniform float uP;varying float vU,vM;varying vec3 vSp,vSn;' + PROBE)
    .replace('#include <color_fragment>', `#include <color_fragment>\nfloat isC = step(.5, vM) * step(vM, 1.5), isP = step(1.5, vM) * step(vM, 2.5); diffuseColor.rgb = mix(mix(vec3(.0080, .0091, .0123), vec3(.79, .84, .89), isC), vec3(.267, .275, .309) * mix(vec3(1.), mix(vec3(.95, .6, .3), vec3(.4, .5, 1.), smoothstep(.45, .95, vU)), smoothstep(.1, .6, vU)), isP);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = isC > .5 ? .1 : isP > .5 ? .32 : .42;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = isC > .5 ? 1. : isP > .5 ? .95 : .75;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += isP * uC * uP * smoothstep(0., 1., vU) * (gl_FrontFacing ? .1 : .7);')
    .replace('#include <opaque_fragment>', 'outgoingLight += (diffuseColor.rgb * .6 + .05 + .1 * isC) * shipLight(normalize(vSn), vSp);\n#include <opaque_fragment>'); }; m.userData.turn = 0; m.customProgramCacheKey = () => 'shipHard2'; return m; };
// everything that shines: running lights, tail lights, hover pads, the wing-tip strobe and the engine mouths (a bladed
// disc turning in front of the fire)
const shineMat = (u) => new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: 'attribute float aM;uniform float uNav;varying vec2 vUv;varying float vM;void main(){vUv=uv;vM=aM;vec3 p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);if(aM>2.5&&aM<3.5&&uNav<.5)gl_Position=vec4(0.,0.,-9.,1.);}',
  fragmentShader: `uniform vec3 uC,uGlow,uTail,uPad;uniform float uP,uSpin;varying vec2 vUv;varying float vM;void main(){vec3 c;if(vM<.5)c=uGlow;else if(vM<1.5)c=uTail;else if(vM<2.5){float r=length(vUv*2.-1.);c=uPad*(.12+.5*smoothstep(.75,.2,r)+2.2*smoothstep(.16,.03,abs(r-.8)));}else if(vM<3.5)c=vec3(3.);else{vec2 q=vUv*2.-1.;float r=length(q),a=atan(q.y,q.x);float bl=.5+.5*sin(a*11.+uSpin+r*2.6),st=.5+.5*sin(a*5.-uSpin*.6);float hub=smoothstep(.24,.2,r),rim=smoothstep(.86,.96,r);
    vec3 fire=mix(vec3(1.),uC,smoothstep(.0,.9,r))*(.7+uP*1.5);c=fire*mix(.22,1.,smoothstep(.25,.75,bl))*(.75+.25*st);c=mix(c,vec3(.05)+uC*.12*uP,hub);c+=uC*rim*(.6+uP);}gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });

export function createShip(kind, color, finish = 0) {
  const H = hull(kind), o = new THREE.Group(), body = new THREE.Group(); o.add(body);
  const livery = new THREE.Color(color), lum = livery.r * 0.3 + livery.g * 0.6 + livery.b * 0.1, pu = { uFin: { value: finish }, uInv: { value: new THREE.Matrix3() }, uRun: { value: 0 }, uRail: { value: new THREE.Color('#8fd8ff') }, uTrim: { value: new THREE.Color(lum > 0.5 ? '#15181f' : '#f2f4f6') }, uDec: { value: decal(String((parseInt(color.slice(1), 16) * 7 + kind * 31) % 90 + 10)) }, uDecAt: { value: new THREE.Vector3(...(H.decal || [1.85, 1.35, 1.5])) }, uBack: { value: H.engines[0][2] }, uBrake: { value: new THREE.Vector2() }, uDmg: { value: 0 } };
  const lp = { uPL: { value: new THREE.Color(0) }, uPR: { value: new THREE.Color(0) }, uPT: { value: new THREE.Color(0) }, uPB: { value: new THREE.Color(0) }, uPN: { value: new THREE.Color(0) }, uPZ: { value: 99 }, tStrip: { value: dark() }, uStA: { value: new THREE.Vector4(0, 0, 0, 0) } }; Object.assign(pu, lp);
  const paint = paintMat(color, pu);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#070c16', metalness: 0.3, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2 });
  glass.onBeforeCompile = (sh) => { skied(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp,vSn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSp = position; vSn = normal;'); Object.assign(sh.uniforms, lp); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += .16 * shipLight(normalize(vSn), vSp);\n#include <opaque_fragment>').replace('#include <common>', '#include <common>\nvarying vec3 vSp,vSn;' + PROBE).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{ float w = fwidth(vSp.y) + .004, fr = smoothstep(.03 + w, .015, abs(fract(vSp.z * 1.15 + .2) - .5)) * smoothstep(.02, .0, fwidth(vSp.z) - .01); // the canopy's frame, and the instruments' light under it\n totalEmissiveRadiance += vec3(.25, .85, 1.) * smoothstep(.3, .0, abs(vSp.x)) * exp(-pow(abs((vSp.z + 1.35) * 4.), 2.)) * .55 + vec3(1., .55, .2) * exp(-pow(abs((vSp.z + .55) * 7.), 2.)) * step(.5, fract(vSp.x * 14.)) * .35; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12), fr); }`); }; glass.userData.turn = 0; glass.customProgramCacheKey = () => 'shipGlass2';
  // engine flames: an outer plume and a hot core, with shock diamonds
  const fu = { uT: { value: 0 }, uP: { value: 0.5 }, uLen: { value: 1 }, uB: { value: 0 }, uOpen: { value: 0 }, uSpin: { value: 0 }, uC: { value: new THREE.Color('#58c8ff') } };
  // Three shells of gas inside one another. Each fades where you look along its skin, so the plume has no outline; the
  // colour runs from white at the mouth to a deep tail, with standing shock diamonds in the core.
  const flameM = new THREE.ShaderMaterial({ uniforms: fu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aF;attribute float aK;uniform float uLen,uT,uB;varying float vV,vK;varying vec3 vP,vN,vE;${NOISE}
      void main(){vV=position.z;vK=aK;vP=position;float wob=(ns(vec3(normal.xy*1.6,vV*3.-uT*15.))-.5);vec3 p=vec3(position.xy*(1.+.35*uB*sin(vV*3.1416)),position.z*uLen*aF.w);p.xy+=normal.xy*wob*.34*vV*aF.w*(.5+uB);p+=aF.xyz;vec4 q=modelViewMatrix*vec4(p,1.);vN=normalize(normalMatrix*normal);vE=normalize(-q.xyz);gl_Position=projectionMatrix*q;}`,
    fragmentShader: `uniform float uT,uP,uB;uniform vec3 uC;varying float vV,vK;varying vec3 vP,vN,vE;${NOISE}
      void main(){float v=clamp(vV,0.,1.),core=smoothstep(.8,.42,vK);float soft=pow(abs(dot(normalize(vN),normalize(vE))),1.15);float n=fbm(vec3(vP.xy*5.,v*4.-uT*13.));
        float dia=mix(1.,.55+.75*pow(.5+.5*cos(v*(30.-uB*8.)-1.2),3.),core*smoothstep(0.,.12,v));float a=pow(1.-v,mix(1.35,2.,core))*soft*mix(.35+1.1*n,1.1,core)*dia;
        vec3 tail=mix(vec3(.28,.16,1.),vec3(1.,.2,.07),uB);vec3 c=mix(uC,tail,smoothstep(.15,.85,v));c=mix(c,vec3(1.,.98,.95),core*pow(1.-v,2.5));gl_FragColor=vec4(c*a*(.5+uP*.7)*mix(1.,1.8,core),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`.replace('void main()', 'float fbm(vec3 p){return ns(p)*.6+ns(p*2.3+4.)*.4;}\n      void main()') });
  const cG = hdr(color, 2.2), cT = hdr('#ff2b3c', 3); Object.assign(fu, { uFlap: { value: 0 }, uGlow: { value: cG }, uTail: { value: cT }, uPad: { value: hdr('#7fe9ff', 0.6) }, uNav: { value: 0 } });
  const hardM = hardMat({ ...fu, ...lp }), shineM = shineMat(fu), parts = [[H.paintAll, paint], [H.hard, hardM], [H.shine, shineM], [H.glass, glass], [H.flame, flameM]].map(([g, m]) => { const q = new THREE.Mesh(g, m); body.add(q); return q; }), glassO = parts[3];
  glassO.layers.set(1); // layer 1: seen in the picture, left out of the reflections
  const ultra = createForm(kind, color, body, H.paintAll), burnC = new THREE.Color(); // its ultimate form, folded away (formhull.js)
  // shield bubble
  const su = { uT: { value: 0 }, uO: { value: 0 } };
  const shield = new THREE.Mesh(shieldGeo, new THREE.ShaderMaterial({ uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN,vV,vO;void main(){vO=position;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform float uT,uO;varying vec3 vN,vV,vO;${NOISE}void main(){float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),2.2);vec3 q=vO*.9;float hex=smoothstep(.42,.5,abs(fract(q.x+q.y*.5)-.5))+smoothstep(.42,.5,abs(fract(q.y*1.1+q.z)-.5));float w=.5+.5*sin(vO.y*2.5-uT*5.);vec3 c=vec3(.25,.85,1.)*(f*2.2+hex*.22*(.4+.6*w))+vec3(1.)*pow(f,4.);gl_FragColor=vec4(c*uO,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  shield.visible = false; shield.renderOrder = 7; o.add(shield);
  const E = new THREE.Euler(); let brake = 0, flap = 0, heat = 0, t0 = Math.random() * 10; const own = new THREE.Color();
  return { dark: parts[1], flame: parts[4],
    o, kind, light: lp, ultra, cast(v) { parts[0].castShadow = parts[1].castShadow = v; this.shade = v; }, set damage(v) { pu.uDmg.value = v; }, set detail(v) { glassO.visible = v; },
    // s: { yaw, pitch, roll, steer, thrust 0..2, boost, brake, shield 0..1, stretch 0..1, ultra, visible }
    update(dt, s) {
      t0 += dt; o.visible = s.visible !== false; if (!o.visible) return;
      E.set(s.pitch || 0, s.yaw || 0, s.roll || 0, 'YXZ'); body.quaternion.setFromEuler(E);
      body.position.y = Math.sin(t0 * 5.2 + kind) * (0.018 + (s.thrust || 0) * 0.012);
      const st = 1 + (s.stretch || 0) * 7; body.scale.set(1 - (s.stretch || 0) * 0.35, 1 - (s.stretch || 0) * 0.35, st); // stretched thin at light speed
      ultra.update(dt, s.ultra, this.shade); const uk = ultra.k; if (uk) body.scale.multiplyScalar(1 + 0.05 * uk); burnC.copy(BOOST).lerp(ultra.c, uk);
      const thrust = (s.thrust || 0) + uk * 0.5, boost = s.boost ? 1 : 0; o.updateMatrixWorld(); pu.uInv.value.setFromMatrix4(o.matrixWorld).transpose(); pu.uRun.value = (s.run || 0) % 2100; if (s.rail) pu.uRail.value.set(s.rail);
      fu.uT.value = t0; fu.uP.value = thrust + boost * 0.55; heat += (boost - heat) * Math.min(1, dt * 9); fu.uB.value = heat; fu.uOpen.value += (Math.min(1, thrust * 0.55 + boost * 0.5) - fu.uOpen.value) * Math.min(1, dt * 7); fu.uSpin.value = (fu.uSpin.value + dt * (6 + thrust * 24)) % 62.8318; fu.uC.value.copy(COOL).lerp(BOOST, heat).lerp(ultra.c, uk);
      cT.setRGB(1, 0.05, 0.08).multiplyScalar(s.brake ? 6 : 2.2 + boost * 1.6); if (boost) cT.lerp(BOOST, 0.6).multiplyScalar(1.6);
      cG.copy(boost || uk > 0.5 ? burnC : livery).multiplyScalar(2.2 + thrust * 0.18 + boost * 0.55 + 0.04 * Math.sin(t0 * 4));
      fu.uLen.value = (0.5 + thrust * 2.5 + boost * 1.6) * (0.96 + 0.04 * Math.sin(t0 * (8 + thrust * 3)));
      flap += ((s.steer || 0) - flap) * Math.min(1, dt * 10); fu.uFlap.value = flap;
      brake += ((s.brake ? 1 : 0) - brake) * Math.min(1, dt * 9); { const ab = s.ab || 0; pu.uBrake.value.set(-brake * 0.95 * (1 - Math.max(0, ab)), -brake * 0.95 * (1 + Math.min(0, ab))); }
      fu.uNav.value = t0 % 1.4 < 0.12 ? 1 : 0; lp.uPB.value.copy(own.copy(fu.uC.value).lerp(BOOST, heat * 0.5)).multiplyScalar(0.12 + thrust * 0.16 + heat * 1.1);
      shield.visible = (s.shield || 0) > 0.01; if (shield.visible) { su.uT.value = t0; su.uO.value = s.shield; }
    },
    dispose() { pu.uDec.value.dispose(); for (const m of [paint, hardM, glass, shineM, flameM, shield.material]) m.dispose(); ultra.dispose(); o.removeFromParent(); },
  };
}

// your own best lap, flown again: the bare hull as a film of light, one draw
export function ghostHull(kind) {
  const m = new THREE.Mesh(hull(kind).paintAll, new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vN,vE,vO;varying float vF;void main(){vO=position;vec4 q=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vE=normalize(-q.xyz);vF=smoothstep(11.,24.,-q.z);gl_Position=projectionMatrix*q;}', // (it fades out as you fly into it)
    fragmentShader: 'uniform float uT;varying vec3 vN,vE,vO;varying float vF;void main(){if(vF<.01)discard;float f=pow(1.-abs(dot(normalize(vN),normalize(vE))),1.6),s=.75+.25*sin(vO.z*9.-uT*14.);gl_FragColor=vec4(mix(vec3(.05,.42,.72),vec3(.75,1.5,1.9),f)*s,(.3+.65*f)*vF);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  m.userData.keep = true; m.frustumCulled = false; m.renderOrder = 5; return m;
}
// the triangles of a ship, for its shadow on the road (shade.js). f: with its ultimate form open
export const outline = (kind, f) => { const H = hull(kind); return [H.paint, H.dark, ...(f ? [formSolid(kind)] : [])].map((g) => g.attributes.position.array); };
// a hull seen from above as a white shape, for the ship buttons
export function silhouette(kind) {
  const H = hull(kind), c = document.createElement('canvas'); c.width = 92; c.height = 104; const x = c.getContext('2d'), k = 12.4, P = (a, i) => [46 + a[i] * k, 54 + a[i + 2] * k]; x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 0.6;
  for (const n of ['paint', 'dark']) { const a = H[n].attributes.position.array; for (let i = 0; i < a.length; i += 9) { x.beginPath(); x.moveTo(...P(a, i)); x.lineTo(...P(a, i + 3)); x.lineTo(...P(a, i + 6)); x.closePath(); x.fill(); x.stroke(); } } // one triangle at a time: in one path, those facing up and down cancel out
  return c.toDataURL();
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
