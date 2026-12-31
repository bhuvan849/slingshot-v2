// Shared builders for every location: materials with procedural detail, sky, far bodies, terrain, scattering,
// water and mirrors, simple generated shapes. A location module (world/loc/<id>.js) composes these into a place.
import { grain } from './lights.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { clamp, lerp, smooth, noise2 } from '../util.js';
import { cutGrid, lodOf } from './batch.js';
import { paintedSky, paintedBody } from './sky.js';

export const V = THREE.Vector3;
export const C = (h) => new THREE.Color(h);
export const hdr = (h, k) => new THREE.Color(h).multiplyScalar(k); // emissive colours above 1 are what bloom picks up
export const ADD = THREE.AdditiveBlending, D2 = THREE.DoubleSide;
export { mergeGeometries };

// (ns: smooth noise. The eight corners are worked out four at a time: the same numbers for a fraction of the sums, and it
// compiles faster, which is most of what a player waits for the first time a world is opened.)
export const NOISE = `
float hs(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);vec2 X=fract(vec2(i.x,i.x+1.)*.3183099+.1)*17.,Y=fract(vec2(i.y,i.y+1.)*.3183099+.1)*17.,Z=fract(vec2(i.z,i.z+1.)*.3183099+.1)*17.;vec4 P=X.xyxy*Y.xxyy,S=X.xyxy+Y.xxyy,c=mix(fract(P*Z.x*(S+Z.x)),fract(P*Z.y*(S+Z.y)),f.z);vec2 e=mix(c.xz,c.yw,f.x);return mix(e.x,e.y,f.y);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

// The picture is kept in 32 bits a pixel instead of 64: half as much to carry to and from its memory every pass, which is
// most of what limits it. That is a little coarse for a smooth sky, so there every pixel is nudged by less than one step, and the steps vanish.
export const lean = { on: false, of(o) { if (!this.on) return o; const { texture: t } = o; t.internalFormat = 'R11F_G11F_B10F'; t.format = THREE.RGBFormat; return o; } };
const NUDGE = () => (lean.on ? '\n{ vec3 k = max(gl_FragColor.rgb, vec3(1e-4)); gl_FragColor.rgb += exp2(floor(log2(k)) - vec3(6., 6., 5.)) * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .25); }' : '');

// Fog that is thicker low down and thins with height: gives valleys mist and keeps peaks and sky objects clear.
const FOG = `
#ifdef USE_FOG
  { float fd = length(vWp - cameraPosition), fh = exp(-max(vWp.y - uFogY, 0.) * uFogH);
    float ff = 1. - exp(-fd * fd * fogDensity * fogDensity * mix(.2, 1., fh));
    float lowAir = exp(-max(vWp.y - (uFogY - 14.), 0.) * uFogH * 1.8);
    float veil = 1. - exp(-fd * fogDensity * .35 * lowAir);
    ff = clamp(ff + veil * (1. - ff) * .22, 0., .92);
    if (ff > .004) { // the air has the colour of the sky behind it, and shines where you look towards the sun
      vec3 dv = (vWp - cameraPosition) / max(fd, .01); vec3 far = fogColor;
      #ifdef USE_ENVMAP
      far = mix(far, skyBox(skyAt(normalize(vec3(dv.x, max(dv.y, .015), dv.z))), 5.) * uHue, .55 * uAirK);
      #endif
      float to = max(dot(dv, uAirD), 0.); far += uAirG * (to * to * to * .35 + pow(to, 12.) * .8);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, far, ff); } }
#endif`;

// The sky's light on a surface. three.js reads it from the blurred sky map with a page of sums for every pixel and up to
// five lookups. For anything but a polished surface that light changes so slowly with direction that a small table does
// as well: SKY_T squares of 64, one for each degree of blur the sky map has, each the whole sphere folded flat
// (world.js fills it when it makes the sky map). Polished spots still read the sky map itself.
export const SKY_N = 64, SKY_T = 6, SKY_R = [1, 0.8, 2 / 3, 1.6 / 3, 0.4, 0.305]; // the roughness of each square
// Polished surfaces: three more, sharper squares side by side (sizes, and which of the sky map's own steps each one is)
export const POL = [[512, 0, 0, 8], [128, 512, 0, 6], [64, 512, 128, 4]], POL_W = 640, POL_H = 512;
export const SKY = `
uniform sampler2D tSky,tSkyP;uniform vec3 uHue;
vec2 skyAt(vec3 n){n/=abs(n.x)+abs(n.y)+abs(n.z);vec2 q=n.y>=0.?n.xz:(1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.);return (q*.5+.5)*${(SKY_N - 1).toFixed(1)}+.5;}
vec3 skyBox(vec2 p,float i){return textureLod(tSky,vec2((p.x+i*${SKY_N.toFixed(1)})/${(SKY_N * SKY_T).toFixed(1)},p.y/${SKY_N.toFixed(1)}),0.).rgb;}
vec3 skyPol(vec3 d,float r){vec2 s=skyAt(d),n=(s-.5)/${(SKY_N - 1).toFixed(1)};float m=r<.21?min(-2.*log2(1.16*max(r,.02)),8.):3.+(.305-r)/.095;
vec2 a=n*511.+.5,b=n*127.+vec2(512.5,.5),c=n*63.+vec2(512.5,128.5);const vec2 z=vec2(1./640.,1./512.);
if(m>6.)return mix(textureLod(tSkyP,b*z,0.).rgb,textureLod(tSkyP,a*z,0.).rgb,(m-6.)*.5);if(m>4.)return mix(textureLod(tSkyP,c*z,0.).rgb,textureLod(tSkyP,b*z,0.).rgb,(m-4.)*.5);return mix(skyBox(s,5.),textureLod(tSkyP,c*z,0.).rgb,clamp(m-3.,0.,1.));}
`; export const SKYLIT = `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  iblIrradiance += PI * envMapIntensity * skyBox(skyAt(inverseTransformDirection(geometryNormal, viewMatrix)), 0.);
  { float sr = material.roughness;
    #ifndef DULL
    if (sr < .305) { vec3 rv = reflect(-geometryViewDir, geometryNormal); radiance += envMapIntensity * skyPol(inverseTransformDirection(normalize(mix(rv, geometryNormal, sr * sr)), viewMatrix), sr); } else
    #endif
    { vec3 rv = reflect(-geometryViewDir, geometryNormal); vec2 rp = skyAt(inverseTransformDirection(normalize(mix(rv, geometryNormal, sr * sr)), viewMatrix)); float sm = clamp(roughnessToMip(sr) + 2., 0., 5.), si = min(floor(sm), 4.); radiance += envMapIntensity * mix(skyBox(rp, si), skyBox(rp, si + 1.), sm - si); } }
  #ifdef USE_CLEARCOAT
  clearcoatRadiance += envMapIntensity * skyPol(inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix), material.clearcoatRoughness);
  clearcoatRadiance *= uHue;
  #endif
  iblIrradiance *= uHue; radiance *= uHue; // what the sky is now, against what it was when it was painted (weather.js, the hours)
#endif`;

