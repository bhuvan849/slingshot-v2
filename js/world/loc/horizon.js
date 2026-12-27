// Event Horizon: a circuit round a supermassive black hole at the heart of a galaxy. The hole sits at the world
// origin with its accretion disc in the plane y = 0; the deck circles it 600 to 1000 m out and 45 to 165 m above
// the disc, so the lap is flown over a slowly turning sea of fire with the hole always on the right.
//
// The hole is drawn by tracing each pixel's light ray backward through curved space (section "the hole" below):
// that one calculation gives the black shadow, the far side of the disc bent up over the top and under the bottom,
// the thin photon ring, and the star field behind pulled into arcs, and it is right from every point of the lap.
import * as THREE from 'three';
import { fbm2, smooth } from '../../util.js';

export const look = {
  top: '#020308', mid: '#05060d', hor: '#150b0a', low: '#040306', sun: '#ffd9ae', sunDir: [0, 0.3, -0.95], sunK: 2.6, amb: 0.9, skyFill: '#1c2a44', groundFill: '#9a4416',
  stars: 1.25, band: 0, neb: 0, haze: 0, disc: 0, fog: 0.00016, fogc: '#2a1208', fogY: 20, fogH: 0.006, envK: 1, expo: 1,
  track: '#0b0c12', edge: '#8fe4ff', glow: '#62d2ff', pad: '#45f2b4', prop: '#3c3a44', rock: '#4a4038', deckRough: 0.16, deckMetal: 0.55, deckMirror: 0.85,
  ambient: { color: '#ffb36b', size: 0.15, count: 420, drift: [0.4, -0.1, 0.3], twinkle: 1, glow: 2.2, box: 150 },
  ui: '#1b1118', ink: '#fdf3e6', accent: '#ff9a3c', on: '#1e0b00',
};

// ------------------------------------------------------------------------------------------------ the hole
// Lengths in the shaders are in units of RS, the hole's Schwarzschild radius, so the physics reads as in a textbook:
// event horizon at 1, photon sphere at 1.5, the shadow's edge at an impact parameter of about 2.6.
const RS = 110; // metres
const RIN = 2.9, ROUT = 10.2; // accretion disc: inner edge (just inside the last stable orbit) and ragged outer edge
const RB = 7, RA = 3; // light bends inside RB (at full strength inside RA); beyond RB rays are straight lines
const SPIN = 0.95; // how fast the disc, and everything in orbit, goes round: radians per second at radius RS, falling off as radius to the power -1.5
const GALAXY = new THREE.Vector3(0.14, 0.985, -0.09).normalize(); // pole of the galactic plane

const CONSTS = `const float RIN = ${RIN.toFixed(2)}, ROUT = ${ROUT.toFixed(2)}, RB = ${RB.toFixed(2)}, RA = ${RA.toFixed(2)};`;

// The sky. baseSky repeats the gradient and stars of kit.sky exactly (so the bent sky joins the real one without a
// seam); deepSky is this world's own layer: the band of the galaxy (we are at its heart, so the band lies along the
// horizon and is always behind the hole) with its dust rift, and a few bright foreground stars. The band's clouds
// and dust are painted once into a small texture in galactic longitude and latitude (see galaxyTexture).
// pts fades the point-like stars where the hole squeezes the sky so hard that they would only flicker.
const SKY = `
uniform vec3 uTop, uMid, uHor, uLow; uniform mat3 uGalM; uniform float uStars; uniform vec4 uHero[4]; uniform vec3 uHeroC[4]; uniform sampler2D tDisc, tGal;
vec3 baseSky(vec3 d, float pts) {
  float y = d.y; vec3 c = mix(uHor, uMid, smoothstep(0., .3, y)); c = mix(c, uTop, smoothstep(.22, .85, y)); c = mix(c, uLow, smoothstep(0., -.35, y));
  vec3 q = d * 170., i = floor(q), f = fract(q) - .5; float h = hs(i), tw = .8 + .2 * sin(uT * 2.5 + h * 90.);
  c += mix(vec3(1., .86, .72), vec3(.78, .88, 1.), hs(i + 7.)) * step(.982, h) * smoothstep(.34, 0., length(f)) * uStars * (.5 + 1.6 * hs(i + 3.)) * tw * smoothstep(-.25, .25, y + .25) * pts;
  q = d * 420.; i = floor(q); f = fract(q) - .5; h = hs(i); c += vec3(.9, .93, 1.) * step(.975, h) * smoothstep(.3, 0., length(f)) * uStars * .45 * smoothstep(-.2, .3, y + .25) * pts;
  return c;
}
vec3 deepSky(vec3 d, float pts) {
  vec3 c = vec3(0.), g = uGalM * d; float lat = g.y, l2 = lat * lat, band = exp(-l2 * 46.) + .28 * exp(-l2 * 7.);
  if (band > .01) {
    vec3 gt = textureLod(tGal, vec2(atan(g.z, g.x) / 6.2832, lat / 1.2 + .5), 0.).rgb; // clouds of stars, dust, warm or cool
    float rift = smoothstep(.46, .74, gt.g) * exp(-l2 * 20.); // dust lies along the middle of the band
    c += mix(vec3(.6, .72, 1.), vec3(1., .86, .68), clamp(band * .7 + gt.b * .6 - .25, 0., 1.)) * band * (.5 + 1.1 * gt.r * gt.r) * (1. - .85 * rift) * .052;
    vec3 q = d * 300., i = floor(q), f = fract(q) - .5; float h = hs(i);
    c += mix(vec3(1., .85, .7), vec3(.8, .9, 1.), hs(i + 5.)) * step(1. - .07 * min(band, 1.), h) * smoothstep(.36, 0., length(f)) * (.4 + 1.3 * hs(i + 2.)) * (1. - .7 * rift) * pts;
  }
  { // kit.sky thins its stars below the horizon (it expects ground there); this is open space, so fill them in
    vec3 q = d * 190. + 40., i = floor(q), f = fract(q) - .5; float h = hs(i);
    c += vec3(.92, .94, 1.) * step(.984, h) * smoothstep(.33, 0., length(f)) * (.4 + 1.4 * hs(i + 3.)) * uStars * smoothstep(.15, -.35, d.y) * pts; }
  for (int k = 0; k < 4; k++) { // bright stars: a small hot disc and a tight halo
    float s = max(dot(d, uHero[k].xyz), 0.), w2 = uHero[k].w;
    c += uHeroC[k] * (smoothstep(w2, w2 * .35, 2. * (1. - s)) * 4. + pow(s, 6000.) * .4); }
  return c;
}`;
// Which pixels the ray tracer takes over: the ray must reach the ball of radius RB somewhere in front of this
// camera's clip plane (in the deck's mirror that plane is the deck itself). Leaves ro, rd, bq, r0, tn, t0, t1 set.
const HIT = `
  vec3 ro = cameraPosition / uRS, rd = normalize(vW - cameraPosition);
  float bq = dot(ro, rd), r0 = dot(ro, ro), dq = bq * bq - r0 + RB * RB, tn = 0., t0 = 0., t1 = -1.;
  mat4 pv = projectionMatrix * viewMatrix;
  if (dq > 0.) { vec4 c0 = pv * vec4(cameraPosition, 1.), cd = pv * vec4(rd, 0.); float sq = sqrt(dq);
    tn = cd.z + cd.w > 1e-6 ? max(-(c0.z + c0.w) / (cd.z + cd.w), 0.) / uRS : 0.; t0 = max(-bq - sq, tn); t1 = -bq + sq; }
  bool lensed = t1 > t0;`;

