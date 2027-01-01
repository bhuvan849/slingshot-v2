// What each road is made of. Every kind is a tile painted once by the graphics chip (16 m across, 32 m along, and it
// repeats without a seam): which way the surface leans (rg), how much of the second colour it has (b), and where light
// comes out of it (a). The road then looks one tile up instead of working its pattern out at every pixel, which is
// both richer and quicker. Which world has which, and in what colours, is the table at the top.
import * as THREE from 'three';

// kind, the second colour, the colour of the light in it, and: k how strongly the relief shows, deep how far under the
// surface the light seems to lie (metres), glow its strength, mir how much of a mirror it is, run how fast the light
// moves along, rough: roughness where there is none and all of the second colour
export const ROADS = {
  sun: ['hex', '#6a3208', '#ff9a2e', { k: 0.8, glow: 1.5, mir: 1, run: 1, rough: [0.1, 0.34] }],
  mercury: ['deco', '#c08a3c', '#ffcf6a', { k: 0.8, glow: 0.5, mir: 1, rough: [0.12, 0.3] }],
  venus: ['deco', '#a8762c', '#d8ff6a', { k: 0.9, glow: 0.45, mir: 0.9, rough: [0.16, 0.34] }],
  earth: ['hex', '#4c5a70', '#ff9a5a', { k: 0.7, glow: 0.7, mir: 1, run: 1, rough: [0.12, 0.4] }],
  moon: ['plate', '#4a4f5c', '#ff7a4a', { k: 1, glow: 0.8, mir: 0.95, rough: [0.1, 0.45] }],
  mars: ['plate', '#7a3a20', '#ffb27a', { k: 1.1, glow: 0.6, mir: 0.8, rough: [0.2, 0.6] }],
  belt: ['plate', '#5a5348', '#ffb24a', { k: 1.3, glow: 0.9, mir: 0.85, rough: [0.16, 0.5] }],
  jupiter: ['deco', '#c8864a', '#ffd9a0', { k: 0.8, glow: 0.5, mir: 1, rough: [0.12, 0.3] }],
  europa: ['ice', '#7fb4d2', '#57e6ff', { k: 1, deep: 1.6, glow: 0.42, mir: 0.95, rough: [0.06, 0.5] }],
  rings: ['star', '#38405a', '#ffd6e4', { k: 0.6, deep: 5, glow: 1.5, mir: 0.8, rough: [0.05, 0.2] }],
  titan: ['plate', '#2a3038', '#4adcf0', { k: 0.7, glow: 0.9, mir: 1.1, rough: [0.08, 0.4] }],
  uranus: ['ice', '#8fd8d6', '#b8fff2', { k: 0.8, deep: 1.4, glow: 0.34, mir: 0.95, rough: [0.05, 0.4] }],
  neptune: ['ice', '#2f62c8', '#7fb8ff', { k: 1, deep: 2.2, glow: 0.5, mir: 1, rough: [0.05, 0.4] }],
  pluto: ['ice', '#c89aa8', '#ffc0d8', { k: 0.9, deep: 1.2, glow: 0.3, mir: 0.85, rough: [0.08, 0.55] }],
  trappist: ['vein', '#1c4a3e', '#4affc0', { k: 0.9, deep: 0.5, glow: 0.75, mir: 0.95, run: 0.5, rough: [0.08, 0.4] }],
  hycean: ['pool', '#2a8a96', '#a8fff0', { k: 0.8, deep: 0.8, glow: 0.5, mir: 0.95, run: 0.35, rough: [0.05, 0.3] }],
  janssen: ['magma', '#2c1a16', '#ff6a1c', { k: 1.4, deep: 0.35, glow: 1.5, mir: 0.75, run: 0.4, rough: [0.2, 0.6] }],
  nebula: ['star', '#4a2a6a', '#ffc8f4', { k: 0.6, deep: 7, glow: 1.7, mir: 0.75, rough: [0.05, 0.2] }],
  pulsar: ['star', '#2a3f78', '#bfe4ff', { k: 0.6, deep: 7, glow: 1.7, mir: 0.8, rough: [0.05, 0.2] }],
  horizon: ['star', '#6a3a24', '#ffd8a0', { k: 0.6, deep: 8, glow: 1.6, mir: 0.75, rough: [0.05, 0.2] }],
};