// A lit, shadowed, reflective three.js material with our own procedural detail spliced in.
// Snippets run in the standard material's shader with these extra names available:
//   vWp world position, vWn world normal, vOp object position, vU uv, uT time, the noise functions above.
//   color:    may change diffuseColor.rgb          rough:  roughnessFactor      metal: metalnessFactor
//   emissive: totalEmissiveRadiance                normal: normal (view space)  final: outgoingLight
//   vert:     may move `transformed` (object space) before the world position is taken
// (About every read of a picture below that stands inside an `if`: it names its level of detail, or how fast its place changes from pixel to
// pixel, itself. A plain read has to work that out from the pixels next to it, and for that the graphics chip runs both sides of the `if`, always.)
// Ground seen close up: two sizes of the same tile (tiles.js). Far away, where the fine one would only be grey, it becomes a very wide one instead, so the
// land has a grain to it all the way out, for the same two looks.
const GRAIN = `
  { float gd = length(vWp - cameraPosition); vec3 gx = dFdx(vWp), gy = dFdy(vWp), ga = abs(vWn); vec2 gp = vWp.xz; vec4 gg = vec4(gx.xz, gy.xz); grM = 0.; if (ga.y < .7) { if (ga.x > ga.z) { gp = vWp.zy; gg = vec4(gx.zy, gy.zy); grM = 1.; } else { gp = vWp.xy; gg = vec4(gx.xy, gy.xy); grM = 2.; } } grK = uMir > .5 ? 0. : 1. - smoothstep(500., 1300., gd); if (grK > .01) { float gs = gd < 105. ? .171 : .0083, gm = gd < 105. ? 1. - smoothstep(60., 100., gd) : smoothstep(105., 190., gd); vec4 g1 = textureGrad(tGrain, gp * gs, gg.xy * gs, gg.zw * gs), g2 = textureGrad(tGrain, gp.yx * .0373 + .37, gg.yx * .0373, gg.wz * .0373); grA.xy = (g1.xy - .5) * 1.7 * gm + (g2.yx - .5) * 1.7; float gl = mix(1., mix(1., .4 + 1.2 * g1.b, gm) * (.4 + 1.2 * g2.b), .85 * grK); diffuseColor.rgb *= gl; grA.z = gl; } }`;
// The same for walls, rocks, trunks and machines, laid on in the thing's own axes, so it stays put on what moves. WS: tile size, WN: how much it stands out,
// WD: how far away it can be seen
const WEAR = `
  { float wd = uMir > .5 ? 0. : 1. - smoothstep(WD0, WD1, length(vWp - cameraPosition)); wrD = vec2(0.); vec3 wx = dFdx(vOs), wy = dFdy(vOs); if (wd > .01) { vec3 wa = abs(cross(wx, wy)); vec2 wq = vOs.xy, wu = wx.xy, wv = wy.xy; if (wa.y > max(wa.x, wa.z)) { wq = vOs.xz; wu = wx.xz; wv = wy.xz; } else if (wa.x > wa.z) { wq = vOs.zy; wu = wx.zy; wv = wy.zy; } vec4 w1 = textureGrad(tGrain, wq * WQ, wu * WQ, wv * WQ), w2 = W2; diffuseColor.rgb *= max(0., 1. + ((w1.b - .5) * WA + (w2.b - .5) * WB) * wd);WL } }`;
const WLEAN = ` vec2 wl = (w1.xy - .5) * WN * wd; wrD = -vec2(dot(wl, wu), dot(wl, wv));`;
const WTURN = `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), wa = cross(sy, normal), wb = cross(normal, sx); float dt = dot(sx, wa); normal = normalize(abs(dt) * normal - sign(dt) * (wrD.x * wa + wrD.y * wb)); }`;
// Light that comes and goes beside the road: a burning trail, a shock wave, a ship breaking up (main.js places them)
export const LAMPS = 'uniform float uLmN;uniform vec4 uLmP[4];uniform vec3 uLmC[4];vec3 lamps(vec3 p){vec3 c=vec3(0.);if(uLmN>.5)for(int i=0;i<4;i++){vec3 d=p-uLmP[i].xyz;float a=max(0.,1.-dot(d,d)*uLmP[i].w);c+=uLmC[i]*a*a;}return c;}\n';
export const lampSet = () => ({ uLmN: { value: 0 }, uLmP: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -1e5, 0, 1)) }, uLmC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) } });
const WQS = { rock: ['.094', '100.', '260.', '.95', '1.25', '1.5'], metal: ['.115', '40.', '110.', '.7', '.5', '.75'], plain: ['.43', '18.', '58.', '.55', '.7', '0.'] };
function wear(body, q) { const [s, d0, d1, a, b, n] = WQS[body], two = body === 'plain' ? 'vec2(.13, .061)' : body === 'rock' ? '.027' : ''; return WEAR.replace('WL', body === 'plain' ? '' : WLEAN).replace(/WQ/g, body === 'plain' && q < 2 ? 'vec2(.27, .1)' : s).replace('W2', two && (q > 1 || body === 'rock') ? `textureGrad(tGrain, wq * ${two} + .21, wu * ${two}, wv * ${two})` : 'w1').replace('WD0', d0).replace('WD1', d1).replace('WA', a).replace('WB', b).replace('WN', n); }
export const stuff = (w) => (w.stuff ||= { land: { value: grain() }, rock: { value: grain() }, metal: { value: grain() }, plain: { value: grain() } });
export function surface(w, mat, o = {}) {
  const land = /^(terrain|mars-terrace)/.test(o.key || ''), fine = w.q > 0 && land ? (stuff(w).land.used = true, w.stuff.land) : null, body = /^stone|rock|slab|cake|berg|pl-stone|ur-rub|rg-moon|cinder/.test(o.key || '') || (/^std$/.test(o.key || '') && mat.roughness >= 0.9 && mat.metalness < 0.2) ? 'rock' : mat.metalness >= 0.4 ? 'metal' : 'plain', worn = w.q > 0 && !land && !mat.transparent && !/^(deck|under|kerb|water|fringe|dress-(flag|drone))/.test(o.key || '') ? (stuff(w)[body].used = true, w.stuff[body]) : null, lean = worn && body !== 'plain', uniforms = { ...w.u, ...(fine || worn ? { tGrain: fine || worn } : {}), ...(w.lampU && (fine || worn) ? w.lampU : {}), ...(o.uniforms || {}) }, dull = !o.rough && mat.roughness >= 0.36 && !mat.roughnessMap; // (never polished anywhere: the shader need not know how to be)
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;\nvarying vec3 vOp;\nvarying vec2 vU;\nuniform float uT;\n${worn ? 'varying vec3 vOs;\n' : ''}${NOISE}\n${o.vpars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOp = position;\nvU = uv;\n${worn ? 'vOs = position;\n#ifdef USE_INSTANCING\nvOs *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));\n#endif\n#ifdef USE_BATCHING\nvOs *= vec3(length(batchingMatrix[0].xyz), length(batchingMatrix[1].xyz), length(batchingMatrix[2].xyz));\n#endif\n' : ''}${o.vert || ''}\n{ vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal;\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;\n#endif\n#ifdef USE_BATCHING\nwq = batchingMatrix * wq; wn = mat3(batchingMatrix) * wn;\n#endif\nvWp = (modelMatrix * wq).xyz; vWn = normalize(mat3(modelMatrix) * wn); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;\nvarying vec3 vOp;\nvarying vec2 vU;\nuniform float uT, uNight, uMir, uFogY, uFogH, uAirK; uniform vec3 uRimL, uAirD, uAirG;\n${NOISE}${SKY}${dull ? '#define DULL\n' : ''}${fine ? 'uniform sampler2D tGrain;vec4 grA;float grK,grM;\n' : worn ? 'uniform sampler2D tGrain;varying vec3 vOs;vec2 wrD;\n' : ''}${fine || worn ? LAMPS : ''}${o.fpars || ''}`)
      .replace('#include <lights_fragment_maps>', SKYLIT)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.color || ''}${fine ? GRAIN : worn ? wear(body, w.q) : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // Small local variation breaks up uniform highlights across rocks, ice,
        // metal and terrain while keeping each material's authored roughness.
        roughnessFactor = clamp(roughnessFactor * (0.94 + 0.12 * hs(vOp * 1.2)), 0.035, 1.0);
        ${o.rough || ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.metal || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal || ''}${fine ? '\nif (grK > .01) normal = normalize(normal + (viewMatrix * vec4(grM < .5 ? vec3(grA.x, 0., grA.y) : grM < 1.5 ? vec3(0., grA.yx) : vec3(grA.xy, 0.), 0.)).xyz * min(1., grK * 1.2));' : lean ? WTURN : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive || ''}${o.lit ? `\ntotalEmissiveRadiance += diffuseColor.rgb * uNight * (${o.lit});` : ''}`)
      .replace('#include <opaque_fragment>', `${o.final || ''}${fine || worn ? '\noutgoingLight += lamps(vWp) * (diffuseColor.rgb * 1.6 + .02);' : ''}
        { vec3 rv = normalize(-vViewPosition); float rim = pow(1. - max(dot(normalize(normal), rv), 0.), 3.0); ${o.rim === false ? '' : 'outgoingLight += uRimL * rim;'} }
        { outgoingLight = max(outgoingLight, vec3(0.)); float sfMax = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (sfMax > 10.) outgoingLight *= 10. / sfMax; } // keep extreme glints controlled before bloom
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', FOG + NUDGE());
  };
  if (!o.uniforms && !o.fpars && /^(std|phys)$/.test(o.key || '')) mat.userData.twin = true; // (batch.js, gather)
  const tier = w.q; mat.userData.turn = o.turn ?? (/^deck/.test(o.key) ? 1 : /^under/.test(o.key) ? 7 : /^(terrain|mars-terrace)/.test(o.key) ? 8 : /^water/.test(o.key) ? 9 : 4); mat.userData.batch = true; // (the tier is in the key: some snippets are written differently for each one)
  mat.customProgramCacheKey = () => (o.key || (o.key = 'k' + Math.random().toString(36).slice(2))) + tier + (dull ? 'd' : '') + (worn ? 'w' + body[0] : '');
  return mat;
}
// Wind for plants: merge into a surface() option object. Bends each instance more the higher a vertex is above its
// root, with a phase that differs from plant to plant. amount is metres of sway per metre of height.
export const sway = (amount = 0.04, speed = 1.3) => ({
  vert: `{ float swH = max(position.y, 0.);
#ifdef USE_INSTANCING
    vec3 swO = instanceMatrix[3].xyz;
#else
    vec3 swO = vec3(0.);
#endif
    float swP = uT * ${speed.toFixed(2)} + swO.x * .05 + swO.z * .07;
    transformed.x += sin(swP) * swH * ${amount.toFixed(4)}; transformed.z += cos(swP * .8 + 1.) * swH * ${(amount * 0.6).toFixed(4)}; }`,
});
// the usual lit material; colour detail is optional
export const std = (w, color, p = {}, o) => surface(w, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, ...p }), o || { key: 'std' });
export const phys = (w, color, p = {}, o) => surface(w, new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0.1, ...p }), o || { key: 'phys' });

