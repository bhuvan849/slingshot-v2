// The seven ships that came after the first eight (ships.js has those, and says what each list means): six that are won
// in the story and one for the Grand Final. Each is built round one idea you can tell from far behind.
import * as THREE from 'three';
import { box, tube, ball, plate, fin, both } from './shapes.js';

const PI = Math.PI, ring = (R, r, x, y, z, s = 20) => new THREE.TorusGeometry(R, r, 6, s).translate(x, y, z);
// part of an upright ring, `len` radians long round the angle `a`
const arc = (R, r, len, a, y, z, sz = 1) => new THREE.TorusGeometry(R, r, 8, 30, len).rotateZ(a - len / 2).scale(1, 1, sz).translate(0, y, z);
// a splinter: long, thin, with facets
const shard = (w, h, l, x, y, z, rz = 0, ry = 0) => new THREE.OctahedronGeometry(1).scale(w, h, l).rotateZ(rz).rotateY(ry).translate(x, y, z);
// a sail: a sheet `w` long and `h` tall, narrower at the top, filled by the wind by `b`, with both of its faces
function sail(w, h, b, taper, rake, rz, x, y, z) {
  const face = (s) => { const g = new THREE.PlaneGeometry(1, 1, 10, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, v = p.getY(i) + 0.5, k = 1 - taper * v; p.setXYZ(i, b * (1 - u * u) * Math.sin(v * PI) + s * 0.03, v * h, (u * w * k) / 2 + rake * v); } if (s < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } } g.computeVertexNormals(); return g.toNonIndexed().rotateZ(rz).translate(x, y, z); };
  return [face(-1), face(1)];
}
const sails = (...q) => sail(...q).flatMap(both);
// a crescent seen from above: between two circles, from -a to a round its middle at the back
function crescent(R, r, dz, a, t, y, n = 22) { const p = []; for (let i = 0; i <= n; i++) { const q = -a + (2 * a * i) / n; p.push([Math.sin(q) * R, -Math.cos(q) * R]); } for (let i = n; i >= 0; i--) { const q = (-a + (2 * a * i) / n) * 0.985; p.push([Math.sin(q) * r, -Math.cos(q) * r + dz]); } return plate(p, t, y, 0.03); }