// Every pattern below repeats after (16, 32) metres. h2, n2, vor take the number of cells after which they repeat.
// (uO is always 4, and the loops count with it for the same reason as in sky.js)
export const PARS = `varying vec2 vUv;uniform int uO;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+vec2(17.3,91.7)));}
float n2(vec2 p,vec2 r){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(mod(i,r)),h1(mod(i+vec2(1,0),r)),f.x),mix(h1(mod(i+vec2(0,1),r)),h1(mod(i+1.,r)),f.x),f.y);}
float f2(vec2 p,vec2 r){return n2(p,r)*.5+n2(p*2.,r*2.)*.27+n2(p*4.,r*4.)*.15+n2(p*8.,r*8.)*.08;}
// the nearest point's distance, how far the edge between the two nearest is, and a number for the cell
vec3 vor(vec2 p,vec2 r){vec2 i=floor(p),f=fract(p),mg,mr;float d=9.,id=0.;int o1=uO/4,o2=uO/2;for(int y=-1;y<=o1;y++)for(int x=-1;x<=o1;x++){vec2 g=vec2(x,y),q=mod(i+g,r),o=h2(q)*.86+.07,v=g+o-f;float e=dot(v,v);if(e<d){d=e;mr=v;mg=g;id=h1(q+5.);}}
  float b=9.;for(int y=-2;y<=o2;y++)for(int x=-2;x<=o2;x++){vec2 g=mg+vec2(x,y),v=g+h2(mod(i+g,r))*.86+.07-f;if(dot(mr-v,mr-v)>1e-4)b=min(b,dot(.5*(mr+v),normalize(v-mr)));}return vec3(sqrt(d),b,id);}
// distance to the edge of a hexagon, and which one it is
vec3 hexa(vec2 p){const vec2 s=vec2(1.,1.7320508);vec4 c=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5,h=vec4(p-c.xy*s,p-(c.zw+.5)*s);vec2 q=dot(h.xy,h.xy)<dot(h.zw,h.zw)?h.xy:h.zw,id=dot(h.xy,h.xy)<dot(h.zw,h.zw)?c.xy:c.zw+.5;q=abs(q);return vec3(.5-max(dot(q,s*.5),q.x),id);}
float box2(vec2 q,vec2 b,float r){vec2 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
`;
// each gives h: height in metres, t: how much of the second colour, l: light
const KIND = {
  hex: `vec2 q=m/2.*vec2(1.,9.*1.7320508/16.);vec3 x=hexa(q);vec2 id=mod(x.yz,vec2(8.,9.));float r=h1(id+3.);h=smoothstep(.0,.055,x.x)*.05+(r-.5)*.012;t=r*.75+.25*n2(m*3.,vec2(48.,96.));t*=smoothstep(.02,.06,x.x);
    float inr=smoothstep(.016,.0,abs(x.x-.1));l=smoothstep(.02,.004,x.x)*.35+(r>.8?inr:0.)+(r<.07?smoothstep(.34,.3,.5-x.x)*.8:0.);`,
  plate: `vec2 g=vec2(4.,8.),c=m/g,i=floor(vec2(c.x,c.y+.5*mod(floor(c.x),2.)));vec2 q=(fract(vec2(c.x,c.y+.5*mod(floor(c.x),2.)))-.5)*g;i=mod(i,vec2(4.));float r=h1(i+1.),d=-box2(q,g*.5-.03,.22);h=smoothstep(0.,.07,d)*.05;
    vec2 k=abs(q)-(g*.5-.34);float rv=length(vec2(k.x,mod(k.y+.8,1.6)-.8));rv=min(rv,length(vec2(mod(k.x+.55,1.1)-.55,k.y)));h+=smoothstep(.09,.05,rv)*.022;
    vec2 tq=vec2(q.x+q.y,q.x-q.y)*1.5,tc=fract(tq)-.5;float od=mod(floor(tq.x)+floor(tq.y),2.);if(od>.5)tc=tc.yx;float tr=smoothstep(.05,.0,box2(tc,vec2(.36,.1),.1))*step(.55,r)*smoothstep(.5,.62,d);h+=tr*.016;
    float wear=f2(m*vec2(1.5,.4),vec2(24.,12.8*1.));t=r*.5+.3*wear+.35*tr;float sc=step(.93,h1(vec2(floor(m.x*14.),floor(m.y*.25+h1(vec2(floor(m.x*14.),1.))*3.))));t+=sc*.12;l=smoothstep(.05,.02,abs(box2(q-vec2(0.,0.),vec2(.9,.055),.05)))*step(r,.22)+smoothstep(.06,.0,box2(q,vec2(.9,.05),.05))*step(r,.22);`,
  deco: `vec2 c=m/vec2(4.,2.);h=0.;t=0.;float best=0.;for(int y=2;y>=-1;y--){float ry=floor(c.y)+float(y),of=mod(ry,2.)*.5;vec2 ce=vec2((floor(c.x-of)+.5+of)*4.,ry*2.);for(int s=-1;s<=1;s++){vec2 v=m-ce-vec2(float(s)*4.,0.);float R=length(v);if(R<2.&&v.y>=0.){float an=atan(v.x,v.y);float rg=smoothstep(.05,.02,abs(R-1.95))+smoothstep(.04,.015,abs(R-1.68))+smoothstep(.03,.012,abs(R-.62));float ry2=smoothstep(.03,.012,abs(fract(an*3.5+.5)-.5)*R/3.5)*step(.62,R)*step(R,1.68);t=clamp(rg+ry2,0.,1.);h=-.0+t*.02-smoothstep(1.95,2.,R)*.03;l=smoothstep(.16,.1,length(v-vec2(0.,1.16)))*step(.75,h1(mod(vec2(ce.x+float(s)*4.,ce.y),vec2(16.,32.))));best=1.;}}}
    t=t*.92+.05*n2(m*4.,vec2(64.,128.));`,
  ice: `vec3 a=vor(m/4.,vec2(4.,8.)),b=vor(m/1.6+f2(m/2.,vec2(8.,16.))*.5,vec2(10.,20.));float w=f2(m*.5,vec2(8.,16.)),cr=smoothstep(.03,.0,a.y)+smoothstep(.028,.0,b.y)*smoothstep(.45,.6,w)*.7;h=-cr*.03+w*.05+n2(m*2.,vec2(32.,64.))*.008;t=clamp(cr*.8+smoothstep(.42,.72,w)*.65+a.z*.14,0.,1.);l=smoothstep(.08,.0,a.y)*.3+smoothstep(.014,.0,a.y)+smoothstep(.045,.0,b.y)*.25*smoothstep(.4,.6,w);`,
  star: `vec2 q=m/4.*vec2(1.,9.*2./(16.)*1.7320508*.5);vec3 x=hexa(q);h=smoothstep(.0,.02,x.x)*.03;t=smoothstep(.014,.004,x.x)*.9;l=0.;for(int k=0;k<3;k++){float s=k==0?1.:k==1?2.:4.;vec2 p=m*s,i=floor(p),f=fract(p)-.5;vec2 id=mod(i,vec2(16.,32.)*s),o=(h2(id+float(k)*9.)-.5)*.7;float r=h1(id+40.+float(k)*3.);l+=step(.86,r)*smoothstep(.16,.0,length(f-o))*(k==0?1.:.7);}l+=smoothstep(.5,.85,f2(m*.25,vec2(4.,8.)))*.05;`,
  vein: `vec2 w=m+vec2(n2(m*.5,vec2(8.,16.)),n2(m*.5+3.,vec2(8.,16.)))*1.2;vec3 a=vor(w/4.,vec2(4.,8.)),b=vor(w/1.33333,vec2(12.,24.)),c=vor(w/.5,vec2(32.,64.));float v=smoothstep(.045,.0,a.y)+smoothstep(.05,.0,b.y)*.5+smoothstep(.06,.0,c.y)*.18;h=min(a.y,.2)*.18+min(b.y,.2)*.05+v*.012;t=clamp(.2+a.z*.35+smoothstep(.0,.4,b.y)*.3-v*.2,0.,1.);l=clamp(smoothstep(.06,.0,a.y)+smoothstep(.05,.0,b.y)*.35+step(.9,c.z)*smoothstep(.3,.05,c.x)*.6,0.,1.);`,
  pool: `vec2 c=m/.5,i=floor(c),q=(fract(c)-.5)*.5;float r=h1(mod(i,vec2(32.,64.))),d=-box2(q,vec2(.235),.04);h=smoothstep(.0,.03,d)*.02+(r-.5)*.006;float w=f2(m*.25,vec2(4.,8.));t=clamp(r*.45+smoothstep(.35,.65,w)*.6,0.,1.)*smoothstep(.0,.02,d);vec3 a=vor(m/2.+vec2(n2(m,vec2(16.,32.)),n2(m+5.,vec2(16.,32.)))*.35,vec2(8.,16.));l=pow(1.-smoothstep(0.,.3,a.y),3.);`,
  magma: `vec2 w=m+vec2(n2(m*1.,vec2(16.,32.)),n2(m+9.,vec2(16.,32.)))*.7;vec3 a=vor(w/3.2,vec2(5.,10.)),b=vor(w/1.,vec2(16.,32.));float big=smoothstep(.0,.16,a.y),sm=smoothstep(.0,.12,b.y);h=big*.1+sm*.03*big+n2(m*4.,vec2(64.,128.))*.012;t=clamp(a.z*.6+b.z*.3+.1*n2(m*6.,vec2(96.,192.)),0.,1.)*big;l=pow(1.-smoothstep(0.,.11,a.y),2.)+pow(1.-smoothstep(0.,.05,b.y),2.)*.35*step(.45,a.z);`,
};
const made = new Map(), brushes = new Map(); let quad = null;
// what paints a tile. Kept from when its shader is asked for (toPaint) until the tile is painted
export const brushOf = (key, frag) => { let m = brushes.get(key); if (!m) brushes.set(key, (m = new THREE.ShaderMaterial({ uniforms: { uO: { value: 4 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: frag() }))); return m; };
export const doneWith = (key) => brushes.delete(key);
const roadBrush = (kind, n) => brushOf(kind + n, () => `${PARS}void at(vec2 m,out float h,out float t,out float l){h=0.;t=0.;l=0.;${KIND[kind]}}
      void main(){vec2 m=vUv*vec2(16.,32.),e=vec2(16.,32.)/${n}.*1.2;float h=0.,t=0.,l=0.,hx=0.,hy=0.;for(int k=0;k<uO-1;k++){float a,b,c;at(m+vec2(k==1?e.x:0.,k==2?e.y:0.),a,b,c);if(k==0){h=a;t=b;l=c;}else if(k==1)hx=a;else hy=a;}vec2 g=vec2(h-hx,h-hy)/e;g/=1.+length(g)*1.4;gl_FragColor=vec4(clamp(g*.5+.5,0.,1.),clamp(t,0.,1.),clamp(l,0.,1.));}`);
const sizeOf = (q) => (q > 0 ? 1024 : 512); export const roadToPaint = (kind, q) => (made.has(kind + q) ? null : roadBrush(kind, sizeOf(q)));
// one tile, painted when a world is first made ready and kept for every world that has that road
export function roadTile(gl, kind, q) {
  const key = kind + q; const had = made.get(key); if (had) { had.users++; return had.texture; }
  const n = sizeOf(q), rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(q > 1 ? 8 : 4, gl.capabilities.getMaxAnisotropy()) });
  quad ||= new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; quad.material = roadBrush(kind, n);
  const was = gl.getRenderTarget(), tone = gl.toneMapping, auto = gl.autoClear; gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(rt); gl.render(quad, new THREE.Camera()); gl.setRenderTarget(was); gl.toneMapping = tone; gl.autoClear = auto; quad.material.dispose(); brushes.delete(kind + n); made.set(key, rt); rt.users = 1; return rt.texture;
}
// a world that is thrown away gives its tile back; the last one out clears it from memory
export function dropTile(tex) { for (const [k, rt] of made) if (rt.texture === tex && --rt.users < 1) { made.delete(k); rt.dispose(); } }
let none = null; const blank = () => { if (!none) { none = new THREE.DataTexture(new Uint8Array([128, 128, 90, 0]), 1, 1); none.needsUpdate = true; } return none; };
export function roadUniforms(id) {
  const [kind, c1, c2, o] = ROADS[id] || ROADS.earth, r = o.rough || [0.1, 0.4];
  return { kind, u: { tRoad: { value: blank() }, uR1: { value: new THREE.Color(c1) }, uR2: { value: new THREE.Color(c2).multiplyScalar(o.glow ?? 1) }, uRk: { value: new THREE.Vector4(o.k ?? 1, o.deep || 0, o.run || 0, o.mir ?? 1) }, uRr: { value: new THREE.Vector2(...r) } } };
}
