// Everything that belongs to the circuit itself: the deck, its rails and underside, boost pads, jump ramps, the
// light-speed gate, free-flight rings and markers, item crystals, gravity wells, rifts, hazards, supports, arches.
import { shipShapes, CELL_W, CELL_L } from '../shade.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, mod, smooth } from '../util.js';
import { hazardOn, hazardX, riftOpen, FLY_W, FLY_H, SHIPS } from '../physics.js';
import * as kit from './kit.js';
import { roadUniforms } from './roads.js';
import { cutRibbon } from './batch.js';
import { V, C, hdr, ADD, D2, surface, std, glowMat, add, lump, glow, Mirror, REFLECT_PARS, LAMPS, reflectGlsl, scatter, instances } from './kit.js';

// A strip of surface laid along the loop. a and b give [x, h] of its left and right edge for a deck sample;
// `across` extra columns follow the curve of a half-pipe. len = 0 lays it round the whole lap.
// a ribbon round the whole lap, cut into lengths so that only what is in sight is drawn
function lapRibbon(S, lp, a, b, mask, across, mat) { const g = ribbon(lp, 0, 0, a, b, mask, across), m = cutRibbon(g, lp.N + 1, across + 1, g.on, lp.ds, mat); S.add(m); return m; }
// Boulders on the course: pits, cracks and a paler, dustier top layer, with the bumps catching the light.
const STONE = (k = 1) => ({ key: 'stone' + k, fpars: 'float stH(vec3 p) { float c = abs(ns(p * .42 + 3.) - .5); return fb(p * .55) + .55 * smoothstep(0., .07, c) + .22 * ns(p * 2.6); }',
  color: `float stK = stH(vOp * ${k.toFixed(2)}); diffuseColor.rgb *= .38 + .62 * stK; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + .02, smoothstep(.5, .75, ns(vOp * ${(k * 0.3).toFixed(3)} + 9.)));`,
  emissive: 'totalEmissiveRadiance *= .3 + stK * 1.1;',
  normal: `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), a = cross(sy, normal), b = cross(normal, sx); float dt = dot(sx, a); vec3 gr = sign(dt) * (dFdx(stK) * a + dFdy(stK) * b); normal = normalize(abs(dt) * normal - gr * ${(0.9 / k).toFixed(2)}); }` });

