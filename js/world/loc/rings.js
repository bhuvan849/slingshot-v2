// Cassini Division, the rings of Saturn. The circuit hangs in open space over the ring plane: a vast, tilted sheet of
// glittering ice with Saturn half-risen behind it. The free flight dives through the sheet in the Cassini gap, the
// deck then runs under the rings (a glowing ceiling of ice) and climbs back through a second, narrower gap.
import * as THREE from 'three';
import { FLY_H } from '../../track.js';
import { mod, smooth } from '../../util.js';

const V = THREE.Vector3;

export const look = {
  // deep space: the colour comes from the planet, the rings and the ice
  top: '#01020a', mid: '#040814', hor: '#0a1024', low: '#020308',
  sun: '#fff1de', sunDir: [0.866, 0.5, 0], sunK: 3.1, amb: 0.62, skyFill: '#3b4a78', groundFill: '#b3956a',
  stars: 1.3, band: 0.7, haze: 0.05, disc: 0.2, fog: 0.00012, fogc: '#0a0f20', envK: 1, expo: 1,
  track: '#14223a', edge: '#ff3b58', glow: '#ff3b58', pad: '#35d0ff', prop: '#aeb6c4', rock: '#a9c6da', accent: '#ff4560',
  deckRough: 0.34, deckMetal: 0.3, deckMirror: 0.74,
  ambient: { color: '#dff2ff', size: 0.14, count: 420, drift: [0.6, 0.1, 0.3], twinkle: 1, glow: 1.8, box: 170 },
  ui: '#45193a', ink: '#ffefd6', on: '#1f0208',
};

const SATURN_AZ = 150; // degrees to the left of the start straight's heading: dead ahead in the dive
const SATURN_SIZE = 36; // angular radius in the sky, degrees
const RING_R = 44000; // metres from the circuit to the centre of the rings (sets how much the bands curve)
const GAP = 105, GAP2 = 52; // half-widths of the Cassini gap (the dive) and of the gap the deck climbs back through

// The ring plane and its coordinates. The sheet goes through three anchors on the lap: under the start line, the
// middle gate of the free flight (so the dive passes through the sheet there) and the deck late in the lap (where it
// comes back up). q is the ring coordinate of a point: metres toward Saturn from the middle of the Cassini gap.
function ringSystem(lp) {
  const flight = lp.flights[0], gates = flight ? lp.rings.filter((r) => mod(r.s - flight.s, lp.L) < flight.len) : [];
  const A = lp.pos(0, 0, 0, new V()); A.y -= 38;
  const B = lp.pos(gates.length ? gates[gates.length >> 1].s : 0.46 * lp.L, 0, FLY_H, new V());
  const C = lp.pos(0.8 * lp.L, 0, 0, new V());
  const n = new V().subVectors(B, A).cross(new V().subVectors(C, A)).normalize(); if (n.y < 0) n.negate();
  const az = (SATURN_AZ * Math.PI) / 180, D = new V(-Math.sin(az), 0, -Math.cos(az)); D.addScaledVector(n, -n.dot(D)).normalize(); // toward Saturn, in the plane
  const Tn = new V().crossVectors(n, D), rel = new V();
  const height = (p) => rel.subVectors(p, B).dot(n); // metres above the sheet (negative below)
  // the bands are circles round Saturn; near the circuit that is a straight band with a slight curve
  const q = (p) => { rel.subVectors(p, B); const d = rel.dot(D), t = rel.dot(Tn); return d - (t * t) / (2 * Math.max(RING_R - d, 1000)); };
  const q2 = q(C);
  // how much ice there is at q, in broad strokes: none in the two gaps, a thin outer ring, a dense inner one
  const ice = (qq) => (Math.abs(qq) < GAP + 4 || Math.abs(qq - q2) < GAP2 + 4 ? 0 : qq > 0 ? 1 : 0.55);
  // the point of the sheet at ring coordinates (d toward Saturn, t along the orbit), lifted h metres off it
  const at = (d, t, h = 0, out = new V()) => out.copy(B).addScaledVector(D, d).addScaledVector(Tn, t).addScaledVector(n, h);
  return { B, n, D, Tn, q, q2, t2: rel.subVectors(C, B).dot(Tn), height, ice, at, onto: (p, out = new V()) => out.copy(p).addScaledVector(n, -height(p)) };
}

// GLSL shared by everything drawn on the sheet: the ring coordinate, and a smooth random band pattern
const RING_GLSL = `
uniform vec3 uRO, uRN, uRD, uRT; uniform float uQ2;
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hs(vec3(i, 7.3, 1.7)), hs(vec3(i + 1., 7.3, 1.7)), f); }
vec2 ringQA(vec3 p) { vec3 r = p - uRO; float d = dot(r, uRD), t = dot(r, uRT); return vec2(d - t * t / (2. * max(${RING_R.toFixed(1)} - d, 1000.)), t); }
// glints on the sheet: one per cell of a grid, flashing with time and as the view swings past; fp is a pixel's footprint in metres
float spark(vec2 p, float cell, vec3 v, float fp) {
  vec2 g = p / cell, id = floor(g); float h = hs(vec3(id, 3.1)), h2 = hs(vec3(id, 8.7));
  return smoothstep(.13, 0., length(fract(g) - .5 - (vec2(h, h2) - .5) * .7)) * smoothstep(.6, 1., sin(h * 40. + uT * (1.5 + 3. * h2) + dot(v.xz, vec2(31., 17.)) * (3. + 6. * h2))) * step(.6, h2) * (1. - smoothstep(cell * .2, cell * .6, fp));
}
// metres outside the nearest gap (negative inside one)
float gapEdge(float q) { return min(abs(q) - ${GAP.toFixed(1)}, abs(q - uQ2) - ${GAP2.toFixed(1)}); }`;