// Unlit shader material for skies, glows, holograms and other things that make their own light.
const VERT = `varying vec3 vW,vN,vO;varying vec2 vUv;
#include <batching_pars_vertex>
void main(){vUv=uv;vO=position;vec4 p=vec4(position,1.);
#ifdef USE_BATCHING
#include <batching_vertex>
p=batchingMatrix*p;vN=normalize(mat3(modelMatrix)*mat3(batchingMatrix)*normal);
#elif defined(USE_INSTANCING)
p=instanceMatrix*p;vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
#else
vN=normalize(mat3(modelMatrix)*normal);
#endif
p=modelMatrix*p;vW=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
export function glowMat(w, frag, uniforms = {}, o = {}) {
  return new THREE.ShaderMaterial({
    userData: { batch: !o.vert }, uniforms: { ...w.u, ...uniforms },
    vertexShader: o.vert || VERT.replace('void main(){', (o.vpars || '') + 'void main(){' + (o.vmain || '')),
    fragmentShader: `uniform float uT;varying vec3 vW,vN,vO;varying vec2 vUv;${NOISE}${o.pre || ''}\nvoid main(){${frag}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    // Emissive world details stay vivid under ACES; bloom handles their halo separately.
    toneMapped: false,
    ...(o.p || {}),
  });
}
export const add = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };

// ------------------------------------------------------------------------------------------------ sky
// look: { top, mid, hor, low, sun, sunDir, stars, neb, nebc, nebc2, haze, cloud, cloudc, aurora, aurc, aurc2, band }
export function sky(w, l, o = {}) {
  const sun = new V(...l.sunDir).normalize();
  const u = {
    uTop: { value: C(l.top) }, uMid: { value: C(l.mid) }, uHor: { value: C(l.hor) }, uLow: { value: C(l.low) }, uSun: { value: sun }, uSunC: { value: C(l.sun) },
    uStars: { value: l.stars ?? 0 }, uNeb: { value: (l.neb ?? 0) * 2 }, uNebC: { value: C(l.nebc || '#000') }, uNebC2: { value: C(l.nebc2 || l.nebc || '#000') }, uHaze: { value: l.haze ?? 0.25 },
    uCloud: { value: l.cloud ?? 0 }, uCloudC: { value: C(l.cloudc || '#fff') }, uAur: { value: l.aurora ?? 0 }, uAurC: { value: C(l.aurc || '#3f9') }, uAurC2: { value: C(l.aurc2 || '#a5f') }, uBand: { value: l.band ?? 0 }, uDisc: { value: l.disc ?? 1 },
  };
  if (!o.live) return paintedSky(w, l, u, { glowMat, add, lean });
  const dome = add(w.far, new THREE.SphereGeometry(7000, 48, 32), glowMat(w, `
    vec3 d=normalize(vW-cameraPosition);float y=d.y;
    vec3 c=mix(uHor,uMid,smoothstep(0.,.3,y));c=mix(c,uTop,smoothstep(.22,.85,y));c=mix(c,uLow,smoothstep(0.,-.35,y));
    float sd=max(dot(d,uSun),0.);
    float hz=exp(-abs(y)*10.)*uHaze*.22;
    c=mix(c,mix(uHor,uSunC*.35,smoothstep(-.1,.55,sd)),hz); // a thin, world-tinted atmosphere gives distant silhouettes a clear depth cue
    c+=uSunC*pow(sd,5.)*uHaze*smoothstep(-.25,.25,y+.1);
    float gb=0.;if(uBand>0.){float bd=dot(d,normalize(vec3(.35,.8,-.48)))*5.5;gb=exp(-bd*bd)*uBand;float bn=fb(d*6.+3.),lane=smoothstep(.3,.62,fb(d*17.+7.));c+=mix(vec3(.3,.36,.66),vec3(.8,.68,.56),bn)*gb*.1*(.3+bn)*lane;} // the galaxy: a faint glow broken by dust lanes, and more stars (below)
    if(uNeb>0.){float nb=smoothstep(.42,.85,fb(d*2.6+vec3(3.,1.,8.)))*uNeb;float rg=1.-abs(2.*ns(d*6.5+fb(d*3.)*2.4)-1.);c+=mix(uNebC,uNebC2,smoothstep(.3,.7,fb(d*4.+2.)))*nb*(.3+fb(d*9.)+1.1*rg*rg*rg*rg);c*=1.-.55*smoothstep(.55,.72,fb(d*5.+20.))*smoothstep(0.,.4,nb);}
    if(uStars>0.){vec3 q=d*170.,i=floor(q),f=fract(q)-.5;float h=hs(i);float tw=.8+.2*sin(uT*2.5+h*90.);
      c+=mix(vec3(1.,.86,.72),vec3(.78,.88,1.),hs(i+7.))*step(.982-.01*gb,h)*smoothstep(.34,0.,length(f))*uStars*(.5+1.6*hs(i+3.))*tw*smoothstep(-.25,.25,y+.25);
      q=d*420.;i=floor(q);f=fract(q)-.5;h=hs(i);c+=vec3(.9,.93,1.)*step(.975-.06*gb,h)*smoothstep(.3,0.,length(f))*uStars*.45*smoothstep(-.2,.3,y+.25);}
    if(uAur>0.){float az=atan(d.z,d.x);float band=smoothstep(.3,.7,fb(vec3(az*2.5,uT*.03,1.)));float cur=smoothstep(.3,.8,fb(vec3(az*11.+uT*.08,y*2.5,4.)));
      c+=mix(uAurC,uAurC2,smoothstep(.1,.55,y))*smoothstep(.06,.22,y)*smoothstep(.8,.3,y)*band*cur*uAur*1.8;}
    if(uCloud>0.&&y>-.03){vec2 p=d.xz/max(d.y+.1,.04);float wp=ns(vec3(p*.9,5.));p+=vec2(wp,-wp)*.35;
      float ci=ns(vec3(p.x*.7+wp,p.y*5.5,8.))*ns(vec3(p*vec2(1.6,9.)+uT*.004,2.));c=mix(c,mix(uCloudC,uSunC,.35),smoothstep(.22,.62,ci)*uCloud*.55*smoothstep(.02,.3,y)); // high ice cloud, combed out by the wind
      vec3 q=vec3(p*1.3+uT*.003,1.);float cl=fb(q)+.35*fb(vec3(p*4.,3.));float lo=1.05-uCloud*.55,m=smoothstep(lo,lo+.26,cl)*smoothstep(-.02,.12,y);
      if(m>.01){float to=fb(q+vec3(normalize(uSun.xz+1e-3)*.22,.12));float lit=clamp(.55+(cl-.18-to)*1.5,0.,1.),thick=smoothstep(lo+.02,lo+.42,cl); // how much cloud lies between here and the sun
        vec3 cc=mix(uCloudC*mix(.72,.34,thick),uCloudC*1.06,lit);cc=mix(cc,uHor,.25*(1.-lit)*thick)+uSunC*pow(sd,4.)*(.35+1.1*(1.-thick))*.6;c=mix(c,cc,m*.94);}}
    c+=uSunC*(pow(sd,900.)*3.+pow(sd,30.)*.22)*uDisc;
    gl_FragColor=vec4(c,1.);${NUDGE()}`, u, { pre: 'uniform vec3 uTop,uMid,uHor,uLow,uSun,uSunC,uNebC,uNebC2,uCloudC,uAurC,uAurC2;uniform float uStars,uNeb,uHaze,uCloud,uAur,uBand,uDisc;', p: { side: THREE.BackSide, depthWrite: false, fog: false } }));
  dome.renderOrder = -10; dome.frustumCulled = false; w.skyU = u; return dome;
}