export const HULLS2 = [
  () => ({ // Magpie: patched from three wrecks. A heavy engine on one side of nothing in particular, and an outrigger
    paint: [tube(0.16, 0.62, 3.1, -0.25, 0.12, -1.6, 8, 0.8), tube(0.62, 0.56, 2.6, -0.25, 0.12, 1.2, 8, 0.82), plate([[0.15, -0.5], [2.95, 0.5], [3.0, 1.7], [0.2, 2.1]], 0.16, 0.06), tube(0.08, 0.36, 1.7, 3.0, 0.05, -0.5, 8), tube(0.36, 0.34, 1.7, 3.0, 0.05, 1.2, 8), plate([[-0.7, 0.2], [-2.2, 1.0], [-2.55, 2.5], [-0.7, 2.3]], 0.2, 0), box(0.72, 0.52, 1.5, 0.62, 0.42, 0.9), fin([[0.3, 1.3], [1.9, 2.5], [1.9, 3.1], [0.3, 2.9]], 0.12, -0.85, -0.22), plate([[-0.6, -2.3], [-1.7, -1.7], [-1.7, -1.3], [-0.6, -1.4]], 0.09, 0.1)],
    dark: [tube(0.54, 0.66, 1.3, -0.25, 0.12, 2.55, 14), tube(0.3, 0.34, 0.6, 3.0, 0.05, 2.0, 12), tube(0.2, 0.26, 1.7, -1.6, 0.14, 2.0, 10), box(0.5, 0.36, 0.14, 0.62, 0.42, 0.12), box(0.5, 0.1, 2.4, -0.25, -0.3, 0.1), ...[0.1, 0.9].map((z) => box(2.4, 0.09, 0.12, 1.75, 0.2, z + 0.25)), tube(0.05, 0.05, 1.5, 0.62, 0.74, 0.9, 6)],
    chrome: [ring(0.62, 0.07, -0.25, 0.12, 3.2), ring(0.34, 0.05, 3.0, 0.05, 2.3, 16), ring(0.26, 0.04, -1.6, 0.14, 2.86, 14), tube(0.015, 0.09, 1.1, -0.25, 0.12, -3.6, 6), new THREE.CylinderGeometry(0.02, 0.03, 1.1, 5).translate(0.85, 1.1, 1.5), ball(0.09, 0.09, 0.09, 0.85, 1.65, 1.5)],
    glass: [ball(0.36, 0.3, 0.95, -0.25, 0.44, -1.0)],
    glow: [box(0.05, 0.05, 2.0, 3.0, 0.42, 0.3), box(0.5, 0.035, 0.1, -0.25, 0.74, -1.08), box(2.3, 0.03, 0.07, 1.6, 0.17, 1.7), box(0.04, 0.05, 1.4, -2.38, 0.12, 1.8)],
    tail: [box(2.6, 0.05, 0.05, 1.6, 0.08, 1.96), box(0.05, 1.3, 0.05, -1.08, 1.1, 3.06), box(1.6, 0.05, 0.05, -1.65, 0.1, 2.48)],
    engines: [[-0.25, 0.12, 3.24, 0.54], [3.0, 0.05, 2.32, 0.28], [-1.6, 0.14, 2.88, 0.21]], pads: [[-1.6, -0.14, 1.5], [3.0, -0.34, 0.6], [-0.25, -0.34, -1.4]],
    decal: [1.7, 1.1, 1.25], flaps: [[1.7, 0.05, 1.95, 1.8], [-1.6, 0, 2.4, 1.2]], brakes: [[0.7, 0.68, 0.9], [-0.7, 0.5, 0.9]], nav: [3.0, 0.42, 1.6],
  }),
  () => ({ // Caravel: a slim keel under two sails that fill with sunlight, and a small one at the bow
    paint: [tube(0.07, 0.44, 4.0, 0, 0, -1.9, 10, 0.9), tube(0.44, 0.4, 2.8, 0, 0, 1.5, 10, 0.9), ...sails(3.3, 2.75, 0.5, 0.42, 0.9, -0.62, 0.55, 0.35, 0.55), ...sails(1.5, 1.35, 0.26, 0.45, 0.4, -0.75, 0.32, 0.25, -2.05), ...both(plate([[0.3, 0.9], [2.1, 2.1], [2.1, 2.6], [0.3, 2.5]], 0.1, -0.12))],
    dark: [tube(0.42, 0.5, 1.4, 0, 0, 2.6, 14), ...both(tube(0.05, 0.05, 3.3, 0.55, 0.36, 0.55, 6)), box(0.36, 0.1, 3.0, 0, -0.36, -0.1), ...both(new THREE.CylinderGeometry(0.03, 0.06, 2.9, 6).translate(0, 1.4, 0).rotateZ(-0.62).translate(0.6, 0.35, 0.55)), ...both(new THREE.CylinderGeometry(0.025, 0.04, 1.4, 6).translate(0, 0.7, 0).rotateZ(-0.75).translate(0.34, 0.25, -2.05))],
    chrome: [ring(0.5, 0.06, 0, 0, 3.32), tube(0.01, 0.06, 1.7, 0, 0.02, -4.4, 6), ...both(box(0.05, 0.05, 1.9, 0, 0, 0).translate(2.14, 2.6, 1.45))],
    glass: [ball(0.3, 0.26, 1.0, 0, 0.32, -0.7)],
    glow: [box(0.05, 0.05, 2.2, 0, 0.44, 1.1), ...both(box(0.04, 0.04, 3.2, 0.52, 0.3, 0.55))],
    tail: [...both(box(0.05, 2.75, 0.05, 0, 1.38, 0).rotateX(0.02).rotateZ(-0.62).translate(0.6, 0.35, 2.36)), ...both(box(1.7, 0.05, 0.05, 1.2, -0.12, 2.62))],
    engines: [[0, 0, 3.34, 0.43]], pads: [[-1.5, -0.24, 1.9], [1.5, -0.24, 1.9], [0, -0.4, -1.7]],
    decal: [1.2, 2.05, 0.8], flaps: [[1.3, -0.12, 2.5, 1.4], [-1.3, -0.12, 2.5, 1.4]], brakes: [[0.5, 0.34, 0.9], [-0.5, 0.34, 0.9]], nav: [2.18, 2.62, 1.5],
  }),
  () => ({ // Gemini: two whole hulls held together by a bridge and an arch
    paint: [...both(tube(0.08, 0.46, 3.6, 1.65, 0.05, -1.7, 10, 0.8)), ...both(tube(0.46, 0.5, 2.7, 1.65, 0.05, 1.45, 10, 0.8)), plate([[-1.4, -0.5], [0, -1.15], [1.4, -0.5], [1.4, 1.5], [0, 0.95], [-1.4, 1.5]], 0.2, 0.06), arc(1.65, 0.13, PI, PI / 2, 0.2, 2.1, 2.6), ...both(plate([[1.95, 0.2], [3.4, 1.4], [3.5, 2.2], [1.95, 2.2]], 0.12, 0)), ...both(plate([[1.9, -2.6], [2.7, -2.2], [2.7, -1.9], [1.9, -1.9]], 0.07, 0.05))],
    dark: [...both(tube(0.48, 0.54, 1.3, 1.65, 0.05, 2.7, 14)), box(1.5, 0.22, 0.9, 0, 0.08, 0.35), ...both(box(0.3, 0.1, 2.6, 1.65, -0.36, 0)), box(0.36, 0.3, 0.7, 0, 1.86, 2.1), arc(1.65, 0.07, PI, PI / 2, 0.2, 1.72, 1)],
    chrome: [...both(ring(0.53, 0.06, 1.65, 0.05, 3.36)), ...both(tube(0.01, 0.07, 0.9, 1.65, 0.05, -3.85, 6)), box(1.3, 0.05, 0.08, 0, 0.18, -0.75)],
    glass: [...both(ball(0.29, 0.25, 0.9, 1.65, 0.36, -0.9))],
    glow: [...both(box(0.05, 0.05, 2.2, 1.65, 0.46, 0.95)), box(0.09, 0.05, 1.9, 0, 0.19, 0.2), box(0.24, 0.12, 0.06, 0, 1.86, 1.73)],
    tail: [arc(1.65, 0.05, PI, PI / 2, 0.2, 2.46, 1), ...both(box(1.4, 0.05, 0.05, 2.7, 0.06, 2.22)), box(2.0, 0.05, 0.05, 0, 0.1, 1.36)],
    engines: [[-1.65, 0.05, 3.38, 0.46], [1.65, 0.05, 3.38, 0.46]], pads: [[-1.65, -0.4, -1.3], [1.65, -0.4, -1.3], [-1.65, -0.4, 1.8], [1.65, -0.4, 1.8]],
    decal: [2.7, 1.55, 0.95], flaps: [[2.7, 0, 2.15, 1.2], [-2.7, 0, 2.15, 1.2]], brakes: [[1.65, 0.46, 0.9], [-1.65, 0.46, 0.9]], nav: [3.5, 0.12, 2.0],
  }),
  () => ({ // Lamplighter: a great lens in a hoop, a cage of light behind it, and three fins
    paint: [new THREE.TorusGeometry(1.18, 0.2, 10, 40).scale(1, 1, 1.7).translate(0, 0.25, -2.0), tube(0.72, 0.42, 1.8, 0, 0.25, 1.75, 12), ...[0, 2.094, 4.189].map((a) => plate([[0.4, 0.1], [2.5, 1.7], [2.7, 2.7], [0.4, 2.3]], 0.12, 0).rotateZ(PI / 2 + a).translate(0, 0.25, 0)), ...both(plate([[1.1, -2.3], [2.2, -1.5], [2.2, -1.1], [1.1, -1.5]], 0.1, 0.2))],
    dark: [tube(0.44, 0.54, 1.0, 0, 0.25, 3.0, 14), ...[0.785, 2.356, 3.927, 5.498].map((a) => tube(0.055, 0.055, 2.7, 1.05, 0, -0.55, 6).rotateZ(a).translate(0, 0.25, 0)), tube(0.78, 0.78, 0.24, 0, 0.25, 0.85, 20), new THREE.TorusGeometry(1.18, 0.09, 6, 40).translate(0, 0.25, -1.55), box(0.4, 0.1, 1.6, 0, -0.42, 1.2)],
    chrome: [new THREE.TorusGeometry(0.98, 0.05, 6, 44).translate(0, 0.25, -2.25), ring(0.54, 0.06, 0, 0.25, 3.52), ...[0, 2.094, 4.189].map((a) => ring(0.24, 0.04, 2.62, 0, 2.85, 14).rotateZ(PI / 2 + a).translate(0, 0.25, 0))],
    glass: [ball(0.95, 0.95, 0.26, 0, 0.25, -2.0), ball(0.4, 0.3, 0.7, 0, 0.86, 1.1)],
    glow: [ball(0.42, 0.42, 0.75, 0, 0.25, -0.45), new THREE.TorusGeometry(0.62, 0.03, 5, 36).translate(0, 0.25, -0.45), new THREE.TorusGeometry(0.62, 0.03, 5, 36).translate(0, 0.25, 0.25)],
    tail: [...[0, 2.094, 4.189].map((a) => box(2.0, 0.05, 0.05, 1.5, 0, 2.62).rotateZ(PI / 2 + a).translate(0, 0.25, 0)), new THREE.TorusGeometry(0.66, 0.035, 5, 32).translate(0, 0.25, 2.0)],
    engines: [[0, 0.25, 3.54, 0.46], ...[0, 2.094, 4.189].map((a) => [-Math.sin(a) * 2.62, 0.25 + Math.cos(a) * 2.62, 2.87, 0.2])], pads: [[-1.5, -0.7, 1.9], [1.5, -0.7, 1.9], [0, -0.95, -2.0]],
    decal: [1.5, 1.9, 0.01], flaps: [[1.6, 0.25, -1.1, 0.9], [-1.6, 0.25, -1.1, 0.9]], brakes: [[0.6, 0.6, 1.2], [-0.6, 0.6, 1.2]], nav: [2.27, -1.06, 2.75],
  }),
  () => ({ // Echo: splinters flying in the shape of a ship, round a line of light. Nothing holds them together
    paint: [shard(0.42, 0.26, 2.3, 0, 0.18, -2.0), ...both(shard(0.3, 0.2, 1.9, 0.78, 0.12, -0.6, 0.3, -0.12)), ...both(shard(0.95, 0.12, 1.5, 1.75, 0.05, 0.75, 0.05, -0.62)), ...both(shard(0.75, 0.1, 1.15, 2.85, 0.12, 1.75, 0.16, -0.72)), ...both(shard(0.24, 0.36, 1.5, 0.52, 0.42, 1.6, -0.5, 0.05)), ...both(shard(0.12, 0.62, 0.8, 0.9, 1.05, 2.2, -0.45, 0)), shard(0.3, 0.22, 1.0, 0, 0.62, 0.45)],
    dark: [...both(shard(0.16, 0.14, 1.3, 1.1, -0.18, 0.3, 0, -0.2)), ...both(shard(0.4, 0.3, 0.9, 0.62, 0.08, 2.3)), ...both(shard(0.1, 0.1, 0.7, 3.4, 0.2, 2.3, 0, -0.5))],
    chrome: [...both(shard(0.08, 0.08, 0.8, 0.45, 0.02, -2.4, 0, -0.1)), ...both(shard(0.07, 0.07, 0.6, 2.3, 0.22, 0.6, 0, -0.6)), shard(0.05, 0.05, 0.7, 0, 0.18, -4.3)],
    glass: [shard(0.26, 0.22, 0.95, 0, 0.42, -1.1)],
    glow: [box(0.07, 0.07, 4.2, 0, 0.12, 0.3), ...both(box(0.04, 0.04, 1.9, 0, 0, 0).rotateY(0.62).translate(1.25, 0.06, 0.45))],
    tail: [...both(box(1.5, 0.05, 0.05, 0, 0, 0).rotateY(0.15).translate(2.3, 0.1, 2.35)), ...both(box(0.05, 0.9, 0.05, 1.3, 1.1, 2.6).rotateZ(-0.12))],
    engines: [[0, 0.14, 2.7, 0.36], [-0.98, 0.1, 2.9, 0.2], [0.98, 0.1, 2.9, 0.2]], pads: [[-1.7, -0.16, 0.9], [1.7, -0.16, 0.9], [0, -0.16, -2.0]],
    decal: [1.75, 0.8, 0.8], flaps: [], brakes: [], nav: [3.62, 0.24, 2.3],
  }),
  () => ({ // Dawn: Sable's ship. A long neck, a crescent wing, and half a sun coming up behind it
    paint: [tube(0.05, 0.34, 4.4, 0, 0.1, -2.1, 10, 0.85), tube(0.34, 0.5, 2.9, 0, 0.1, 1.5, 10, 0.85), crescent(3.6, 3.05, 1.35, 1.28, 0.16, 0.04).translate(0, 0, 2.9), arc(1.55, 0.15, PI * 0.98, PI / 2, 0.35, 2.15, 2.2)],
    dark: [tube(0.48, 0.55, 1.2, 0, 0.1, 2.75, 14), ...both(box(1.5, 0.1, 0.5, 0.95, 0.06, 1.7)), box(0.34, 0.09, 3.0, 0, -0.24, 0), ...[-1.05, -0.52, 0, 0.52, 1.05].map((a) => box(0.1, 1.0, 0.3, 0, 0.95, 2.15).rotateZ(a).translate(0, 0.35, 0))],
    chrome: [ring(0.56, 0.06, 0, 0.1, 3.36), tube(0.008, 0.045, 1.0, 0, 0.1, -4.75, 6), ...[-1.31, -0.785, -0.26, 0.26, 0.785, 1.31].map((a) => shard(0.09, 0.62, 0.2, 0, 2.15, 2.15).rotateZ(a).translate(0, 0.35, 0))],
    glass: [ball(0.29, 0.26, 1.1, 0, 0.36, -0.8)],
    glow: [arc(1.33, 0.035, PI * 0.98, PI / 2, 0.35, 2.15), box(0.05, 0.05, 2.6, 0, 0.5, 0.6), ...both(box(0.04, 0.03, 1.8, 0, 0, 0).rotateY(0.95).translate(1.7, 0.15, 0.55))],
    tail: [arc(1.55, 0.05, PI * 0.98, PI / 2, 0.35, 2.5), ...both(box(1.3, 0.05, 0.05, 0, 0, 0).rotateY(-0.55).translate(2.55, 0.06, 1.95))],
    engines: [[0, 0.1, 3.38, 0.48]], pads: [[-2.3, -0.12, 1.2], [2.3, -0.12, 1.2], [0, -0.26, -2.0]],
    decal: [2.45, 0.75, 0.9], flaps: [[2.1, 0.02, 2.0, 1.2], [-2.1, 0.02, 2.0, 1.2]], brakes: [[0.5, 0.42, 0.8], [-0.5, 0.42, 0.8]], nav: [3.42, 0.14, 1.9],
  }),
  () => ({ // Monarch: a split prow and a crown of five blades
    paint: [...both(plate([[0.22, -4.1], [0.8, -3.0], [1.25, -0.6], [1.35, 2.2], [0.1, 2.2], [0.1, -0.8], [0.55, -2.2]], 0.42, 0.05, 0.1)), box(1.5, 0.34, 2.4, 0, 0.42, 1.0), ...both(plate([[1.2, -0.3], [3.35, 1.7], [3.3, 2.5], [1.2, 2.1]], 0.14, 0)), ...[[-0.95, 1.5], [-0.48, 1.95], [0, 2.25], [0.48, 1.95], [0.95, 1.5]].map(([a, h]) => fin([[0.3, 1.7], [h * 0.7, 2.1], [h, 2.75], [h * 0.62, 2.95], [0.3, 2.85]], 0.13, 0, 0).rotateZ(-a).translate(Math.sin(a) * 0.55, 0.25, 0))],
    dark: [box(2.3, 0.6, 0.6, 0, 0.12, 2.35), box(0.9, 0.24, 2.2, 0, 0.02, -0.4), ...both(tube(0.42, 0.47, 1.0, 0.62, 0.1, 2.75, 14)), ...both(box(0.14, 0.24, 1.8, 1.42, 0, 0.9)), box(1.4, 0.1, 2.6, 0, -0.24, 0.6)],
    chrome: [...both(ring(0.46, 0.06, 0.62, 0.1, 3.26)), ...[[-0.95, 1.5], [-0.48, 1.95], [0, 2.25], [0.48, 1.95], [0.95, 1.5]].map(([a, h]) => ball(0.1, 0.1, 0.1, 0, h + 0.12, 2.8).rotateZ(-a).translate(Math.sin(a) * 0.55, 0.25, 0)), ...both(box(0.05, 0.08, 2.2, 0, 0, 0).rotateY(-0.13).translate(0.98, 0.28, -1.9))],
    glass: [ball(0.42, 0.28, 0.95, 0, 0.66, -0.1)],
    glow: [...both(box(0.06, 0.05, 1.7, 0.42, 0.28, -2.6).rotateY(0)), box(0.5, 0.05, 1.3, 0, 0.61, 1.35), ...both(box(1.6, 0.03, 0.07, 2.2, 0.1, 1.9))],
    tail: [box(2.2, 0.06, 0.05, 0, 0.36, 2.68), ...both(box(1.9, 0.05, 0.05, 0, 0, 0).rotateY(-0.18).translate(2.3, 0.02, 2.36)), box(1.2, 0.06, 0.05, 0, 0.62, 2.24)],
    engines: [[-0.62, 0.1, 3.28, 0.4], [0.62, 0.1, 3.28, 0.4]], pads: [[-1.9, -0.12, 1.4], [1.9, -0.12, 1.4], [-0.7, -0.2, -2.0], [0.7, -0.2, -2.0]],
    decal: [2.2, 1.55, 1.1], flaps: [[2.2, 0, 2.25, 1.8], [-2.2, 0, 2.25, 1.8]], brakes: [[0.6, 0.6, 0.6], [-0.6, 0.6, 0.6]], nav: [3.35, 0.14, 2.3],
  }),
];