export function build(w, kit) {
  const { C } = kit, lp = w.loop, T = THREE, rs = ringSystem(lp), sun = new V(...look.sunDir).normalize();
  const ringU = { uRO: { value: rs.B }, uRN: { value: rs.n }, uRD: { value: rs.D }, uRT: { value: rs.Tn }, uQ2: { value: rs.q2 }, uSun: { value: sun }, uSunC: { value: C(look.sun) } };

  kit.sky(w, look);
  // ---- the Sun, small and sharp at ten times the Earth's distance, with a thin four-point glint
  {
    const flare = kit.add(w.far, new T.PlaneGeometry(1500, 1500), kit.glowMat(w, `
      vec2 p = (vUv - .5) * 2.; float r = length(p) + 1e-4, core = exp(-r * r * 9000.), halo = .0016 / (r * r + .0016) * smoothstep(.7, .05, r);
      float sp = (exp(-abs(p.x) * 260.) * exp(-abs(p.y) * 5.) + exp(-abs(p.y) * 260.) * exp(-abs(p.x) * 5.)) * smoothstep(.9, .3, r);
      gl_FragColor = vec4(uC * (core * 9. + halo * .4 + sp * .7), 1.);`, { uC: { value: C(look.sun) } }, { pre: 'uniform vec3 uC;', p: { transparent: true, blending: kit.ADD, depthWrite: false, fog: false } }));
    flare.position.copy(sun).multiplyScalar(5200); flare.renderOrder = -7; w.tick.push((t, cam) => flare.quaternion.copy(cam.quaternion));
  }
  // ---- the Milky Way, laid across the sky ahead of the start straight: a river of faint stars with dust lanes in it.
  // (Not `transparent`, so it is drawn with the sky, before the planet and the moons, and adds its light to the dome.)
  {
    const band = kit.add(w.far, new T.SphereGeometry(6600, 48, 32), kit.glowMat(w, `
      vec3 d = normalize(vW - cameraPosition); float x = dot(d, uBn), b = exp(-x * x * 22.); if (b < .004) discard; // only the band itself costs anything
      float n = ns(d * 5. + 2.), lanes = smoothstep(.4, .64, ns(d * 8. + vec3(4., 1., 7.)) * .65 + ns(d * 19.) * .35) * exp(-x * x * 60.);
      vec3 c = mix(vec3(.2, .27, .55), vec3(.7, .56, .4), smoothstep(.3, .7, n)) * b * (.35 + 1.1 * (ns(d * 13. + 7.) * .6 + ns(d * 31.) * .4)) * (1. - .8 * lanes) * .16;
      vec3 q = d * 520., i = floor(q); float h = hs(i); c += mix(vec3(1., .86, .7), vec3(.75, .86, 1.), hs(i + 5.)) * step(.9 - .14 * b, h) * smoothstep(.32, 0., length(fract(q) - .5)) * (.1 + .5 * b) * hs(i + 2.) * (1. - .6 * lanes);
      gl_FragColor = vec4(c, 1.);`, { uBn: { value: new V(0.38, -0.86, -0.34).normalize() } }, { pre: 'uniform vec3 uBn;', p: { side: T.BackSide, blending: kit.ADD, depthWrite: false, fog: false } }));
    band.renderOrder = -9.5; band.frustumCulled = false;
  }
  // ---- moons in the sky over the start straight: Titan, huge in its orange haze, cratered Mimas, bright little Enceladus
  {
    const titan = kit.add(w.far, new T.SphereGeometry(520, 64, 40), kit.glowMat(w, `
      vec3 n = normalize(vN), v = normalize(vW - cameraPosition); float mu = clamp(-dot(n, v), 0., 1.), day = smoothstep(-.25, .5, dot(n, uSun));
      vec3 c = mix(vec3(.58, .27, .06), vec3(.86, .5, .15), fb(n * vec3(2., 7., 2.) + 3.) * .7 + .3 * smoothstep(-.2, .5, n.y)); c *= 1. - .35 * smoothstep(.55, .85, n.y); // bands of haze, a darker polar hood
      c *= day * (.35 + .65 * pow(mu, .5));
      c += vec3(.3, .42, .95) * pow(1. - mu, 5.) * (.1 + day) * .6; // the thin blue haze that stands off its limb
      gl_FragColor = vec4(c + vec3(.012, .009, .006), 1.);`, ringU, { pre: 'uniform vec3 uSun;', p: { depthWrite: false, fog: false } }));
    titan.position.set(-0.24, 0.27, -0.93).normalize().multiplyScalar(5200); titan.renderOrder = -8;
  }
  kit.body(w, { k: 'rock', dir: [0.33, 0.4, -0.86], r: 84, c: '#a9a49c', c2: '#e6e0d4' });
  kit.body(w, { k: 'ice', dir: [-0.62, 0.46, -0.63], r: 30, c: '#e8f2fa', c2: '#9fd0ea' });

  saturn(w, kit, rs, sun);
  sheet(w, kit, rs, ringU);
  glitter(w, kit, rs, ringU);
  const clear = clearance(lp);
  ice(w, kit, rs, ringU, clear);
  moonlets(w, kit, rs);
  structures(w, kit, rs, clear);

  // ---- under the rings the Sun is behind the ice: the key light drops, and the fill comes from the glowing sheet
  // overhead instead of from the bright sheet below
  const hemi = w.scene.children.find((o) => o.isHemisphereLight), sky0 = hemi.color.clone(), ground0 = hemi.groundColor.clone(), skyUnder = C('#5b82b8'), groundUnder = C('#0b1020');
  w.tick.push((t, cam) => {
    const k = smooth(-16, 6, rs.height(cam.position)); // 0 well under the sheet, 1 above it
    w.sun.intensity = look.sunK * (0.3 + 0.7 * k); hemi.color.lerpColors(skyUnder, sky0, k); hemi.groundColor.lerpColors(groundUnder, ground0, k);
  });
}