// A planet, moon or star far away. It rides with the camera, so it never gets closer.
// b: { k: earth | gas | ringed | rock | star | ocean | ice, dir, r, c, c2, tilt, ring: [inner, outer] }
const SURF = {
  earth: `float a=fb(n*2.3+1.7);vec3 c=mix(vec3(.02,.12,.42),vec3(.08,.34,.62),smoothstep(.4,.5,a));c=mix(c,mix(vec3(.1,.3,.1),vec3(.5,.38,.2),fb(n*6.)),smoothstep(.515,.53,a));c=mix(c,vec3(.95),smoothstep(.5,.72,fb(n*vec3(3.,6.,3.)+uT*.004+9.)));c=mix(c,vec3(.95),smoothstep(.86,.92,abs(n.y)));vec3 rim=vec3(.3,.65,1.);`,
  gas: `float y=n.y+.035*(fb(n*vec3(4.,14.,4.)+uT*.004)-.5);float b=sin(y*24.)*.5+.5;b=mix(b,ns(vec3(y*17.,2.,1.)),.55);vec3 c=mix(uC,uC2,b);c=mix(c,vec3(.98,.93,.84),.5*smoothstep(.62,.8,ns(vec3(y*9.,7.,3.))));vec2 sp=vec2((n.x-.1)*2.2,(n.y+.3)*4.6);c=mix(c,uC*.8+vec3(.2,0.,0.),smoothstep(.42,.3,length(sp))*step(0.,n.z+1.));vec3 rim=mix(uC2,vec3(1.),.3);`,
  rock: `float a=fb(n*3.);vec3 c=uC*(.55+.75*smoothstep(.3,.65,a));c*=1.-.35*smoothstep(.62,.7,ns(n*7.));c=mix(c,uC2,smoothstep(.72,.8,fb(n*9.+4.))*.8);vec3 rim=uC;`,
  ocean: `float a=fb(n*2.+3.);vec3 c=mix(uC*.5,uC,smoothstep(.3,.6,a));c=mix(c,vec3(.97),smoothstep(.48,.7,fb(n*vec3(3.,5.,3.)+uT*.004+2.)));vec3 rim=mix(uC2,vec3(1.),.4);`,
  ice: `float a=fb(n*3.+1.);vec3 c=mix(uC*.75,uC,a);float cr=smoothstep(.04,.0,abs(ns(n*6.)+.4*ns(n*17.)-.7));c=mix(c,uC2,cr*.8);vec3 rim=vec3(.8,.95,1.);`,
  star: `float a=fb(n*5.+uT*.03);vec3 c=uC*(1.3+2.2*a)+uC2*smoothstep(.55,.8,fb(n*11.-uT*.05))*1.5;vec3 rim=uC*2.5;`,
};
export function body(w, b) {
  const dir = new V(...b.dir).normalize(), sun = w.skyU.uSun.value, L = sun.clone().multiplyScalar(0.9).addScaledVector(dir, -0.75).normalize();
  const kind = b.k === 'ringed' ? 'gas' : b.k, uni = { uC: { value: C(b.c || '#b98a5a') }, uC2: { value: C(b.c2 || b.c || '#f0d8b0') }, uL: { value: L }, uHz: { value: b.haze ?? 0 }, uHor: w.skyU.uHor, uMid: w.skyU.uMid };
  const g = new THREE.Group(); g.position.copy(dir).multiplyScalar(5200); g.rotation.set(0.25, 0, b.tilt ?? 0.16); w.far.add(g);
  if (kind !== 'star' && paintedBody(w, b, kind, g, uni, { glowMat, add })) return g;
  const m = add(g, new THREE.SphereGeometry(b.r, 64, 40), glowMat(w, `vec3 n=normalize(vO);${SURF[kind]}vec3 wn=normalize(vN),v=normalize(cameraPosition-vW);
    float day=${kind === 'star' ? '1.' : 'smoothstep(-.12,.5,dot(wn,uL))'};c*=.04+day;c+=rim*pow(clamp(1.-dot(wn,v),0.,1.),3.)*.6*day;${b.pale ? 'c=mix(uMid*1.12,c*.5+uMid*.62,day*.85);' : ''} // (a moon by day: its dark side is the blue of the sky)
    gl_FragColor=vec4(mix(c,uHor,${kind === 'star' ? '0.' : 'smoothstep(.25,-.05,normalize(vW-cameraPosition).y)*uHz'}),1.);`, uni, { pre: 'uniform vec3 uC,uC2,uL,uHor,uMid;uniform float uHz;', p: { depthWrite: false, fog: false } }));
  m.renderOrder = -8;
  if (kind === 'star') { // corona
    const q = add(g, new THREE.PlaneGeometry(b.r * 7, b.r * 7), glowMat(w, `float r=length(vUv-.5)*2.;float a=atan(vUv.y-.5,vUv.x-.5);float ray=.75+.25*ns(vec3(a*6.,uT*.1,1.));gl_FragColor=vec4(uC*pow(max(1.-r,0.),2.4)*1.6*ray,1.);`, uni, { pre: 'uniform vec3 uC;', p: { blending: ADD, depthWrite: false, transparent: true, fog: false } }));
    q.renderOrder = -9; w.tick.push((t, cam) => q.lookAt(cam.position));
  }
  if (b.ring) {
    const [r0, r1] = b.ring, q = add(g, new THREE.RingGeometry(b.r * r0, b.r * r1, 128, 1), glowMat(w, `float r=length(vO.xy)/${b.r.toFixed(1)};float a=.35+.65*ns(vec3(r*26.,1.,4.));a*=smoothstep(${r0.toFixed(2)},${(r0 + 0.07).toFixed(2)},r)*smoothstep(${r1.toFixed(2)},${(r1 - 0.1).toFixed(2)},r)*(1.-.92*smoothstep(1.92,1.95,r)*smoothstep(2.03,2.,r));
      vec3 c=mix(uC*.7,uC2,ns(vec3(r*15.,8.,2.)));gl_FragColor=vec4(c,a*.95);`, uni, { pre: 'uniform vec3 uC,uC2;', p: { transparent: true, side: D2, depthWrite: false, fog: false } }));
    q.rotation.x = -Math.PI / 2 + 0.12; q.renderOrder = -7;
  }
  return g;
}

