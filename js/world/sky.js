// The sky of each world, painted once and then only looked at.
// Clouds with real depth and light inside them, clouds of dust and glowing gas, the band of the galaxy: worked out for every
// pixel of every frame that would take a computer seconds. But the sky is far away and hardly changes, so it is painted
// once, when the world is made, on the six inner sides of a box round the camera. Showing it is then a single look at a
// picture, which is far less work than the plain sky it replaces.
// Drawn fresh on top, because they must be as sharp as the screen: the stars (points of light) and the sun.
import * as THREE from 'three';
import { rng } from '../util.js';

const RES = [512, 768, 1024];
// more detail in the noise than the race's shaders can afford, turned at every step so that no grid shows
// (uO is always 6. The number of turns is given from outside so that the graphics driver keeps the loops as loops: written out in full, as it does when it
// knows the number, one planet took a computer four seconds to get ready, for a picture that is drawn once.)
const FBM = `
uniform int uO;
const mat3 TR=mat3(.0,.8,.6,-.8,.36,-.48,-.6,-.48,.64);
float f3(vec3 p){float s=0.,a=.5;for(int i=0;i*2<uO;i++){s+=a*ns(p);p=TR*p*2.03+3.1;a*=.5;}return s/.875;}
float f6(vec3 p){float s=0.,a=.5;for(int i=0;i<uO;i++){s+=a*ns(p);p=TR*p*2.03+3.1;a*=.52;}return s/.99;}
float rg6(vec3 p){float s=0.,a=.5,w=1.;for(int i=0;i<uO;i++){float r=1.-abs(2.*ns(p)-1.);r*=r*w;w=clamp(r*1.6,0.,1.);s+=a*r;p=TR*p*2.07+1.7;a*=.55;}return s;}`;

const PRE = 'uniform vec3 uTop,uMid,uHor,uLow,uSun,uSunC,uNebC,uNebC2,uCloudC,uAurC,uAurC2;uniform float uNeb,uHaze,uCloud,uAur,uBand,uSeed,uDeep;' + FBM;