// Saturn: half-risen over the ring plane, banded, with the rings' shadow laid across it. It lives in w.far, so it
// never gets nearer. Its equator is the ring plane, which is why the bands lie level with the sheet's horizon.
function saturn(w, kit, rs, sun) {
  const { C } = kit, T = THREE, R = 5200 * Math.sin((SATURN_SIZE * Math.PI) / 180), g = new T.Group();
  // The shadow is laid as if the Sun stood 13 degrees over the ring plane (lower than the key light): that keeps it a
  // set of fine dark bands beside the equator instead of a slab across half the globe.
  const low = sun.clone().addScaledVector(rs.n, -sun.dot(rs.n)).normalize().multiplyScalar(Math.cos(0.23)).addScaledVector(rs.n, Math.sin(0.23));
  const uni = { uAx: { value: rs.n }, uE1: { value: rs.D.clone().negate() }, uE2: { value: rs.Tn }, uSunD: { value: sun }, uShD: { value: low }, uC1: { value: C('#a9783f') }, uC2: { value: C('#e9cf9a') }, uC3: { value: C('#fff0d0') }, uC4: { value: C('#7c90a8') }, uC5: { value: C('#c98f6e') } };
  const pre = `uniform vec3 uAx, uE1, uE2, uSunD, uShD, uC1, uC2, uC3, uC4, uC5;
    // how thick the rings are at r planet radii from the axis: the faint C ring, the dense B ring, the Cassini division, the A ring with its Encke gap
    float ringShade(float r) { return .14 * smoothstep(1.22, 1.26, r) * (1. - smoothstep(1.5, 1.54, r))
      + 1.7 * smoothstep(1.5, 1.54, r) * (1. - smoothstep(1.93, 1.96, r)) * (.6 + .8 * ns(vec3(r * 70., 1., 1.)))
      + .05 * smoothstep(1.93, 1.96, r) * (1. - smoothstep(2.01, 2.04, r))
      + .6 * smoothstep(2.01, 2.04, r) * (1. - smoothstep(2.25, 2.28, r)) * (1. - .9 * smoothstep(.014, .004, abs(r - 2.2))); }`;
  const body = kit.add(g, new T.SphereGeometry(R, 96, 64), kit.glowMat(w, `
    vec3 n = normalize(vN), v = normalize(vW - cameraPosition); float lat = dot(n, uAx);
    vec3 p = vec3(dot(n, uE1), lat, dot(n, uE2)); // the planet's own frame: y along its spin axis
    float y = lat + (fb(p * vec3(2.2, 7., 2.2) + vec3(uT * .003, 0., 0.)) - .5) * .05; // band edges wander, and drift slowly
    float b1 = ns(vec3(y * 6.5, 1.3, 4.1)), b2 = ns(vec3(y * 21., 5.7, 2.2)), b3 = ns(vec3(y * 66., 9.1, 7.7));
    vec3 c = mix(uC1, uC2, smoothstep(.3, .68, b1 * .5 + b2 * .32 + b3 * .18));
    c = mix(c, uC5, smoothstep(.6, .8, ns(vec3(y * 11., 3.3, 8.))) * .55); c = mix(c, uC3, smoothstep(.58, .9, b2) * .5);
    c *= .86 + .28 * fb(p * vec3(5., 46., 5.) + vec3(uT * .004, 0., 0.)); // streaks drawn out along the bands
    c = mix(c, uC4, smoothstep(.5, .97, abs(lat)) * .8); // blue-grey polar hoods
    float day = smoothstep(-.1, .32, dot(n, uSunD)), mu = clamp(-dot(n, v), 0., 1.);
    // the rings' shadow: follow the sunlight back from this point of the cloud tops to the ring plane, and see how
    // much ring it came through. (Drawn on both hemispheres, so the half that shows over the sheet always has it.)
    float sa = max(dot(uShD, uAx), .03), k = abs(lat) / sa;
    float shade = exp(-ringShade(length(n - uAx * lat + (uShD - uAx * sa) * k)) / sa);
    vec3 col = c * day * mix(vec3(1.05, .6, .36), vec3(1.), smoothstep(0., .7, day)) * (.5 + .5 * pow(mu, .45)) * mix(.12, 1., shade);
    col += c * vec3(.5, .62, 1.) * .028 * (1. - day) + uC3 * .05 * (1. - day) * pow(clamp(1. - abs(lat), 0., 1.), 6.); // the night side takes the sky's blue and a little ring-shine: never black
    col += mix(uC3, vec3(.75, .86, 1.), .5) * pow(1. - mu, 4.) * .5 * day; // sunlit haze at the limb
    gl_FragColor = vec4(col * .9, 1.);`, uni, { pre, p: { depthWrite: false, fog: false } }));
  body.renderOrder = -9;
  // a thin shell of atmosphere glowing just outside the limb
  const air = kit.add(g, new T.SphereGeometry(R * 1.014, 96, 48), kit.glowMat(w, `
    vec3 n = normalize(vN), v = normalize(vW - cameraPosition); float e = clamp(dot(n, v), 0., 1.), day = smoothstep(-.2, .4, dot(n, uSunD));
    gl_FragColor = vec4(uC3 * vec3(.85, .92, 1.) * pow(smoothstep(0., .166, e), 2.) * (1. - smoothstep(.166, .3, e)) * (.04 + day) * .7, 1.);`, uni, { pre, p: { side: T.BackSide, transparent: true, blending: kit.ADD, depthWrite: false, fog: false } }));
  air.renderOrder = -8.5;
  g.position.copy(rs.D).multiplyScalar(5200); w.far.add(g);
}