// a soft round light, always facing the camera: lamps, beacons, distant suns
let glowTex;
export function glow(color, size, k = 2) {
  if (!glowTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(c); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: hdr(color, k), blending: ADD, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(size); return s;
}

// ------------------------------------------------------------------------------------------------ ground
// A coarse map of "how far is the deck from here, and how high is it", so terrain and scenery can keep clear of it.
export function field(loop, margin = 1500, cell = 30) {
  const pts = []; for (let i = 0; i < loop.N; i += 5) pts.push([loop.P[i].x, loop.P[i].y, loop.P[i].z, i]);
  const box = new THREE.Box3().setFromPoints(loop.P), x0 = box.min.x - margin, z0 = box.min.z - margin, nx = Math.ceil((box.max.x - box.min.x + 2 * margin) / cell) + 1, nz = Math.ceil((box.max.z - box.min.z + 2 * margin) / cell) + 1;
  const D = new Float32Array(nx * nz), Y = new Float32Array(nx * nz), Lo = new Float32Array(nx * nz), I = new Int32Array(nx * nz);
  const runs = []; let near0 = 0; for (let a = 0; a < pts.length; a += 12) { const l = pts.slice(a, a + 12), cx = l.reduce((s, p) => s + p[0], 0) / l.length, cz = l.reduce((s, p) => s + p[2], 0) / l.length; runs.push([cx, cz, Math.max(...l.map((p) => Math.hypot(p[0] - cx, p[2] - cz))) + 0.01, a, Math.min(pts.length, a + 12)]); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell; let dm = 1e12, ym = 0, im = 0, lo = 1e9;
    // (stretch by stretch: one that lies farther than what has been found already, and farther than the reach of `lo`, is not looked at.
    // The point nearest to the last cell says roughly what to expect here.)
    if (i) { const p = pts[near0]; dm = (p[0] - x) ** 2 + (p[2] - z) ** 2 + 1e-6; }
    for (let b = 0; b < runs.length; b++) { const R = runs[b], c = Math.sqrt((R[0] - x) ** 2 + (R[1] - z) ** 2) - R[2]; if (c > 0 && c * c > dm && c * c > 12000) continue;
      for (let a = R[3]; a < R[4]; a++) { const p = pts[a], q = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (q < dm) { dm = q; ym = p[1]; im = p[3]; near0 = a; } if (q < 12000 && p[1] < lo) lo = p[1]; } }
    const k = j * nx + i; D[k] = Math.sqrt(dm); Y[k] = ym; Lo[k] = lo; I[k] = im;
  }
  const at = (A, x, z) => { const fx = clamp((x - x0) / cell, 0, nx - 1.001), fz = clamp((z - z0) / cell, 0, nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, k = j * nx + i; return lerp(lerp(A[k], A[k + 1], a), lerp(A[k + nx], A[k + nx + 1], a), b); };
  const near = (A, x, z) => A[Math.round(clamp((z - z0) / cell, 0, nz - 1)) * nx + Math.round(clamp((x - x0) / cell, 0, nx - 1))];
  return { box, mid: box.getCenter(new V()), dist: (x, z) => at(D, x, z), y: (x, z) => at(Y, x, z), low: (x, z) => near(Lo, x, z), idx: (x, z) => near(I, x, z), u: (x, z) => near(I, x, z) / loop.N, zone: (x, z) => loop.zone(near(I, x, z) * loop.ds) };
}

// Terrain under and around the circuit. o.height(x, z) is the land as the location imagines it; near the deck it is
// pulled down to `clear` metres under it (or up to it, for a deck laid on the ground) so the two never fight.
// o: { height, clear = 18, near = 40, far = 240, size = 7000, seg, color (glsl), rough (glsl), uniforms, base, p }
export function terrain(w, o) {
  const f = w.field, nearD = o.near ?? 40, farD = o.far ?? 240, clearOf = typeof o.clear === 'function' ? o.clear : () => o.clear ?? 18; // clear may vary along the lap: (u, zoneTag) => metres
  w.ground = (x, z) => { const d = f.dist(x, z), h = o.height(x, z, d), lo = f.low(x, z), clear = clearOf(f.u(x, z), f.zone(x, z)); return Math.min(lerp(f.y(x, z) - clear, h, smooth(nearD, farD, d)), lo < 1e8 ? lo - clear * 0.8 : 1e9); };
  const size = o.size ?? 7000, seg = o.seg ?? [128, 200, 288][w.q], g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + f.mid.x, z = p.getZ(i) + f.mid.z; p.setXYZ(i, x, w.ground(x, z), z); }
  g.computeVertexNormals();
  const mat = surface(w, new THREE.MeshStandardMaterial({ color: o.base || '#888', roughness: 0.95, metalness: 0, ...(o.p || {}) }), { uniforms: o.uniforms, fpars: o.fpars, color: o.color, rough: o.rough, emissive: o.emissive, normal: o.normal, key: 'terrain-' + w.id }), cut = cutGrid(g, seg, mat);
  const m = cut || new THREE.Mesh(g, mat); w.scene.add(m); w.landGrid = g; // (the whole grid of heights, for whoever needs it while the world is built)
  m.receiveShadow = true; m.frustumCulled = false; w.land = m;
  if (o.rim !== false) { // a far, coarse apron so the horizon is never the edge of the world
    const R = o.rimSize ?? 26000, n = 72, gg = new THREE.PlaneGeometry(R, R, n, n).rotateX(-Math.PI / 2), q = gg.attributes.position, half = size / 2 - 60;
    for (let i = 0; i < q.count; i++) { const x = q.getX(i) + f.mid.x, z = q.getZ(i) + f.mid.z, inside = Math.max(Math.abs(x - f.mid.x), Math.abs(z - f.mid.z)) < half; q.setXYZ(i, x, inside ? -400 : o.height(x, z, 9999) * (o.rimLift ?? 1.6) - 20, z); }
    gg.computeVertexNormals(); const far = add(w.scene, gg, m.material); far.frustumCulled = false;
  }
  return m;
}

// ------------------------------------------------------------------------------------------------ scattering
const dummy = new THREE.Object3D();
// n instances of one shape; place(dummy, rand) positions each and returns false to skip. One draw call.
export function scatter(w, geo, mat, n, place, o = {}) {
  const m = new THREE.InstancedMesh(geo, mat, n); let c = 0;
  for (let i = 0; i < n * 6 && c < n; i++) { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); if (place(dummy, w.rand)) { dummy.updateMatrix(); m.setMatrixAt(c++, dummy.matrix); } }
  m.count = c; m.instanceMatrix.needsUpdate = true; m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false; m.computeBoundingSphere(); (o.parent || w.scene).add(m); return m;
}
// Places along the lap, beside the deck: the raw material for scenery. Returns a list of spots
// { s, u, side, x, y, z, d, zone, rot, a, b, c } (a, b, c are random numbers 0..1 for variety).
// o: { every: metres between tries, tries: per step, off: [min, max] metres beyond the deck edge, pow: bias toward
//      the deck (2 = denser near it), zone: tag, list of tags or fn(tag, u), side: -1 | 1, keep: fn(spot) -> bool }
// Is this point inside the space ships use? On a deck: within its width (plus `margin`) and between half a metre
// under and 14 m over its surface, measured in the deck's own frame, so a banked deck is judged as banked. In free
// flight: within 38 m of the centreline. The nearest part of the lap is found through a coarse grid of its samples.
export function inRaceSpace(lp, x, y, z, margin = 1) {
  const cell = 60, key = (a, b, c) => `${Math.floor(a / cell)},${Math.floor(b / cell)},${Math.floor(c / cell)}`;
  if (!lp.nearGrid) { lp.nearGrid = new Map(); for (let i = 0; i < lp.N; i++) { const p = lp.P[i], k = key(p.x, p.y, p.z); let l = lp.nearGrid.get(k); if (!l) lp.nearGrid.set(k, (l = [])); l.push(i); } }
  let best = 1e12, bi = -1; const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = lp.nearGrid.get(`${cx + a},${cy + b},${cz + c}`); if (l) for (const i of l) { const p = lp.P[i], d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i; } } }
  if (bi < 0) return false; if (lp.fly[bi]) return best < 38 * 38; if (!lp.surf[bi]) return false;
  const P = lp.P[bi], R = lp.R[bi], U = lp.U[bi], dx = x - P.x, dy = y - P.y, dz = z - P.z, xt = dx * R.x + dy * R.y + dz * R.z, ht = dx * U.x + dy * U.y + dz * U.z;
  return Math.abs(xt) < lp.w[bi] + margin && ht > -0.5 && ht < 14;
}
// How far a point is from the nearest part of the whole lap, not just the stretch it was placed beside. Leave y out for
// the distance on the map. Big scenery must size itself by this: laps double back on themselves.
export function toTrack(lp, x, z, y) { let b = 1e12; for (let i = 0; i < lp.N; i += 5) { const p = lp.P[i], d = (p.x - x) ** 2 + (p.z - z) ** 2 + (y === undefined ? 0 : (p.y - y) ** 2); if (d < b) b = d; } return Math.sqrt(b); }
export function spots(w, o) {
  const lp = w.loop, out = [], P = new V(), R = w.rand, zones = o.zone && typeof o.zone !== 'function' ? [].concat(o.zone) : null;
  for (let s = 0; s < lp.L; s += o.every) for (let k = 0; k < (o.tries ?? 1); k++) {
    const ss = s + R() * o.every, u = ss / lp.L, zone = lp.zone(ss), i = lp.idx(ss); if (zones ? !zones.includes(zone) : o.zone && !o.zone(zone, u)) continue;
    if (o.deck && !lp.surf[i]) continue; if (o.flight && !lp.fly[i]) continue;
    const side = o.side ?? (R() < 0.5 ? -1 : 1), wd = lp.w[i], off = o.off[0] + Math.pow(R(), o.pow ?? 2) * (o.off[1] - o.off[0]);
    lp.pos(ss, side * (wd + off), 0, P); const x = P.x, z = P.z, d = w.ground ? w.field.dist(x, z) : wd + off;
    if (w.ground && d < wd + o.off[0] * 0.8) continue; // another part of the lap passes here
    const sp = { s: ss, u, side, x, z, y: w.ground ? w.ground(x, z) : P.y, py: P.y, d, off, zone, rot: R() * 6.283, a: R(), b: R(), c: R() };
    if (w.sea !== undefined && o.land && sp.y < w.sea + (o.land === true ? 0.5 : o.land)) continue; // dry ground only
    // On a banked bend the low edge of the deck dips toward the ground, and another stretch of the lap may pass close
    // by: something that stands clear of its own stretch on the map can still stick up through a deck. Foot and top
    // are judged against whichever part of the lap is nearest (see inRaceSpace).
    if (w.ground && (inRaceSpace(lp, x, sp.y, z) || inRaceSpace(lp, x, sp.y + (o.tall ?? 2.5), z))) continue;
    if (o.keep && !o.keep(sp)) continue; out.push(sp);
  }
  return out;
}
// Places in a shell around the path, for worlds in open space: between r[0] and r[1] metres from the centreline in
// any direction (flat < 1 squashes the shell toward the deck plane). Kept clear of every part of the lap.
// o: { every, tries, r: [min, max], pow, flat, zone, keep }
export function around(w, o) {
  const lp = w.loop, out = [], P = new V(), R = w.rand, zones = o.zone ? [].concat(o.zone) : null, clear = o.r[0] * o.r[0] * 0.8;
  for (let s = 0; s < lp.L; s += o.every) for (let k = 0; k < (o.tries ?? 1); k++) {
    const ss = s + R() * o.every, a = R() * 6.283, r = o.r[0] + Math.pow(R(), o.pow ?? 1.5) * (o.r[1] - o.r[0]), zone = lp.zone(ss); if (zones && !zones.includes(zone)) continue;
    lp.pos(ss, Math.cos(a) * r, Math.sin(a) * r * (o.flat ?? 1), P); let ok = true; for (let i = 0; i < lp.N; i += 10) if (lp.P[i].distanceToSquared(P) < clear) { ok = false; break; } if (!ok) continue;
    const sp = { s: ss, u: ss / lp.L, x: P.x, y: P.y, z: P.z, py: P.y, d: r, zone, rot: R() * 6.283, a: R(), b: R(), c: R() }; if (o.keep && !o.keep(sp)) continue; out.push(sp);
  }
  return out;
}
// One shape drawn at every spot, in chunks along the lap so the parts you cannot see cost nothing.
// set(dummy, spot) adjusts the transform (dummy starts at the spot, turned by spot.rot); return false to skip.
// o: { cast, receive, chunk: metres, range: draw distance }
export function instances(w, geo, mat, list, set, o = {}) {
  const small = ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * list.length < 9000, chunk = (o.chunk ?? 450) * (small ? 2 : 1), groups = new Map(), out = [];
  for (const sp of list) {
    dummy.position.set(sp.x, sp.y, sp.z); dummy.rotation.set(0, sp.rot, 0); dummy.scale.set(1, 1, 1);
    if (set && set(dummy, sp) === false) continue; dummy.updateMatrix();
    const k = Math.floor(sp.s / chunk); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(dummy.matrix.clone());
  }
  for (const mats of groups.values()) {
    const m = new THREE.InstancedMesh(geo, mat, mats.length), lo = o.lod === false ? null : lodOf(geo); mats.forEach((mm, i) => m.setMatrixAt(i, mm)); m.instanceMatrix.needsUpdate = true;
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false; m.computeBoundingSphere(); w.scene.add(m); out.push(m);
    let m2 = null, tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3; if (lo && tris >= 300 && mats.length > 2) { m2 = new THREE.InstancedMesh(lo, mat, mats.length); m2.castShadow = m.castShadow; m2.receiveShadow = m.receiveShadow; m2.frustumCulled = false; m2.visible = false; w.scene.add(m2); } // near and far ones of the same group, sorted out as you pass (world.js)
    if (lo) (w.lods ||= []).push({ m, m2, mats: m2 ? mats : null, hi: geo, lo, c: m.boundingSphere.center.clone(), b: m.boundingSphere.radius, k: (geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere)).radius * mats[0].getMaxScaleOnAxis() });
    if (o.range) w.cull.push({ m, c: m.boundingSphere.center.clone(), b: m.boundingSphere.radius, r: o.range + m.boundingSphere.radius });
    { const all = new Float32Array(mats.length * 16); mats.forEach((q, i) => all.set(q.elements, i * 16)); (w.made ||= []).push({ m, m2, geo, lo, mats: all, split: !!m2, c: m.boundingSphere.center.clone(), b: m.boundingSphere.radius, r: o.range || 1e9, k: lo ? (geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere)).radius * mats[0].getMaxScaleOnAxis() : 0 }); } // (herd.js draws them)
  }
  return out;
}
export const along = (w, geo, mat, o) => instances(w, geo, mat, spots(w, o), o.place, o);