// Light given off by the accretion disc where a ray meets its plane.
// The gas is drawn as fibres that follow its streamlines: a one-dimensional noise (texture channel A) read at three
// scales along the radius gives rings within rings, and slow two-dimensional fields (R, G) push the radius in and out
// so the rings wander, merge and part like a real flow. Those fields, and the bright knots (B), are dragged round at
// each radius' own orbital rate; because inner orbits are faster they would wind up for ever, so two copies are
// cross-faded, each restarting in turn.
//   p: the point, in RS, y = 0     eye: unit vector from there toward the viewer     foot: width of one pixel there
const DISC = `
uniform float uSpin, uCyc; uniform vec2 uRip;
vec3 heat(float t) { t = max(t, 0.); return vec3(1., min(.82 * pow(t, 1.7), 1.), min(.62 * pow(t, 3.6), 1.2)); } // glowing gas: red, orange, gold, white, blue-white
vec4 disc(vec3 p, vec3 eye, float foot) {
  float rho = length(p.xz); if (rho < RIN || rho > ROUT) return vec4(0.);
  float v = (rho - RIN) / (ROUT - RIN), ang = atan(p.z, p.x) / 6.2832, mu = max(abs(eye.y), .04);
  // The patch of disc one pixel sees is long and thin at a glancing angle. Its width along the radius (wv) and
  // round the hole (wu), in texels, picks the texture detail: the fibres vary along the radius only, so that one
  // number filters them exactly and no costly anisotropic lookups are needed.
  vec2 e = eye.xz, rh = p.xz / rho; float el = length(e); e = el > 1e-4 ? e / el : rh;
  float er = dot(e, rh), et = e.x * rh.y - e.y * rh.x, lmaj = foot / mu;
  float wv = length(vec2(er * lmaj, et * foot)) / (ROUT - RIN) * 256., wu = length(vec2(et * lmaj, er * foot)) / (rho * 6.2832) * 256.;
  float l1 = log2(max(wv, .01)), lf = log2(max(max(wv, wu), .01));
  float om = uSpin * pow(rho, -1.5) * uCyc / 6.2832; // turns per flow cycle at this radius
  float cyc = uT / uCyc, pa = fract(cyc), wb = abs(pa * 2. - 1.), nrm = inversesqrt(wb * wb + (1. - wb) * (1. - wb));
  vec2 ua = vec2(ang + om * pa + floor(cyc) * .618, v), ub = vec2(ang + om * fract(cyc + .5) + floor(cyc + .5) * .618 + .37, v);
  vec3 fl = .5 + (mix(textureLod(tDisc, ua, lf).rgb, textureLod(tDisc, ub, lf).rgb, wb) - .5) * nrm; // streamline push (coarse, fine) and knots
  float vv = v + (fl.r - .5) * .085 + (fl.g - .5) * .016;
  float n1 = textureLod(tDisc, vec2(.13, vv), l1).a, n2 = textureLod(tDisc, vec2(.37, vv * 5.3), l1 + 2.41).a, n3 = l1 < 3.2 ? textureLod(tDisc, vec2(.71, vv * 29.), l1 + 4.86).a : .5;
  float thread = n1 * (.45 + n2) * (.5 + n3) * .78; // 0 .. about 1.7: mostly low, with bright threads
  // How much gas. Two kinds: broad thin sheets that glow dull red, and bright threads within them. Near the hole
  // they pack into one dense blazing band; further out the sheets tear and the threads break into separate lengths.
  float sparse = smoothstep(3.4, 7.8, rho), thr = mix(.04, .38, sparse);
  float sheet = smoothstep(.28, .72, n1 * .72 + fl.b * .45), seg = smoothstep(.22, .6, fl.b + (n2 - .5) * .45);
  float th = smoothstep(thr, thr + .5, thread) * mix(1., seg, sparse);
  float edge = smoothstep(RIN, RIN + .16, rho) * (1. - smoothstep(ROUT - 2.6, ROUT, rho));
  float ts = sheet * mix(.9, .2, sparse) * edge, tt = th * mix(3.2, 1.5, sparse) * edge;
  float a = 1. - exp(-(ts + tt) / mu); // seen edge-on there is more gas in the line of sight
  float glowing = (ts * .22 + tt * (.5 + 1.7 * thread * thread)) / max(ts + tt, 1e-4); // threads outshine the sheets
  // the gas orbits at a good fraction of light speed: brighter and bluer where it comes toward the viewer, dimmer and redder where it goes away
  vec3 vel = vec3(p.z, 0., -p.x) / rho; float beta = min(.56, .6 * inversesqrt(max(rho - 1., .5)));
  float shift = sqrt(1. - beta * beta) / (1. - beta * dot(vel, eye)) * sqrt(1. - 1. / rho);
  float hot = pow(RIN / rho, .7) * shift * (.5 + .55 * min(glowing, 1.3) + .15 * fl.b);
  vec2 rp = (rho - uRip) * 3.2; float wave = exp(-rp.x * rp.x) + exp(-rp.y * rp.y); // a time ripple passing through (see ripples)
  vec3 c = heat(hot * (1. + .12 * wave)) * mix(pow(RIN / rho, 2.), 1., .15) * shift * shift * 1.32 * glowing * (.7 + .8 * fl.b * fl.b) * (1. + .9 * wave);
  return vec4(c * a, a);
}`;

// The ray tracer, drawn on the far side of a ball of radius RB round the hole: every pixel whose ray enters the
// region where light bends. The ray is a straight line up to the ball, is stepped along its curved path inside
// (the exact photon path round a non-rotating black hole, eased to nothing between RA and RB), and is straight again
// after it. Each time it pierces the disc's plane it collects the light there; a ray that escapes shows the sky in
// the direction it leaves in; one that reaches the horizon shows nothing.
const LENS = HIT + `
  if (!lensed) discard;
  float px = max(length(dFdx(rd)), length(dFdy(rd))); // the angle one pixel covers
  vec3 col = vec3(0.); float tr = 1., zt = -1.; // light gathered, the share of what lies behind that still gets through, and how far away the first solid thing is
  // 1. straight to the ball: the near side of the outer disc
  float tp = -ro.y / (abs(rd.y) > 1e-5 ? rd.y : 1e-5);
  if (tp > tn && tp < t0) { vec4 d = disc(ro + rd * tp, -rd, px * tp); col += d.rgb; tr *= 1. - d.a; if (d.a > .4) zt = tp; }
  // 2. the bent path. Acceleration -1.5 h^2 x / r^5 (h: angular momentum of the ray) traces a photon's true path.
  vec3 p = ro + rd * t0, v = rd, hv = cross(p, v); float h2 = dot(hv, hv), r2 = dot(p, p), r = sqrt(r2), tt = t0, glow = 0., trRing = -1.;
  vec3 a = -1.5 * h2 * p / (r2 * r2 * r) * (1. - smoothstep(RA, RB, r)), pmin = p; float rmin = r; bool gone = true;
  for (int i = 0; i < STEPS; i++) {
    if (tr < .004) break; // the disc in front is solid here: nothing behind it shows
    float dt = uDt * r; vec3 pn = p + v * dt + a * (.5 * dt * dt); float n2 = dot(pn, pn), rn = sqrt(n2);
    vec3 an = -1.5 * h2 * pn / (n2 * n2 * rn) * (1. - smoothstep(RA, RB, rn)), vn = v + (a + an) * (.5 * dt);
    if (p.y * pn.y < 0. && tr > .004) { // through the disc's plane
      float f = p.y / (p.y - pn.y); vec3 pc = mix(p, pn, f); pc.y = 0.; vec4 d = disc(pc, -normalize(mix(v, vn, f)), px * (tt + dt * f));
      col += d.rgb * tr; tr *= 1. - d.a; if (d.a > .4 && zt < 0.) zt = tt + dt * f; }
    float lin = max(1. - abs(rn - 1.5) * 2.8, 0.); glow += lin * lin * dt; // time spent circling at the photon sphere
    if (trRing < 0. && rn < 2.4) trRing = tr;
    tt += dt; p = pn; v = vn; a = an; r = rn; if (r < rmin) { rmin = r; pmin = p; }
    if (r < 1.03) break;
    if (r > RB && dot(p, v) > 0.) { gone = false; break; }
  }
  if (trRing < 0.) trRing = tr;
  vec3 sky = vec3(0.);
  if (!gone) {
    vec3 vd = normalize(v); float tq = -p.y / (abs(vd.y) > 1e-5 ? vd.y : 1e-5);
    if (tq > 0. && tr > .004) { // 3. straight on from the ball: the far side of the outer disc
      vec3 hp = p + vd * tq; if (dot(hp.xz, hp.xz) > RB * RB) { vec4 d = disc(hp, -vd, px * (tt + tq)); col += d.rgb * tr; tr *= 1. - d.a; if (d.a > .4 && zt < 0.) zt = tt + tq; } }
    float pts = smoothstep(-.35, .75, dot(rd, vd)); if (tr > .004) sky = baseSky(vd, pts) + deepSky(vd, pts);
  }
  // the photon ring: light that circled the hole before escaping piles up into a thin bright line at the shadow's edge
  vec3 vr = vec3(pmin.z, 0., -pmin.x) / max(length(pmin.xz), .01);
  col += vec3(1., .84, .62) * smoothstep(1.1, 4.2, glow) * (1. + .7 * dot(vr, -rd)) * 2.4 * trRing;
  // Depth, so that things in front of the hole hide it and it hides things behind. Close round the shadow, where
  // the view is bent hardest, everything behind the hole is hidden (dithered out at the rim of that zone).
  float bimp = sqrt(max(r0 - bq * bq, 0.)), tl = r0 / max(-bq, 1e-3), dith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  if ((gone || (bq < 0. && bimp < 3.9 * (.86 + .14 * dith))) && (zt < 0. || zt > tl)) zt = tl;
  float depth = 1.; if (zt > 0.) { vec4 cp = pv * vec4(cameraPosition + rd * zt * uRS, 1.); depth = clamp(cp.z / cp.w * .5 + .5, 0., 1.); }
  gl_FragDepth = depth;
  float e = gone ? 1. : 1. - smoothstep(.86 * RB, RB, bimp); // at the rim of the ball the bent sky hands over to the real one
  gl_FragColor = vec4(col + tr * e * sky, 1. - tr * (1. - e));`;