const paint = (l) => `
  vec3 d=normalize(vW-cameraPosition);float y=d.y,mu=dot(d,uSun);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.3,y));c=mix(c,uTop,smoothstep(.22,.85,y));c=mix(c,uLow,smoothstep(0.,-.35,y));
  float air=uHaze;
  { // the air: brighter and warmer towards the sun, and along the horizon under it
    float fwd=pow(max(mu,0.),5.),low=exp(-abs(y)*7.);c+=uSunC*fwd*air*smoothstep(-.25,.25,y+.1)*.5;c=mix(c,mix(uHor,uSunC,.45)*1.12,low*pow(mu*.5+.5,3.)*min(1.,air*1.3)*.6);
    float g=.8,hg=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);c+=uSunC*hg*air*.022; }
  ${l.band ? `{ // the galaxy, edge on: star clouds, rifts of dust in front of them, a swollen middle, and pink knots where stars are born
    vec3 pole=normalize(vec3(.35,.8,-.48)),mid=normalize(cross(pole,vec3(.2,.1,1.)));vec3 w=vec3(f3(d*3.1+1.),f3(d*3.1+7.),f3(d*3.1+13.))-.5;float lat=dot(d,pole)+w.x*.09,l2=lat*lat,bul=exp(-pow(abs(acos(clamp(dot(d,mid),-1.,1.))),2.)*2.6);
    float thin=exp(-l2*mix(75.,26.,bul)),wide=exp(-l2*9.),st=f6(d*8.+w*2.2),fine=f6(d*26.+w*3.),dust=smoothstep(.42,.78,rg6(d*5.2+w*1.5+3.)*.75+.4*f6(d*13.))*exp(-l2*mix(150.,70.,bul));
    vec3 cool=vec3(.5,.64,1.),warm=vec3(1.,.74,.46);float I=thin*(.25+1.7*st*st*(.6+.8*fine))+wide*.13+bul*exp(-l2*30.)*.7;
    vec3 m=mix(cool,warm,clamp(bul*1.1+thin*.25-.05,0.,1.))*I;m*=1.-.93*dust;m+=vec3(.34,.13,.05)*dust*thin*.35;
    float kn=pow(smoothstep(.56,.82,f6(d*17.+4.)),2.)*thin*(1.-dust*.6);m+=vec3(1.,.2,.36)*kn*.8+vec3(.25,.5,1.)*pow(smoothstep(.6,.85,f6(d*21.+40.)),2.)*wide*.6;
    c+=m*uBand*.5*mix(1.,smoothstep(-.02,.3,y),min(1.,air*3.)); }` : ''}
  ${l.neb ? `{ // glowing gas: noise pushed about by noise twice over gives it its folds; thin bright sheets where it is seen edge on; dark dust in front
    vec3 q=d*1.9+uSeed;vec3 a=vec3(f6(q),f6(q+5.2),f6(q+9.7)),b=vec3(f6(q*1.4+2.6*a+1.7),f6(q*1.4+2.6*a+8.3),f6(q*1.4+2.6*a+3.9));float n=f6(q*1.2+2.8*b),sheet=pow(rg6(q*1.5+1.9*b),1.6),where=smoothstep(.36,.66,f3(d*1.35+uSeed*1.7)+.12*(a.x-.5));
    float hot=pow(smoothstep(.5,.86,n),2.);vec3 g=mix(uNebC,uNebC2,smoothstep(.32,.66,b.x))*(n*n*1.7+sheet*1.25);g+=mix(uNebC2,vec3(1.,.86,.8),.55)*hot*1.6;g=mix(g,g.gbr*1.15,.35*smoothstep(.52,.75,a.z));
    float dark=smoothstep(.48,.72,f6(q*2.3+1.6*a+20.))*.85;c*=1.-.6*where*dark;c+=g*where*(1.-dark)*uNeb*.62; }` : ''}
  ${l.aurora ? `{float az=atan(d.z,d.x);float band=smoothstep(.3,.7,f3(vec3(az*2.5,.4,1.)));float cur=pow(smoothstep(.28,.85,f6(vec3(az*13.,y*2.1,4.))),1.4);c+=mix(uAurC,uAurC2,smoothstep(.1,.55,y))*smoothstep(.05,.2,y)*smoothstep(.85,.25,y)*band*cur*uAur*2.6;}` : ''}
  ${l.cloud ? `if(y>-.05){
    float R=70.;vec3 L=normalize(vec3(uSun.x,max(uSun.y,.16),uSun.z));
    { // high ice cloud, combed out by the wind
      float t=(-R*y+sqrt(R*R*y*y+2.*R*3.4+11.5));vec2 p=d.xz*t*.16;vec2 w=vec2(f3(vec3(p*.9,2.)),f3(vec3(p*.9,9.)))-.5;p+=w*.55;mat2 r=mat2(.82,.57,-.57,.82);p=r*p;float s=f6(vec3(p.x*.7,p.y*4.6,8.+uSeed))*f3(vec3(p*vec2(1.2,8.),2.));
      float m=smoothstep(.24,.62,s)*min(1.,uCloud*1.2)*.55*smoothstep(-.01,.22,y);c=mix(c,mix(uCloudC*1.05,uSunC*1.25,.25+.4*pow(max(mu,0.),4.)),m); }
    // heaped cloud: walk along the line of sight through a layer of it, and from each place on towards the sun, to see how much light gets in
    float H=1.,D=mix(.75,1.15,uCloud),t0=-R*y+sqrt(R*R*y*y+2.*R*H+H*H),t1=-R*y+sqrt(R*R*y*y+2.*R*(H+D)+(H+D)*(H+D));t1=min(t1,t0+7.);
    if(t0<26.){float T=1.,jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),dt=(t1-t0)/48.,t=t0+dt*jit,far=0.;vec3 S=vec3(0.);
      float g1=.72,g2=-.25,ph=mix((1.-g1*g1)/pow(1.+g1*g1-2.*g1*mu,1.5),(1.-g2*g2)/pow(1.+g2*g2-2.*g2*mu,1.5),.42);ph=min(ph,7.);
      for(int i=0;i<48;i++){ if(T<.02)break;vec3 p=d*t;float h;float e=dens(p,R,H,D,h);
        if(e>.002){float sh=0.,ds=.09;vec3 q=p;for(int j=0;j<5;j++){q+=L*ds;float hh;sh+=dens(q,R,H,D,hh)*ds;ds*=1.55;}
          float lit=exp(-sh*9.)+.32*exp(-sh*2.4),pow1=1.-.6*exp(-e*14.);vec3 amb=mix(mix(uMid,uHor,.6)*.55,mix(uTop,uMid,.35)*.35+uCloudC*.5,smoothstep(0.,.9,h));
          vec3 col=uCloudC*(amb*.95+uSunC*lit*pow1*(.42+.36*ph));float a=1.-exp(-e*dt*15.);S+=T*a*col;far+=T*a*t;T*=1.-a;}
        t+=dt; }
      float A=1.-T;if(A>.001){vec3 cl=S/A;float dist=far/A;cl=mix(cl,c,1.-exp(-max(0.,dist-3.)*mix(.055,.1,min(1.,uHaze*1.6))));c=mix(c,cl,A*smoothstep(-.035,.03,y)); } } }` : ''}
  { vec3 q=d*620.;float h=hs(floor(q));c+=vec3(.8,.88,1.)*step(.985,h)*smoothstep(.5,.1,length(fract(q)-.5))*uDeep*.16*(.3+hs(floor(q)+3.)); } // the faintest stars, one with the sky
  c=max(c,0.);float nd=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));c+=exp2(floor(log2(max(c,vec3(1e-4))))-vec3(6.,6.,5.))*(nd-.25);
  gl_FragColor=vec4(min(c,vec3(40.)),1.);`;
