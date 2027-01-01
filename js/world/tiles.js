// What the land, the rocks and the machines are made of, seen close up. Like the roads, every kind is a tile painted once
// by the graphics chip that repeats without a seam: which way the surface leans (rg), light and dark (b, half is neutral) and
// height (a). A surface then only looks it up, so it costs the same whatever is painted here.
import * as THREE from 'three';
import { PARS, brushOf, doneWith } from './roads.js';

// what the ground is on each world
const LAND = { mercury: 'dust', moon: 'dust', venus: 'slab', mars: 'sand', earth: 'grass', europa: 'snow', pluto: 'snow', trappist: 'moss', hycean: 'sand', janssen: 'slab' };
// p runs over the tile from 0 to 8 each way. Each gives h: height, 0 to about 1, and t: light and dark on top of what the height does
const MORE = `float rg2(vec2 p,vec2 r){return 1.-abs(n2(p,r)*2.-1.);}
float rid(vec2 p,vec2 r){return rg2(p,r)*.5+rg2(p*2.+3.,r*2.)*.28+rg2(p*4.+5.,r*4.)*.15+rg2(p*8.+1.,r*8.)*.07;}
// bowls with a raised rim, one or none to a cell
float pit(vec2 p,vec2 r,float some){vec2 i=floor(p),f=fract(p);float o=0.;int o1=uO/4;for(int y=-1;y<=o1;y++)for(int x=-1;x<=o1;x++){vec2 g=vec2(x,y),c=mod(i+g,r),a=h2(c+7.);float k=h1(c+31.);if(k>some)continue;float R=.16+.3*h1(c+3.);float d=length(g+.2+a*.6-f)/R;o+=R*(d<1.?-1.+1.7*d*d*d:.7*exp(-(d-1.)*4.5));}return o;}
// stones lying about: round-topped, with a hard edge
float peb(vec2 p,vec2 r,float some){vec2 i=floor(p),f=fract(p);float o=0.;int o1=uO/4;for(int y=-1;y<=o1;y++)for(int x=-1;x<=o1;x++){vec2 g=vec2(x,y),c=mod(i+g,r),a=h2(c+17.);float k=h1(c+41.);if(k>some)continue;float R=.1+.26*h1(c+13.);vec2 v=g+.2+a*.6-f;float an=h1(c+5.)*6.28;v=mat2(cos(an),-sin(an),sin(an),cos(an))*v;v.x*=1.35;float d=length(v)/R*(1.+.07*sin(atan(v.y,v.x)*3.+an)+.05*sin(atan(v.y,v.x)*5.+an*2.));o=max(o,R*sqrt(max(0.,1.-d*d)));}return o;}
`;
const KIND = {
  dust: `h=.5+f2(p,vec2(8.))*.3+pit(p*.5,vec2(4.),.55)*.62+pit(p*1.5+.3,vec2(12.),.5)*.3+pit(p*4.,vec2(32.),.45)*.12+pit(p*9.+.7,vec2(72.),.4)*.05;float s=peb(p*3.,vec2(24.),.2)*.5+peb(p*8.,vec2(64.),.28)*.16;h+=s;t=(n2(p*32.,vec2(256.))-.5)*.16+s*.5;`,
  slab: `vec2 w=p+vec2(n2(p,vec2(8.)),n2(p+4.,vec2(8.)))*.5;vec3 a=vor(w*.5,vec2(4.)),b=vor(w*2.,vec2(16.));float pl=smoothstep(0.,.07,a.y);h=.25+pl*(.25+a.z*.3)+smoothstep(0.,.05,b.y)*.07*pl+rid(p*2.,vec2(16.))*.16+f2(p*4.,vec2(32.))*.1;float s=peb(p*4.,vec2(32.),.3)*(1.-pl*.7);h+=s*.5;t=(a.z-.5)*.3+(b.z-.5)*.12-(1.-pl)*.22;`,
  sand: `float wv=n2(p*.5,vec2(4.))*1.6+n2(p,vec2(8.))*.7,x=p.y*2.5+wv*1.4,q=fract(x);float rp=q<.72?q/.72:(1.-q)/.28;rp=smoothstep(0.,1.,rp);float cl=smoothstep(.18,.5,n2(p*.5+2.,vec2(4.)));h=.3+f2(p*.5,vec2(4.))*.3+rp*.13*cl+n2(p*24.,vec2(192.))*.02;float s=peb(p*2.,vec2(16.),.16)*.42*(1.-cl*.6)+peb(p*6.+.5,vec2(48.),.25)*.18*(1.-cl*.7);h+=s;t=(cl-.5)*.1+(n2(p*48.,vec2(384.))-.5)*.14-s*.5;`,
  snow: `float d=n2(p*vec2(.5,2.)+vec2(0.,n2(p,vec2(8.))*1.5),vec2(4.,16.)),e=n2(p*vec2(1.,5.)+vec2(0.,n2(p*2.,vec2(16.))),vec2(8.,40.));vec3 a=vor(p*.5+n2(p*2.,vec2(16.))*.2,vec2(4.));float cr=smoothstep(.025,0.,a.y)*step(.45,a.z);h=.35+pow(d,1.6)*.4+e*.12-cr*.22+n2(p*20.,vec2(160.))*.015;t=(e-.5)*.16-cr*.25+step(.985,h1(floor(p*64.)))*.3;`,
  grass: `float c=0.;vec3 a=vor(p*3.,vec2(24.)),b=vor(p*7.+.4,vec2(56.));c=(1.-min(a.x,1.))*(.4+.6*a.z)+(1.-min(b.x,1.))*.45*(.3+.7*b.z);float bl=n2(p*vec2(40.,12.)+vec2(n2(p*4.,vec2(32.))*4.,0.),vec2(320.,96.));h=.1+c*.42+bl*.12+f2(p*.5,vec2(4.))*.2;t=(a.z-.5)*.2+(bl-.5)*.34+(b.z-.5)*.12+step(.97,b.z)*step(b.x,.22)*.35;`,
  moss: `vec3 a=vor(p*2.+n2(p*4.,vec2(32.))*.3,vec2(16.)),b=vor(p*6.,vec2(48.));float c=(1.-a.x*a.x);h=.15+c*.4+(1.-b.x)*.14+f2(p,vec2(8.))*.2;t=(a.z-.5)*.24+(1.-b.x-.5)*.16+step(.93,b.z)*smoothstep(.2,.1,b.x)*.4;`,
  rock: `vec2 w=p+vec2(f2(p,vec2(8.)),f2(p+3.,vec2(8.)))*1.1;vec3 a=vor(w*.75,vec2(6.)),b=vor(w*2.25,vec2(18.));float f=smoothstep(0.,.16,a.y),st=n2(vec2(w.x*.5,w.y*3.),vec2(4.,24.));h=f*(.16+a.z*.26)+smoothstep(0.,.08,b.y)*(.05+.07*b.z)+rid(w,vec2(8.))*.42+f2(p*4.,vec2(32.))*.16+(st-.5)*.12+pit(p*2.,vec2(16.),.3)*.12;t=(a.z-.5)*.2+(st-.5)*.2-(1.-f)*.16;`,
  metal: `vec2 g=p/vec2(4.,2.),i=floor(g),q=(fract(g)-.5)*vec2(4.,2.);float r=h1(mod(i,vec2(2.,4.))+1.);if(r>.5){q.x=(fract(g.x*2.)-.5)*2.;r=fract(r*7.+floor(fract(g.x)*2.)*.37);}vec2 sz=r>.5||true?vec2(0.):vec2(0.);vec2 hs2=h1(mod(i,vec2(2.,4.))+1.)>.5?vec2(1.,1.):vec2(2.,1.);float d=-box2(q,hs2-.03,.12);h=.4+smoothstep(0.,.05,d)*.18;vec2 k=abs(q)-(hs2-.17);float rv=min(length(vec2(k.x,mod(q.y+.2,.4)-.2)),length(vec2(mod(q.x+.2,.4)-.2,k.y)));h+=smoothstep(.055,.03,rv)*.1;
    float v=step(.72,r)*step(-box2(q,hs2*.55,.05),0.)*0.+step(.72,r)*smoothstep(.0,.04,-box2(q,hs2*vec2(.55,.5),.06));h-=v*.12*(.5+.5*sin(q.y*50.));float bx=step(r,.2)*smoothstep(0.,.05,-box2(q,hs2*.42,.1));h+=bx*.1;float sc=smoothstep(.72,.9,n2(p*vec2(2.,48.),vec2(16.,384.)));t=(r-.5)*.2+(f2(p,vec2(8.))-.5)*.25-smoothstep(.05,0.,d)*.3+sc*.06-v*.12;`,
};
export const _made = new Map(); const made = _made; let quad = null;
const sizeOf = (kind) => (kind === 'haze' || kind === 'rock' || kind === 'metal' ? 512 : 1024);
const brush = (kind) => brushOf('t' + kind, () => (kind === 'haze' ? `${PARS}// r: four sizes of soft noise, 16 cells across; g: one size, 34; b: what combs dust along a road (8 and 45 cells across, 8 and 37 along)
      void main(){vec2 p=vUv*16.;gl_FragColor=vec4(n2(p,vec2(16.))*.5+n2(p*2.+7.,vec2(32.))*.25+n2(p*4.+3.,vec2(64.))*.125+n2(p*8.+1.,vec2(128.))*.0625,n2(vUv*34.,vec2(34.)),(n2(vUv*vec2(8.,8.),vec2(8.))*.55+n2(vUv*vec2(45.,37.)+9.,vec2(45.,37.))*.3)/.85,1.);}` : `${PARS}${MORE}void at(vec2 p,out float h,out float t){h=0.;t=0.;${KIND[kind]}}
      void main(){vec2 p=vUv*8.;float h=0.,t=0.,x1=0.,y1=0.,s1=0.,e=8./${sizeOf(kind)}.*1.3;for(int k=0;k<uO;k++){float a,b;at(p+(k==0?vec2(0.):k==1?vec2(e,0.):k==2?vec2(0.,e):vec2(e*3.)),a,b);if(k==0){h=a;t=b;}else if(k==1)x1=a;else if(k==2)y1=a;else s1=a;}vec2 g=vec2(h-x1,h-y1)/e*.5;g/=1.+length(g);
      gl_FragColor=vec4(clamp(g*.5+.5,0.,1.),clamp(.5+t*.7+(h-s1)*.75+(h-.5)*.34,0.,1.),clamp(h,0.,1.));}`));