// The rest of the disc, outside the ball: a flat ring whose pixels are lit where their (straight) rays meet it.
const RING = HIT + `
  if (lensed) discard; // the ray tracer draws this pixel
  float px = max(length(dFdx(rd)), length(dFdy(rd)));
  vec3 p = vW / uRS; vec4 d = disc(vec3(p.x, 0., p.z), -rd, px * length(p - ro)); if (d.a < .004) discard;
  gl_FragColor = d;`;

// This world's own sky layer, added over kit.sky everywhere the ray tracer does not paint the sky itself.
const DEEP = HIT + `
  if (uLens > .5 && lensed && r0 - bq * bq < RB * RB * .73) discard; // (.73 = .855 squared: inside the rim where the two skies are blended)
  gl_FragColor = vec4(deepSky(rd, 1.), 1.);`;

// The galaxy's band as seen from its centre: u is galactic longitude (wraps), v latitude from -0.6 to 0.6 (as a sine).
//   R: clouds of unresolved stars    G: dust    B: where the light is warm (old stars) rather than cool
function galaxyTexture() {
  const W = 384, H = 96, px = new Uint8Array(W * H * 4), K = 13;
  const paint = (x, y, o) => { // noise pulled about by a slower noise, which gives wisps rather than blobs
    const wx = fbm2(x * 0.5 + 3, y * 0.5 + 1, 3) - 0.5, wy = fbm2(x * 0.5 + 9, y * 0.5 + 5, 3) - 0.5;
    o[0] = fbm2(x + wx * 2.2, y + wy * 2.2, 5); o[1] = fbm2(x * 0.7 + wy * 3 + 20, y * 0.7 + wx * 3 + 7, 4); o[2] = fbm2(x * 0.35 + 40, y * 0.35 + 13, 2);
  };
  const a = [0, 0, 0], b = [0, 0, 0], stretch = (v, k) => Math.min(255, Math.max(0, ((v - 0.47) * k + 0.5) * 255));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, x = u * 4.9 * K, y = (j / H) * K, t = smooth(0.86, 1, u), k = (j * W + i) * 4; // 4.9: the band is that many times longer than this strip is high
    paint(x, y, a); if (t > 0) { paint(x - 4.9 * K, y, b); for (let c = 0; c < 3; c++) a[c] += (b[c] - a[c]) * t; } // blend into the start so that longitude wraps
    px[k] = stretch(a[0], 2.6); px[k + 1] = stretch(a[1], 2.4); px[k + 2] = stretch(a[2], 3); px[k + 3] = 255;
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// The disc's texture. It wraps in both directions; u runs round the hole and v outward.
//   R, G: slow fields that push the streamlines in and out (coarse and fine)    B: bright knots, long in the flow direction
//   A: noise along the radius only, the same all the way round: the rings that the fibres are made of
function discTexture(w) {
  const W = 256, H = 256, rand = w.rand, px = new Uint8Array(W * H * 4);
  const lattice = (nx, ny) => { // smooth noise on a grid of nx by ny random values that repeats at the edges
    const g = new Float32Array(nx * ny); for (let i = 0; i < g.length; i++) g[i] = rand();
    return (u, v) => { const x = u * nx, y = v * ny, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), i0 = x0 % nx, i1 = (i0 + 1) % nx, j0 = y0 % ny, j1 = (j0 + 1) % ny;
      return (g[j0 * nx + i0] * (1 - sx) + g[j0 * nx + i1] * sx) * (1 - sy) + (g[j1 * nx + i0] * (1 - sx) + g[j1 * nx + i1] * sx) * sy; };
  };
  const r1 = lattice(4, 3), r2 = lattice(10, 6), g1 = lattice(22, 12), g2 = lattice(46, 26), b1 = lattice(26, 9), b2 = lattice(70, 20), a1 = lattice(1, 11), a2 = lattice(1, 31), a3 = lattice(1, 84);
  const cont = (x, k) => Math.min(1, Math.max(0, (x - 0.5) * k + 0.5)) * 255;
  const rings = new Float32Array(H); for (let j = 0; j < H; j++) { const v = j / H; rings[j] = cont(a1(0, v) * 0.42 + a2(0, v) * 0.34 + a3(0, v) * 0.24, 2.3); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H, k = (j * W + i) * 4;
    px[k] = cont(r1(u, v) * 0.6 + r2(u, v) * 0.4, 2); px[k + 1] = cont(g1(u, v) * 0.6 + g2(u, v) * 0.4, 2); px[k + 2] = cont(b1(u, v) * 0.6 + b2(u, v) * 0.4, 2.2); px[k + 3] = rings[j];
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------------------------------------ scenery lit by the hole
// The scene's key light travels with the camera's ship: right for the deck and the ships on it, but it would light
// a wreck two kilometres off from the wrong side. So the scenery has its own small lighting model: every surface is
// lit from the hole, and from the glowing disc beneath it, wherever it stands. Options (shader #defines):
//   ORBIT    instances circle the hole (aOrb, aTum per instance)    INFALL  ... and spiral into it
//   PANELS   hull plating    WINDOWS  rows of lit windows    RINGSPACE  plating laid out round a ring instead of along x, y, z
const LIT_VERT = `
attribute vec3 color;
#ifdef ORBIT
attribute vec4 aOrb, aTum; uniform float uOrbK;
vec3 turn(vec3 q, vec3 ax, float a) { return q * cos(a) + cross(ax, q) * sin(a) + ax * dot(ax, q) * (1. - cos(a)); }
#endif
uniform float uT; varying vec3 vW, vN, vO, vOn, vCol; varying vec2 vUv;
void main() {
  vUv = uv; vO = position; vOn = normal; vCol = color; vec3 q = position, n = normal;
#ifdef USE_INSTANCING
  q = (instanceMatrix * vec4(q, 1.)).xyz; n = mat3(instanceMatrix) * n;
#endif
#ifdef ORBIT
  // each piece tumbles about its own axis and circles the hole at the rate of its orbit (faster further in)
  float ta = uT * aTum.w; q = turn(q, aTum.xyz, ta); n = turn(n, aTum.xyz, ta); vCol *= .55 + .9 * fract(aOrb.y * 13.7);
#ifdef INFALL
  // aOrb: starting radius, phase, seconds of fall before it starts again, metres per second inward
  float tau = mod(uT + aOrb.y * 37., aOrb.z), rr = aOrb.x - aOrb.w * tau;
  float ang = aOrb.y - uOrbK * 2. / aOrb.w * (inversesqrt(rr) - inversesqrt(aOrb.x)); // the angle turned so far: the orbital rate summed up as it quickens on the way in
  q *= smoothstep(0., 5., tau) * smoothstep(aOrb.z, aOrb.z - 5., tau);
  q += vec3(rr * cos(ang), (fract(aOrb.y * 7.31) - .5) * 36., rr * sin(ang));
#else
  // aOrb: radius, phase, tilt of the orbit, direction of its tilt
  float ang = aOrb.y - uT * uOrbK * pow(aOrb.x, -1.5); vec3 c = vec3(cos(ang), 0., sin(ang));
  c = vec3(c.x, c.z * sin(aOrb.z), c.z * cos(aOrb.z)); q += aOrb.x * vec3(c.x * cos(aOrb.w) + c.z * sin(aOrb.w), c.y, c.z * cos(aOrb.w) - c.x * sin(aOrb.w));
#endif
#endif
  vec4 wp = modelMatrix * vec4(q, 1.); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const LIT_FRAG = `
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 toH = vec3(0., 40., 0.) - vW; float d2 = dot(toH, toH); vec3 L = toH * inversesqrt(d2), V = normalize(cameraPosition - vW);
  float fall = clamp(8e5 / (d2 + 2.5e5), .42, 2.2); // brighter near the hole, but never dark far from it
  float nl = dot(n, L), diff = smoothstep(-.25, 1., nl), under = (.5 - .5 * n.y) * smoothstep(1350., 800., length(vW.xz)) * smoothstep(420., 60., abs(vW.y));
  vec3 alb = vCol, po = vO, pn = vOn; float gloss = uGloss;
#ifdef RINGSPACE
  { float pr = length(vO.xz); vec2 pd = vO.xz / pr; po = vec3(atan(vO.x, vO.z) * uRingR, vO.y, pr); pn = vec3(vOn.x * pd.y - vOn.z * pd.x, vOn.y, dot(vOn.xz, pd)); }
#endif
#ifdef PANELS
  { vec3 pq = po * uPanel, pf = abs(fract(pq) - .5), an = abs(pn), ps = smoothstep(.45, .49, pf); float far = smoothstep(.5, .1, max(fwidth(pq.x), max(fwidth(pq.y), fwidth(pq.z)))); // plating fades out before it can shimmer
    float seam = max(max(ps.x * (1. - an.x), ps.y * (1. - an.y)), ps.z * (1. - an.z)) * far; vec3 cell = floor(pq + pn * .5);
    alb *= mix(1., .7 + .55 * hs(cell), far) * (1. - .6 * seam); gloss *= .3 + 1.4 * hs(cell + 3.); }
#endif
  vec3 c = alb * (uKey * diff * fall + uEmber * under * .3 + uCool) + uKey * pow(max(dot(n, normalize(L + V)), 0.), 70.) * gloss * fall * step(0., nl);
#ifdef WINDOWS
  { vec2 wq = vec2(abs(pn.x) > abs(pn.z) ? po.z : po.x, po.y) * uWinS, wf = fract(wq); float near = smoothstep(1.2, .4, max(fwidth(wq.x), fwidth(wq.y)));
    float on = step(uWinOn, hs(vec3(floor(wq), 7.))) * step(.22, wf.x) * step(wf.x, .78) * step(.3, wf.y) * step(wf.y, .72) * (.75 + .25 * sin(uT * 3. + floor(wq.x) * 9.));
    c += uWin * step(abs(pn.y), .5) * mix((1. - uWinOn) * .24, on, near); } // too far to tell windows apart, the wall just glows by the same amount
#endif
#ifdef RINGSPACE
  { float sw = max(1.3, 1.6 * fwidth(po.y)); c += uWin * .55 * smoothstep(sw, sw * .2, abs(abs(po.y) - 37.)) * step(pn.z, -.5) * (1.3 / sw); } // a strip of light along each side of the ring's inner face (kept a pixel wide far off)
#endif
  float fd = length(cameraPosition - vW); c = mix(c, vec3(.05, .02, .012), 1. - exp(-fd * fd * 5e-8)); // far things sink into the glow of the dust
  gl_FragColor = vec4(c, 1.);`;
// o: { defines: [...], gloss, panel (plates per metre), win: [colour, per metre x, per metre y, share unlit], ringR, side, color }
function litMat(w, kit, o = {}) {
  const defines = {}; for (const d of o.defines || []) defines[d] = '';
  const u = { uKey: { value: kit.hdr('#ffc98a', 1.55) }, uEmber: { value: kit.C('#ff5a1e') }, uCool: { value: kit.C('#080d18') }, uGloss: { value: o.gloss ?? 0.5 }, uPanel: { value: o.panel ?? 0.1 }, uRingR: { value: o.ringR ?? 1 },
    uWin: { value: kit.hdr(o.win?.[0] || '#9fe8ff', 2) }, uWinS: { value: new THREE.Vector2(o.win?.[1] ?? 0.2, o.win?.[2] ?? 0.2) }, uWinOn: { value: o.win?.[3] ?? 0.6 }, uOrbK: { value: SPIN * Math.pow(RS, 1.5) } };
  return kit.glowMat(w, LIT_FRAG, u, { vert: LIT_VERT, pre: 'varying vec3 vOn, vCol; uniform vec3 uKey, uEmber, uCool, uWin; uniform vec2 uWinS; uniform float uGloss, uPanel, uRingR, uWinOn;', p: { defines, side: o.side ?? THREE.FrontSide } });
}
// small helpers for building hulls out of plain shapes, each painted one colour
const rotated = (g, rx, ry, rz) => (rx || ry || rz ? g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))) : g);
const box = (kit, col, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) => kit.tint(rotated(new THREE.BoxGeometry(sx, sy, sz), rx, ry, rz).translate(x, y, z), col);
const cyl = (kit, col, r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, sides = 10) => kit.tint(rotated(new THREE.CylinderGeometry(r0, r1, h, sides), rx, ry, rz).translate(x, y, z), col);
const faceted = (g) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; };

// Debris: thousands of rocks, hull plates and girders in orbit, moved entirely in the vertex shader. Two swarms:
// one lying in the disc and spiralling into the hole, one on tilted orbits inside and outside the circuit's own radii.
// The deck is never nearer the hole than 590 m or further than 1035 m, and never lower than 40 m above the disc; the
// swarms keep to within 18 m of the disc's plane, or to orbits smaller than 545 m or larger than 1075 m.
function debris(w, kit) {
  const T = THREE, R = w.rand, q = w.q, shapes = [
    [faceted(kit.tint(kit.lump(1, 1, 0.75), '#4a4038')), 1],
    [faceted(kit.tint(new T.OctahedronGeometry(1, 0).scale(0.4, 1.5, 0.65), '#5a5450')), 1],
    [kit.merged([box(kit, '#2a3a55', 2.6, 0.1, 1.5, 0, 0, 0), box(kit, '#6a6660', 2.8, 0.16, 0.12, 0, 0, 0.78), box(kit, '#6a6660', 2.8, 0.16, 0.12, 0, 0, -0.78)]), 1.4], // a torn-off solar panel
    [kit.merged([box(kit, '#5e5850', 0.34, 0.34, 8, 0.7, 0, 0), box(kit, '#5e5850', 0.34, 0.34, 8, -0.7, 0, 0), ...[-3, -1, 1, 3].map((z) => box(kit, '#4c4842', 1.5, 0.2, 0.2, 0, 0, z, 0, 0.5, 0))]), 1], // a length of girder
  ];
  const mats = { fall: litMat(w, kit, { defines: ['ORBIT', 'INFALL'], gloss: 0.7, side: T.DoubleSide }), tilt: litMat(w, kit, { defines: ['ORBIT'], gloss: 0.7, side: T.DoubleSide }) };
  const swarm = (geo, mat, n, each) => {
    const m = new T.InstancedMesh(geo.clone(), mat, n), orb = new Float32Array(n * 4), tum = new Float32Array(n * 4), d = new T.Object3D(), ax = new T.Vector3();
    for (let i = 0; i < n; i++) {
      const k = each(orb, i * 4); d.rotation.set(R() * 6.3, R() * 6.3, R() * 6.3); d.scale.set(k * (0.6 + R() * 0.8), k * (0.6 + R() * 0.8), k * (0.6 + R() * 0.8)); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      ax.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); tum.set([ax.x, ax.y, ax.z, (0.15 + R() * 0.7) / Math.sqrt(k)], i * 4); // big pieces turn slowly
    }
    m.geometry.setAttribute('aOrb', new T.InstancedBufferAttribute(orb, 4)); m.geometry.setAttribute('aTum', new T.InstancedBufferAttribute(tum, 4));
    m.frustumCulled = false; w.scene.add(m);
  };
  shapes.forEach(([geo, size], i) => {
    // in the disc, drifting inward: start radius, phase, seconds until it starts again, inward speed
    swarm(geo, mats.fall, [900, 700, 380, 260][i] * (q + 1) / 3 | 0, (o, j) => { const r0 = 560 + R() * 600, vin = 4 + R() * 7, life = Math.min(60 + R() * 60, (r0 - 345) / vin); o.set([r0, R() * 6.283, life, vin], j); return size * (0.5 + R() * R() * 5.5); });
    // on tilted orbits: a tight cloud round the hole, and a wide loose halo beyond the circuit (clear of the Crown at 1280 m)
    swarm(geo, mats.tilt, [520, 400, 240, 180][i] * (q + 1) / 3 | 0, (o, j) => {
      const inner = R() < 0.36, belt = !inner && R() < 0.6, r = inner ? 330 + R() * 215 : belt ? 1075 + R() * 120 : 1370 + R() * R() * 700; // the belt rides just outside the circuit, near its height
      o.set([r, R() * 6.283, (R() - 0.5) * (inner ? 1.1 : belt ? 0.2 : 0.55), R() * 6.283], j); return size * (inner ? 0.6 + R() * R() * 6 : belt ? 1.5 + R() * R() * 9 : 2 + R() * R() * 16);
    });
  });
  // glowing dust riding just above and below the disc: the same orbits, drawn as points
  const n = [1500, 4000, 7000][q], pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set([330 + Math.pow(R(), 0.8) * 780, R() * 6.283, (R() - 0.5) * 2 * (4 + R() * 26)], i * 3); // radius, phase, height
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
  const dust = new T.Points(g, new T.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx, uOrbK: { value: SPIN * Math.pow(RS, 1.5) } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
    vertexShader: `uniform float uT, uPx, uOrbK; varying vec3 vC;
      void main() { float r = position.x, a = position.y - uT * uOrbK * pow(r, -1.5), tw = .6 + .4 * sin(uT * 2.3 + position.y * 40.);
        vec4 p = modelViewMatrix * vec4(r * cos(a), position.z, r * sin(a), 1.); gl_PointSize = clamp(260. * uPx / -p.z, 1., 5. * uPx);
        vC = mix(vec3(1., .82, .5), vec3(1., .34, .08), smoothstep(350., 950., r)) * tw * (1.2 + 1.6 * fract(position.y * 9.7)) * smoothstep(3., 14., -p.z) * smoothstep(3200., 1500., -p.z); gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * pow(max(1. - r, 0.), 1.6), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  dust.frustumCulled = false; dust.renderOrder = 2; w.scene.add(dust);
}

// Moored wreckage: splinters, hull slabs and girders made fast beside the circuit, most of them on the outside so the
// view of the hole stays open. These do not move. Each keeps at least 48 m between its furthest corner and the
// centre line of the lap (the flight corridor needs 45; the deck's edge is 18 m out).
function wreckage(w, kit) {
  const T = THREE, R = w.rand, lp = w.loop, P = lp.P, v = new T.Vector3();
  const slab = kit.merged([box(kit, '#6a6258', 2, 0.3, 1.2, 0, 0, 0), ...[-0.4, 0.4].map((z) => box(kit, '#4a443e', 2.06, 0.1, 0.1, 0, 0.2, z)), ...[-0.6, 0, 0.6].map((x) => box(kit, '#4a443e', 0.1, 0.1, 1.24, x, 0.2, 0))]); // hull plate with its stiffeners
  const mast = kit.merged([0.12, -0.12].flatMap((x) => [0.12, -0.12].map((z) => box(kit, '#5e5850', 0.035, 2, 0.035, x, 0, z))).concat([-0.8, -0.4, 0, 0.4, 0.8].map((y) => box(kit, '#4c4842', 0.3, 0.03, 0.3, 0, y, 0)))); // lattice mast
  const shapes = [faceted(kit.tint(new T.OctahedronGeometry(1, 0).scale(0.2, 1, 0.3), '#5c564e')), slab, mast];
  const spots = kit.around(w, { every: 14, tries: 4, r: [64, 420], pow: 1.7, flat: 0.8, keep: (sp) => {
    if (sp.zone === 'station' || sp.y < 24) return false; // not among the station's buildings, not down in the disc
    v.set(sp.x, sp.y, sp.z); const rad = v.length(); if (rad > 1195 && rad < 1365) return false; // the Crown turns through here
    let near = 1e9; for (let i = 0; i < lp.N; i += 3) near = Math.min(near, P[i].distanceToSquared(v)); sp.clear = Math.sqrt(near) - 48; // room for the piece
    const inside = Math.hypot(sp.x, sp.z) < Math.hypot(P[lp.idx(sp.s)].x, P[lp.idx(sp.s)].z) - 20; return sp.clear > 8 && (!inside || (sp.a < 0.16 && sp.clear < 60 && rad > 590)); // few, and small, on the hole's side
  } });
  const mat = litMat(w, kit, { defines: ['PANELS'], panel: 5, gloss: 0.6, side: T.DoubleSide }), lit = [];
  shapes.forEach((geo, i) => kit.instances(w, geo, mat, spots.filter((sp) => Math.floor(sp.b * 3) === i), (o, sp) => {
    const k = Math.min(sp.clear / 1.2, 7 + sp.c * sp.c * (i === 1 ? 44 : 60)); // (1.2: the slab's corners are that much further out than its nominal size) o.scale.setScalar(k); o.rotation.set((sp.a - 0.5) * 1.6, sp.rot, (sp.c - 0.5) * 1.6);
    if (k > 26 && sp.a > 0.5) lit.push(new T.Vector3(sp.x, sp.y, sp.z).add(new T.Vector3(0, i === 1 ? 0.3 : 1, 0).applyEuler(o.rotation).multiplyScalar(k)));
  }, { range: 2600, chunk: 700, receive: false }));
  kit.lights(w, lit, '#ff5a3c', 8, 2.3, 0.6); // a warning lamp on the biggest
}

// The Spires: two derelict relay towers moored outside the circuit. Each stands where the driver is looking on one
// of the two stretches that pass closest to the hole (there the hole is abeam, out of view, and the way ahead would
// otherwise be empty sky): dead ahead from lap fractions 0.2 to 0.3 and 0.6 to 0.66. They stand still, 60 m and more
// from the deck.
function spires(w, kit) {
  const T = THREE, parts = [], hull = '#6a6259', dark = '#3e3a36', pale = '#8a8276', beacons = [[0, 262, 0], [50, 60, 0], [-50, -105, 0], [0, -162, 0]];
  parts.push(cyl(kit, dark, 6, 10, 400, 0, 40, 0), cyl(kit, pale, 1.1, 1.1, 70, 5, 228, 0, 0, 0, 0.16)); // the column, and a bent aerial on top
  for (const [y, r, h] of [[176, 22, 32], [118, 16, 20], [22, 27, 40], [-58, 18, 24], [-128, 24, 34]]) parts.push(cyl(kit, hull, r, r, h, 0, y, 0, 0, 0, 0, 14), cyl(kit, pale, r + 2.5, r + 2.5, 3, 0, y + h / 2, 0, 0, 0, 0, 14)); // drums of rooms threaded on it
  for (const y of [60, -105]) parts.push(kit.tint(new T.TorusGeometry(48, 2.2, 5, 20).rotateX(Math.PI / 2).translate(0, y, 0), dark), box(kit, dark, 96, 1.6, 1.6, 0, y, 0, 0, 0.4, 0), box(kit, dark, 96, 1.6, 1.6, 0, y, 0, 0, 1.97, 0)); // docking rings on spokes
  parts.push(box(kit, '#2a3a55', 76, 0.8, 22, 64, 206, 0), box(kit, '#2a3a55', 76, 0.8, 22, -64, 206, 0, 0, 0, 0.5), box(kit, '#2a3a55', 40, 0.8, 22, -112, 160, 14, 0.6, 0.3, 1.2)); // solar wings: one whole, one sagging, one torn half adrift
  const geo = kit.merged(parts), mat = litMat(w, kit, { defines: ['PANELS', 'WINDOWS'], panel: 0.12, gloss: 0.6, win: ['#ffd9a0', 0.34, 0.3, 0.8], side: T.DoubleSide });
  for (const [u, x, h, k, rx, rz] of [[0.4, -118, 30, 1, -0.1, 0.17], [0.78, -118, 40, 0.85, 0.14, 0.12]]) {
    const g = new T.Group(); w.place(g, w.loop.L * u, x, h); g.rotateZ(rz); g.rotateX(rx); g.scale.setScalar(k); w.scene.add(g); kit.add(g, geo, mat).frustumCulled = false;
    g.add(kit.lights(w, beacons.map((b) => new T.Vector3(...b)), '#ff5a3c', 10, 2.4, 0.5));
  }
}

// The Crown: what is left of a ring habitat 2.5 km across that once circled the hole beyond the circuit. It is tilted,
// so it climbs overhead beside the start straight and dips under the disc's edge on the far side, and it still turns
// slowly about its own axis (which sweeps no new space: it always stays more than 230 m outside the deck).
function crown(w, kit) {
  const T = THREE, R = 1280, tilt = new T.Group(), spin = new T.Group(), parts = [], beacons = []; tilt.rotation.set(-0.27, 0, 0.05); tilt.add(spin); w.scene.add(tilt);
  // cross-section of the band, [outward from the ring's radius, along its axis]: a shallow channel open toward the hole
  const prof = [[-10, -48], [8, -48], [8, 48], [-10, 48], [-10, 40], [0, 40], [0, -40], [-10, -40], [-10, -48]].map(([r, y]) => new T.Vector2(R + r, y));
  const at = (g, a, r) => g.rotateY(a - Math.PI / 2).translate(r * Math.sin(a), 0, r * Math.cos(a)); // put a part built along +x (outward) at angle a round the ring
  for (const [a0, a1] of [[0.12, 0.7], [0.84, 1.2], [1.52, 2.56], [2.74, 2.96], [3.42, 4.48], [4.96, 5.62], [5.86, 6.12]]) { // the surviving lengths, in radians round the ring
    parts.push(kit.tint(faceted(new T.LatheGeometry(prof, Math.ceil((a1 - a0) * 30), a0, a1 - a0)), '#6e665c'));
    for (let a = a0 + 0.02, i = 0; a < a1 - 0.015; a += 0.052, i++) { // ribs outside the band, a mast on every third, a beacon on each mast
      parts.push(kit.tint(at(new T.BoxGeometry(30, 108, 5), a, R + 7), '#57504a'));
      if (i % 3 === 1) { const y = ((i % 2) - 0.5) * 60; parts.push(kit.tint(at(new T.BoxGeometry(46, 3, 3), a, R - 30).translate(0, y, 0), '#4a4540')); beacons.push(new T.Vector3((R - 54) * Math.sin(a), y, (R - 54) * Math.cos(a))); }
    }
  }
  kit.add(spin, kit.merged(parts), litMat(w, kit, { defines: ['PANELS', 'WINDOWS', 'RINGSPACE'], ringR: R, panel: 0.045, gloss: 0.5, win: ['#ffd9a0', 0.4, 0.3, 0.87], side: T.DoubleSide })).frustumCulled = false;
  spin.add(kit.lights(w, beacons, '#ff5a3c', 16, 2.6, 0.5)); // warning lights still blinking on the masts
  w.tick.push((t) => { spin.rotation.y = t * 0.012; });
}

// The Ark: a dead colony ship caught in a close orbit, bow toward the hole, coming apart. It goes round with the gas
// at its radius (centre 430 m out, nothing of it further than 560 m: the deck never comes inside 590 m).
function ark(w, kit) {
  const T = THREE, R = w.rand, orbit = new T.Group(), ship = new T.Group(), parts = [], hull = '#6a6259', dark = '#3e3a36'; orbit.add(ship); w.scene.add(orbit);
  ship.position.set(430, 92, 0); ship.rotation.set(0.1, 0.4, -0.16);
  parts.push(cyl(kit, dark, 6, 8, 214, 0, 0, 0, 0, 0, Math.PI / 2, 8)); // spine, along x (outward)
  for (let x = -96; x <= 96; x += 16) { // frames, and what is left of the skin between them
    const gone = Math.abs(x + 22) < 20 || x < -78; if (!gone || R() < 0.4) parts.push(kit.tint(new T.TorusGeometry(25, 1.5, 5, 16).rotateY(Math.PI / 2).translate(x, 0, 0), dark));
    if (!gone && x < 92) for (let k = 0; k < 5; k++) if (R() < 0.72) parts.push(kit.tint(faceted(new T.CylinderGeometry(26.5, 26.5, 15, 3, 1, true, k * 1.257 + x * 0.02, 1.15).rotateZ(Math.PI / 2).translate(x + 8, 0, 0)), R() < 0.3 ? '#7d7468' : hull));
  }
  for (const [y, z] of [[11, 0], [-7, 10], [-7, -10]]) { parts.push(cyl(kit, dark, 9, 6, 30, 118, y, z, 0, 0, -Math.PI / 2, 10)); parts.push(cyl(kit, '#2a2826', 11, 9, 9, 136, y, z, 0, 0, -Math.PI / 2, 10)); } // engines at the outer end
  parts.push(box(kit, hull, 34, 12, 16, 40, 31, 0), box(kit, hull, 16, 9, 11, 34, 41, 0), box(kit, dark, 2, 26, 2, 22, 52, 0)); // bridge
  for (let i = 0; i < 26; i++) { const k = 2 + R() * 9; parts.push(box(kit, R() < 0.5 ? hull : dark, k * 1.6, k * 0.3, k, -112 - R() * 95, (R() - 0.5) * 50, (R() - 0.5) * 60, R() * 3, R() * 3, R() * 3)); } // the bow, pulled to pieces and strung out toward the hole
  kit.add(ship, kit.merged(parts), litMat(w, kit, { defines: ['PANELS', 'WINDOWS'], panel: 0.16, gloss: 0.6, win: ['#ffcf9a', 0.3, 0.3, 0.93], side: T.DoubleSide })).frustumCulled = false;
  ship.add(kit.lights(w, [new T.Vector3(22, 66, 0), new T.Vector3(140, 11, 0), new T.Vector3(-70, 26, 0)], '#ff5a3c', 9, 2.4, 1));
  const rate = SPIN * Math.pow(430 / RS, -1.5); w.tick.push((t) => { orbit.rotation.y = t * rate + 0.6; }); // turning the group about y carries the ship the same way round as the disc
}

// The station at the start line, and a lamp pylon every 50 m of deck. These stand close to the ships, so they use
// the scene's own light (which comes from the hole anyway) and take part in its shadows: the pylons on the hole's side
// throw long bars of shadow across the deck.
function station(w, kit) {
  const T = THREE, lp = w.loop, wd = lp.w[0], l = look, parts = [], lit = [], red = [], hull = '#4a4854', pale = '#8a8794', dark = '#24232b';
  const g = new T.Group(); w.place(g, 60, 0, 0); w.scene.add(g); // local axes: x toward the hole, y up from the deck, z back along the track
  const L = -(wd + 30); // everything tall stands outside the circuit, so the view of the hole stays open
  parts.push(box(kit, hull, 22, 26, 170, L - 14, 12, -20), box(kit, pale, 24, 3, 176, L - 14, 26, -20), box(kit, dark, 26, 4, 150, L - 14, -3, -20)); // the gallery: a long block of windows facing the deck
  parts.push(cyl(kit, hull, 6, 9, 150, L - 58, 40, 96, 0, 0, 0, 10), cyl(kit, pale, 13, 13, 7, L - 58, 96, 96, 0, 0, 0, 14), cyl(kit, dark, 16, 10, 5, L - 58, 104, 96, 0, 0, 0, 14), cyl(kit, pale, 1, 1, 34, L - 58, 132, 96)); // control tower
  parts.push(cyl(kit, pale, 15, 2, 6, L - 30, 44, -112, 0.5, 0, -0.6, 16), cyl(kit, hull, 1.2, 1.2, 46, L - 30, 20, -112)); // dish
  for (const z of [-96, -40, 24]) parts.push(box(kit, dark, 44, 2.5, 7, L + 3.5, -6.2, z, 0, 0, 0.12)); // braces from the gallery to the deck's keel
  parts.push(box(kit, dark, 150, 3, 4, wd + 80, -8, -20), box(kit, dark, 4, 3, 60, wd + 152, -8, -20), cyl(kit, pale, 9, 9, 5, wd + 152, -8, -20, 0, 0, 0, 12)); // a boom toward the hole with an observation pod, kept below the deck
  lit.push([L - 58, 150, 96], [wd + 152, -4, -20], [L - 30, 48, -112]); for (let z = -100; z <= 60; z += 20) red.push([L - 14, 29, z]);
  const m = kit.add(g, kit.merged(parts), kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.42, metalness: 0.7 }, { key: 'hz-station', uniforms: { uWin: { value: kit.hdr('#ffd9a0', 1.7) }, uFace: { value: L - 3 } }, fpars: 'uniform vec3 uWin; uniform float uFace;',
    emissive: `{ vec2 wq = vOp.zy * vec2(.3, .28), wf = fract(wq); // rows of windows on the gallery's face toward the deck, about two in three lit
      float on = step(abs(vOp.x - uFace), .6) * step(2., vOp.y) * step(vOp.y, 23.) * step(.33, hs(vec3(floor(wq), 3.))) * step(.2, wf.x) * step(wf.x, .8) * step(.3, wf.y) * step(wf.y, .7);
      totalEmissiveRadiance += uWin * on * smoothstep(1.2, .4, fwidth(wq.x) + fwidth(wq.y)); }` }));
  m.castShadow = true; m.receiveShadow = true;
  g.updateMatrixWorld(true); const world = (list) => list.map((q) => new T.Vector3(...q).applyMatrix4(g.matrixWorld));
  kit.lights(w, world(lit), l.glow, 12, 2.6); kit.lights(w, world(red), '#ff5a3c', 5, 2.2, 0.4);

  // lamp pylons: a mast on an outrigger from the deck's keel, a lamp at the top, both sides, wherever there is deck
  const post = kit.merged([box(kit, dark, 0.55, 15, 0.55, 0, 2.1, 0), box(kit, dark, 6.1, 0.7, 0.9, -3.05, -4.7, 0), box(kit, hull, 1.7, 0.35, 0.8, -0.85, 9.6, 0), box(kit, hull, 0.9, 1.6, 0.9, 0, -4.7, 0)]); // built for the right-hand side: -x is toward the deck
  const spots = [], lamps = [], fr = { R: new T.Vector3(), T: new T.Vector3(), U: new T.Vector3() }, m4 = new T.Matrix4(), P = new T.Vector3();
  for (let s = 12, i = 0; s < lp.L; s += 25, i++) { const sd = i % 2 ? 1 : -1, k = lp.idx(s); if (!lp.surf[k] || !lp.surf[lp.idx(s + 14)] || !lp.surf[lp.idx(s - 14)]) continue;
    lp.pos(s, sd * (lp.w[k] + 6.5), 0, P, fr); const qt = new T.Quaternion().setFromRotationMatrix(m4.makeBasis(fr.R.clone().multiplyScalar(sd), fr.U, fr.T.clone().multiplyScalar(-sd)));
    spots.push({ s, x: P.x, y: P.y, z: P.z, rot: 0, qt }); lamps.push(P.clone().addScaledVector(fr.U, 9.3).addScaledVector(fr.R, -sd * 1.5)); }
  kit.instances(w, post, kit.std(w, '#ffffff', { vertexColors: true, roughness: 0.4, metalness: 0.75 }, { key: 'hz-post' }), spots, (o, sp) => { o.quaternion.copy(sp.qt); }, { cast: true, range: 900 });
  kit.lights(w, lamps, l.glow, 3.4, 1.7);
}