// Many small lights in one draw call: lamps, beacons, windows. pts: Vector3 list. blink 0..1 share that blink.
export function lights(w, pts, color, size = 6, k = 2.5, blink = 0) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(pts.length * 3), ph = new Float32Array(pts.length); pts.forEach((p, i) => { a.set([p.x, p.y, p.z], i * 3); ph[i] = (i * 0.618) % 1; });
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: w.u.uT, uPx: w.u.uPx, uC: { value: hdr(color, k) }, uS: { value: size }, uB: { value: blink } }, transparent: true, depthWrite: false, blending: ADD, fog: false,
    vertexShader: 'attribute float ph;uniform float uS,uT,uB,uPx;varying float vA;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(uS*420.*uPx/-p.z,2.,56.*uPx);vA=mix(1.,step(.5,fract(uT*.7+ph)),step(ph,uB))*smoothstep(0.,uS*2.,-p.z)*smoothstep(4500.,2500.,-p.z);gl_Position=projectionMatrix*p;}',
    fragmentShader: 'uniform vec3 uC;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(uC*vA*pow(max(1.-r,0.),2.4),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  m.frustumCulled = false; m.renderOrder = 6; w.scene.add(m); return m;
}

// ------------------------------------------------------------------------------------------------ shapes
// a rock: a ball pushed about by noise. Smooth normals by default; flat = true for a faceted look.
export function lump(r, det = 2, amp = 0.6, flat = false, seed = 0) {
  const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 - amp / 2 + amp * noise2((x * 1.7) / r + 5 + z / r + seed, (y * 1.7) / r + 3 - z / r); p.setXYZ(i, x * f, y * f, z * f); }
  if (flat) { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; }
  const m = mergeVertices(g); m.computeVertexNormals(); return m;
}
// icosahedra come unindexed; weld them so normals can be smooth
function mergeVertices(g) {
  const p = g.attributes.position, map = new Map(), pos = [], idx = [];
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(j); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); return o;
}
// A cloud: a ball swollen into billows on two scales, rounded crowns with tight creases between them.
const n3 = (x, y, z) => (noise2(x + z * 1.7 + 11, y - z * 0.9 + 7) + noise2(y + x * 0.6 + 31, z - x * 0.8 + 3)) / 2, crown = (x, y, z) => 1 - Math.abs(2 * n3(x, y, z) - 1) ** 0.75, swell = (v, sd) => 0.72 + 0.34 * crown(v.x * 2.1 + sd, v.y * 2.1, v.z * 2.1) + 0.06 * crown(v.x * 5.3 + sd, v.y * 5.3, v.z * 5.3 + 4);
export function billow(r, det, sd = 0) {
  const q = new THREE.IcosahedronGeometry(1, det), p0 = q.attributes.position, nm = q.attributes.normal, v = new V(), a = new V(), b = new V(), t1 = new V(), t2 = new V(), at = (d, o) => o.copy(d).normalize().multiplyScalar(r * swell(o, sd)), c = new V(), e = 0.05;
  for (let i = 0; i < p0.count; i++) { v.fromBufferAttribute(p0, i).normalize(); t1.set(-v.z, 0.01, v.x).normalize(); t2.crossVectors(v, t1); at(v, c); at(t1.clone().multiplyScalar(e).add(v), a).sub(c); at(t2.clone().multiplyScalar(e).add(v), b).sub(c); a.cross(b).normalize(); if (a.dot(v) < 0) a.negate(); a.lerp(v, 0.5).normalize(); p0.setXYZ(i, c.x, c.y, c.z); nm.setXYZ(i, a.x, a.y, a.z); } // light falls softly on cloud: no hard facets
  return q;
}
// a faceted crystal standing on its base
export function crystal(h = 1, r = 0.22, sides = 6) {
  const g = new THREE.CylinderGeometry(r * 0.55, r, h * 0.78, sides, 1).translate(0, h * 0.39, 0), tip = new THREE.ConeGeometry(r * 0.55, h * 0.22, sides).translate(0, h * 0.89, 0);
  const m = mergeGeometries([g.toNonIndexed(), tip.toNonIndexed()]); m.computeVertexNormals(); return m;
}
// paint a whole geometry one colour (for merged shapes drawn with vertexColors)
export function tint(g, color) { const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export const merged = (parts) => mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));