// The ring plane: one huge sheet that keeps itself centred under the camera. Its brightness and how see-through it
// is follow how light scatters in a thin layer of ice: nearly opaque and bright toward the horizon, a veil straight
// down, and from underneath the thin bands glow while the thick ones go dark.
function sheet(w, kit, rs, ringU) {
  const { C } = kit, T = THREE, flat = new T.Quaternion().setFromUnitVectors(new V(0, 0, 1), rs.n);
  const uni = { ...ringU, uCa: { value: C('#fbf1dc') }, uCb: { value: C('#dcc090') }, uCc: { value: C('#e2b9aa') }, uCd: { value: C('#dfe6f0') }, uIce: { value: C('#bfe4ff') } };
  const m = kit.add(w.scene, new T.CircleGeometry(15400, 72), kit.glowMat(w, `
    vec2 qa = ringQA(vW); float q = qa.x, fw = fwidth(q) + .001, fa = fwidth(qa.y) + .001, dist = distance(vW, cameraPosition);
    vec3 v = (vW - cameraPosition) / max(dist, .01);
    // ---- how much ice: ringlets at five scales (each fades out before it gets finer than a pixel), thin outside the division and dense inside
    float o1 = n1(q / 300. + 11.), o2 = n1(q / 97. + 3.), o3 = n1(q / 31. + 7.), o4 = n1(q / 9.5 + 5.), o5 = n1(q / 3.1 + 9.);
    float k2 = 1. - smoothstep(25., 70., fw), k3 = 1. - smoothstep(8., 22., fw), k4 = 1. - smoothstep(2.4, 7., fw), k5 = 1. - smoothstep(.8, 2.3, fw);
    float fine = (o1 - .5) * .9 + (o2 - .5) * .8 * k2 + (o3 - .5) * .7 * k3 + (o4 - .5) * .5 * k4 + (o5 - .5) * .35 * k5, inner = smoothstep(60., 200., q);
    float tau = mix(.8, 1.5, inner) * (.6 + .8 * n1(q / 2100. + 2.)) * clamp(1. + fine * 2.2, .06, 2.6);
    tau *= mix(1., smoothstep(0., .05, abs(n1(q / 430. + 31.) - .5)), smoothstep(1700., 2300., abs(q - 300.))); // empty lanes far from the circuit; near it there are only the two real gaps
    tau *= mix(1., smoothstep(.08, .22, o3), k3 * .9); // and hairline lanes everywhere
    // close up the sheet is clumpy: wakes drawn out along the orbit, and grain
    float wake = ns(vec3(q * .22 + qa.y * .04, qa.y * .03, 1.)), grain = ns(vec3(q * .9, qa.y * .35, 5.));
    tau *= mix(1., .8 + .4 * wake, (1. - smoothstep(2., 8., max(fw, fa * .7))) * .7) * mix(1., .7 + .6 * grain, (1. - smoothstep(.3, 1., max(fw, fa * .8))) * .5);
    float e = gapEdge(q), open = smoothstep(-2. - fw, 5. + fw, e);
    tau = tau * open + 1.3 * smoothstep(24. + fw, 2., e) * open; // the gaps are empty, and their edges piled up and bright
    tau += .22 * smoothstep(15. + fw, 4., abs(q)) + .06 * smoothstep(26., 0., abs(q - 62.)); // dusty ringlets inside the division
    // ---- colour: gold ringlets in a cream sheet, rose in places, greyer and cooler outside the division, bright and dim grooves
    vec3 alb = mix(uCb, uCa, smoothstep(.22, .72, n1(q / 140. + 20.) * .55 + o2 * .45)); alb = mix(alb, uCc, smoothstep(.62, .9, n1(q / 47. + 4.)) * .55 * k3); alb = mix(alb, uCd, (1. - inner) * .6);
    alb *= (.62 + .76 * (mix(.5, o2, k2) * .3 + mix(.5, o3, k3) * .5 + mix(.5, o4, k4) * .2)) * mix(uSunC, vec3(1.), .5);
    // ---- light
    float side = dot(cameraPosition - uRO, uRN), mu = max(abs(dot(v, uRN)), .012), mu0 = max(dot(uSun, uRN), .05), cs = dot(v, uSun);
    float alpha = 1. - exp(-tau / mu); vec3 col;
    if (side > 0.) { // the sunlit face: brightest looking away from the Sun, glaring looking toward it
      float refl = mu0 / (mu + mu0) * (1. - exp(-tau * (1. / mu + 1. / mu0)));
      col = alb * mix(refl, alpha, .5) * (.72 + .4 * pow(clamp(-cs, 0., 1.), 3.) + .9 * pow(clamp(cs, 0., 1.), 8.));
    } else { // underneath: light that has come through the ice. Thin bands glow, thick ones are deep blue
      float x = tau * .5 * (1. / mu + 1. / mu0), thru = x * exp(1. - x), fwd = pow(clamp(cs, 0., 1.), 3.);
      col = mix(uIce, alb, .5) * thru * (.4 + .8 * fwd) + uIce * vec3(.25, .45, 1.) * .22 * (1. - exp(-tau));
    }
    col += uSunC * (spark(vec2(q, qa.y), 1.4, v, max(fw, fa)) * 2.2 + spark(vec2(q, qa.y), 5., v, max(fw, fa)) * 1.8) * alpha * (side > 0. ? 1. : .4);
    float fade = 1. - smoothstep(11000., 15000., dist);
    gl_FragColor = vec4(col * fade, alpha * fade);`, uni, { pre: 'uniform vec3 uSun, uSunC, uCa, uCb, uCc, uCd, uIce;' + RING_GLSL, p: { transparent: true, premultipliedAlpha: true, side: T.DoubleSide, depthWrite: false, fog: false } }));
  m.quaternion.copy(flat); m.frustumCulled = false; m.renderOrder = -6;
  w.tick.push((t, cam) => rs.onto(cam.position, m.position));
  // The sheet again, for reflections only. The environment map is baked from w.far with the camera at the origin,
  // and this disc shows itself only then: glossy hulls pick up a bright floor of ice instead of empty space.
  const proxy = kit.add(w.far, new T.CircleGeometry(9000, 48), kit.glowMat(w, 'gl_FragColor = vec4(uC * (.3 + .7 * smoothstep(200., 3000., length(vW))), 1.);', { uC: { value: C('#e2cda2').multiplyScalar(0.62) } }, { pre: 'uniform vec3 uC;',
    vert: 'varying vec3 vW, vN, vO; varying vec2 vUv; void main() { vUv = uv; vO = position; vN = normal; vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; gl_Position = dot(cameraPosition, cameraPosition) < 1e-6 ? projectionMatrix * viewMatrix * p : vec4(2., 2., 2., 1.); }', p: { side: T.DoubleSide, depthWrite: false, fog: false } }));
  proxy.quaternion.copy(flat); proxy.position.copy(rs.n).multiplyScalar(-38); proxy.frustumCulled = false; proxy.renderOrder = -6;
}

// The racing space. Returns a function giving how far a point is from the path's centreline, less the room the
// track needs there: 50 m in free flight, 28 m round a deck (it corkscrews, so the room is the same all round).
// A positive answer is clear space in metres (never more than one grid cell: beyond that it does not matter).
function clearance(lp) {
  const cell = 128, grid = new Map(), key = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, at = (v) => Math.floor(v / cell);
  for (let i = 0; i < lp.N; i += 2) { const p = lp.P[i], k = key(at(p.x), at(p.y), at(p.z)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  return (p) => {
    let best = cell; const cx = at(p.x), cy = at(p.y), cz = at(p.z);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(key(cx + dx, cy + dy, cz + dz)); if (!list) continue;
      for (const i of list) { const d = lp.P[i].distanceTo(p) - (lp.fly[i] ? 50 : 28); if (d < best) best = d; }
    }
    return best;
  };
}

// A burst of ice crystals: fine needles grown out of a small core.
function druse(kit, rand, n) {
  const parts = [kit.lump(0.2, 0, 0.5, true)], up = new V(0, 1, 0), dir = new V(), m = new THREE.Matrix4(), qt = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    dir.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(); qt.setFromUnitVectors(up, dir);
    parts.push(kit.crystal(0.45 + rand() * rand() * 0.9, 0.06 + rand() * 0.06, 5).applyMatrix4(m.makeRotationFromQuaternion(qt)));
  }
  return kit.merged(parts);
}