const DENS = `
float dens(vec3 p,float R,float H,float D,out float h){float r=length(vec3(p.x,p.y+R,p.z))-R;h=(r-H)/D;if(h<0.||h>1.)return 0.;vec3 q=p*vec3(.62,.8,.62)+vec3(uSeed*3.,0.,uSeed);
  float big=f3(q*.55+4.),b=f6(q*1.25+.4*big),cov=mix(.74,.4,uCloud)-.22*(big-.5);float k=b-cov-.1*smoothstep(.0,1.,h)*(1.6-uCloud);k*=smoothstep(0.,.1,h)*smoothstep(1.,.55,h);if(k<=0.)return 0.;
  k-=.09*(1.-smoothstep(0.,.3,k))*(1.-f3(q*7.));return clamp(k*3.2,0.,1.);}`;

// what is on screen each frame. now/was: when the weather turns, the colours the sky leans to are laid over the painting.
const SHOW = `
  vec3 d=normalize(vW-cameraPosition);float y=d.y,sd=max(dot(d,uSun),0.);vec3 c=textureLod(tBox,d,0.).rgb;
  if(uTurn>.001){vec3 a=mix(uHor,uMid,smoothstep(0.,.3,y)),b=mix(uH0,uM0,smoothstep(0.,.3,y));a=mix(a,uTop,smoothstep(.22,.85,y));b=mix(b,uT0,smoothstep(.22,.85,y));float s=smoothstep(-.3,0.,y);const vec3 W=vec3(.2126,.7152,.0722);float la=dot(a,W),lb=dot(b,W),k=clamp((la+.02)/(lb+.02),0.,1.6);vec3 g=a/(la+.01)*dot(c,W)*k;c=mix(c,mix(g,c*k,.3)+max(a-b,0.)*.4,uTurn*s);} // (the clouds keep their shapes and take the storm's colour)
  c+=uSunC*(smoothstep(.99982,.99988,sd)*16.+pow(sd,1800.)*2.6+pow(sd,120.)*.34+pow(sd,14.)*.07)*uDisc;
  gl_FragColor=vec4(c,1.);`;