// which tiles a world is going to need, and the brushes of those that are not painted yet
const kinds = (w) => [w.hazeU && 'haze', w.stuff?.land.used && LAND[w.id], w.stuff?.rock.used && 'rock', w.stuff?.metal.used && 'metal'].filter(Boolean);
export const toPaint = (w) => kinds(w).filter((k) => !made.has(k)).map(brush);
export function tile(gl, kind, sharp = 4) {
  const had = made.get(kind); if (had) { had.users++; return had.texture; }
  const haze = kind === 'haze', n = sizeOf(kind), rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: haze ? 1 : Math.min(sharp, gl.capabilities.getMaxAnisotropy()) });
  quad ||= new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; quad.material = brush(kind);
  const was = gl.getRenderTarget(), tone = gl.toneMapping, auto = gl.autoClear; gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(rt); gl.render(quad, new THREE.Camera()); gl.setRenderTarget(was); gl.toneMapping = tone; gl.autoClear = auto; quad.material.dispose(); doneWith('t' + kind); made.set(kind, rt); rt.users = 1; return rt.texture;
}
export const landOf = (id) => LAND[id];
// painted when a world is made ready (world.js, bake) and given back when it is thrown away
export function paintTiles(gl, w) { if (w.stuffed) return; w.stuffed = []; if (w.hazeU) { w.hazeU.value = tile(gl, 'haze'); w.stuffed.push(w.hazeU.value); } if (!w.stuff) return; const give = (k, kind) => { if (!kind) return; const t = tile(gl, kind, w.phone ? 2 : 4); w.stuff[k].value = t; w.stuffed.push(t); }; give('land', w.stuff.land.used && LAND[w.id]); give('rock', w.stuff.rock.used && 'rock'); give('metal', w.stuff.metal.used && 'metal'); }
export function dropTiles(w) { for (const t of w.stuffed || []) for (const [k, rt] of made) if (rt.texture === t && --rt.users < 1) { made.delete(k); rt.dispose(); } w.stuffed = null; }