export function ribbon(lp, s0, len, a, b, mask, across = 1, step = 0) {
  const full = !len, n = full ? lp.N : Math.max(2, Math.ceil(len / (step || 1.5))), pos = [], nor = [], uv = [], ex = [], tg = [], ix = [], on = [], p = new V(), fr = { R: new V(), T: new V(), U: new V() }, o = {}, cols = across + 1;
  for (let i = 0; i <= n; i++) {
    const s = full ? (i % lp.N) * lp.ds : s0 + (len * i) / n; lp.sample(s, o); const sv = full ? i * lp.ds : s, l = a(o, i / n), r = b(o, i / n);
    for (let c = 0; c < cols; c++) {
      const k = c / across, x = l[0] + (r[0] - l[0]) * k, h = l[1] + (r[1] - l[1]) * k;
      lp.pos(s, x, h, p, fr); pos.push(p.x, p.y, p.z); nor.push(fr.U.x, fr.U.y, fr.U.z); uv.push(k, sv); ex.push(x, o.w, o.kh); tg.push(fr.T.x, fr.T.y, fr.T.z, (o.rl ? 1 : 0) + (o.rr ? 2 : 0));
    }
    on.push(!mask || mask(o) ? 1 : 0);
    if (i < n && (!mask || mask(o))) for (let c = 0; c < across; c++) { const q = i * cols + c; ix.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols); }
  }
  const g = new THREE.BufferGeometry(); g.on = on; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aE', new THREE.Float32BufferAttribute(ex, 3)); if (across > 6) g.setAttribute('aT', new THREE.Float32BufferAttribute(tg, 4)); g.setIndex(ix); return g;
}
// A thin bright thing far away covers less than a pixel, so it flickers as it passes from one to the next. This keeps
// it at least one pixel wide and dims it to match, and it glides instead.
const steady = (w, mat, width) => { mat.onBeforeCompile = (sh) => { sh.uniforms.uPx = w.u.uPx; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPx;varying float vThin;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { vec4 c = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.); float k = max(1., -c.z * .0019 / (uPx * ${width.toFixed(2)})); transformed.x *= k; transformed.z *= min(k, 1.); vThin = 1. / k; }`); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vThin;'); }; mat.customProgramCacheKey = () => 'steady' + width; return mat; };
const AE = { vpars: 'attribute vec3 aE;varying vec3 vE;', vert: 'vE = aE;' };

export function buildTrack(w, opt) {
  const lp = w.loop, l = w.look, S = w.scene, tick = w.tick;
  w.deckHide = []; // flat things lying on the deck: hidden while the deck's own mirror is drawn
  const flat = (m) => { w.deckHide.push(m); m.frustumCulled = false; return m; };

  // ---------------------------------------------------------------- deck
  w.deckMirror = w.q > 0 ? new Mirror(...(w.q > 1 ? [672, 378] : [512, 288]), true) : null;
  const noMirror = { uReflB: { value: new THREE.Vector4(0, 0, 1, 1) }, tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflP: { value: new V() }, uReflN: { value: new V(0, 1, 0) }, uReflOn: { value: 0 } };
  // what lies on the road here: standing water, and dust blown over it (how much of each, and the dust's colour)
  const [pud, dst, dstC] = { titan: [1, 0], hycean: [0.85, 0.2, '#e9d9b0'], trappist: [0.75, 0.35, '#3a2a20'], neptune: [0.5, 0.25, '#dff2ff'], europa: [0.3, 0.55, '#dcecf4'], mars: [0, 0.95, '#a8542f'], moon: [0, 0.6, '#8d8a86'], mercury: [0, 0.6, '#8a7a68'], janssen: [0, 0.75, '#171113'], belt: [0, 0.35, '#77706a'], rings: [0.25, 0.3, '#cfdbe8'], horizon: [0.3, 0.2, '#40304a'], nebula: [0.35, 0], pulsar: [0.3, 0.15, '#6a5a80'], sun: [0, 0.5, '#2a1a14'], venus: [0.2, 0.85, '#a8743a'], earth: [0.45, 0.25, '#8a8064'], jupiter: [0.35, 0.35, '#c89468'], uranus: [0.4, 0.2, '#d4fff6'], pluto: [0.2, 0.55, '#e6d8e0'] }[w.id] || [0, 0.2];
  // the ships nearest the camera, for the shadow under each and the light of its engines on the road (main.js fills these)
  const nS = w.q > 1 ? 6 : w.q > 0 ? 4 : 2; w.shipU = { uShP: { value: Array.from({ length: nS }, () => new THREE.Vector4(0, -1e5, 0, 0)) }, uShF: { value: Array.from({ length: nS }, () => new THREE.Vector4(0, 0, 1, 0)) }, uShC: { value: Array.from({ length: nS }, () => new V()) }, uShO: { value: new V() }, uHd: { value: new THREE.Vector4() }, uHdF: { value: new V() } };
  w.grime = new THREE.Vector2(pud, dst); w.road = roadUniforms(w.id); const deep = w.road.u.uRk.value.y > 0, uni = { ...w.shipU, ...w.road.u, tHaze: { value: w.road.u.tRoad.value }, uRn: { value: Math.max(1, Math.round(lp.L / 32)) / lp.L }, ...w.lampU, uGrime: { value: w.grime }, uDustC: { value: C(dstC || '#888') }, uA: { value: C(l.track) }, uB: { value: C(l.edge) }, uG: { value: hdr(l.glow, 2.2) }, uLen: { value: lp.L }, uFin: { value: opt.finish ? 1 : 0 }, uReflK: { value: Math.min(1.1, (l.deckMirror ?? 0.55) * 1.5) }, uRail: { value: l.railShine ?? 1 }, uGlint: { value: Math.min(0.8, (l.deckGlint ?? 2.4) * 0.36) }, ...(w.deckMirror ? w.deckMirror.u : noMirror) };
  // Medium: each ship's shadow in the shape of the ship (High draws it with the sun's shadow map). Medium and High: what the signs and lamps throw on the road (lights.js)
  const shaped = w.q === 1; if (shaped) { uni.tShip = { value: shipShapes() }; uni.uShW = { value: uni.tShip.value.userData.w }; } if (w.q > 0) { w.stripU = { value: null }; uni.tStrip = w.stripU; uni.uStripK = { value: l.stripK ?? 1 }; }
  // physical material so the sun's glare can be held back (specularIntensity) while the mirror stays strong
  const deckMat = surface(w, new THREE.MeshPhysicalMaterial({ color: l.track, roughness: l.deckRough ?? 0.32, metalness: l.deckMetal ?? 0.2, specularIntensity: l.deckSpec ?? 0.45 }), {
    uniforms: uni, key: deep ? 'deck-deep' : 'deck', rim: false, vpars: 'attribute vec3 aE;attribute vec4 aT;varying vec3 vE;varying vec4 vT;', vert: 'vE = aE; vT = aT;',
    fpars: LAMPS + 'varying vec3 vE;varying vec4 vT;uniform vec3 uA,uB,uG;uniform float uLen,uFin,uReflK,uGlint,uRail;uniform sampler2D tRoad,tHaze;uniform vec3 uR1,uR2;uniform vec4 uRk;uniform vec2 uRr;uniform float uRn;float dkSeam,dkGlow,dkRough,dkPud,dkDust,dkGl;vec2 dkN;vec4 dkT;uniform vec2 uGrime;uniform vec3 uDustC,uShO;uniform vec4 uShP[' + nS + '],uShF[' + nS + '];uniform vec3 uShC[' + nS + '];uniform vec4 uHd;uniform vec3 uHdF;' + (shaped ? 'uniform sampler2D tShip;uniform float uShW;' : '') + (w.q > 0 ? 'uniform sampler2D tStrip;uniform float uStripK;' : '') + REFLECT_PARS,
    color: `
      float dkx = vE.x, dkw = vE.y, dks = vU.y, dka = abs(dkx), dfw = fwidth(dkx) + .001, dfs = fwidth(dks) + .001;
      // what the road is made of: one look-up in its tile (roads.js), and one more, deeper down, for the light inside it
      vec2 dkm = vec2(dkx / 16. + .5, dks * uRn); vec3 dkV = normalize(cameraPosition - vWp), dkNn = normalize(vWn), dkTt = normalize(vT.xyz), dkRr = cross(dkTt, dkNn);
      dkT = texture2D(tRoad, dkm); float dkFar = smoothstep(.35, .06, dfw); dkN = (dkT.xy * 2. - 1.) * uRk.x * dkFar;
      ${deep ? 'vec2 dkP = vec2(dot(dkV, dkRr) / 16., dot(dkV, dkTt) * uRn) * (-uRk.y / max(dot(dkV, dkNn), .22)); dkGl = texture2D(tRoad, dkm + dkP).a' : 'dkGl = dkT.a'} * (.45 + .55 * dkFar);
      dkGl *= mix(1., .35 + 1.3 * pow(.5 + .5 * sin(dks * .09 - uT * 3.4 + dkx * .14 + dkT.z * 2.), 3.), step(.01, uRk.z));
      vec4 dkHz = texture2D(tHaze, vWp.xz * .00175); // (large soft patches, painted once: tiles.js, haze)
      float dkLow = dkHz.g; vec3 dkc = mix(uA, uR1, dkT.z * (.6 + .5 * dkLow)) * (.84 + .28 * dkLow);
      float dkWet = dkHz.r; dkPud = smoothstep(.40, .33, dkWet) * uGrime.x; // water stands where the road is slickest
      dkDust = uGrime.y == 0. ? 0. : smoothstep(.5, .95, texture2D(tHaze, vec2(dkx * .02, dks * uRn * .15)).b * .85 + .42 * pow(dka / dkw, 4.)) * uGrime.y * (1. - dkPud); // dust combed along the road by passing ships, deeper at the edges
      dkc = mix(dkc, uDustC * (.75 + .4 * hs(floor(vWp * 9.))), dkDust * .7); dkc *= 1. - .3 * dkPud;
      dkSeam = 0.;
      float dkEdge = smoothstep(dkw - 1.9 - dfw, dkw - 1.9 + dfw, dka); dkc = mix(dkc, uB, dkEdge * .92);
      float dkDash = smoothstep(.24 + dfw, .24, dka) * step(fract(dks / 18.), .42); dkc = mix(dkc, uB, dkDash * .8);
      float dkk = vE.z; // arrows painted on the outside of bends, pointing the way you are going
      if (abs(dkk) > .0032 && dka < dkw - 2.4 && dkx * sign(dkk) < -dkw * .35) { float aa = fract((dks + dka * 1.2) / 10. - uT * 1.2); dkc = mix(dkc, uB, step(.62, aa) * .7 * smoothstep(.0032, .005, abs(dkk))); }
      float dkst = min(dks, uLen - dks); if (dkst < 4.5 && uFin > .5) { vec2 qq = floor(vec2(dkx / 1.8, dks / 1.8)); dkc = mix(vec3(.02), vec3(.95), mod(qq.x + qq.y, 2.)); dkSeam = 1.; }
      diffuseColor.rgb = dkc;
      // light strips inside each edge band, and studs along the lane lines
      dkGlow = smoothstep(.2 + dfw, .1, abs(dka - (dkw - 2.5)));
      dkGlow += smoothstep(.34, .12, length(vec2(mod(dks, 9.) - 4.5, mod(dkx + dkw * .5, dkw * .3334) - dkw * .1667))) * step(dka, dkw - 3.) * smoothstep(1.2, .4, dfs);
      // A second, softer pulse runs along the inside of a bend to point out its apex.
      float dkInside = smoothstep(.0032, .005, abs(dkk)) * smoothstep(dkw * .38, dkw * .82, dkx * sign(dkk));
      float dkFlow = step(.52, fract(dks / 8. - uT * .28)); dkGlow += dkInside * dkFlow * .65;`,
    // Wet glass over dark stone: slick nearly everywhere, with softer patches so that the shine has a shape to it.
    rough: 'dkRough = mix(uRr.x, uRr.y, clamp(dkT.z * .7 + .6 * smoothstep(.4, .8, dkWet), 0., 1.)); dkRough = mix(min(1., dkRough + dkDust * .55), .015, dkPud); roughnessFactor = clamp(mix(dkRough, .6, dkSeam), .06, .9); dkN *= 1. - .8 * dkPud;',
    normal: 'normal = normalize(normal + mat3(viewMatrix) * (dkRr * dkN.x + dkTt * dkN.y));',
    emissive: 'totalEmissiveRadiance += uG * dkGlow + uR2 * dkGl * (1. - .8 * dkPud) * (1. - dkEdge);',
    // The sun's own glint on the deck is held to uGlint times white (look.deckGlint), with a soft shoulder from half
    // of that: toward a low sun it is otherwise hundreds of times white, a sheet that hides the road. This comes
    // before the mirror image is blended in, and the result is never negative (the tone curve turns that white).
    final: '{ vec3 dkS = reflectedLight.directSpecular; float dkM = max(dkS.r, max(dkS.g, dkS.b)), dkT = uGlint * .5; if (dkM > dkT) { float dkN = dkT + (uGlint - dkT) * (1. - exp(-(dkM - dkT) / (uGlint - dkT))); outgoingLight = max(outgoingLight - dkS * (1. - dkN / dkM), vec3(0.)); } }' + reflectGlsl('uReflK * uRk.w * (1. - .7 * dkSeam) * (1. - .55 * dkRough)', '(dkRr * dkN.x + dkTt * dkN.y) * 2.2', 0.005, 3, true, w.q < 2) + `
    // The rails' own light in the deck, worked out exactly instead of drawn: follow the reflected ray until it meets
    // the wall of light on that side. It costs next to nothing, so every device has it, and it holds up on banked
    // bends and half-pipes, where the flat mirror cannot follow.
    { vec3 rN = normalize(vWn), rT = normalize(vT.xyz), rR = cross(rT, rN), rI = reflect(normalize(vWp - cameraPosition), rN);
      float rx = dot(rI, rR), ry = max(dot(rI, rN), .001), sd = rx < 0. ? -1. : 1., has = sd < 0. ? step(.5, mod(vT.w + .5, 2.) - .5) : step(1.5, vT.w + .5 - .5);
      float go = (vE.y + .9 - vE.x * sd) / max(abs(rx), .004), hh = go * ry, ss = vU.y + go * dot(rI, rT), bl = .1 + go * .012 + dkRough * go * .03;
      float strip = exp(-pow(abs((hh - .72) / (.16 + bl)), 2.)) * .16 / (.16 + bl) * 1.5, top = exp(-pow(abs((hh - 2.55) / (.1 + bl)), 2.)) * .1 / (.1 + bl) * 1.2;
      float body = smoothstep(3., 1.2, hh) * .1 * mix(1., step(.5, fract(ss / 3.)) * 1.6, exp(-go * .04)), scan = smoothstep(.8, 1., fract(ss / 90. - uT * 1.4)) * smoothstep(2.8, 1.4, hh) * .5;
      float fz = mix(.35, 1., pow(1. - clamp(dot(-normalize(vWp - cameraPosition), rN), 0., 1.), 3.));
      outgoingLight += uG * (strip + top + body + scan) * has * fz * uRail * .55 * (1. - rfV * .85) * exp(-go * .012) * (1. - .6 * dkSeam); }
    // each ship close by: a soft shadow under the hull, and its engines' light thrown on the road behind it
    ${w.q > 0 ? '{ vec3 dkL = texture2D(tStrip, vec2(vU.y / uLen, vE.x / vE.y * .5 + .5)).rgb; dkL *= dkL * 2. * uStripK * (1. + 1.1 * uNight); outgoingLight += dkL * (diffuseColor.rgb * 5. + .16 + .12 * (1. - dkRough)); }' : ''}
    outgoingLight += lamps(vWp) * (diffuseColor.rgb * 3. + .1 + .1 * (1. - dkRough));
    if (uHd.w > .01) { vec3 d = vWp - uHd.xyz; float a = dot(d, uHdF); if (a > 0. && a < 95.) { float wd = 2.6 + a * .17, lt = length(cross(uHdF, d)) / wd; outgoingLight += vec3(1., .94, .82) * uHd.w * exp(-lt * lt * 1.4) * smoothstep(3., 13., a) * smoothstep(95., 30., a) * (.05 + 1.5 * diffuseColor.rgb + .1 * dkT.z); } }
    for (int i = 0; i < ${nS}; i++) { vec3 d = vWp - uShP[i].xyz; if (dot(d, d) > 420.) continue; vec3 F = uShF[i].xyz; float h = max(uShP[i].w, 0.), sp = 1. + h * .22; vec3 e = d + uShO * (h + .8); float al = dot(e, F) / (4.3 * sp), ac = length(cross(F, e)) / (3.3 * sp); float sh = exp(-(al * al + ac * ac)) * ${shaped ? '.3' : '.72'} * exp(-h * .3) * step(.001, abs(uShF[i].w));${shaped ? ` { float kd = abs(uShF[i].w) - 1.; if (kd > -.5) { vec2 q = vec2(dot(e, cross(F, normalize(vWn))) / ${CELL_W}., -dot(e, F) / ${CELL_L}.) / (1. + h * .06) + .5; if (q.x > .02 && q.x < .98 && q.y > .02 && q.y < .98) { float fm = step(${SHIPS.length - 0.5}, kd); sh = max(sh, .74 * exp(-h * .16) * smoothstep(.1, .9, textureLod(tShip, vec2((kd - fm * ${SHIPS.length}. + q.x) / ${SHIPS.length}. * uShW, (fm + q.y) * .5), clamp(1. + h * .55, 1., 3.6)).r)); } } }` : ''} outgoingLight *= 1. - sh;
      float bk = dot(d, F) + 5., sd2 = length(cross(F, d)); float pool = exp(-(bk * bk / 26. + sd2 * sd2 / 9.)) * exp(-h * .25); outgoingLight += uShC[i] * pool * (.12 + .5 * diffuseColor.rgb + .35 * (1. - dkRough)); }`,
  });
  const deck = lapRibbon(S, lp, (o) => [-o.w, 0], (o) => [o.w, 0], (o) => o.surf, 12, deckMat); deck.receiveShadow = true; flat(deck); w.deck = deck;

  w.hazeU = uni.tHaze;
  // underside: plated like a hull (tiles.js), with a cross-beam every twelve metres, lamps between them and a line of light along either edge
  const metal = w.q > 0 ? (kit.stuff(w).metal.used = true, { tMetal: w.stuff.metal }) : null;
  const under = std(w, C(l.track).multiplyScalar(0.5).lerp(C(l.prop || l.track), 0.35), { roughness: 0.5, metalness: 0.5, side: D2 }, { key: 'under', ...AE, uniforms: { uG: uni.uG, ...metal }, fpars: 'varying vec3 vE;uniform vec3 uG;float unB;' + (metal ? 'uniform sampler2D tMetal;' : ''), color: `float unF = 1. - smoothstep(.4, 2.5, fwidth(vU.y)), unX = fract(vU.y / 12.); unB = smoothstep(.07, .055, abs(unX - .5)); ${metal ? 'vec4 unT = texture2D(tMetal, vec2(vU.y, vE.x) * .0833); diffuseColor.rgb *= mix(1., .3 + 1.4 * unT.b, .4 + .6 * unF);' : ''} diffuseColor.rgb *= 1. + unB * .7 - .5 * smoothstep(.1, .075, abs(unX - .5)) * (1. - unB);`, emissive: 'totalEmissiveRadiance += uG * (.62 * smoothstep(.05, .03, abs(unX - .02) * step(.5, fract(vU.y / 24. + .02))) * step(.4, vU.x) * step(vU.x, .6) * step(abs(vE.x), vE.y * .3) + .55 * smoothstep(vE.y * .575, vE.y * .6, abs(vE.x)) * smoothstep(vE.y * .635, vE.y * .61, abs(vE.x)));' });
  for (const [a, b] of [[(o) => [o.w, 0], (o) => [o.w * 0.6, -2.8]], [(o) => [o.w * 0.6, -2.8], (o) => [-o.w * 0.6, -2.8]], [(o) => [-o.w * 0.6, -2.8], (o) => [-o.w, 0]]]) lapRibbon(S, lp, a, b, (o) => o.surf, 4, under);

  // rails: a low kerb with a light on it, and a see-through holographic barrier above
  // (in lengths of six metres with a gap between them, one in four striped, plated like the underside, and lit along the top)
  const kerb = std(w, C(l.track).multiplyScalar(0.6), { roughness: 0.5, metalness: 0.5, side: D2 }, { key: 'kerb', ...AE, uniforms: { uG: uni.uG, uB: uni.uB, ...metal }, fpars: 'varying vec3 vE;uniform vec3 uG,uB;float kbL;' + (metal ? 'uniform sampler2D tMetal;' : ''),
    color: `float kbW = fwidth(vU.y) + .001, kbF = 1. - smoothstep(.5, 2.4, kbW), kbS = vU.y / 6., kbI = floor(kbS), kbQ = fract(kbS), kbG = smoothstep(.02 + kbW / 6., .02, min(kbQ, 1. - kbQ)) * kbF; ${metal ? 'diffuseColor.rgb *= mix(1., .35 + 1.3 * texture2D(tMetal, vec2(vU.y * .1667, vU.x * .125 + .02)).b, kbF);' : ''}
      float kbB = step(3.5, mod(kbI, 4. + 0.) + .5) + step(.0032, abs(vE.z)) * step(sign(vE.x) * vE.z, 0.); kbB = min(kbB, 1.); float kbD = smoothstep(.5 - kbW * .5, .5 + kbW * .5, abs(fract((vU.y + vU.x * 1.1) / 1.5) - .5) * 2.); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * .5, uB, mix(.5, kbD, kbF)), kbB * .8 * step(vU.x, .74)); diffuseColor.rgb *= 1. - .85 * kbG; kbL = 1. - kbG;`,
    emissive: 'totalEmissiveRadiance += uG * smoothstep(.78, .9, vU.x) * (.35 + .65 * kbL);' });
  const holo = glowMat(w, `float y=vUv.x,bars=step(.5,fract(vUv.y/3.)),scan=smoothstep(.8,1.,fract(vUv.y/90.-uT*1.4));float d=distance(vW,cameraPosition),fw=min(fwidth(y),.6);bars=mix(bars,.5,smoothstep(.2,1.2,fwidth(vUv.y)));
    vec3 c=uG*(.05+.16*bars*(1.-y)+1.1*smoothstep(.9-fw*1.5,.985,y)/(1.+fw*9.)+scan*.5*(1.-y))*smoothstep(900.,120.,d);gl_FragColor=vec4(c,1.);`, { uG: { value: hdr(l.glow, 0.9) } }, { pre: 'uniform vec3 uG;', p: { transparent: true, blending: ADD, depthWrite: false, side: D2 } });
  for (const sd of [-1, 1]) {
    const on = (o) => (sd < 0 ? o.rl : o.rr);
    lapRibbon(S, lp, (o) => [sd * o.w, 0], (o) => [sd * (o.w + 0.9), 0.8], on, 1, kerb);
    lapRibbon(S, lp, (o) => [sd * (o.w + 0.9), 0.8], (o) => [sd * (o.w + 0.9), 2.6], on, 1, holo).renderOrder = 3;
  }

  // Paired edge lights, close enough together to pass four or five times a second at racing speed: a beat the eye
  // reads as pace. Instanced and chunked, so the whole lap is a handful of draw calls.
  {
    const marks = [], every = w.q > 1 ? 24 : w.q > 0 ? 32 : 44;
    for (let s = 24; s < lp.L; s += every) {
      const i = lp.idx(s); if (!lp.surf[i]) continue;
      marks.push({ s, side: -1 }, { s, side: 1 });
    }
    const hull = std(w, l.prop || l.track, { roughness: 0.42, metalness: 0.68 });
    const postGeo = new THREE.BoxGeometry(0.36, 2.5, 0.7).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, -0.28));
    instances(w, postGeo, hull, marks, (o, mark) => {
      const q = lp.sample(mark.s); w.place(o, mark.s, mark.side * (q.w + 1.55), 1.25); return true;
    }, { chunk: 600, range: 520, receive: false });
    const lightGeo = new THREE.BoxGeometry(0.16, 1.7, 0.74).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, -0.28));
    const lightMat = steady(w, new THREE.MeshBasicMaterial({ color: hdr(l.glow, 1.9) }), 0.16);
    instances(w, lightGeo, lightMat, marks, (o, mark) => {
      const q = lp.sample(mark.s); w.place(o, mark.s, mark.side * (q.w + 1.55), 1.35);
      o.position.addScaledVector(w.fr.U, 0.35); return true;
    }, { chunk: 600, range: 520, receive: false });
  }

  // where the road climbs, rolls or loops, its frame shows: beams across its back with a lamp on either end
  {
    const beams = []; for (let s = 6; s < lp.L; s += 12) { const i = lp.idx(s); if (lp.surf[i] && lp.U[i].y < 0.86 && Math.abs(lp.U[i].y) < 2) beams.push(s); }
    if (beams.length) {
      const dark = std(w, C(l.prop || l.track).multiplyScalar(0.7), { roughness: 0.4, metalness: 0.7 }), put = (o, s) => { const q = lp.sample(s); w.place(o, s, 0, 0); o.scale.set(q.w, 1, 1); return true; };
      instances(w, mergeGeometries([new THREE.BoxGeometry(1.24, 1.5, 1.1).translate(0, -3.3, 0), ...[-1, 1].flatMap((d) => [new THREE.BoxGeometry(0.52, 0.8, 0.9).rotateZ(d * 0.0).translate(d * 0.84, -1.9, 0), new THREE.BoxGeometry(0.06, 2.6, 1.3).translate(d * 1.09, -1.15, 0)])]), dark, beams, put, { chunk: 600, range: 1100, receive: false, cast: w.q > 1 });
      instances(w, mergeGeometries([-1, 1].flatMap((d) => [new THREE.BoxGeometry(0.075, 0.9, 0.5).translate(d * 1.1, -0.9, 0), new THREE.BoxGeometry(0.16, 0.16, 1.2).translate(d * 0.5, -4.1, 0)])), new THREE.MeshBasicMaterial({ color: hdr(l.glow, 2) }), beams, put, { chunk: 600, range: 1400, receive: false });
    }
  }

  hoops(w);

  // ---------------------------------------------------------------- boost pads and jump ramps: chevrons point forward
  const padU = { uC: { value: hdr(l.pad, 1.5) } };
  const pad = glowMat(w, `float q=fract((vUv.y+abs(vUv.x-.5)*7.)/3.6-uT*3.);float e=smoothstep(0.,.1,vUv.x)*smoothstep(1.,.9,vUv.x);
    vec3 c=uC*(.18+1.1*smoothstep(.45,.55,q)*smoothstep(1.,.9,q));gl_FragColor=vec4(c,.94*e);`, padU, { pre: 'uniform vec3 uC;', p: { transparent: true, side: D2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } });
  if (lp.pads.length) flat(add(S, mergeGeometries(lp.pads.map((q) => ribbon(lp, q.s - 9, 22, () => [q.x - 5, 0.08], () => [q.x + 5, 0.08], null, 4))), pad));
  for (const j of lp.jumps) add(S, ribbon(lp, j.s - 9, 17, (o, u) => [-o.w + 1.8, 0.1 + u * u * 2.1], (o, u) => [o.w - 1.8, 0.1 + u * u * 2.1], null, 6), pad).frustumCulled = false;

  // ---------------------------------------------------------------- start line: a gantry, and on routes the light-speed gate
  {
    const g = new THREE.Group(), wd = lp.sample(0).w, m = std(w, l.prop || l.track, { roughness: 0.45, metalness: 0.6 }); w.place(g, 0, 0, 0); S.add(g);
    for (const sd of [-1, 1]) { const q = add(g, new THREE.BoxGeometry(2, 19, 3), m); q.position.set(sd * (wd + 3), 8.5, 0); q.castShadow = true; add(g, new THREE.BoxGeometry(0.5, 15, 0.5), new THREE.MeshBasicMaterial({ color: hdr(l.glow, 3) })).position.set(sd * (wd + 1.9), 8.5, 1.6); }
    const beam = add(g, new THREE.BoxGeometry(wd * 2 + 8, 4, 2.4), glowMat(w, `vec2 q=floor(vUv*vec2(26.,3.));vec3 c=mix(vec3(.02),vec3(.9),mod(q.x+q.y,2.));if(abs(vN.y)>.5)c=vec3(.06);gl_FragColor=vec4(c*(.55+.5*max(dot(normalize(vN),vec3(.3,.8,.5)),0.)),1.);`)); beam.position.y = 17; beam.castShadow = true;
    if (opt.gate) { // the ring you fly into at the end of the lap
      const R = wd + 11, ringM = std(w, '#1b1e26', { roughness: 0.3, metalness: 0.9 });
      const ring = add(g, new THREE.TorusGeometry(R, 2.2, 10, 72), ringM); ring.position.y = 7; ring.castShadow = true;
      const lit = add(g, new THREE.TorusGeometry(R - 2.4, 0.35, 6, 96), new THREE.MeshBasicMaterial({ color: hdr(l.accent, 3.2) })); lit.position.y = 7;
      const fins = new THREE.Group(); fins.position.y = 7; g.add(fins);
      for (let i = 0; i < 12; i++) { const f = add(fins, new THREE.BoxGeometry(1.4, 6.5, 5), ringM), a = (i / 12) * 6.283; f.position.set(Math.cos(a) * (R + 2.6), Math.sin(a) * (R + 2.6), 0); f.rotation.z = a - Math.PI / 2; }
      w.gateU = { uO: { value: 0 }, uC: { value: hdr(l.accent, 1.6) } };
      const mem = add(g, new THREE.CircleGeometry(R - 1.6, 72), glowMat(w, `vec2 p=(vUv-.5)*2.;float r=length(p),a=atan(p.y,p.x);
        float s=ns(vec3(cos(a+r*4.-uT*2.5)*2.6,sin(a+r*4.-uT*2.5)*2.6,r*5.-uT*4.)),st=pow(ns(vec3(cos(a)*30.,sin(a)*30.,r*3.-uT*9.)),5.);
        vec3 c=mix(uC*.25,uC*1.6+vec3(.5,.7,1.),pow(s,2.)*smoothstep(0.,.5,r))+vec3(1.,1.,1.2)*st*3.*smoothstep(.1,.8,r)+vec3(1.)*smoothstep(.25,0.,r)*2.5+uC*3.*smoothstep(.9,1.,r);
        gl_FragColor=vec4(c,uO*smoothstep(1.,.96,r)*(.55+.45*s));`, w.gateU, { pre: 'uniform vec3 uC;uniform float uO;', p: { transparent: true, side: D2, depthWrite: false } }));
      mem.position.y = 7; mem.renderOrder = 4; tick.push((t) => { fins.rotation.z = t * 0.25; mem.visible = w.gateU.uO.value > 0.01; });
    }
  }

  // ---------------------------------------------------------------- free flight: ring gates, corridor buoys, a guide line
  if (lp.flights.length) {
    const ringM = new THREE.MeshBasicMaterial({ color: hdr(l.pad, 2.6) }), hubM = std(w, '#20242c', { roughness: 0.35, metalness: 0.85 });
    for (const r of lp.rings) {
      const g = new THREE.Group(); w.place(g, r.s, r.x, FLY_H); S.add(g);
      add(g, new THREE.TorusGeometry(8.6, 0.42, 8, 56), ringM); const outer = add(g, new THREE.TorusGeometry(9.9, 0.5, 6, 6), hubM); outer.rotation.z = 0.52;
      const halo = glow(l.pad, 17, 0.45); g.add(halo); // the halo fades as the camera reaches the ring, or flying through it would veil the whole picture
      tick.push((t, cam) => { outer.rotation.z = t * 0.6 + r.i; halo.material.opacity = (0.6 + 0.3 * Math.sin(t * 4 + r.i)) * (cam ? clamp((cam.position.distanceTo(g.position) - 18) / 55, 0, 1) : 1); });
    }
    const line = glowMat(w, `float q=fract(vUv.y/26.-uT*2.4);vec3 c=uC*(.25+1.2*smoothstep(.55,.7,q)*smoothstep(1.,.9,q))*smoothstep(0.,.2,vUv.x)*smoothstep(1.,.8,vUv.x);gl_FragColor=vec4(c*.3,1.);`, padU, { pre: 'uniform vec3 uC;', p: { transparent: true, blending: ADD, depthWrite: false, side: D2 } });
    add(S, ribbon(lp, 0, 0, () => [-0.4, FLY_H - 3], () => [0.4, FLY_H - 3], (o) => o.fly), line).frustumCulled = false;
    const spots = []; for (const f of lp.flights) for (let d = 20; d < f.len; d += 55) for (const sd of [-1, 1]) spots.push([f.s + d, sd * (FLY_W + 2)]);
    let k = 0; scatter(w, new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshBasicMaterial({ color: hdr(l.glow, 2.4) }), spots.length, (o) => { const [s, x] = spots[k++]; w.place(o, s, x, FLY_H); o.scale.set(1, 2.2, 1); return true; }, { receive: false });
    for (const f of lp.flights) for (const s of [f.s - 1.2, f.s + f.len + 0.2]) flat(add(S, ribbon(lp, s, 1.2, (o) => [-o.w, 0.06], (o) => [o.w, 0.06], null, 4), new THREE.MeshBasicMaterial({ color: hdr(l.pad, 2.2), side: D2 })));
  }

  // ---------------------------------------------------------------- item crystals
  {
    const rows = lp.items, n = rows.length * rows[0]?.xs.length || 0; w.taken = new Float32Array(rows.length * 8);
    if (n) {
      const cm = glowMat(w, `vec3 v=normalize(cameraPosition-vW),n=normalize(vN);float f=1.-abs(dot(n,v));vec3 c=mix(uC*.45,uC*2.8,f*f)+vec3(1.)*pow(max(dot(reflect(-v,n),normalize(vec3(.3,.8,.4))),0.),14.)*1.5;gl_FragColor=vec4(c,1.);`, { uC: { value: C(l.accent) } }, { pre: 'uniform vec3 uC;' });
      const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1.5, 0).scale(0.8, 1.25, 0.8), cm, n), o = new THREE.Object3D(), base = [], id = [], spin = new THREE.Quaternion(), Y = new V(0, 1, 0); im.frustumCulled = false; S.add(im);
      rows.forEach((r, ri) => r.xs.forEach((x, ci) => { w.place(o, r.s, x, 2.3); base.push([o.position.clone(), o.quaternion.clone()]); id.push(ri * 8 + ci); }));
      tick.push((t) => { spin.setFromAxisAngle(Y, t * 1.8); for (let i = 0; i < n; i++) { const tk = w.taken[id[i]]; o.position.copy(base[i][0]); o.position.y += Math.sin(t * 2 + i) * 0.25; o.quaternion.copy(base[i][1]).multiply(spin); o.scale.setScalar(tk ? clamp((t - tk) * 2.5 - 5, 0, 1) : 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.instanceMatrix.needsUpdate = true; });
    }
  }

  // ---------------------------------------------------------------- gravity wells: a small moon, and streaks where the pull pays
  for (const q of lp.wells) {
    const mk = glowMat(w, `float k=fract(vUv.y/26.-uT*2.2);float x=uSd>0.?vUv.x:1.-vUv.x;float ln=smoothstep(.5,.95,k)*smoothstep(.25,.4,abs(fract(vUv.x*4.)-.5)+.12);float en=smoothstep(0.,.18,vA)*smoothstep(1.,.82,vA);gl_FragColor=vec4(uC*(ln*1.5+.18)*x*x*en,1.);`,
      { uC: { value: C(l.pad) }, uSd: { value: q.side }, uS0: { value: q.s - q.len * 0.5 }, uLn: { value: q.len } }, { pre: 'uniform vec3 uC;uniform float uSd;varying float vA;', vpars: 'uniform float uS0,uLn;varying float vA;', vmain: 'vA=(uv.y-uS0)/uLn;', p: { transparent: true, blending: ADD, depthWrite: false, side: D2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } });
    flat(add(S, ribbon(lp, q.s - q.len * 0.5, q.len, (o) => [q.side > 0 ? o.w * 0.1 : -o.w, 0.07], (o) => [q.side > 0 ? o.w : -o.w * 0.1, 0.07], null, 4), mk));
    const g = new THREE.Group(); w.place(g, q.s, q.side * (lp.sample(q.s).w + 34), 3); S.add(g);
    const moon = add(g, lump(20, 3, 0.35), std(w, l.prop || '#888', { roughness: 0.9, emissive: l.pad, emissiveIntensity: 0.1 }, STONE(0.22))), rings = []; moon.castShadow = true;
    for (let i = 0; i < 3; i++) { const t = add(g, new THREE.TorusGeometry(25, 0.2, 4, 64), new THREE.MeshBasicMaterial({ color: hdr(l.pad, 1.8), transparent: true })); t.rotation.x = 1.3 + i * 0.35; rings.push(t); }
    tick.push((t) => { moon.rotation.y = t * 0.15; rings.forEach((r, i) => { const k = mod(t * 0.5 + i / 3, 1); r.scale.setScalar(1.5 - k * 0.65); r.material.opacity = Math.sin(k * Math.PI); }); });
  }
  for (const q of lp.rifts) { const a = w.portal('#8f7bff', 4.6, 'entry'), b = w.portal('#57d9ff', 4.6, 'exit'); w.place(a, q.s, q.x, 3.6); w.place(b, q.s + q.jump, 0, 4); b.scale.setScalar(0.8); S.add(a, b); tick.push((t) => { const on = riftOpen(q, t), k = a.scale.x + ((on ? 1 : 0.12) - a.scale.x) * 0.12; a.scale.setScalar(k); b.scale.setScalar(k * 0.8); }); }
  for (const z of lp.hazards) hazard(w, z, flat);

  // ---------------------------------------------------------------- supports down to the ground, and arches
  if (w.ground) {
    const cols = []; for (let i = 8; i < lp.N; i += 22) if (lp.surf[i] && lp.U[i].y > 0.75) { const p = lp.P[i], g0 = w.ground(p.x, p.z) - 6, h = p.y - 2.8 - g0; if (h > 3) cols.push([p, g0, h]); }
    let c = 0; if (cols.length) scatter(w, new THREE.CylinderGeometry(1.1, 2.2, 1, 8), std(w, C(l.track).multiplyScalar(0.55), { roughness: 0.5, metalness: 0.6 }), cols.length, (o) => { const [p, g0, h] = cols[c++]; o.position.set(p.x, g0 + h / 2, p.z); o.scale.set(1.5, h, 1.5); return true; }, { cast: true });
  }
  const arch = opt.arch || defaultArch;
  (w.glows ||= []).push(...lp.arches.map((s) => ({ s, side: 0, c: l.accent, k: 0.55, r: 9 })), { s: 0, side: 0, c: l.glow, k: 0.6, r: 12 });
  for (const s of lp.arches) { const g = new THREE.Group(); w.place(g, s, 0, 0); S.add(g); arch(w, g, lp.sample(s).w, kit, s); }
}

// a plain gantry: two legs, a curved top, a line of light. Locations can supply their own.
function defaultArch(w, g, wd) {
  const l = w.look, m = std(w, l.prop || l.track, { roughness: 0.45, metalness: 0.6 }), R = wd + 9;
  const top = add(g, new THREE.TorusGeometry(R, 1.4, 8, 40, Math.PI), m); top.castShadow = true;
  add(g, new THREE.TorusGeometry(R - 1.7, 0.24, 6, 48, Math.PI), new THREE.MeshBasicMaterial({ color: hdr(l.glow, 2.6) }));
  for (const sd of [-1, 1]) { const f = add(g, new THREE.CylinderGeometry(1.6, 2.6, 6, 8), m); f.position.set(sd * R, -3, 0); }
}

function hazard(w, z, flat) {
  const lp = w.loop, l = w.look, S = w.scene, tick = w.tick;
  if (z.t === 'wind') return;
  if (z.t === 'ice') { flat(add(S, ribbon(lp, z.s, z.len, () => [z.x - z.hw, 0.05], () => [z.x + z.hw, 0.05], null, 4), glowMat(w, `vec3 v=normalize(cameraPosition-vW),n=normalize(vN);float a=fb(vec3(vW.xz*.25,2.));float e=smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x);float cr=smoothstep(.03,.0,abs(a-.5));vec3 c=mix(vec3(.5,.8,.86),vec3(1.),cr+.3*a)*.8;c+=vec3(1.)*pow(max(dot(reflect(-v,n),normalize(vec3(.3,.7,.4))),0.),30.)*1.6;gl_FragColor=vec4(c,e*.8);`, {}, { p: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } }))); return; }
  const g = new THREE.Group(); S.add(g);
  const warn = new THREE.MeshBasicMaterial({ color: hdr(z.t === 'geyser' ? l.pad : l.edge, 2) });
  if (z.t === 'asteroid') { // drifts across the flight corridor
    const m = add(g, lump(z.r, 2, 0.7), std(w, l.rock || l.prop || '#776', { roughness: 0.95 }, STONE())); m.castShadow = true; const halo = add(g, new THREE.TorusGeometry(z.r + 1.2, 0.14, 4, 40), warn);
    tick.push((t, cam) => { w.place(g, z.s, hazardX(z, t), FLY_H); m.rotation.set(t * 0.3 + z.ph, t * 0.45, 0); halo.quaternion.copy(g.quaternion).invert().multiply(cam.quaternion); }); return;
  }
  const ring = add(g, new THREE.TorusGeometry(z.r + 0.6, 0.18, 4, 36).rotateX(Math.PI / 2), warn); ring.position.y = 0.2;
  if (z.t === 'rock') { const m = add(g, lump(z.r, 2, 0.6), std(w, l.rock || l.prop || '#776', { roughness: 0.9 }, STONE())); m.position.y = z.r * 0.8; m.castShadow = true; tick.push((t) => { w.place(g, z.s, hazardX(z, t), 0); m.rotation.set(t * 0.5, t * 0.8, z.amp ? -hazardX(z, t) / z.r : 0); }); if (!z.amp) w.place(g, z.s, z.x, 0); return; }
  if (z.t === 'bomb') { // a target that fills as the eruption nears, then a burst of fire
    const u = { uP: { value: 0 }, uC: { value: hdr('#ff6a1e', 2.4) } };
    const disc = add(g, new THREE.CircleGeometry(z.r + 1.5, 48).rotateX(-Math.PI / 2), glowMat(w, `float r=length(vUv-.5)*2.;float fill=step(r,uP);vec3 c=uC*(.25*fill+1.2*smoothstep(.06,.0,abs(r-.94))+.8*smoothstep(.05,.0,abs(r-uP)))*(.7+.3*sin(uT*12.));gl_FragColor=vec4(c,smoothstep(1.,.97,r)*.9*(fill*.5+.5*step(.88,r)+step(abs(r-uP),.05)));`, u, { pre: 'uniform vec3 uC;uniform float uP;', p: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 } })); disc.position.y = 0.12;
    const fu = { uO: { value: 0 }, uC: { value: C('#ff7a1e') } }, h = 34;
    const fire = add(g, new THREE.CylinderGeometry(z.r * 1.5, z.r * 0.9, h, 24, 1, true), glowMat(w, `float a=vUv.x*6.283;float n=fb(vec3(cos(a)*2.2,sin(a)*2.2,vUv.y*4.-uT*7.));float k=smoothstep(.3,.6,n)*(1.-vUv.y*vUv.y)*uO;gl_FragColor=vec4(uC*(1.4+2.6*n),k*.95);`, fu, { pre: 'uniform vec3 uC;uniform float uO;', p: { transparent: true, side: D2, depthWrite: false } })); fire.position.y = h / 2;
    w.place(g, z.s, z.x, 0); ring.visible = false;
    tick.push((t) => { const ph = mod(t + z.ph, z.per) / z.per, on = ph < z.duty; u.uP.value = on ? 1 : smooth(z.duty, 1, ph); fu.uO.value += ((on ? 1 : 0) - fu.uO.value) * 0.25; fire.scale.y = 0.1 + fu.uO.value * 0.9; fire.position.y = (h * fire.scale.y) / 2; fire.visible = fu.uO.value > 0.02; }); return;
  }
  const hot = z.t === 'jet', dev = z.t === 'devil' || z.t === 'spout', wet = z.t === 'spout';
  const u = { uO: { value: 0 }, uC: { value: C(hot ? '#ff7a1e' : wet ? '#d8f6ff' : dev ? l.dust || '#e9a06a' : '#e8ffff') } };
  const h = wet ? 60 : dev ? 30 : 24, m = add(g, new THREE.CylinderGeometry(dev ? z.r * 2.4 : z.r * 1.25, dev ? z.r * 0.5 : z.r * 0.8, h, 24, 1, true), glowMat(w, `float a=vUv.x*6.283;float n=fb(vec3(cos(a${dev ? '+vUv.y*5.-uT*7.' : ''})*2.2,sin(a${dev ? '+vUv.y*5.-uT*7.' : ''})*2.2,vUv.y*${dev ? '3.' : '4.-uT*6.'}));float k=smoothstep(.32,.62,n)*(1.-vUv.y*vUv.y)*uO;gl_FragColor=vec4(uC*(${hot ? '1.2+2.4*n' : '.7+.55*n'}),k*${dev ? '.8' : '.9'});`, u, { pre: 'uniform vec3 uC;uniform float uO;', p: { transparent: true, side: D2, depthWrite: false } })); m.position.y = h / 2;
  w.place(g, z.s, z.x, 0);
  tick.push((t) => { if (dev) { w.place(g, z.s, hazardX(z, t), 0); u.uO.value = 1; return; } const on = hazardOn(z, t); u.uO.value += ((on ? 1 : 0) - u.uO.value) * 0.2; m.scale.y = 0.15 + u.uO.value * 0.85; m.position.y = (h * m.scale.y) / 2; const ph = mod(t + z.ph, z.per) / z.per; ring.scale.setScalar(on ? 1 : 0.6 + 0.4 * smooth(z.duty, 1, ph)); });
}

// Light runs: on the fast, open parts of a lap a row of slim frames stands over the deck, one every twenty metres or
// so, with light racing along them the way you are flying. Going through a run is the fastest-feeling moment of a lap,
// and the deck mirrors every frame. Placed by the shape of the road, so every circuit gets them, old or new: gentle
// curve, level crest, deck and both rails present, well clear of jumps, arches, loops and the start gantry.
export function runsOf(lp, n = 3, len = 210) {
  const bad = (s) => { const o = lp.sample(s, {}); return !o.surf || o.fly || !o.rl || !o.rr || o.cs * o.w > 0.12 || Math.abs(o.kh) > 0.0042 || Math.abs(o.kv) > 0.003 || lp.U[o.i].y < 0.72; };
  const near = (s, list, d) => list.some((q) => Math.abs(mod(s - q + lp.L / 2, lp.L) - lp.L / 2) < d), out = [], solid = [0, ...lp.arches], open = lp.jumps.map((j) => j.s);
  for (let s = 60; s < lp.L - len - 60 && out.length < n; s += 15) {
    let ok = !out.length || s - out[out.length - 1] > lp.L / (n + 1); for (let d = -20; ok && d <= len + 20; d += 10) if (bad(s + d) || near(s + d, solid, 34) || near(s + d, open, 60)) ok = false;
    if (ok) out.push(s);
  }
  return out;
}
function hoops(w) {
  const lp = w.loop, l = w.look; if (l.hoops === false) return; const starts = runsOf(lp, l.hoops ?? 3), list = []; w.runs = starts.map((s) => [s, 210]);
  for (const s of starts) for (let d = 0; d <= 210; d += 21) { list.push({ s: s + d }); (w.glows ||= []).push({ s: s + d, side: 0, c: l.glow, k: 0.28, r: 3.4 }); } if (!list.length) return;
  // one frame in the unit of half its width: raked legs, a broken corner, a flat top. It leans with the road's bank.
  const pts = [[1, -0.06], [1.05, 0.34], [0.84, 0.6], [0, 0.66], [-0.84, 0.6], [-1.05, 0.34], [-1, -0.06]], bar = (wd, dp, off) => {
    const parts = []; for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); parts.push(new THREE.BoxGeometry(L + wd * 0.7, wd, dp).translate(0, off, 0).rotateZ(a).translate((x0 + x1) / 2, (y0 + y1) / 2, 0)); }
    return kit.merged(parts);
  };
  const set = (o, sp) => { const wd = lp.sample(sp.s).w + 3.4; w.place(o, sp.s, 0, 0); o.scale.set(wd, wd, 1); };
  instances(w, bar(0.034, 1.5, -0.022), std(w, l.prop || l.track, { roughness: 0.32, metalness: 0.8 }), list, set, { chunk: 260, range: 900, cast: false, receive: false });
  const lit = glowMat(w, `float ph=vS/62.-uT*1.9;float p=pow(.5+.5*sin(ph*6.283),6.);float end=.55+.45*smoothstep(.0,.35,abs(vO.x));gl_FragColor=vec4(mix(uG,uK,p)*(.55+2.6*p)*end,1.);`, { uG: { value: C(l.glow) }, uK: { value: C(l.accent || l.pad) } }, { pre: 'uniform vec3 uG,uK;varying float vS;', vpars: 'attribute float aS;varying float vS;', vmain: 'vS=aS;' });
  for (const m of instances(w, bar(0.014, 0.5, 0.004), lit, list, set, { chunk: 260, range: 900, receive: false, lod: false })) { const a = new Float32Array(m.count), M = new THREE.Matrix4(), P = new V(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); P.setFromMatrixPosition(M); let b = 1e12, bs = 0; for (const q of list) { const k = lp.P[lp.idx(q.s)].distanceToSquared(P); if (k < b) { b = k; bs = q.s; } } a[i] = bs; } m.geometry = m.geometry.clone(); m.geometry.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 1)); }
}