export function paintedSky(w, l, u, kit) {
  const V = THREE.Vector3, n = RES[w.q], box = kit.lean.of(new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
  Object.assign(u, { uO: { value: 6 }, tBox: { value: box.texture }, uTurn: { value: 0 }, uT0: { value: u.uTop.value.clone() }, uM0: { value: u.uMid.value.clone() }, uH0: { value: u.uHor.value.clone() }, uSeed: { value: l.skySeed ?? (w.loop.N % 17) * 1.37 }, uDeep: { value: l.stars ?? 0 } });
  const show = kit.glowMat(w, SHOW, u, { pre: 'uniform samplerCube tBox;uniform vec3 uTop,uMid,uHor,uSun,uSunC,uT0,uM0,uH0;uniform float uTurn,uDisc;', p: { side: THREE.BackSide, depthWrite: false, fog: false } });
  const brush = kit.glowMat(w, paint(l), u, { pre: PRE + (l.cloud ? DENS : ''), p: { side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false } });
  const dome = kit.add(w.far, new THREE.SphereGeometry(7000, 48, 32), show); dome.renderOrder = -10; dome.frustumCulled = false;
  if (l.stars) stars(w, l, u, kit);
  // the painting itself, a piece at a time so that nothing stalls: call next() until it returns false
  const cam = new THREE.PerspectiveCamera(-90, 1, 1, 14000), sc = new THREE.Scene(), ball = new THREE.Mesh(dome.geometry, brush), LOOK = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], UP = [[0, 1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, 1, 0]], cut = l.cloud || l.neb ? 4 : 2; ball.frustumCulled = false; sc.add(ball); let k = 0;
  w.paint = { brush, box, scene: sc, cam, total: 6 * cut * cut, next: (gl) => {
    if (k >= 6 * cut * cut) { const j = w.paint.jobs.shift(); if (!j) return false; j(gl); return true; } const f = Math.floor(k / (cut * cut)), i = k % cut, j = Math.floor((k % (cut * cut)) / cut), s = n / cut, was = gl.getRenderTarget(), a = gl.autoClear; k++;
    cam.up.set(...UP[f]); cam.position.set(0, 0, 0); cam.lookAt(new V(...LOOK[f])); cam.updateMatrixWorld(); box.scissor.set(i * s, j * s, s, s); box.scissorTest = true; gl.autoClear = false; gl.setRenderTarget(box, f);
    ball.visible = true; gl.render(sc, cam); for (const o of w.paint.also) { ball.visible = false; sc.add(o); gl.render(sc, cam); sc.remove(o); } gl.setRenderTarget(was); gl.autoClear = a;
    if (k >= 6 * cut * cut) { brush.dispose(); for (const o of w.paint.also) { o.geometry.dispose(); o.material.dispose(); } w.paint.also.length = 0; } return true;
  }, also: [], jobs: [], cards: [], sitters: [ball] }; // sitters: what is painted, for getting its shaders ready beforehand
  w.skyU = u; return dome;
}