// Plasma: three arches of glowing gas standing on the inner disc and going round with it, and one long streamer
// falling in from far outside, high over the circuit (never lower than 380 m while it is above the deck's radii).
function plasma(w, kit, tex) {
  const T = THREE, V = T.Vector3;
  const mat = (col, k, flow) => kit.glowMat(w, `float face = abs(dot(normalize(vN), normalize(cameraPosition - vW))), ends = smoothstep(0., .08, vUv.x) * smoothstep(1., .82, vUv.x);
    float n = texture2D(tDisc, vec2(vUv.x * uLen - uT * ${flow.toFixed(3)}, vUv.y)).g * texture2D(tDisc, vec2(vUv.x * uLen * 2.7 - uT * ${(flow * 2.1).toFixed(3)}, vUv.y + .4)).b * 2.2; // knots of gas sliding along
    gl_FragColor = vec4(uC * (.2 + 1.5 * n * n) * pow(face, 1.6) * ends, 1.);`, { uC: { value: kit.hdr(col, k) }, uLen: { value: 1 }, tDisc: { value: tex } }, { pre: 'uniform vec3 uC; uniform float uLen; uniform sampler2D tDisc;', p: { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } });
  const tube = (pts, r, segs, m, len) => { const t = kit.add(w.scene, new T.TubeGeometry(new T.CatmullRomCurve3(pts), segs, r, 7), m); m.uniforms.uLen.value = len; t.renderOrder = 2; t.frustumCulled = false; return t; };
  // arches: feet on the disc 400 and 520 m out, crown 190 m up
  const arches = new T.Group(); w.scene.add(arches);
  for (let i = 0; i < 3; i++) { const a0 = i * 2.1 + 0.4, p = (r, a, y) => new V(Math.cos(a0 + a) * r, y, Math.sin(a0 + a) * r);
    arches.add(tube([p(392, 0, -6), p(402, 0.06, 80), p(440, 0.2, 170 + i * 12), p(490, 0.36, 120), p(522, 0.46, -6)], 5 + i, 40, mat('#ffb060', 1.5, 0.09), 0.5)); }
  const rate = SPIN * Math.pow(455 / RS, -1.5); w.tick.push((t) => { arches.rotation.y = t * rate; });
  // the streamer: a spiral in from 2.8 km, turning the way the disc turns, dropping onto the disc at about 420 m
  const pts = []; for (let i = 0; i <= 26; i++) { const u = i / 26, r = 2800 * Math.pow(1 - u, 1.25) + 420, a = 2.2 - u * 7.4, y = r > 545 ? 380 + (r - 545) * 0.3 : 380 * smooth(418, 545, r); pts.push(new V(Math.cos(a) * r, y, Math.sin(a) * r)); }
  tube(pts, 8, 260, mat('#ffc890', 0.9, 0.05), 5);
}