// Ice: thousands of pieces in the ring plane itself (thickest along the lips of the gaps, none inside them), loose
// pieces and crystal bursts drifting round the path, and bergs. All of it keeps out of the racing space.
function ice(w, kit, rs, ringU, clear) {
  const { C } = kit, lp = w.loop, R = w.rand, P = new V(), amount = [0.4, 0.7, 1][w.q];
  // One look for all of it: faceted, part clear and part frosted, with light caught in the edges, shining through
  // from behind, and a blue glow in the shade. Each piece turns slowly about its own axis; the vertex shader does
  // it, so thousands cost nothing to animate.
  const mat = (key, spin) => kit.std(w, '#e9f3fb', { roughness: 0.2, metalness: 0, flatShading: true, envMapIntensity: 1.5 }, {
    key, uniforms: { uIceSun: ringU.uSun, uIceC: { value: C('#8fd4ff') } }, vpars: 'varying float vIce;', fpars: 'varying float vIce; uniform vec3 uIceSun, uIceC; float iFrost;',
    vert: `
#ifdef USE_INSTANCING
      { float tH = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453); vIce = tH;
        vec3 tA = normalize(vec3(tH - .5, fract(tH * 7.3) - .5, .35)); float tW = uT * ${spin} * (.3 + tH), tC = cos(tW), tS = sin(tW);
        transformed = transformed * tC + cross(tA, transformed) * tS + tA * dot(tA, transformed) * (1. - tC); }
#else
      vIce = .5;
#endif`,
    color: `{ float iFace = abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))); // 1 looking straight into a facet
      iFrost = fb(vOp * 2.6 + vIce * 17.); diffuseColor.rgb *= mix(vec3(1.), vec3(.5, .74, .96), iFace * iFace * .75) * mix(vec3(.82, .9, 1.), vec3(1., .97, .9), vIce) * (.74 + .46 * iFrost); }`,
    rough: 'roughnessFactor = mix(.1, .5, smoothstep(.4, .6, iFrost));', // frosted where it is pale, clear where it is dark
    emissive: `{ vec3 iV = normalize(vViewPosition), iS = normalize(mat3(viewMatrix) * uIceSun); float iF = 1. - abs(dot(normal, iV)), iB = pow(clamp(dot(-iV, iS), 0., 1.), 3.);
      totalEmissiveRadiance += uIceC * (pow(iF, 3.) * .3 + iB * (.2 + .8 * iF) * .8 + .16 * smoothstep(.3, -.5, dot(normal, iS))); }`,
  });
  const loose = mat('rg-ice', '.3'), still = mat('rg-berg', '0.');
  const put = (o, s) => { o.scale.set(s.c * (0.7 + 0.6 * s.a), s.c * (0.6 + 0.6 * s.b), s.c); o.rotation.set(s.a * 6.283, s.rot, s.b * 6.283); };

  // ---- in the ring plane. room: how far a piece can reach from its centre, in sizes
  const slab = (count, reach, thick, size, room) => {
    const out = [];
    for (let k = 0; k < count * amount; k++) {
      const i = Math.floor(R() * lp.N), r = reach * Math.pow(R(), 1.3), a = R() * 6.283;
      rs.onto(lp.P[i], P).addScaledVector(rs.D, Math.cos(a) * r).addScaledVector(rs.Tn, Math.sin(a) * r);
      const q = rs.q(P), e = Math.min(Math.abs(q) - GAP, Math.abs(q - rs.q2) - GAP2), lip = e > 0 && e < 28;
      if (e <= 0 || R() > (lip ? 1 : rs.ice(q) * 0.6)) continue;
      const sz = size(R()) * (lip ? 1.25 : 1); P.addScaledVector(rs.n, (R() + R() - 1) * thick * (lip ? 1.7 : 1));
      if (clear(P) < sz * room) continue;
      out.push({ s: i * lp.ds, x: P.x, y: P.y, z: P.z, rot: R() * 6.283, a: R(), b: R(), c: sz });
    }
    return out;
  };
  kit.instances(w, kit.lump(1, 0, 0.8, true), loose, slab(13000, 260, 2.5, (u) => 0.6 + 1.4 * u * u, 1.5), put, { range: 300, chunk: 220, receive: false });
  kit.instances(w, kit.lump(1, 1, 0.8, true), loose, slab(5600, 440, 3.5, (u) => 1.9 + 3.9 * u * u, 1.6), put, { range: 600, chunk: 220, receive: false });
  kit.instances(w, kit.lump(1, 2, 0.85, true, 3), loose, slab(1000, 800, 5, (u) => 5 + 10 * u * u * u, 1.9), put, { range: 1500, chunk: 450, receive: false });
  kit.instances(w, kit.lump(1, 2, 1.15, true, 7), still, slab(150, 1700, 6, (u) => 16 + 30 * u * u, 2.9), (o, s) => { put(o, s); o.scale.y *= 1.5; }, { range: 7000, chunk: 900, receive: false });

  // the dive's gateway: big bergs on both lips of the division, left and right of the flight line
  // gateways: big bergs on both lips of each gap, left and right of where the path goes through
  const g2 = rs.q2, t2 = rs.t2, gateway = [[-GAP - 16, -108, 24], [-GAP - 22, 112, 27], [GAP + 14, -104, 26], [GAP + 20, 118, 24], [GAP + 30, -215, 30], [-GAP - 30, 230, 30],
    [g2 - GAP2 - 30, t2 - 150, 19], [g2 + GAP2 + 18, t2 - 40, 18], [g2 - GAP2 - 34, t2 + 80, 20], [g2 + GAP2 + 20, t2 + 190, 19]]
    .map(([d, t, c], i) => ({ ...rs.at(d, t, 2), s: 0, rot: i * 2.4, a: (i * 0.37) % 1, b: (i * 0.61) % 1, c })).filter((s) => clear(P.set(s.x, s.y, s.z)) > s.c * 2.2);
  kit.instances(w, kit.lump(1, 2, 1.15, true, 11), still, gateway, (o, s) => { o.scale.set(s.c, s.c * 1.3, s.c); o.rotation.set(s.a * 6.283, s.rot, s.b * 6.283); }, { range: 7000, receive: false });

  // ---- drifting round the path: loose ice and crystal bursts, close enough to streak past
  const near = (o) => kit.around(w, { ...o, keep: (s) => clear(P.set(s.x, s.y, s.z)) > o.max * 1.7 });
  kit.instances(w, kit.lump(1, 1, 0.8, true, 5), loose, near({ every: 6, tries: Math.ceil(2 * amount), r: [34, 190], pow: 1.7, flat: 0.8, max: 2.6 }), (o, s) => { s.c = 0.45 + 2.1 * s.c * s.c; put(o, s); }, { range: 600, chunk: 300, receive: false });
  kit.instances(w, druse(kit, R, 10), loose, near({ every: 18, tries: Math.ceil(2 * amount), r: [36, 230], pow: 1.5, flat: 0.8, max: 5.5 }), (o, s) => { s.c = 2 + 3.5 * s.c * s.c; o.scale.setScalar(s.c); o.rotation.set(s.a * 6.283, s.rot, s.b * 6.283); }, { range: 850, chunk: 300, receive: false });
}