// The stars you can make out one by one: few bright ones and many faint ones, each with the colour of its heat, thicker along the galaxy.
function stars(w, l, u, kit) {
  const R = rng(77 + w.loop.N), n = Math.round([1500, 3200, 5200][w.q] * Math.min(1.5, l.stars)), P = new Float32Array(n * 3), K = new Float32Array(n * 4), pole = new THREE.Vector3(0.35, 0.8, -0.48).normalize(), v = new THREE.Vector3(), HEAT = [[1, 0.62, 0.4], [1, 0.82, 0.62], [1, 0.95, 0.88], [0.86, 0.92, 1], [0.66, 0.78, 1]];
  for (let i = 0; i < n; i++) {
    do v.set(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.01); v.normalize(); if (l.band && R() < 0.55) v.addScaledVector(pole, -v.dot(pole) * (0.55 + 0.4 * R())).normalize();
    const m = Math.min(1, 0.09 / Math.pow(R() + 0.012, 0.62)), c = HEAT[Math.floor(R() ** 0.8 * 5)]; v.multiplyScalar(6800).toArray(P, i * 3); K.set([c[0], c[1], c[2], m], i * 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aK', new THREE.BufferAttribute(K, 4));
  const m = new THREE.ShaderMaterial({ uniforms: { uPx: w.u.uPx, uT: w.u.uT, uStars: u.uStars, uAir: { value: Math.min(1, (l.haze ?? 0.25) * 4) } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false, toneMapped: false,
    vertexShader: 'attribute vec4 aK;uniform float uPx,uStars,uAir,uT;varying vec4 vK;void main(){vec4 p=modelMatrix*vec4(position,1.);float y=normalize(position).y;float a=mix(1.,smoothstep(.0,.35,y),uAir);float s=(1.7+5.5*pow(aK.w,1.6))*uPx;float tw=1.+.35*uAir*sin(uT*(3.+7.*fract(position.x))+position.z);float ds=max(1.7,s);vK=vec4(aK.rgb*(.22+3.4*aK.w*aK.w)*a*uStars*tw*min(1.,s*s/(ds*ds)),aK.w);gl_PointSize=ds;gl_Position=projectionMatrix*viewMatrix*p;if(a*uStars<.01)gl_Position=vec4(9.,9.,9.,1.);}',
    fragmentShader: 'varying vec4 vK;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);float k=exp(-r*mix(2.6,11.,vK.w))*(1.-r);if(vK.w>.55){vec2 a=abs(q);k+=(exp(-a.x*22.)*max(0.,1.-a.y)+exp(-a.y*22.)*max(0.,1.-a.x))*.35*(vK.w-.55);}gl_FragColor=vec4(vK.rgb*max(k,0.),0.);}' });
  const o = new THREE.Points(g, m); o.renderOrder = -9.5; o.frustumCulled = false; w.far.add(o); return o;
}

// ------------------------------------------------------------------------------------------------ planets and moons
// Painted the same way: each one once, on a card of its own that hangs where the planet is. So a moon can have thousands
// of craters that throw shadows, and a gas giant its storms, for the price of a photograph.
const CRATERS = `
float crat(vec3 p){vec3 b=floor(p);float s=0.;int o1=uO/6;for(int x=-1;x<=o1;x++)for(int y=-1;y<=o1;y++)for(int z=-1;z<=o1;z++){vec3 c=b+vec3(x,y,z);float r=hs(c+3.1);if(r<.42)continue;vec3 o=c+.5+(vec3(hs(c),hs(c+7.7),hs(c+13.3))-.5)*.8;float R=.16+.36*r*r,d=length(p-o)/R;if(d>1.7)continue;s+=(d<1.?(d*d-1.)*.85*smoothstep(0.,.5,1.35-d)+.12*smoothstep(.22,.0,d)*step(.8,r):0.)*R+.34*R*exp(-(d-1.)*(d-1.)*(d<1.?60.:12.));}return s;}`;
const HI = {
  rock: 'f6(n*2.4+uS)*.5+crat(n*1.7+uS)*.9+crat(n*4.3+uS)*.55+crat(n*10.+uS)*.35+crat(n*23.)*.2+.05*f6(n*22.)',
  ice: 'f6(n*2.2+uS)*.35+crat(n*6.+uS)*.25+crat(n*15.)*.15-.22*pow(rg6(n*1.7+f3(n*2.)*.8+uS),3.)+.04*f6(n*30.)',
  earth: 'max(0.,f6(n*1.55+uS)+.22*rg6(n*3.1+uS)-.64)*1.5+.05*rg6(n*14.)', gas: 'f6(n*vec3(5.,16.,5.)+uS)*.05', ocean: 'max(0.,f6(n*2.1+uS)-.66)*1.2',
};
const FACE = {
  rock: `float m=smoothstep(.42,.6,f6(n*1.25+uS+9.));vec3 c=mix(uC*1.12,uC*.5,m*.75);c=mix(c,uC2,smoothstep(.5,.75,f6(n*6.+3.))*.45);c*=.72+.6*f6(n*18.+uS);vec3 rim=uC*.3;float air=0.,gl=0.;`,
  ice: `vec3 c=mix(uC*.82,uC*1.12,f6(n*3.+uS));float cr=pow(rg6(n*1.7+f3(n*2.)*.8+uS),2.6);c=mix(c,uC2,clamp(cr*1.5,0.,1.)*.85);c*=.8+.4*f6(n*24.);vec3 rim=vec3(.7,.86,1.);float air=.12,gl=0.;`,
  gas: `float tw=f6(n*vec3(2.6,7.,2.6)+uS)-.5,y=n.y+tw*.075;vec3 st=vec3(0.);
    for(int i=0;i<5;i++){float a=float(i)*2.4+uS,la=(hs(vec3(float(i),uS,1.))-.5)*1.3;vec3 o=normalize(vec3(cos(a),la,sin(a)));vec3 oe=normalize(cross(vec3(0.,1.,0.),o)),ou=cross(o,oe);float S=i==0?.16:.05+.05*hs(vec3(float(i),2.,uS));vec2 q=vec2(dot(n-o,oe)/(S*1.9),dot(n-o,ou)/S);float r=length(q);if(dot(n,o)>0.&&r<1.7){float sw=(1.-smoothstep(0.,1.7,r));float an=atan(q.y,q.x)+sw*5.;float sp=f6(vec3(cos(an),sin(an),r*2.6)*1.6+float(i));st.x=max(st.x,smoothstep(1.,.8,r));st.y=max(st.y,smoothstep(1.7,1.,r)*smoothstep(.7,1.,r));st.z=sp;y+=sw*.03*sin(an*2.);}}
    float b=ns(vec3(y*6.,uS,1.))*.55+ns(vec3(y*19.,3.,uS))*.3+ns(vec3(y*58.,7.,2.))*.15;vec3 c=mix(uC*.72,uC2,smoothstep(.37,.6,b));c=mix(c,vec3(1.,.96,.88)*max(uC2.r,uC2.b),smoothstep(.62,.82,ns(vec3(y*9.,7.,3.)))*.55);
    float ed=f6(vec3(n.xz*7.+y*22.,y*34.));c*=.74+.5*ed;c=mix(c,uC*.45,smoothstep(.6,.8,f6(vec3(n.xz*11.+y*40.,y*52.+3.)))*.45);c=mix(c,mix(uC*vec3(1.1,.55,.4),uC2,st.z*.8),st.x);c=mix(c,uC2*1.08,st.y*.6);c=mix(c,mix(uC,vec3(.45,.5,.6),.5),smoothstep(.62,.97,abs(n.y))*.6);vec3 rim=mix(uC2,vec3(1.),.35);float air=.3,gl=0.;`,
  earth: `float a=f6(n*1.55+uS)+.22*rg6(n*3.1+uS),land=smoothstep(.635,.65,a),dry=smoothstep(.42,.62,f6(n*2.6+30.))*smoothstep(.75,.2,abs(n.y));
    vec3 sea=mix(vec3(.008,.045,.17),vec3(.03,.2,.36),smoothstep(.52,.64,a));vec3 ld=mix(vec3(.05,.13,.035),vec3(.46,.33,.17),dry);ld=mix(ld,vec3(.3,.26,.22),smoothstep(.72,.84,a));ld=mix(ld,vec3(.9),max(smoothstep(.86,.95,a),smoothstep(.74,.84,abs(n.y)+.08*f3(n*9.))));vec3 c=mix(sea,ld*(.7+.6*f6(n*12.)),land);c=mix(c,vec3(.93),smoothstep(.86,.9,abs(n.y)+.07*f3(n*11.)));
    vec3 w=vec3(f6(n*2.2+4.),f6(n*2.2+9.),f6(n*2.2+14.))-.5;float cl=f6(n*vec3(2.8,4.6,2.8)+w*2.6+uS);cl=smoothstep(.5,.72,cl+.16*(f6(n*13.+w*3.)-.5));c=mix(c,vec3(1.),cl*.94);float gl=(1.-land)*(1.-cl);vec3 rim=vec3(.28,.6,1.);float air=1.;`,
  ocean: `float a=f6(n*2.1+uS);vec3 c=mix(uC*.35,uC*.95,smoothstep(.35,.66,a));c=mix(c,vec3(.35,.4,.22),smoothstep(.655,.67,a));vec3 w=vec3(f6(n*2.2+4.),f6(n*2.2+9.),f6(n*2.2+14.))-.5;float cl=smoothstep(.46,.72,f6(n*vec3(2.6,5.,2.6)+w*3.+uS));c=mix(c,vec3(1.),cl*.92);float gl=1.-cl;vec3 rim=mix(uC2,vec3(.6,.85,1.),.5);float air=.8;`,
};
const BUMP = { rock: 1.5, ice: 1, earth: 1.1, gas: 0.45, ocean: 0.6 };
// g: the planet's group, in place. Returns false if this world's sky is not a painted one.
export function paintedBody(w, b, kind, g, uni, kit) {
  if (!w.paint) return false; const D2 = THREE.DoubleSide, add = kit.add, glowMat = kit.glowMat; g.updateMatrixWorld(true);
  const U = { ...uni, uO: { value: 6 }, uS: { value: b.seed ?? ((b.r * 7.3 + b.dir[0] * 31) % 19) + 1 }, uRot: { value: new THREE.Matrix3().setFromMatrix4(g.matrixWorld) }, uR0: { value: b.r } }, pre = `uniform vec3 uC,uC2,uL,uHor,uMid;uniform float uHz,uS;uniform mat3 uRot;${FBM}${CRATERS}\nfloat hi(vec3 n){return ${HI[kind]};}`, haze = 'c=mix(c,uHor,smoothstep(.25,-.05,normalize(vW-cameraPosition).y)*uHz);';
  const ball = add(g, new THREE.SphereGeometry(b.r, 96, 64), glowMat(w, `vec3 n=normalize(vO);${FACE[kind]}
    vec3 t=normalize(cross(n,vec3(.31,.9,.2))),u=cross(n,t);float e=.0035,h=hi(n);vec3 wn=normalize(uRot*normalize(n-${BUMP[kind].toFixed(1)}*(t*(hi(normalize(n+t*e))-h)+u*(hi(normalize(n+u*e))-h))/e*.16)),sn=normalize(vN),v=normalize(cameraPosition-vW);
    float day=smoothstep(-.03,.42,dot(wn,uL))*smoothstep(-.2,.1,dot(sn,uL)),mu=max(dot(sn,v),0.);vec3 warm=mix(vec3(1.),vec3(1.25,.72,.45),air*smoothstep(.45,.0,dot(sn,uL))*smoothstep(-.25,.05,dot(sn,uL)));
    vec3 base=c;c*=(.018+1.12*day)*warm;c+=gl*day*vec3(1.,.93,.8)*pow(max(dot(reflect(-uL,sn),v),0.),110.)*.9;c+=rim*pow(1.-mu,3.2)*(.08+smoothstep(-.25,.45,dot(sn,uL)))*(.12+.95*air);
    ${kind === 'earth' ? 'c+=vec3(1.,.66,.28)*smoothstep(.62,.8,f6(n*26.))*smoothstep(.45,.6,f3(n*5.))*land*(1.-cl)*smoothstep(.02,-.2,dot(sn,uL))*1.3;' : ''}
    ${b.ring ? `{ vec3 rl=transpose(uRot)*uL;float k=-n.y/(abs(rl.y)<.05?.05*sign(rl.y+1e-4):rl.y);if(k>0.){float q=length((n+rl*k).xz);c*=1.-.62*smoothstep(${b.ring[0].toFixed(2)},${(b.ring[0] + 0.08).toFixed(2)},q)*smoothstep(${b.ring[1].toFixed(2)},${(b.ring[1] - 0.1).toFixed(2)},q)*(.5+.5*ns(vec3(q*26.,1.,4.)));} }` : ''}
    ${b.pale ? 'c=mix(uMid*1.12,c*.5+uMid*.62,day*.85);' : (w.look.haze ?? 0.25) > 0.2 ? `c+=mix(uHor,uMid,smoothstep(0.,.35,normalize(vW-cameraPosition).y))*${Math.min(0.9, (w.look.haze ?? 0.25) * 2.2).toFixed(2)};` : ''}${haze}gl_FragColor=vec4(c,1.);`, U, { pre, p: { depthWrite: true, depthTest: true, fog: false } })); ball.renderOrder = 0;
  const air = { earth: 1, ocean: 0.8, gas: 0.45 }[kind]; if (air && !b.pale) add(g, new THREE.SphereGeometry(b.r * 1.06, 96, 64), glowMat(w, `vec3 n=normalize(vN),v=normalize(vW-cameraPosition);float e=dot(n,v),d=smoothstep(-.3,.5,dot(n,uL));float a=pow(smoothstep(0.,.33,e),2.6)*(1.-smoothstep(.33,.4,e))*(.05+.95*d)*${air.toFixed(2)};gl_FragColor=vec4(mix(vec3(.3,.6,1.),uC2,${kind === 'earth' ? '0.' : '.4'})*a*1.1,1.);`, U, { pre: 'uniform vec3 uC2,uL;', p: { side: THREE.BackSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, fog: false } }));
  if (b.ring) { const [r0, r1] = b.ring, q = add(g, new THREE.RingGeometry(b.r * r0, b.r * r1, 160, 1), glowMat(w, `float r=length(vO.xy)/${b.r.toFixed(1)};float f=ns(vec3(r*17.,1.,4.))*.5+ns(vec3(r*49.,2.,4.))*.3+ns(vec3(r*140.,3.,4.))*.2,a=smoothstep(.22,.62,f);a*=smoothstep(${r0.toFixed(2)},${(r0 + 0.05).toFixed(2)},r)*smoothstep(${r1.toFixed(2)},${(r1 - 0.06).toFixed(2)},r)*(1.-.94*smoothstep(1.92,1.94,r)*smoothstep(2.02,2.,r));
      vec3 c=mix(uC*.75,uC2*1.1,ns(vec3(r*15.,8.,2.)));c*=.6+.7*ns(vec3(r*80.,1.,9.));vec3 p=vW-uAt;float along=dot(p,uL),off=length(p-uL*along);c*=along<0.?mix(.06,1.,smoothstep(.97,1.03,off/${b.r.toFixed(1)})):1.;${haze}gl_FragColor=vec4(c,a*.94);`, { ...U, uAt: { value: g.position.clone() } }, { pre: 'uniform vec3 uC,uC2,uL,uHor,uAt;uniform float uHz;', p: { transparent: true, side: D2, depthWrite: false, fog: false } })); q.rotation.x = -Math.PI / 2 + 0.12; }
  const wide = b.r * (b.ring ? b.ring[1] * 1.04 : 1.09), dist = g.position.length(), px = Math.max(64, Math.min([384, 768, 1280][w.q], Math.round((2 * wide / dist) * [600, 1100, 1700][w.q]))), rt = new THREE.WebGLRenderTarget(px, px, { type: THREE.HalfFloatType, samples: 4 });
  const cam = new THREE.PerspectiveCamera((2 * Math.asin(Math.min(0.97, wide / dist)) * 180) / Math.PI, 1, dist - wide * 1.3, dist + wide * 1.3); cam.lookAt(g.position); cam.updateMatrixWorld();
  const half = Math.tan((cam.fov * Math.PI) / 360) * dist, card = add(w.far, new THREE.PlaneGeometry(half * 2, half * 2), new THREE.ShaderMaterial({ uniforms: { t: { value: rt.texture } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D t;varying vec2 vUv;void main(){vec4 c=texture2D(t,vUv);if(c.a<.003&&c.r+c.g+c.b<.003)discard;gl_FragColor=c;}', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, toneMapped: false, side: D2 }));
  card.position.copy(g.position); card.quaternion.copy(cam.quaternion); card.renderOrder = -8; w.paint.jobs.push((gl) => { const sc = new THREE.Scene(), was = gl.getRenderTarget(), c = gl.getClearColor(new THREE.Color()), al = gl.getClearAlpha(), a = gl.autoClear; const kids = [...g.children]; g.removeFromParent(); sc.add(g); gl.setClearColor(0, 0); gl.autoClear = true; gl.setRenderTarget(rt); gl.clear(); gl.render(sc, cam); gl.setRenderTarget(was); gl.setClearColor(c, al); gl.autoClear = a; for (const o of kids) { o.geometry.dispose(); o.material.dispose(); } }); w.paint.cards.push(rt); g.removeFromParent(); w.paint.sitters.push(g);
  return true;
}