// Time ripples: every nine seconds a shell of warped space-time leaves the hole. It is drawn as a faint rim of light
// growing outward (it passes through the deck: it is light, not matter), and the disc flares where it crosses.
function ripples(w, kit, holeU) {
  const T = THREE, span = 1500 - RIN * RS, speed = span / 18, shells = [0, 1].map((i) => {
    const u = { uK: { value: 0 } }, m = kit.add(w.scene, new T.SphereGeometry(1, 48, 24), kit.glowMat(w, `float rim = 1. - abs(dot(normalize(vN), normalize(cameraPosition - vW)));
      gl_FragColor = vec4(mix(vec3(.45, .8, 1.), vec3(1., .75, .5), rim) * pow(rim, 16.) * uK, 1.);`, u, { pre: 'uniform float uK;', p: { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.BackSide, fog: false } })); // the far side of the shell: seen from outside and from within
    m.renderOrder = 4; m.frustumCulled = false; return { m, u, i };
  });
  w.tick.push((t) => { for (const s of shells) { const r = RIN * RS + ((t * speed + s.i * span / 2) % span + span) % span; s.m.scale.setScalar(r); s.u.uK.value = 0.22 * smooth(RIN * RS, 480, r) * (1 - smooth(1000, 1500, r)); s.m.visible = s.u.uK.value > 0.004; holeU.uRip.value.setComponent(s.i, r / RS); } });
}