// Glitter: points of light in the ice. A tile of them wraps round the camera, so near the sheet you fly through
// sparkling dust; a second, fixed set lies out to several kilometres, where the sheet is seen edge-on and a
// shader on its surface could not stay crisp.
function glitter(w, kit, rs, ringU) {
  const T = THREE, R = w.rand, P = new V(), nearN = [1500, 3500, 6000][w.q], farN = [1200, 3000, 6000][w.q];
  const frag = 'uniform vec3 uC; varying float vA; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uC * vA * pow(max(1. - r, 0.), 1.6), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
  const points = (pos, count, vertexShader) => {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setDrawRange(0, count);
    const m = new T.Points(g, new T.ShaderMaterial({ uniforms: { ...ringU, uT: w.u.uT, uPx: w.u.uPx, uC: { value: kit.hdr('#eef7ff', 2.4) } }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false, vertexShader, fragmentShader: frag }));
    m.frustumCulled = false; m.renderOrder = 5; w.scene.add(m);
  };
  const head = `uniform float uT, uPx; uniform vec3 uSun; varying float vA; ${kit.NOISE} ${RING_GLSL}
    // a glint flashes now and then, faster as you move past it, and brightest looking toward the Sun
    float flash(vec3 wp, float h) { vec3 v = wp - cameraPosition; return pow(max(sin(uT * (1.5 + 4. * h) + h * 60. + dot(v, vec3(.31, .17, .23))), 0.), 8.) * (1. + 2.5 * pow(clamp(dot(normalize(v), uSun), 0., 1.), 4.)); }`;
  const near = new Float32Array(nearN * 3); for (let i = 0; i < near.length; i++) near[i] = R();
  points(near, nearN, `${head}
    void main() {
      const float BOX = 260.;
      vec3 rc = cameraPosition - uRO; vec2 c = vec2(dot(rc, uRD), dot(rc, uRT)), p = position.xy * BOX; p = mod(p - c + BOX * .5, BOX) - BOX * .5 + c;
      float h = position.z * 2. - 1., tw = fract(position.x * 91.7 + position.y * 47.3); h *= abs(h) * 5.; // most of the dust hugs the mid-plane
      vec3 wp = uRO + uRD * p.x + uRT * p.y + uRN * h; float q = ringQA(wp).x;
      float there = smoothstep(-2., 8., gapEdge(q)) + .9 * smoothstep(16., 4., abs(q)); // none in the gaps, except the ringlet down the middle of the division
      vec4 mv = viewMatrix * vec4(wp, 1.);
      gl_PointSize = clamp((.1 + .3 * tw) * 700. * uPx / -mv.z, 1., 9. * uPx);
      vA = there * (.1 + flash(wp, tw)) * smoothstep(BOX * .5, BOX * .36, length(p - c)) * smoothstep(1., 5., -mv.z);
      gl_Position = projectionMatrix * mv;
    }`);
  const far = new Float32Array(farN * 3), mid = new T.Box3().setFromPoints(w.loop.P).getCenter(new V()); let count = 0; rs.onto(mid, mid);
  for (let k = 0; count < farN && k < farN * 8; k++) {
    const r = 250 + 6500 * R() * R(), a = R() * 6.283; P.copy(mid).addScaledVector(rs.D, Math.cos(a) * r).addScaledVector(rs.Tn, Math.sin(a) * r);
    if (rs.ice(rs.q(P)) > 0) far.set([P.x, P.y, P.z], 3 * count++);
  }
  points(far, count, `${head}
    void main() {
      vec4 mv = viewMatrix * vec4(position, 1.); float tw = fract(position.x * .137 + position.z * .291);
      gl_PointSize = clamp((1.2 + 2.2 * tw) * 420. * uPx / -mv.z, 1.3 * uPx, 5. * uPx);
      vA = (.06 + flash(position, tw)) * smoothstep(9000., 5000., -mv.z) * smoothstep(60., 160., -mv.z) * .8;
      gl_Position = projectionMatrix * mv;
    }`);
}

// Shepherd moons: lumpy little worlds with a ridge of swept-up ice round the waist, sitting in the ring plane. One
// lies in the Cassini gap beside the corkscrew, one further along the gap beside the dive, a big one far out
// beyond the top of the lap, ahead as the deck climbs toward it.
function moonlets(w, kit, rs) {
  const mat = kit.std(w, '#a69f93', { roughness: 0.92, metalness: 0 }, { key: 'rg-moon',
    color: `float mC = ns(vOp * 7.5 + 2.); diffuseColor.rgb *= (.6 + .5 * fb(vOp * 4.) + .25 * fb(vOp * 13. + 5.)) * (1. - .4 * smoothstep(.66, .72, mC) + .3 * smoothstep(.6, .66, mC) * (1. - smoothstep(.66, .68, mC))); // dust, and craters with bright rims
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .95, 1.), smoothstep(.2, .03, abs(vOp.y)) * .6);`, // the ridge is fresh ice
    rough: 'roughnessFactor = mix(roughnessFactor, .35, smoothstep(.2, .03, abs(vOp.y)));' });
  const tilt = new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), rs.n);
  [[-4, 1500, 72, 0.12, 2], [8, -640, 58, 0.12, 5], [-560, -2000, 230, 0.5, 9]].forEach(([d, t, r, lift, seed], i) => {
    const g = kit.lump(1, 4, 0.3, false, seed), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) * 0.7, bulge = 1 + 0.34 * Math.exp(-((y / 0.15) ** 2)); p.setXYZ(k, p.getX(k) * bulge, y, p.getZ(k) * bulge); } // flattened, with the ridge
    g.computeVertexNormals();
    const hold = new THREE.Group(), m = kit.add(hold, g, mat); hold.quaternion.copy(tilt); rs.at(d, t, r * lift, hold.position); m.scale.setScalar(r); m.castShadow = false; w.scene.add(hold);
    w.tick.push((time) => { m.rotation.y = time * 0.012 + i * 2; });
  });
}