// ------------------------------------------------------------------------------------------------ mirrors
// A flat mirror: renders the scene reflected in a plane into a texture. The deck uses one that follows the ship,
// water and ice use fixed ones. Sampled in the main pass with uReflM * worldPosition.
const _n = new V(), _vd = new V(), _view = new V(), _look = new V(), _tgt = new V(), _rot = new THREE.Matrix4(), _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4();
// What the mirror sees is smoothed once before the road looks it up: a wet road smears a reflection downwards, and small
// bright things (windows, lamps) would otherwise break up into specks. Each look counts for less the brighter it is.
let softQ = null; const softMat = () => (softQ ||= new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, uPx: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D t;uniform vec2 uPx;varying vec2 vUv;vec4 S(vec2 o,float w){vec3 c=min(texture2D(t,vUv+o*uPx).rgb,vec3(30.));w/=1.+max(c.r,max(c.g,c.b))*.45;return vec4(c*w,w);}
    void main(){vec4 s=S(vec2(0.),1.)+S(vec2(.7,-1.2),.8)+S(vec2(-.7,1.2),.8)+S(vec2(-.9,-2.8),.55)+S(vec2(.9,2.8),.55)+S(vec2(.5,-4.6),.3)+S(vec2(-.5,4.6),.3);gl_FragColor=vec4(s.rgb/s.w,1.);}` })));
export const softWarm = () => softMat()._mesh;
export class Mirror {
  constructor(w = 768, h = 432, soft = false) {
    this.soft = soft ? lean.of(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })) : null;
    this.rt = lean.of(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.enable(3); this.m = new THREE.Matrix4(); this.point = new V(); this.normal = new V(0, 1, 0); this.ok = false;
    this.u = { tRefl: { value: (this.soft || this.rt).texture }, uReflM: { value: this.m }, uReflP: { value: this.point }, uReflN: { value: this.normal }, uReflOn: { value: 0 }, uReflB: { value: new THREE.Vector4(0, 0, 1, 1) } };
  }
  // Only spots below the mirror's own horizon ever look into it, each at its own place on the screen (left and right
  // swapped). So the rest, about half the picture, is not drawn. `slack` is how far over that line to go on (as the sine
  // of an angle): surfaces a little above the plane use the picture too, and a sea's picture is used for several frames.
  crop(n, camera, slack) {
    const e = camera.projectionMatrix.elements, m = camera.matrixWorld.elements, nx = n.x * m[0] + n.y * m[1] + n.z * m[2], ny = n.x * m[4] + n.y * m[5] + n.z * m[6], nz = n.x * m[8] + n.y * m[9] + n.z * m[10];
    const ax = nx / e[0], ay = ny / e[5], c = nx * (e[8] / e[0]) + ny * (e[9] / e[5]) - nz - slack * Math.hypot((1 + Math.abs(e[8])) / e[0], (1 + Math.abs(e[9])) / e[5], 1), L = (x, y) => ax * x + ay * y + c;
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1; const put = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }, Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const a = Q[i], b = Q[(i + 1) % 4], u = L(a[0], a[1]), v = L(b[0], b[1]); if (u < 0) put(a[0], a[1]); if (u < 0 !== v < 0) { const k = u / (u - v); put(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); } }
    const t = this.rt, W = t.width, H = t.height; if (x0 > x1) { x0 = x1 = y0 = y1 = 0; } const l = Math.max(0, Math.floor((0.5 - x1 / 2 - 0.05) * W)), r = Math.min(W, Math.ceil((0.5 - x0 / 2 + 0.05) * W)), b = Math.max(0, Math.floor((0.5 + y0 / 2 - 0.07) * H)), h = Math.min(H, Math.ceil((0.5 + y1 / 2 + 0.07) * H));
    t.scissor.set(l, b, r - l, h - b); t.scissorTest = r - l < W || h - b < H; this.u.uReflB.value.set(l > 0 ? (l + 2) / W : 0, b > 0 ? (b + 2) / H : 0, r < W ? (r - 2) / W : 1, h < H ? (h - 2) / H : 1); // what is drawn of it, for the surfaces that look into it
  }
  render(gl, scene, camera, hide = [], slack = 0.22) {
    const n = _n.copy(this.normal).normalize(), p = this.point, v = this.cam;
    _view.subVectors(p, camera.position); this.ok = _view.dot(n) < 0; this.u.uReflOn.value = this.ok ? 1 : 0; if (!this.ok) return; // camera is under the mirror
    _view.reflect(n).negate().add(p);
    _rot.extractRotation(camera.matrixWorld); _look.set(0, 0, -1).applyMatrix4(_rot).add(camera.position);
    _tgt.subVectors(p, _look).reflect(n).negate().add(p);
    v.position.copy(_view); v.up.set(0, 1, 0).applyMatrix4(_rot).reflect(n); v.lookAt(_tgt); v.far = camera.far; v.updateMatrixWorld(); v.projectionMatrix.copy(camera.projectionMatrix);
    v.projectionMatrix.elements[8] *= -1; // the mirrored view is flipped left to right, so an off-centre window (the lobby shifts the picture clear of its panel) must be flipped too
    this.m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // tilt the near plane onto the mirror so nothing behind it is drawn (Lengyel's oblique frustum)
    _plane.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(v.matrixWorldInverse); _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const e = v.projectionMatrix.elements; _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); _clip.multiplyScalar(2 / _clip.dot(_q));
    e[2] = _clip.x; e[6] = _clip.y; e[10] = _clip.z + 1 - 0.003; e[14] = _clip.w;
    const was = hide.map((o) => o.visible); for (const o of hide) o.visible = false;
    const cur = gl.getRenderTarget(); this.crop(n, camera, slack ?? Math.max(0.1, Math.min(0.55, (4 - Math.abs(_vd.subVectors(camera.position, p).dot(n))) / 7 + 0.05))); gl.setRenderTarget(this.rt); if (!gl.autoClear) gl.clear(); gl.render(scene, v); { const c = gl.getContext(); c.invalidateFramebuffer(c.FRAMEBUFFER, [c.DEPTH_ATTACHMENT]); } if (this.soft) { const q = softMat(), b = this.soft, a = gl.autoClear; b.scissor.copy(this.rt.scissor); b.scissorTest = this.rt.scissorTest; q.material.uniforms.t.value = this.rt.texture; q.material.uniforms.uPx.value.set(1 / b.width, (b.height > 400 ? 1.6 : 1) / b.height); gl.autoClear = false; gl.setRenderTarget(b); q.render(gl); gl.autoClear = a; } gl.setRenderTarget(cur);
    hide.forEach((o, i) => (o.visible = was[i])); // as they were: something culled for distance stays culled
  }
  dispose() { this.rt.dispose(); this.soft?.dispose(); }
}
// shader snippet for a `final` hook: blends the mirror into a surface. k = strength, wob = distortion in world units
// reflTap: one sample of the mirror, with very bright things (the sun's disc, lamps) pressed down to about three
// times white. Without that, the blur below spreads a forty-times-white sun into a flat white blot with a hard edge.
export const REFLECT_PARS = 'uniform sampler2D tRefl;uniform mat4 uReflM;uniform vec3 uReflP,uReflN;uniform vec4 uReflB;uniform float uReflOn;float rfV=0.;vec3 reflTap(vec2 uv){vec3 c=clamp(textureLod(tRefl,clamp(uv,0.,1.),0.).rgb,0.,40.);float m=max(c.r,max(c.g,c.b));return m>1.5?c*((1.5+(m-1.5)/(1.+(m-1.5)*.6))/m):c;}';
const glslNum = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : v); // 1 -> "1.0": a bare 1 is an int in GLSL
// tall: how much longer than wide the blur is. Wet ground draws lights out into upright streaks; still water does not.
// Afterwards rfV says how much of this point the mirror covered.
export const reflectGlsl = (k, wob, blur = 0.004, tall = 1, still = false, few = false) => `
  if (uReflOn > .5) {
    float dev = abs(dot(vWp - uReflP, uReflN)), al = dot(normalize(vWn), uReflN);
    float valid = smoothstep(${still ? '7., .3' : '4., .6'}, dev) * smoothstep(${still ? '.7, .995' : '.8, .97'}, al); // (on a curled road it thins out slowly, so that no edge shows)
    vec4 rq = uReflM * vec4(vWp + ${wob}, 1.);
    if (valid > .001 && rq.w > .001) { // outside the mirror's view the lookup is meaningless (and must never reach the bloom)
      vec3 vd = normalize(cameraPosition - vWp); float fr = pow(1. - clamp(dot(vd, normalize(vWn)), 0., 1.), 4.);
      vec2 ruv = rq.xy / rq.w; ${still ? 'float eo = 1. - smoothstep(.3, 2.2, dev); vec2 e0 = (ruv - uReflB.xy) / .34 + eo, e1 = (uReflB.zw - ruv) / .34 + eo; ruv = clamp(ruv, uReflB.xy, uReflB.zw); e0 = clamp(e0, 0., 1.); e1 = clamp(e1, 0., 1.); float edge = e0.x * e1.x * e0.y * e1.y; edge *= edge * (3. - 2. * edge);' : 'float edge = smoothstep(0., .04, ruv.x) * smoothstep(1., .96, ruv.x) * smoothstep(0., .04, ruv.y) * smoothstep(1., .96, ruv.y);'}
      vec2 rb = vec2(${blur.toFixed(4)}, ${(blur * tall).toFixed(4)}) * (.6 + 2.4 * (1. - fr)); // rougher (more spread) where you look straight down, sharp at a glancing angle
      float rj = ${still ? '0.' : 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * .6 - .3'}; // a different offset at each pixel turns a few taps into a smooth streak instead of separate copies
${few ? '      vec3 rc = (reflTap(ruv) * 1.5 + reflTap(ruv + vec2(rb.x, 0.)) + reflTap(ruv - vec2(rb.x, 0.)) + (reflTap(ruv + vec2(0., rb.y * .625)) + reflTap(ruv - vec2(0., rb.y * .625))) * 1.6) / 6.7;' : `      vec3 rc = (reflTap(ruv + vec2(rb.x * rj, 0.)) * 1.5 + reflTap(ruv + vec2(rb.x, rb.y * rj * .5)) + reflTap(ruv + vec2(-rb.x, rb.y * rj * .5)) + reflTap(ruv + vec2(0., rb.y * (.4 + rj * .5))) + reflTap(ruv + vec2(0., rb.y * (1. + rj * .5))) * .6 + reflTap(ruv - vec2(0., rb.y * (.4 + rj * .5))) + reflTap(ruv - vec2(0., rb.y * (1. + rj * .5))) * .6) / 6.7;`}
      rc = clamp(rc, 0., 40.);
      rfV = valid * edge; outgoingLight = mix(outgoingLight, outgoingLight * .5 + rc, clamp(rfV * (${glslNum(k)}) * mix(.3, 1., fr), 0., 1.));
    }
  }`;

// Still or moving water (or ice) with a real reflection. o: { y, size, deep, shallow, ripple, speed, rough, k, frozen }
export function water(w, o) {
  const y = o.y ?? 0, size = o.size ?? 9000, mir = w.q > 0 ? new Mirror(...(w.q > 1 ? [896, 504] : [512, 288])) : null;
  const uni = { uDeep: { value: C(o.deep || '#06324a') }, uShal: { value: C(o.shallow || '#19b7b0') }, uRip: { value: o.ripple ?? 1 }, uSpd: { value: o.speed ?? 1 }, ...(o.uniforms || {}), ...(mir ? mir.u : { uReflOn: { value: 0 }, tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflP: { value: new V() }, uReflN: { value: new V(0, 1, 0) } }) };
  const mat = surface(w, new THREE.MeshStandardMaterial({ color: o.deep || '#06324a', roughness: o.rough ?? 0.06, metalness: 0.0, ...(o.p || {}) }), {
    uniforms: uni, key: 'water-' + w.id + (o.frozen ? 'f' : ''),
    fpars: REFLECT_PARS + 'uniform vec3 uDeep,uShal;uniform float uRip,uSpd;vec3 wob;' + (o.fpars || ''),
    color: `{ float tt = uT * uSpd; vec2 p = vWp.xz;
      float n1 = fb(vec3(p * .05 + vec2(tt * .25, tt * .1), tt * .06)), n2 = fb(vec3(p * .19 - vec2(tt * .2, -tt * .31), 3. + tt * .1));
      float e = .6; float nx = fb(vec3((p + vec2(e, 0.)) * .19 - vec2(tt * .2, -tt * .31), 3. + tt * .1)) - n2, nz = fb(vec3((p + vec2(0., e)) * .19 - vec2(tt * .2, -tt * .31), 3. + tt * .1)) - n2;
      wob = vec3(nx, 0., nz) * 26. * uRip + vec3(n1 - .5, 0., n1 - .5) * 2. * uRip;
      diffuseColor.rgb = mix(uDeep, uShal, smoothstep(.35, .75, n1) * .35); ${o.color || ''} }`,
    normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(wob.x, 0., wob.z) * .045);',
    final: (o.final || '') + reflectGlsl(o.k ?? 0.95, 'wob'),
  });
  const m = add(w.scene, new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2), mat); m.position.set(w.field.mid.x, y, w.field.mid.z); m.receiveShadow = true; m.frustumCulled = false;
  if (mir) { mir.point.set(0, y, 0); mir.normal.set(0, 1, 0); w.mirrors.push({ mir, hide: [m], every: 1 }); }
  w.sea = y; return m;
}