export function build(w, kit) {
  const T = THREE;
  kit.sky(w, look);

  // ---- sky layer and the hole
  const tex = discTexture(w), gal = galaxyTexture(), gx = new T.Vector3(1, 0, 0).cross(GALAXY).normalize(), gz = new T.Vector3().crossVectors(gx, GALAXY); // galactic axes: rows of uGalM
  const heroes = [[-0.37, -0.19, 0.91, 1.5e-4, '#bcd6ff', 1.1], [0.9, -0.15, -0.42, 1.6e-5, '#ffd9a6', 1.2], [-0.62, 0.42, -0.66, 1.2e-5, '#ffffff', 1], [0.25, 0.7, 0.67, 1e-5, '#ffc6a0', 0.9]];
  const skyU = {
    uTop: w.skyU.uTop, uMid: w.skyU.uMid, uHor: w.skyU.uHor, uLow: w.skyU.uLow, uStars: w.skyU.uStars, tDisc: { value: tex }, tGal: { value: gal }, uRS: { value: RS }, uLens: { value: 1 },
    uGalM: { value: new T.Matrix3().set(gx.x, gx.y, gx.z, GALAXY.x, GALAXY.y, GALAXY.z, gz.x, gz.y, gz.z) },
    uHero: { value: heroes.map((h) => { const d = new T.Vector3(h[0], h[1], h[2]).normalize(); return new T.Vector4(d.x, d.y, d.z, h[3]); }) }, uHeroC: { value: heroes.map((h) => kit.hdr(h[4], h[5])) },
  };
  const head = `${CONSTS}\nuniform float uRS, uLens; uniform mat4 projectionMatrix;\n${SKY}`;
  const deepMat = kit.glowMat(w, DEEP, skyU, { pre: head, p: { side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false } }); deepMat.map = gal; // on .map so the world disposes of the texture
  const deep = kit.add(w.far, new T.SphereGeometry(6900, 32, 20), deepMat); deep.renderOrder = -9; deep.frustumCulled = false;
  deep.onBeforeRender = (gl, scene) => { skyU.uLens.value = scene === w.scene ? 1 : 0; deepMat.uniformsNeedUpdate = true; }; // the environment map is baked without the hole: draw the whole layer there

  const holeU = { ...skyU, uSpin: { value: SPIN }, uCyc: { value: 14 }, uDt: { value: 0.15 }, uRip: { value: new T.Vector2(-9, -9) } };
  const pre = `${head}\nconst int STEPS = ${w.q > 0 ? 52 : 36};\nuniform float uDt;\n${DISC}`;
  const lensMat = kit.glowMat(w, LENS, holeU, { pre, p: { side: T.BackSide, transparent: true, premultipliedAlpha: true, fog: false } }); lensMat.map = tex;
  const lens = kit.add(w.scene, new T.IcosahedronGeometry(RB * RS * 1.04, 4), lensMat); lens.renderOrder = -6; lens.frustumCulled = false;
  lens.onBeforeRender = (gl, scene, cam) => { holeU.uDt.value = w.deckMirror && cam === w.deckMirror.cam ? 0.32 : w.q > 1 ? 0.19 : 0.24; lensMat.uniformsNeedUpdate = true; }; // coarser steps in the deck's reflection
  const ringMat = kit.glowMat(w, RING, holeU, { pre, p: { side: T.DoubleSide, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false } });
  const ring = kit.add(w.scene, new T.RingGeometry(RB * RS * 0.96, ROUT * RS, 128, 1).rotateX(-Math.PI / 2), ringMat); ring.renderOrder = -5; ring.frustumCulled = false;

  // ---- what the glossy things reflect: the environment map is baked from the sky alone, so add the hole to it as a
  // painted card (drawn only during that bake), and each frame turn the map so the card sits where the hole really is
  const cardU = { uOn: { value: 0 } }, cardMat = kit.glowMat(w, `vec2 q = (vUv - .5) * vec2(4., 2.); float r = length(q), up = smoothstep(-.1, .5, q.y);
    vec3 c = vec3(1., .78, .5) * (smoothstep(.07, .0, abs(r - .5)) * 3. + smoothstep(.35, .0, abs(r - .78)) * mix(.5, 1.6, up) + smoothstep(.09, 0., abs(q.y + .08)) * smoothstep(2., .5, abs(q.x)) * 2.2) * (1. - .55 * smoothstep(-.3, .9, q.x));
    gl_FragColor = vec4(c * smoothstep(2., 1.2, r), 1.);`, cardU, { vpars: 'uniform float uOn;', vmain: 'if (uOn < .5) { gl_Position = vec4(0.); return; }', p: { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false } });
  const card = kit.add(w.far, new T.PlaneGeometry(9000, 4500), cardMat); card.position.set(5000, -500, 0); card.rotation.y = -Math.PI / 2; card.frustumCulled = false;
  card.onBeforeRender = (gl, scene) => { cardU.uOn.value = scene === w.scene ? 0 : 1; cardMat.uniformsNeedUpdate = true; };

  debris(w, kit); wreckage(w, kit); spires(w, kit); crown(w, kit); ark(w, kit); station(w, kit); plasma(w, kit, tex); ripples(w, kit, holeU);

  // ---- light: the disc is the only lamp here, so the key light always comes from the hole's side
  w.tick.push((t, cam) => { const p = cam.position, k = 1 / Math.max(Math.hypot(p.x, p.z), 1); w.sunDir.set(-p.x * k, 0.3, -p.z * k).normalize(); w.scene.environmentRotation.y = Math.atan2(p.z, -p.x); });
}