// What people have built here: the station astride the start straight, hoops round the corkscrew, and the
// harvesters that hover over the sheet drawing ice up into their rings.
const made = new WeakMap(); // per world: the materials and shapes the arches share
function structures(w, kit, rs, clear) {
  const T = THREE, lp = w.loop, { hdr } = kit, P = new V(), ALLOY = '#d8dce4', DARK = '#4b5364', FOIL = '#c9a050', PANEL = '#20355f', WARM = '#ffd9a0', RED = look.glow, ICE = '#8fe6ff';
  // painted alloy: panels a few metres across, each a slightly different shade and finish
  const alloy = kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.42, metalness: 0.45 }, { key: 'rg-alloy',
    color: `{ vec3 aP = vOp * .14 + .5, aF = abs(fract(aP) - .5); diffuseColor.rgb *= (.82 + .22 * hs(floor(aP) + 3.)) * (1. - .22 * smoothstep(.47, .495, max(aF.x, max(aF.y, aF.z)))); }`,
    rough: 'roughnessFactor = clamp(roughnessFactor + .25 * hs(floor(vOp * .14 + .5) + 9.) - .08, .08, 1.);' });
  const lampM = new T.MeshBasicMaterial({ vertexColors: true, color: hdr('#ffffff', 1.7) });
  const part = (list, g, c) => list.push(kit.tint(g, c)), red = [], white = [];
  // a hoop the deck passes through: R is the radius of its centre line
  const hoop = (R) => {
    const hull = [], lamps = [];
    part(hull, new T.TorusGeometry(R, 1.9, 8, 64), ALLOY);
    for (let i = 0; i < 6; i++) part(hull, new T.BoxGeometry(5, 9, 6).translate(0, R + 1, 0).rotateZ(i * 1.0472), DARK);
    for (let i = 0; i < 24; i++) part(lamps, new T.BoxGeometry(4.2, 0.5, 1.4).translate(0, R - 2.3, 0).rotateZ((i + 0.5) * 0.2618), i % 2 ? RED : ICE);
    return [kit.merged(hull), kit.merged(lamps)];
  };
  made.set(w, { alloy, lampM, hoop });

  // ---- the station: docking frames astride the start straight, a habitat tube slung along each side
  {
    const X = lp.sample(0).w + 24, hull = [], lamps = [], at = [-240, -144, -48, 48, 144, 240];
    for (const sd of [-1, 1]) {
      part(hull, new T.BoxGeometry(5, 84, 7).translate(sd * X, -4, 0), ALLOY); part(hull, new T.BoxGeometry(9, 3, 9).translate(sd * X, 39.5, 0), DARK);
      part(hull, new T.CylinderGeometry(6.5, 6.5, 90, 14).rotateX(Math.PI / 2).translate(sd * (X + 13), -12, 0), ALLOY); part(hull, new T.TorusGeometry(7, 0.8, 6, 20).translate(sd * (X + 13), -12, 46), DARK);
      part(lamps, new T.BoxGeometry(0.5, 64, 0.9).translate(sd * (X - 2.6), -2, 0), RED);
      for (let k = 0; k < 9; k++) for (const y of [-10.5, -13.5]) part(lamps, new T.BoxGeometry(0.4, 1.1, 4).translate(sd * (X + 6.6), y, -40 + k * 10), WARM); // windows facing the deck
    }
    part(hull, new T.BoxGeometry(2 * X, 3, 4).translate(0, -36, 0), DARK); part(hull, new T.BoxGeometry(2 * X + 5, 2.4, 3.4).translate(0, 37, 0), ALLOY); // tied together under the deck and high over it
    for (let k = -3; k <= 3; k++) part(lamps, new T.BoxGeometry(3.4, 0.4, 1.2).translate(k * 9, 35.6, 0), ICE);
    let k = 0; const place = (o) => { w.place(o, at[k++ % at.length], 0, 0); return true; };
    kit.scatter(w, kit.merged(hull), alloy, at.length, place, { cast: true }); kit.scatter(w, kit.merged(lamps), lampM, at.length, place, { receive: false });
    for (const s of at) for (const sd of [-1, 1]) red.push(lp.pos(s, sd * X, 42.5, new V()));
  }

  // ---- hoops round the corkscrew, turning slowly one way and the other
  {
    const [gh, gl] = hoop(46), roll = lp.def.rolls[0], axis = new V(0, 0, 1), turn = new T.Quaternion();
    if (roll) for (let s = roll.a * lp.L + 30, i = 0; s < roll.b * lp.L; s += 86, i++) {
      const g = new T.Group(), dir = i % 2 ? 1 : -1; kit.add(g, gh, alloy).castShadow = true; kit.add(g, gl, lampM); w.place(g, s, 0, 0); w.scene.add(g);
      const base = g.quaternion.clone(); w.tick.push((t) => g.quaternion.copy(base).multiply(turn.setFromAxisAngle(axis, t * 0.1 * dir)));
    }
  }

  // ---- harvesters. Each is built round a collector ring 62 m over the sheet; a beam under it lifts the ice
  {
    const hull = [], lamps = [], HOVER = 62, MOUTH = -32, feet = [], tilt = new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), rs.n), m4 = new T.Matrix4(), one = new V(1, 1, 1), turn = new T.Quaternion(), spin = new T.Quaternion();
    part(hull, new T.TorusGeometry(40, 3.2, 8, 48).rotateX(Math.PI / 2), ALLOY); part(hull, new T.TorusGeometry(40, 1.1, 6, 48).rotateX(Math.PI / 2).translate(0, 4.4, 0), DARK);
    part(hull, new T.CylinderGeometry(5, 7, 56, 12).translate(0, 14, 0), ALLOY); part(hull, new T.SphereGeometry(6.2, 16, 10).translate(0, 43, 0), DARK);
    part(hull, new T.CylinderGeometry(7.5, 15, 18, 14, 1, true).translate(0, -23, 0), DARK); part(hull, new T.CylinderGeometry(0.35, 0.5, 26, 6).translate(0, 62, 0), DARK);
    for (let i = 0; i < 4; i++) part(hull, new T.BoxGeometry(34, 1.8, 2.6).translate(22, 0, 0).rotateY(i * 1.5708 + 0.785), DARK);
    for (const sd of [-1, 1]) { part(hull, new T.BoxGeometry(44, 0.5, 15).translate(sd * 30, 31, 0), PANEL); part(hull, new T.CylinderGeometry(0.6, 0.6, 16, 6).rotateZ(Math.PI / 2).translate(sd * 9, 31, 0), DARK); }
    for (let i = 0; i < 3; i++) part(hull, new T.SphereGeometry(5.6, 14, 10).translate(Math.cos(i * 2.094) * 10.5, 2, Math.sin(i * 2.094) * 10.5), FOIL);
    for (let i = 0; i < 16; i++) part(lamps, new T.BoxGeometry(1.6, 1.2, 1.6).translate(Math.cos(i * 0.3927) * 43.4, 0, Math.sin(i * 0.3927) * 43.4), i % 4 ? WARM : RED);
    for (const y of [4, 16, 28]) { const r = 7.1 - (y + 14) / 28; part(lamps, new T.CylinderGeometry(r, r, 0.9, 24, 1, true).translate(0, y, 0), WARM); }
    part(lamps, new T.TorusGeometry(14.6, 0.5, 6, 32).rotateX(Math.PI / 2).translate(0, MOUTH, 0), ICE);
    // near the circuit they are placed beside the lap (lap fraction, metres to the right); the rest stand out on the sheet
    const sites = [[0.012, 150], [0.078, -170], [0.33, 190], [0.775, -150], [0.845, 140], [0.93, -200]].map(([u, x]) => rs.onto(lp.pos(u * lp.L, x, 0, P)))
      .concat([[640, 2500], [-900, -1500], [1800, 700], [-1500, 2300], [2500, -1000], [300, -2400], [-700, 900], [1500, 2100]].map(([d, t]) => rs.at(d, t)))
      .filter((p) => clear(p.addScaledVector(rs.n, HOVER)) > 75 && rs.ice(rs.q(p)) > 0);
    let k = 0; const place = (o) => { const p = sites[k % sites.length]; o.position.copy(p); o.quaternion.copy(tilt).multiply(turn.setFromAxisAngle(new V(0, 1, 0), k++ * 1.9)); return true; };
    kit.scatter(w, kit.merged(hull), alloy, sites.length, place); k = 0; kit.scatter(w, kit.merged(lamps), lampM, sites.length, place, { receive: false });
    // the beam: a column of light from the sheet up into the intake, with streaks rising in it
    const H = HOVER + MOUTH, beam = kit.glowMat(w, `float a = vUv.x * 6.283, up = vUv.y; vec3 v = normalize(vW - cameraPosition);
      float n = fb(vec3(cos(a) * 2., sin(a) * 2., up * 5. - uT * 1.6)), st = pow(ns(vec3(cos(a) * 9., sin(a) * 9., up * 14. - uT * 5.)), 4.);
      gl_FragColor = vec4(uC * (.22 * n + 1.3 * st) * (.3 + .7 * abs(dot(normalize(vN), v))) * smoothstep(0., .15, up) * (.45 + .55 * up), 1.);`, { uC: { value: hdr(ICE, 1.1) } }, { pre: 'uniform vec3 uC;', p: { transparent: true, blending: kit.ADD, depthWrite: false, side: T.DoubleSide, fog: false } });
    k = 0; const beams = kit.scatter(w, new T.CylinderGeometry(14.5, 21, H, 24, 1, true).translate(0, MOUTH - H / 2, 0), beam, sites.length, place, { receive: false }); beams.renderOrder = 4;
    // ice riding up the beams: one set of points for all of them
    const n = 46, pos = new Float32Array(sites.length * n * 3), rnd = new Float32Array(sites.length * n * 3), R = w.rand;
    sites.forEach((p, i) => { for (let j = 0; j < n; j++) { pos.set([p.x - rs.n.x * HOVER, p.y - rs.n.y * HOVER, p.z - rs.n.z * HOVER], (i * n + j) * 3); rnd.set([R() * 6.283, 0.25 + 0.75 * R(), R()], (i * n + j) * 3); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aR', new T.BufferAttribute(rnd, 3));
    const dust = new T.Points(g, new T.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx, uN: { value: rs.n }, uA: { value: rs.D }, uB: { value: rs.Tn }, uC: { value: hdr('#dff4ff', 1.6) } }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false,
      vertexShader: `attribute vec3 aR; uniform float uT, uPx; uniform vec3 uN, uA, uB; varying float vA;
        void main() { float f = fract(aR.z + uT * (.04 + .05 * aR.y)), r = mix(20., 9., f) * aR.y, a = aR.x + f * 2.5; // rising, drawn in, turning
          vec4 mv = viewMatrix * vec4(position + uN * (f * ${H.toFixed(1)}) + (uA * cos(a) + uB * sin(a)) * r, 1.);
          gl_PointSize = clamp((.5 + aR.y) * 420. * uPx / -mv.z, 1., 7. * uPx); vA = smoothstep(0., .1, f) * smoothstep(1., .85, f) * smoothstep(3200., 1600., -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform vec3 uC; varying float vA; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uC * vA * pow(max(1. - r, 0.), 1.5), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    dust.frustumCulled = false; dust.renderOrder = 5; w.scene.add(dust);
    k = 0; for (const p of sites) { m4.compose(p, spin.copy(tilt).multiply(turn.setFromAxisAngle(new V(0, 1, 0), k++ * 1.9)), one); red.push(new V(0, 75.5, 0).applyMatrix4(m4)); for (const sd of [-1, 1]) white.push(new V(sd * 52, 31, 0).applyMatrix4(m4)); }
  }
  kit.lights(w, red, '#ff3344', 5, 2.6, 1); kit.lights(w, white, '#eaf4ff', 4, 2.2, 0);

  // ---- traffic: ice haulers crossing the sheet a kilometre or more away, each a white light with a red one winking behind
  {
    const n = 16, R = w.rand, pos = new Float32Array(n * 6), run = new Float32Array(n * 6), tag = new Float32Array(n * 6), dir = new V();
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, r = 900 + R() * 3200, b = a + 1.57 + (R() - 0.5), len = 2500 + R() * 3500; rs.at(Math.cos(a) * r + 300, Math.sin(a) * r + 800, 30 + R() * 90, P);
      dir.copy(rs.D).multiplyScalar(Math.cos(b)).addScaledVector(rs.Tn, Math.sin(b)).multiplyScalar(len);
      for (let j = 0; j < 2; j++) { pos.set([P.x, P.y, P.z], (i * 2 + j) * 3); run.set([dir.x, dir.y, dir.z], (i * 2 + j) * 3); tag.set([R(), (22 + R() * 30) / len, j], (i * 2 + j) * 3); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aRun', new T.BufferAttribute(run, 3)); g.setAttribute('aTag', new T.BufferAttribute(tag, 3));
    const m = new T.Points(g, new T.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx }, transparent: true, depthWrite: false, blending: kit.ADD, fog: false,
      vertexShader: `attribute vec3 aRun, aTag; uniform float uT, uPx; varying vec3 vC;
        void main() { float f = fract(aTag.x + uT * aTag.y) - .5 - aTag.z * 26. / length(aRun), red = aTag.z; // the red light rides 26 m behind the white
          vec4 mv = viewMatrix * vec4(position + aRun * f, 1.); gl_PointSize = clamp(1500. * uPx / -mv.z, 1.5 * uPx, 5. * uPx);
          vC = mix(vec3(1.9, 2.1, 2.4), vec3(2.6, .25, .3) * step(.5, fract(uT * 1.3 + aTag.x * 7.)), red) * smoothstep(.5, .44, abs(f)) * smoothstep(7000., 4000., -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * pow(max(1. - r, 0.), 1.5), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    m.frustumCulled = false; m.renderOrder = 5; w.scene.add(m);
  }
}

// The gantries are harvester hoops too: the deck runs through them, with a pod either side.
export function arch(w, g, wd, kit) {
  const { alloy, lampM, hoop } = made.get(w), [gh, gl] = hoop(wd + 17), T = THREE;
  const ring = kit.add(g, gh, alloy); ring.position.y = 4; ring.castShadow = true; kit.add(g, gl, lampM).position.y = 4;
  for (const sd of [-1, 1]) { const pod = kit.add(g, kit.tint(new T.CapsuleGeometry(4.2, 12, 6, 14).rotateX(Math.PI / 2), '#d8dce4'), alloy); pod.position.set(sd * (wd + 24.5), 4, 0); pod.castShadow = true; }
}