// Gantries: an eight-sided frame salvaged from the Crown, one side missing, with a strip of light inside and
// blinking hazard lamps. g sits on the deck: x toward the hole, y up, z back along the track; wd is the deck's half-width.
export function arch(w, g, wd, kit) {
  const T = THREE, R = wd + 14, m = kit.std(w, look.prop, { roughness: 0.38, metalness: 0.8 }), frame = new T.Group(); frame.position.y = 8; frame.rotation.z = Math.PI / 8; g.add(frame);
  const ring = kit.add(frame, new T.TorusGeometry(R, 1.7, 5, 7, Math.PI * 1.75), m); ring.castShadow = true; // seven of the eight sides
  kit.add(frame, new T.TorusGeometry(R - 2, 0.3, 4, 7, Math.PI * 1.75), new T.MeshBasicMaterial({ color: kit.hdr(look.glow, 2.6) }));
  const loose = kit.add(g, new T.BoxGeometry(R * 0.72, 3.2, 3.2), m); loose.position.set(-(R + 9), R * 1.25, 5); loose.rotation.set(0.3, 0.4, -0.9); // the eighth side, drifting off
  for (const sd of [-1, 1]) kit.add(g, new T.BoxGeometry(5, 9, 6), m).position.set(sd * (wd + 9), -5, 0); // footings on the keel
  g.updateMatrixWorld(true); kit.lights(w, [0.3, 1.9, 3.5].map((a) => new T.Vector3(Math.cos(a) * (R + 2.4), 8 + Math.sin(a) * (R + 2.4), 0).applyMatrix4(g.matrixWorld)), '#ffb040', 4.5, 2.4, 1);
}
