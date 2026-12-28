// 人のモデルと動き（アオナギ オンラインの people.js をコピーし、技術テストの3D練習用に「ベッドに寝る形」「看護師の構え」「手を世界の位置へ伸ばす」「関節の位置を取り出す」を足したもの）
// 体と顔の形は MakeHuman の基本モデル(CC0)、歩き方やしぐさは CMU Graphics Lab Motion Capture Database の記録をもとに、
// 服のしわは布の計算で、髪は毛束を頭皮から生やして、作り直したもの（assets/people.png に形と動きのデータが入っている）
import * as THREE from 'three';
import { mk, pair } from './materials.js';
import { layers } from './world3d.js';
import { LAY } from './pipeline.js';
import { RNG, clamp, lerp, sstep } from './util.js';

const NB = 30, PB = NB * 3, COLS = PB + 16, ROWS = 64, F32 = Float32Array;
export const DB = { ok: false }; export const BONES = () => DB.info?.bones || []; // 読みこんだデータ
const B = {}; // 骨の番号

// ---------------------------------------------------------------- 読みこみ
export async function bytes(url) { // PNGの色の並びをデータとして取り出す
  const bl = await (await fetch(url)).blob(); let im; try { im = await createImageBitmap(bl, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { im = await new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = URL.createObjectURL(bl); }); }
  const w = im.width, h = im.height, out = new Uint8Array(w * h * 3), st = 256, c = document.createElement('canvas'); c.width = w; c.height = st; const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  for (let y = 0; y < h; y += st) { const n = Math.min(st, h - y); x.clearRect(0, 0, w, st); x.drawImage(im, 0, y, w, n, 0, 0, w, n); const d = x.getImageData(0, 0, w, n).data; for (let i = 0, o = y * w * 3; i < d.length; i += 4) { out[o++] = d[i]; out[o++] = d[i + 1]; out[o++] = d[i + 2]; } } im.close?.(); return out;
}
const tex = (url, o = {}) => new Promise((ok, ng) => new THREE.TextureLoader().load(url, t => { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = o.an || 2; ok(t); }, undefined, ng));
export async function loadPeople(base = './assets/', q = 'high') {
  const [raw, sa, sm, sn, cn, cm, ht] = await Promise.all([bytes(base + 'people.png'), ...['skin_a', 'skin_m', 'skin_n', 'cloth_n', 'cloth_m', 'hair'].map(n => tex(base + n + '.webp', { an: n === 'hair' ? 4 : 2 }))]);
  const dv = new DataView(raw.buffer), len = dv.getUint32(0, true), jl = dv.getUint32(4, true), info = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + jl))), base0 = 4 + len, buf = raw.buffer.slice(base0), T = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
  DB.info = info; DB.get = n => { const e = info.man[n]; return e ? new T[e[0]](buf, e[1], e[2]) : null; }; info.bones.forEach((n, i) => { B[n] = i; }); DB.q = DB.get('anim.q'); DB.r = DB.get('anim.r'); DB.t = { sa, sm, sn, cn, cm, ht }; DB.J = {}; DB.C = {}; for (const g of 'mf') { DB.J[g] = info.joints[g].j.map(a => F32.from(a.flat())); DB.C[g] = info.joints[g].c.map(a => F32.from(a.flat())); }
  Object.assign(UN, { uSA: { value: sa }, uSM: { value: sm }, uSN: { value: sn }, uCN: { value: cn }, uCM: { value: cm }, uHT: { value: ht } }); for (const m of MATS) for (const k in UN) if (m.uniforms[k]) m.uniforms[k].value = UN[k].value; DB.ok = true;
}

// ---------------------------------------------------------------- 見た目
const UN = { uBone: { value: null }, uSA: { value: null }, uSM: { value: null }, uSN: { value: null }, uCN: { value: null }, uCM: { value: null }, uHT: { value: null } }, MATS = [];
const VS = (o = '') => /* glsl */`
attribute vec4 aS,aH,aB,aW,iR;uniform highp sampler2D uBone;varying vec3 vP,vN,vL;varying vec2 vU;flat varying ivec4 vR;varying float vD;
vec4 bt(int b,int k,int r){return texelFetch(uBone,ivec2(b*3+k,r),0);}vec4 pr(int k,int r){return texelFetch(uBone,ivec2(${PB}+k,r),0);}
#ifdef MORPH
uniform sampler2D uMP,uMN;uniform float uMH;
void mo(inout vec3 p,inout vec3 n,float k,float w){if(abs(w)<.012)return;int i=gl_VertexID;ivec2 c=ivec2(i&1023,int(k*uMH+.5)+(i>>10));p+=texelFetch(uMP,c,0).xyz*(.0508*w);n+=texelFetch(uMN,c,0).xyz*w;}
#endif
void main(){int r=int(iR.x+.5);vR=ivec4(r,ivec3(iR.yzw+.5));vU=uv;vec4 g=pr(9,r);vec3 p=(position+(g.x>0.?aH.xyz*g.x:aS.xyz*-g.x))/16000.,n=normal;
#ifdef CLOTH
  if(vR.z==5)p.y=min(p.y,pr(13,r).w);
#endif
#ifdef MORPH
  mo(p,n,floor(g.y+.5),1.-g.w);mo(p,n,floor(g.z+.5),g.w);vec4 e=pr(10,r),h=pr(11,r),a=pr(12,r);mo(p,n,8.+mod(floor(g.y+.5),2.),a.y);
#ifndef FAR
  mo(p,n,10.,e.x);mo(p,n,11.,e.y);mo(p,n,12.,e.z);mo(p,n,13.,e.w);mo(p,n,14.,h.x);mo(p,n,15.,h.y);
#endif
#endif
  vL=p;${o}
  ivec4 b=ivec4(aB+.5);vec4 x=vec4(0.),y=vec4(0.),z=vec4(0.);for(int i=0;i<4;i++){float w=aW[i];if(w<.002)continue;x+=bt(b[i],0,r)*w;y+=bt(b[i],1,r)*w;z+=bt(b[i],2,r)*w;}
  vec4 q=vec4(p,1.);vP=vec3(dot(x,q),dot(y,q),dot(z,q));vN=normalize(vec3(dot(x.xyz,n),dot(y.xyz,n),dot(z.xyz,n)));vD=distance(vP,cameraPosition);gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const FH = /* glsl */`uniform highp sampler2D uBone;varying vec3 vP,vN,vL;varying vec2 vU;flat varying ivec4 vR;varying float vD;vec4 pr(int k){return texelFetch(uBone,ivec2(${PB}+k,vR.x),0);}
vec3 bump(vec3 N,vec2 nm,vec2 u){vec3 px=dFdx(vP),py=dFdy(vP);vec2 a=dFdx(u),b=dFdy(u);vec3 T=px*b.y-py*a.y;T-=N*dot(N,T);float l=dot(T,T);if(l<1e-16)return N;T*=inversesqrt(l)*sign(a.x*b.y-a.y*b.x+1e-20);return normalize(N*sqrt(max(.05,1.-dot(nm,nm)))+T*nm.x+cross(N,T)*nm.y);}`;
const FS_CLOTH = FH + /* glsl */`
uniform sampler2D uCN,uCM;vec2 tl(int i,vec2 u){return vec2((float(i&3)+u.x)*.25,1.-(float(i>>2)+1.-u.y)*.2);}
vec3 pat(int k,vec3 a,vec3 b,vec2 m){ // 生地の柄。m=型紙の上の位置(m)
  float w=clamp(fwidth(m.x)+fwidth(m.y),1e-5,.02);
  #define ST(v,d,p) smoothstep(d-w/p,d+w/p,abs(fract((v)/p)-.5))
  if(k==1)return mix(a,b,1.-ST(m.y,.25,.030));if(k==2)return mix(a,b,1.-ST(m.x,.10,.016));
  if(k==3){float x=ST(m.x,.25,.052),y=ST(m.y,.25,.052);return mix(a,b,(2.-x-y)*.5);}
  if(k==4){vec2 q=fract(m/.018)-.5;return mix(a,b,smoothstep(.17+w*30.,.17-w*30.,length(q)));}
  if(k==5){float x=ST(m.x,.42,.09),y=ST(m.y,.42,.09);return mix(mix(a,a*.62,(1.-ST(m.x,.2,.045))*.4+(1.-ST(m.y,.2,.045))*.4),b,max(x,y)*.8);}
  if(k==6){vec2 q=m/.105;q.x+=mod(floor(q.y),2.)*.5;vec2 c=fract(q)-.5;vec3 h=hash3(floor(q));c-=(h.xy-.5)*.3;float an=atan(c.y,c.x)+h.z*6.,rd=length(c),pe=.20+.075*cos(an*5.);float f=smoothstep(.02,-.02,rd-pe*(.7+.5*h.x))*step(.25,h.y);vec3 o=mix(a,b,f);return mix(o,a*.4+vec3(.5,.36,.08),smoothstep(.05,.03,rd)*f);}
  if(k==7){float v=sin(m.x*60.+sin(m.y*46.)*2.2)*.5+.5;return mix(a,b,smoothstep(.72,.80,v));}
  return a;}
void main(){CLIP
  int n0=vR.y,b0=vR.z,mt=vR.w;vec2 u=vU;vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(cameraPosition-vP);vec4 A=pr(b0),Bc=pr(b0+1),C=pr(b0==2?4:b0==5?14:15);
#ifdef LOW
  vec3 al=A.rgb;gl_FragColor=vec4(fogged(shade(vP,N,V,al,.9,0.,.8,.8,vec3(0.)),vP),1.);
#else
  vec3 nm=texture2D(uCN,tl(n0,u)).rgb,k=texture2D(uCM,tl(mt,u)).rgb;vec2 m=u*1.22;vec3 al=pat(int(Bc.w+.5),A.rgb,Bc.rgb,m);al=mix(al,Bc.rgb,k.r);al=mix(al,C.rgb,k.g);al*=1.-.62*k.b;
  float near=smoothstep(5.,.8,vD);vec2 fb=vec2(0.);if(near>0.){vec4 f=texture2D(uNoise,m*21.);vec2 wv=sin(m*vec2(5200.,4700.));fb=((f.rg-.5)*.34+wv*.07*smoothstep(1.6,.5,vD))*near;al*=1.+(f.b-.5)*.18*near;}
  float gl=C.w;N=bump(N,(nm.rg*2.-1.)*1.15+fb*(1.-gl),u);float ao=nm.b*(1.-.35*k.b),nv=sat(dot(N,V));vec3 c=shade(vP,N,V,al,mix(.92,.34,gl),0.,ao,clamp(vL.y,0.,2.),vec3(0.));
  float fz=pow(1.-nv,3.)*(1.-gl);c+=(al*.75+.03)*fz*(uAmbS*.55+uSunCol*.10*sat(dot(N,uSunDir)*.6+.4))*ao;c+=al*(uAmbS*.10)*ao;gl_FragColor=vec4(fogged(c,vP),1.);
#endif
}`;
const FS_SKIN = FH + /* glsl */`
uniform sampler2D uSA,uSM,uSN;
void main(){CLIP
  vec4 S=pr(0),H=pr(1),a=pr(12);vec2 u=vec2(vU.x,vU.y*.5+(a.x>.5?0.:.5));vec3 N=normalize(vN),V=normalize(cameraPosition-vP);vec3 t=texture2D(uSA,u).rgb*1.3,al=S.rgb*t;
#ifdef LOW
  gl_FragColor=vec4(fogged(shade(vP,N,V,al,.6,0.,.9,1.2,vec3(0.)),vP),1.);
#else
  float tooth=step(vL.y,3.)*step(1.12,t.b);vec3 m=vec3(0.),n=vec3(.5,.5,0.);if(vU.x<.665){m=texture2D(uSM,u).rgb;n=texture2D(uSN,u).rgb;}
  al=mix(al,al*vec3(1.0,.70,.71)*mix(vec3(1.),vec3(1.,.62,.68),a.w),m.r*(.5+.4*a.w));vec3 hc=H.rgb*.72+.004;al=mix(al,hc*(.16+.80*m.g*m.g),smoothstep(.12,.5,m.g)*H.w);al=mix(al,al*.14+hc,m.b*.80);al=mix(al,al*vec3(.60,.62,.66)+hc*.10,n.z*a.z);if(tooth>.5)al=vec3(.72,.68,.60);
  float hair=max(smoothstep(.12,.5,m.g)*H.w,m.b*.8);N=bump(N,(n.xy*2.-1.)*smoothstep(4.,.7,vD)*.9,vU);float ro=mix(mix(.47,.34,m.r*.6+a.w*m.r*.3),.75,hair),nl=dot(N,uSunDir),nv=max(dot(N,V),.12),hh=clamp(vL.y,0.,2.);
  // 肌: 光が中でにじむぶん、かげの境目をやわらかく赤みをつける
  vec4 lm=lampAt(vP,N,hh);float sh=sunShadow(vP,normalize(N+uSunDir*.6)),sk=1.-hair;vec3 w=vec3(.17,.115,.09)*sk,df=sat((vec3(nl)+w)/(1.+w)),amb=mix(uAmbG,uAmbS,N.y*.5+.5)*(.25+.75*lm.a);float lu=dot(amb,vec3(.3,.5,.2));amb=mix(amb,vec3(lu)*mix(vec3(1.06,1.,.94),vec3(1.22,.98,.86),sk),.66);
  vec3 c=al*(uSunCol*df*sh*.80+amb*1.06+lm.rgb+headLight(vP,N)+flash(vP,N));vec3 Hv=normalize(uSunDir+V);float nh=sat(dot(N,Hv)),fr=.028+.972*pow(1.-sat(dot(Hv,V)),5.);c+=uSunCol*sh*sat(nl)*fr*(ggx(nh,ro)*.6+ggx(nh,ro*.62)*.4)*.2/mix(1.,nv,.6);
  vec3 R=reflect(-V,N);float oc=mix(.12,1.,sat(R.y*.9+.45));c+=(mix(probe(R,ro),skyCol(R),ro*ro*.5)*(.3+.7*lm.a)*oc+lm.rgb*.12)*(.022+.20*pow(1.-nv,4.));
  float bk=pow(sat(dot(-V,uSunDir)*.5+.5),3.)*pow(1.-nv,2.);c+=al*uSunCol*bk*sh*.22*vec3(1.,.55,.42)*sk;gl_FragColor=vec4(fogged(c,vP),1.);
#endif
}`;
const FS_EYE = FH + /* glsl */`
void main(){CLIP
  vec4 g=pr(11),c3=pr(13);vec3 V=normalize(cameraPosition-vP),N=normalize(vN);vec2 q=(vU-.5)*2.-vec2(g.z*.36,g.w*.30);float r=length(q);
  vec3 ic=c3.y<.5?vec3(.055,.026,.012):c3.y<1.5?vec3(.10,.048,.018):c3.y<2.5?vec3(.05,.085,.055):vec3(.055,.10,.17);float an=atan(q.y,q.x);float fib=.72+.5*texture2D(uNoise,vec2(an*1.1,r*.35)).r;vec3 iris=ic*fib*mix(1.7,.55,smoothstep(.16,.47,r));iris+=ic*1.6*smoothstep(.3,0.,abs(r-.24))*.5;
  float pu=smoothstep(.175,.150,r);iris=mix(iris,vec3(.002),pu);iris*=mix(1.,.22,smoothstep(.40,.48,r));vec3 scl=vec3(.66,.60,.57)*mix(1.,.72,smoothstep(.55,.95,abs(vU.x-.5)*2.));scl=mix(scl,vec3(.55,.22,.18),smoothstep(.80,1.,abs(vU.x-.5)*2.)*.5);
  vec3 al=mix(iris,scl,smoothstep(.455,.50,r));float lid=(1.-smoothstep(.02,.40,(vU.y-.5)*2.)*.72)*(1.-smoothstep(.45,.95,length((vU-.5)*2.))*.62);vec3 c=shade(vP,N,V,al,.25,0.,lid,1.6,vec3(0.));
#ifndef LOW
  vec3 Nc=normalize(N+vec3(0.));vec3 R=reflect(-V,Nc);c+=probe(R,.04)*(.03+.5*pow(1.-sat(dot(Nc,V)),5.))*lid*1.4;vec3 H=normalize(uSunDir+V);c+=uSunCol*pow(sat(dot(Nc,H)),700.)*3.*sunShadow(vP,N);c+=(uAmbS+uSunCol*.25+uNight*.3)*smoothstep(.10,.055,length((vU-.5)*2.-vec2(-.16,.22)))*.9;
#endif
  gl_FragColor=vec4(fogged(c,vP),1.);}`;
const FS_HAIR = FH + /* glsl */`
uniform sampler2D uHT;
void main(){CLIP
  vec3 t=texture2D(uHT,vU).rgb;float a=t.g*mix(1.02,1.25,smoothstep(.2,.8,vU.y));
#ifdef FAR
  a=max(a,.75-.2*smoothstep(.3,.05,vU.y));
#endif
#ifdef A2C
  a=sat((a-.40)/max(fwidth(a),1e-3)*.75+.5);if(a<.03)discard;
#else
  if(a<.40)discard;
#endif
  vec4 H=pr(1);vec3 V=normalize(cameraPosition-vP),N=normalize(vN);float root=1.-smoothstep(1.,.80,vU.y);vec3 al=(H.rgb+.006)*(.30+1.35*t.r)*mix(1.,.62,root*.8);
#ifdef LOW
  gl_FragColor=vec4(fogged(shade(vP,N,V,al,.7,0.,.8,1.5,vec3(0.)),vP),a);
#else
  vec3 px=dFdx(vP),py=dFdy(vP);vec2 ux=dFdx(vU),uy=dFdy(vU);vec3 T=-(py*ux.x-px*uy.x)*sign(ux.x*uy.y-ux.y*uy.x+1e-20);T-=N*dot(N,T);T=normalize(T+N*(t.b-.5)*.55+1e-6);
  vec4 lm=lampAt(vP,N,1.5);float nl=dot(N,uSunDir),sh=sunShadow(vP,normalize(N+uSunDir*.8)),wr=sat(nl*.62+.38);vec3 H1=normalize(uSunDir+V);float th=dot(T,H1),s1=sqrt(max(0.,1.-(th+.08)*(th+.08))),s2=sqrt(max(0.,1.-(th-.14)*(th-.14)));
  vec3 amb=mix(uAmbG,uAmbS,N.y*.5+.5)*(.3+.7*lm.a);amb=mix(amb,vec3(dot(amb,vec3(.3,.5,.2)))*vec3(1.10,1.,.90),.7);float ao=mix(.42,1.,1.-root)*(.55+.45*t.r);float vr=.35+1.5*t.r*t.b;vec3 sp=vec3(.085)*pow(s1,90.)*vr+(al*1.8+.020)*pow(s2,22.)*vr;vec3 c=al*(uSunCol*wr*sh*.62+amb*1.08+lm.rgb*.8+headLight(vP,N)+flash(vP,N))*ao+uSunCol*sh*sp*wr*.75;
  vec3 Ha=normalize(vec3(0.,1.,0.)+V);float ta=dot(T,Ha);c+=(amb*.9+lm.rgb*.5)*(al*1.6+.035)*pow(sqrt(max(0.,1.-ta*ta)),14.)*vr*ao;{float nv=sat(dot(N,V));vec3 e=mix(uAmbS,skyCol(reflect(-V,N)),.45);e=mix(e,vec3(dot(e,vec3(.3,.5,.2))),.65);c+=e*(.022+.14*pow(1.-nv,4.))*(vr*.9+.1)*ao;}float bk=pow(sat(dot(-V,uSunDir)),4.);c+=al*uSunCol*bk*sh*.55*(1.-t.g*.4);gl_FragColor=vec4(fogged(c,vP),a);
#endif
}`;
const FS_LASH = FH + `uniform sampler2D uHT;void main(){CLIP
  float a=texture2D(uHT,vU).g;if(a<.30||vD>4.)discard;gl_FragColor=vec4(fogged(vec3(.006)+pr(1).rgb*.05,vP),1.);}`;
const reg = m => { MATS.push(m); if (m.userData.low) MATS.push(m.userData.low); return m; }, MK = (vs, fs, o = {}) => reg(pair(vs, fs, { ...o, uniforms: { ...UN, ...(o.uniforms || {}) } }));
const HSW = 'float sw=vU.y<.9?(1.-vU.y):0.;p.x+=sin(uTime*1.3+p.y*5.+float(r)*1.7)*.006*sw*(1.+pr(13,r).z*2.);p.z-=pr(13,r).z*.05*sw*sw;';
let clothMat, hairMat, hairFar, limbMat, depthM; const morphMats = {};
function makeMats(a2c) {
  clothMat = MK(VS(), FS_CLOTH, { side: THREE.DoubleSide, defines: { CLOTH: 1 } }); limbMat = MK(VS(), FS_SKIN); hairMat = MK('uniform float uTime;' + VS(HSW), FS_HAIR, { side: THREE.DoubleSide, defines: a2c ? { A2C: 1 } : {}, a2c }); hairFar = MK(VS(), FS_HAIR, { side: THREE.DoubleSide, defines: { FAR: 1 } });
  const dv = d => { const m = new THREE.ShaderMaterial({ uniforms: { ...UN, uTime: { value: 0 } }, vertexShader: VS(), fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', side: THREE.DoubleSide, colorWrite: false, defines: d }); MATS.push(m); return m; }; depthM = dv({});
}
function morphMat(key, kind, far) { // 顔・目・歯・まつげは、形ちがいのデータを自分のぶんだけ持つ
  const k = key + kind + (far ? 1 : 0); if (morphMats[k]) return morphMats[k]; let t = morphMats['t' + key]; if (!t) { const n = DB.info.parts[key].n, L = DB.info.parts[key].m, rows = Math.ceil(n / 1024), mkT = s => { const D = new Int8Array(1024 * rows * L * 4), A = DB.get(key + s); for (let l = 0; l < L; l++) for (let i = 0; i < n; i++) { const o = ((l * rows + (i >> 10)) * 1024 + (i & 1023)) * 4, q = (l * n + i) * 3; D[o] = A[q]; D[o + 1] = A[q + 1]; D[o + 2] = A[q + 2]; } const x = new THREE.DataTexture(D, 1024, rows * L, THREE.RGBAFormat, THREE.ByteType); x.internalFormat = 'RGBA8_SNORM'; x.minFilter = x.magFilter = THREE.NearestFilter; x.needsUpdate = true; return x; }; t = morphMats['t' + key] = { uMP: { value: mkT('.mp') }, uMN: { value: mkT('.mn') }, uMH: { value: rows } }; }
  return morphMats[k] = MK(VS(), { skin: FS_SKIN, eye: FS_EYE, lash: FS_LASH }[kind], { uniforms: t, defines: { MORPH: 1, ...(far ? { FAR: 1 } : {}) }, side: kind === 'lash' ? THREE.DoubleSide : THREE.FrontSide });
}

// ---------------------------------------------------------------- 動きの再生
const q0 = new F32(NB * 4), q1 = new F32(NB * 4), rt = [0, 0, 0];
function sample(name, t, out, root, loop = true) { // t: 秒。outに30本ぶんの回転、rootに腰の位置
  const c = DB.info.anim[name] || DB.info.anim.idle, n = c[1], dur = c[2]; let f = t / dur * n; if (loop) f = ((f % n) + n) % n; else f = clamp(f, 0, n - 1.001); const a = Math.floor(f), b = loop ? (a + 1) % n : Math.min(n - 1, a + 1), u = f - a, Q = DB.q, ia = (c[0] + a) * PB, ib = (c[0] + b) * PB, S = 1 / 32767;
  for (let i = 0; i < NB; i++) { const p = ia + i * 3, q = ib + i * 3, o = i * 4, ax = Q[p] * S, ay = Q[p + 1] * S, az = Q[p + 2] * S, aw = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az)); let bx = Q[q] * S, by = Q[q + 1] * S, bz = Q[q + 2] * S, bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz)); if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; } const x = ax + (bx - ax) * u, y = ay + (by - ay) * u, z = az + (bz - az) * u, w = aw + (bw - aw) * u, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l; }
  const R = DB.r, ra = (c[0] + a) * 3, rb = (c[0] + b) * 3; for (let k = 0; k < 3; k++) root[k] = (R[ra + k] + (R[rb + k] - R[ra + k]) * u) / 8000; return c;
}
const nl = (A, Bq, w) => { for (let i = 0; i < NB * 4; i += 4) { const s = A[i] * Bq[i] + A[i + 1] * Bq[i + 1] + A[i + 2] * Bq[i + 2] + A[i + 3] * Bq[i + 3] < 0 ? -1 : 1; let x = A[i] + (Bq[i] * s - A[i]) * w, y = A[i + 1] + (Bq[i + 1] * s - A[i + 1]) * w, z = A[i + 2] + (Bq[i + 2] * s - A[i + 2]) * w, u = A[i + 3] + (Bq[i + 3] * s - A[i + 3]) * w; const l = 1 / Math.sqrt(x * x + y * y + z * z + u * u); A[i] = x * l; A[i + 1] = y * l; A[i + 2] = z * l; A[i + 3] = u * l; } };
export const qm = (o, i, A, a, C, b) => { const ax = A[a], ay = A[a + 1], az = A[a + 2], aw = A[a + 3], bx = C[b], by = C[b + 1], bz = C[b + 2], bw = C[b + 3]; o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz; };
export const eu = (o, i, x, y, z) => { const c1 = Math.cos(x / 2), s1 = Math.sin(x / 2), c2 = Math.cos(y / 2), s2 = Math.sin(y / 2), c3 = Math.cos(z / 2), s3 = Math.sin(z / 2); o[i] = s1 * c2 * c3 + c1 * s2 * s3; o[i + 1] = c1 * s2 * c3 - s1 * c2 * s3; o[i + 2] = c1 * c2 * s3 - s1 * s2 * c3; o[i + 3] = c1 * c2 * c3 + s1 * s2 * s3; }; // YXZ
const tq = new F32(4), EUL = new F32(16 * 3 + 4), OLD = ['hips', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
// 記録のない姿勢（乗る・落ちる・ねらう など）は角度で決める
function proc(st, time, ph, o, out) {
  const t = EUL.fill(0), R = (b, x, y = 0, z = 0) => { t[b * 3] += x; t[b * 3 + 1] += y; t[b * 3 + 2] += z; }, s = Math.sin, c = Math.cos, br = s(time * 1.7 + ph) * .5 + .5; let hip = null;
  if (st === 'aim') { R(1, .02 + br * .02, -.10); R(9, 0, 0, .05); R(12, 0, 0, -.05); R(6, -1.42, -.12, .12); R(7, -.12); R(3, -1.18, .55, 0); R(4, -.55); }
  else if (st === 'air') { R(9, -.75); R(10, 1.0); R(12, .15); R(13, .65); R(3, -.4, 0, .75); R(6, -.4, 0, -.75); R(4, -.5); R(7, -.5); R(1, .12); }
  else if (st === 'fall') { R(9, -.35, 0, .2); R(10, .6); R(12, -.2, 0, -.2); R(13, .5); R(3, -.2 + s(time * 11) * .3, 0, 2.0); R(6, -.2 + c(time * 11) * .3, 0, -2.0); }
  else if (st === 'swim') { const f = time * 3.1; R(0, 1.25); R(2, -.9); R(3, -1.6 + s(f) * 1.2, 0, .3); R(6, -1.6 - s(f) * 1.2, 0, -.3); R(9, s(f * 2) * .35); R(12, -s(f * 2) * .35); R(10, .25); R(13, .25); }
  else if (st === 'ride') { hip = -.13; for (const [q, h, sh, f] of [[1, 9, 10, 11], [-1, 12, 13, 14]]) { R(h, -1.36, q * .10, q * .10); R(sh, 1.28); R(f, .05); } R(1, .16); R(2, -.12); for (const [q, a, b] of [[1, 3, 4], [-1, 6, 7]]) { R(a, -.98 + q * (o.st || 0) * .4, 0, q * .22); R(b, -.42); } }
  else if (st === 'drive') { hip = -.44; for (const [q, h, sh] of [[1, 9, 10], [-1, 12, 13]]) { R(h, -1.35, 0, q * .08); R(sh, .95); } R(1, -.18); R(2, .1); for (const [q, a, b] of [[1, 3, 4], [-1, 6, 7]]) { R(a, -.85 + q * (o.st || 0) * .5, 0, q * .10); R(b, -.75 - q * (o.st || 0) * .3); } }
  else if (st === 'sit') { hip = -.44; const v = Math.floor(ph * 10) % 3; for (const [q, h, sh] of [[1, 9, 10], [-1, 12, 13]]) { R(h, -1.52, 0, q * (v === 1 ? .16 : .07)); R(sh, 1.48 + (v === 2 && q > 0 ? .25 : 0)); } R(0, -.06); R(1, .10 + br * .02); if (v === 0) { R(3, -.62, 0, .04); R(6, -.62, 0, -.04); R(4, -.62); R(7, -.62); } else if (v === 1) { R(1, .28); R(3, -.75, 0, .14); R(6, -.75, 0, -.14); R(4, -.9, .4); R(7, -.9, -.4); } else { R(3, -.35, 0, .55); R(4, -.3); R(6, -.7, 0, -.05); R(7, -1.1); } R(2, v === 1 ? -.2 : 0, s(time * .4 + ph) * .3); }
  else if (st === 'bon') { const f = time * 2.2, q = Math.floor(f / Math.PI) % 2 ? 1 : -1, w = Math.pow(Math.abs(s(f)), .5); R(0, 0, q * .35 * w); R(3, -2.2 * w * (q > 0 ? 1 : .55), 0, .3); R(6, -2.2 * w * (q < 0 ? 1 : .55), 0, -.3); R(4, -.5); R(7, -.5); R(2, -.1 * w, q * .25 * w); R(q > 0 ? 9 : 12, -.4 * w); R(q > 0 ? 10 : 13, .6 * w); hip = -.02; }
  else if (st === 'cheer') { const b = Math.abs(s(time * 7)); hip = b * .12; R(3, -.1, 0, 2.7 - b * .2); R(6, -.1, 0, -2.7 + b * .2); R(4, 0, 0, .2); R(7, 0, 0, -.2); R(10, .4 * (1 - b)); R(13, .4 * (1 - b)); R(9, -.2 * (1 - b)); R(12, -.2 * (1 - b)); R(2, -.2); }
  else if (st === 'glide') { R(3, -.25, 0, 2.62); R(6, -.25, 0, -2.62); R(4, -.25); R(7, -.25); R(9, .10 + s(time * 1.3) * .08); R(12, .22 - s(time * 1.3) * .08); R(10, .18); R(13, .10); R(2, -.15); R(1, .06); }
  else if (st === 'down') { hip = -.80; R(0, -1.45); R(3, -.3, 0, 1.2); R(6, -.4, 0, -1.4); R(9, -.42, 0, .2); R(10, .72); R(12, -.13, 0, -.2); R(13, .10); R(2, .2, .3); }
  else if (st === 'dodge') { R(0, .5); R(9, -1.1); R(10, .5); R(12, .5); R(13, .6); R(3, -2.4, 0, .4); R(6, -2.4, 0, -.4); R(2, -.4); hip = -.25; }
  else if (st === 'crouch') { hip = -.42; R(9, -1.55, 0, .12); R(12, -1.05, 0, -.12); R(10, 2.05); R(13, 2.0); R(11, -.5); R(14, -.35); R(1, .45); R(2, -.35); R(3, -.55, 0, .1); R(4, -.5); R(6, -1.15, 0, -.05); R(7, -.35); }
  else if (st === 'floor') { hip = -.80; R(0, -.12); R(1, .22 + br * .02); R(2, -.05, s(time * .4 + ph) * .25); for (const [q, h, sh, f] of [[1, 9, 10, 11], [-1, 12, 13, 14]]) { R(h, -2.02, 0, q * .10); R(sh, 1.46); R(f, .12); } for (const [q, a, b] of [[1, 3, 4], [-1, 6, 7]]) { R(a, -.92, 0, q * .12); R(b, -.62, q * .5); } }
  else if (st === 'aimP' || st === 'aimR' || st === 'reload') { // 両手で構える。o.pit=上下の向き
    const pit = o.pit || 0, rl = st === 'reload' ? sstep(0, .2, o.t) * sstep(1.3, 1.05, o.t) : 0, k = (o.kick || 0), rf = st === 'aimR'; R(0, .02, rf ? -.35 : -.12); R(1, .06 + pit * .45 - k * .05, rf ? .10 : 0); R(2, pit * .3 - (rf ? .05 : 0), rf ? .26 : .12); R(9, -.20, 0, .13); R(10, .26); R(12, .16, 0, -.13); R(13, .16); hip = -.03;
    R(6, -1.46 + pit * .5 - k * .30 + rl * .5, rf ? .02 : .16, rf ? .10 : .06); R(7, rf ? -.62 : -.10); R(8, 0, 0, 0); R(3, -1.40 + pit * .5 - k * .22 + rl * .55, rf ? .42 : .46, rf ? -.06 : -.02); R(4, (rf ? -.36 : -.24) - rl * (1.1 + .3 * s(o.t * 14))); }
  else if (st === 'hands') { R(3, -.25, 0, 2.35 + s(time * 9 + ph) * .03); R(6, -.25, 0, -2.35 + s(time * 8 + ph) * .03); R(4, -.30, 0, .55); R(7, -.30, 0, -.55); R(1, -.04); R(2, .10 + s(time * 11 + ph) * .02); R(9, 0, 0, .06); R(12, 0, 0, -.06); }
  else if (st === 'cower') { hip = -.52; const q = s(time * 13 + ph) * .025; R(9, -1.9, 0, .16); R(10, 2.35); R(12, -1.7, 0, -.16); R(13, 2.35); R(11, -.35); R(14, -.45); R(0, .12); R(1, .62 + q); R(2, .55 + q); R(3, -2.05, 0, .35); R(6, -2.05, 0, -.35); R(4, -1.75, .3); R(7, -1.75, -.3); }
  else if (st === 'stand' || st === 'stance' || st === 'stanceR' || st === 'carry') { const rf = st === 'stanceR'; if (st === 'stance' || rf) { R(0, .03, rf ? -.38 : -.10); R(1, .07, rf ? .12 : .04); R(2, 0, rf ? .16 : .06); R(9, -.20, 0, .13); R(10, .26); R(12, .16, 0, -.13); R(13, .16); hip = -.03; } else { R(9, 0, 0, .05); R(12, 0, 0, -.05); if (st === 'carry') { R(1, -.08); } } R(1, br * .02); }
  else if (st === 'guard' || st === 'block' || st === 'upper' || st === 'swing') { const q = s(time * 5.2 + ph); hip = -.05 + q * .008; R(0, .05, .42); R(1, .12, -.12 + q * .05); R(2, .02, -.28); R(9, -.34, 0, .16); R(10, .42); R(12, .28, 0, -.14); R(13, .30); R(3, -1.05 + q * .05, 0, .18); R(4, -1.55, .25); R(6, -.85 - q * .05, 0, -.22); R(7, -1.75, -.2); }
  else if (st === 'punch' || st === 'punch2' || st === 'hook') { const L_ = st === 'punch', u = o.t / (st === 'hook' ? .42 : .30), k = sstep(.0, .38, u) * sstep(1.25, .55, u), w = st === 'hook'; hip = -.05; R(0, .10 * k, (L_ ? -.05 : .55) + (L_ ? .1 : -.95) * k); R(1, .14, (L_ ? .10 : -.35) * k); R(2, .02, L_ ? -.2 : .1); R(9, -.42 - .1 * k, 0, .14); R(10, .46); R(12, .34 + .1 * k, 0, -.14); R(13, .24); const A = [3, 4, 1], Bb = [6, 7, -1], [f, g] = L_ ? [A, Bb] : [Bb, A]; R(f[0], lerp(-1.0, -1.58, k), (w ? .75 : .12) * f[2] * k * -1, f[2] * lerp(.2, w ? .9 : .02, k)); R(f[1], lerp(-1.7, w ? -1.25 : -.06, k)); R(g[0], -.95, 0, g[2] * .2); R(g[1], -1.72); }
  else if (st === 'kickf') { const u = o.t / .55, k = sstep(.1, .42, u) * sstep(1.1, .6, u); hip = -.03; R(0, -.22 * k, .15); R(1, -.05); R(12, lerp(.1, -1.5, k)); R(13, lerp(.3, .10 + 1.2 * (1 - sstep(.25, .45, u)), k)); R(9, .05); R(10, .18); R(3, -.7, 0, .5); R(4, -1.2); R(6, .3 * k - .3, 0, -.5); R(7, -.9); }
  else if (st === 'hit') { const u = o.t / .45, k = sstep(0, .2, u) * sstep(1.2, .3, u), d = o.dir || 1; R(0, -.22 * k, .4 * k * d); R(1, -.28 * k, .3 * k * d); R(2, -.35 * k, -.4 * k * d); R(9, -.25 * k); R(10, .4 * k); R(12, .3 * k); R(13, .35 * k); R(3, -.5 * k, 0, .7 * k); R(6, -.3 * k, 0, -.8 * k); R(4, -.8 * k); R(7, -.6 * k); hip = -.05 * k; }
  else if (st === 'ko' || st === 'koF') { // 倒れる: あおむけ / うつぶせ
    const F_ = st === 'koF', u = clamp((o.t || 9) / .75), k = u * u * (3 - 2 * u), v = Math.floor(ph * 7) % 3, sg = F_ ? 1 : -1; hip = -.82 * k * k; R(0, sg * 1.50 * k, 0, 0); R(1, -sg * .06 * k); R(2, -sg * .15 * k, (v - 1) * .55 * k); R(9, (F_ ? .02 : -.35 * (v === 1)) * k - .5 * k * (1 - k) * 2, 0, (.12 + v * .10) * k); R(10, ((v === 1 ? .7 : .12)) * k + .8 * k * (1 - k) * 2); R(12, (v === 2 ? -.4 : .02) * k, 0, -(.18 + .06 * v) * k); R(13, (v === 2 ? .9 : .10) * k + .6 * k * (1 - k) * 2); R(3, (F_ ? -2.2 : -.15) * k, 0, (.7 + v * .4) * k); R(6, (F_ ? -.4 : -.35) * k, 0, -(1.3 - v * .35) * k); R(4, -.55 * k); R(7, -(.35 + v * .3) * k); }
  else if (st === 'kneel') { hip = -.44; R(0, .02); R(1, .14); R(2, .30); R(9, .06, 0, .10); R(10, 1.62); R(12, .06, 0, -.10); R(13, 1.62); R(11, .5); R(14, .5); if (o.cuff) { R(3, .62, 0, -.12); R(6, .62, 0, .12); R(4, -.55, .5); R(7, -.55, -.5); } else { R(3, -.25, 0, 2.3); R(6, -.25, 0, -2.3); R(4, -1.25, 0, .4); R(7, -1.25, 0, -.4); } }
  else if (st === 'limp') { const f = time * 5 + ph, q = s(f); R(1, .42); R(0, .1); R(2, .1); R(9, q * .35); R(10, .35 + Math.max(0, -q) * .4); R(12, -q * .2); R(13, .7); R(3, -.55, 0, .1); R(4, -1.55, .9); R(6, .1, 0, -.3); hip = -.09 + Math.abs(q) * .02; }
  else if (st === 'pull') { // 車から引きずり降ろす: ドアを開ける→つかむ→引く
    const t = o.t || 0, a = sstep(0, .25, t) * sstep(.75, .55, t), b = sstep(.55, .85, t), c2 = sstep(.95, 1.4, t); hip = -.06 - .10 * b + .06 * c2; R(0, .18 * b - .34 * c2, -.25 * a + .5 * c2); R(1, .30 * b - .35 * c2, .4 * c2); R(2, .1); R(9, -.55 * b + .1 * c2, 0, .12); R(10, .6 * b + .1); R(12, .35 * b + .35 * c2, 0, -.12); R(13, .3 + .2 * c2); R(3, -1.15 * a - 1.35 * b + .55 * c2, -.2, .2 - .1 * b); R(4, -.5 * a - .25 * b - .9 * c2); R(6, -.4 * a - 1.4 * b + .6 * c2, .2, -.25 + .1 * b); R(7, -.9 * a - .25 * b - .9 * c2); }
  else if (st === 'pulled') { const u = clamp((o.t || 0) / .7), k = u * u * (3 - 2 * u); hip = lerp(-.42, -.30, k); R(0, .25 + .55 * k, .3 * k); R(1, .35 * k); R(9, lerp(-1.4, -.9, k), 0, .1); R(10, lerp(1.2, 1.3, k)); R(12, lerp(-1.4, -.2, k), 0, -.1); R(13, lerp(1.2, .9, k)); R(3, -.9, 0, .8 + .5 * s(time * 17)); R(6, -.9, 0, -.8 - .5 * s(time * 15)); R(4, -.5); R(7, -.5); R(2, -.3); }
  else if (st === 'getin') { const u = clamp((o.t || 0) / .7), k = u * u * (3 - 2 * u); hip = lerp(-.02, -.44, k); R(0, .25 * s(u * 3.14), .5 * k); R(1, .3 * s(u * 3.14)); R(9, -1.4 * k, 0, .1); R(10, 1.1 * k); R(12, -1.4 * sstep(.2, 1, u), 0, -.05); R(13, 1.3 * sstep(.2, 1, u)); R(3, -.9 * k, 0, .2); R(6, -1.1 * k, 0, -.2); R(4, -.6 * k); R(7, -.6 * k); }
  else if (st === 'rage') { const q = s(time * 8 + ph), w = Math.floor(time * .8 + ph) % 3; R(0, .10, 0); R(1, .10 + q * .04); R(2, -.12 + q * .05, q * .10); R(9, -.12, 0, .12); R(10, .12); R(12, .14, 0, -.12); R(13, .10); if (w === 0) { R(6, -1.55 + q * .18, 0, -.10); R(7, -.35 - q * .25); R(3, -.2, 0, .45); R(4, -1.1); } else if (w === 1) { R(3, -.9 - q * .3, 0, .75); R(6, -.9 - q * .3, 0, -.75); R(4, -1.1, .4); R(7, -1.1, -.4); } else { R(6, -2.4 + q * .35, 0, -.35); R(7, -1.2 - q * .4); R(3, .1, 0, .35); R(4, -.9); } }
  else if (st === 'beckon') { const q = s(time * 7) * .5 + .5; R(6, -1.25, .15, -.05); R(7, -.35 - q * 1.05); R(3, .1, 0, .28); R(4, -1.0); R(0, 0, -.2); R(2, -.12, .15, .08); R(9, -.05, 0, .10); R(12, .1, 0, -.10); }
  else if (st === 'mock') { const q = s(time * 9); R(3, -1.5, -.3, .25); R(4, -2.25, .3); R(6, -1.5, .3, -.25); R(7, -2.25, -.3); R(2, .05, q * .22, q * .10); R(1, .12, q * .10); R(9, -.1 + q * .06, 0, .14); R(10, .24); R(12, -.1 - q * .06, 0, -.14); R(13, .24); hip = -.05 + Math.abs(q) * .03; }
  else if (st === 'thumb') { const q = sstep(.15, .55, o.t || 1); R(6, -1.35, .05, -.12); R(7, -.35); R(8, 0, 0, 2.6 * q); R(3, .1, 0, .22); R(4, -.5); R(2, .10, 0, -.10 * q); R(0, 0, -.12); }
  else if (st === 'clap') { const q = Math.pow(Math.abs(s(time * 8 + ph)), .6); R(3, -1.05, .30 + .10 * q, -.02); R(6, -1.05, -.30 - .10 * q, .02); R(4, -.95, .25 + q * .18); R(7, -.95, -.25 - q * .18); R(2, -.05); }
  else if (st === 'call') { R(9, 0, 0, .06); R(12, 0, 0, -.06); R(2, .06, -.06, -.10); R(1, .06 + s(time * 1.3 + ph) * .03); R(0, 0, s(time * .5 + ph) * .25); R(3, .04, 0, .10); R(4, -.25); }
  else if (st === 'film') { R(6, -1.35, .12, -.10); R(7, -.75); R(2, .05); R(1, -.03); R(9, 0, 0, .06); R(12, 0, 0, -.06); }
  else if (st === 'shove') { const u = (o.t || 0) / .6, k = sstep(.1, .4, u) * sstep(1.15, .6, u); R(0, .16 * k); R(1, .18 * k); R(3, lerp(-.8, -1.5, k), .08, .06); R(4, lerp(-1.7, -.12, k)); R(6, lerp(-.8, -1.5, k), -.08, -.06); R(7, lerp(-1.7, -.12, k)); R(9, -.4 * k); R(10, .4 * k); R(12, .35 * k); hip = -.04 * k; }
  else if (st === 'drinkP' || st === 'eatP') { const q = st === 'eatP' ? s(time * 6) * .5 + .5 : sstep(.1, .5, o.t || 0) * sstep(2.2, 1.8, o.t || 0); R(6, -.75 - .35 * q, .30, -.10); R(7, -1.75 - .35 * q, -.10); R(2, st === 'eatP' ? .12 : -.30 * q); R(3, .05, 0, .12); R(4, -.25); }
  else if (st === 'bow') { const w = sstep(0, .5, o.t || 0) * sstep(1.7, 1.2, o.t || 0); R(0, .55 * w); R(1, .35 * w); R(2, .2 * w); R(9, -.5 * w); R(12, -.5 * w); R(3, -.25 * w, 0, .04); R(6, -.25 * w, 0, -.04); }
  else if (st === 'bedP') { // ベッドにあおむけ。o.bed = { L:[x,y,z,ひじ], R:[...], hd, hy, hip }
    const A = o.bed || {}, aL = A.L || [.05, 0, .12, -.12], aR = A.R || [.05, 0, -.12, -.12]; hip = -.86 + (A.hip || 0); R(0, -1.53); R(1, .03); R(2, A.hd ?? -.10, A.hy || 0); R(9, -.02, 0, .03); R(12, -.02, 0, -.03); R(10, .04); R(13, .04); R(11, .55); R(14, .55);
    R(3, aL[0], aL[1], aL[2]); R(4, aL[3]); R(6, aR[0], aR[1], aR[2]); R(7, aR[3]); }
  else if (st === 'nurse') { // 立って手を使う構え。o.nu = { lean(前かがみ), knee(ひざを曲げる), hd, hy, wide(足を開く) }
    const A = o.nu || {}, ln = A.lean || 0, kn = A.knee || 0, wd = A.wide ?? .07; R(0, ln * .55 + kn * .25); R(1, ln * .45); R(2, (A.hd || 0) - ln * .35, A.hy || 0); R(9, -kn * .9 - ln * .55, 0, wd); R(12, -kn * .9 - ln * .55, 0, -wd); R(10, kn * 1.6); R(13, kn * 1.6); R(11, -kn * .7); R(14, -kn * .7); R(3, .04, 0, .10); R(6, .04, 0, -.10); R(4, -.25); R(7, -.25); hip = -kn * .16 - ln * .03; }
  else { R(3, .04, 0, .10); R(6, .04, 0, -.10); R(4, -.2); R(7, -.2); }
  for (let i = 0; i < NB; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 0; out[i * 4 + 3] = 1; } for (let b = 0; b < 15; b++) eu(out, B[OLD[b]] * 4, t[b * 3], t[b * 3 + 1], t[b * 3 + 2]); return hip;
}
export const PROC = { bedP: 1, nurse: 1, plain: 1, aim: 1, air: 1, fall: 1, swim: 1, ride: 1, drive: 1, sit: 1, bon: 1, cheer: 1, glide: 1, down: 1, dodge: 1, crouch: 1, bow: 1, floor: 1, ...Object.fromEntries('stand stance stanceR carry block upper swing call aimP aimR reload hands cower guard punch punch2 hook kickf hit ko koF kneel limp pull pulled getin rage beckon mock thumb clap film shove drinkP eatP'.split(' ').map(k => [k, 1])) };
// 名前 → 記録。[記録名, くりかえすか]
export const MOVES = { wave: ['wave2', 1], dance: ['dance1', 1], dance2: ['dance2', 1], dance3: ['dance3', 1], dance4: ['dance4', 1], dance5: ['dance5', 1], charle: ['charle', 1], shrug: ['shrug', 0], yawn: ['yawn', 0], curtsey: ['curtsey', 0], mope: ['mope', 0], peek: ['peek', 0], hop: ['hop', 0], plane: ['plane', 0], kick: ['kick', 0], drink: ['drink', 0], callout: ['callout', 0], pick: ['pick_old', 0], cart: ['cart', 0], pitch: ['pitch', 0], bat: ['bat', 0], sun: ['sun', 0], kata: ['kata', 0], spin: ['spin', 0], balance: ['balance', 0], signal: ['signal', 0], traffic: ['traffic', 1], getup: ['getup', 0], ball: ['ball', 0], laugh: ['laugh', 1], laugh2: ['laugh2', 1], stretch: ['stretch', 1], taichi: ['taichi', 1], jj: ['jj', 1], box: ['box', 1], sweep: ['sweep', 1], wipe: ['wipe', 1], phone: ['phone', 1], search: ['search', 1], talk1: ['talk1', 1], talk2: ['talk2', 1], talk3: ['talk3', 1], talk4: ['talk4', 1], bus1: ['bus1', 1], bus2: ['bus2', 1], wait: ['wait', 1], look: ['idle_shift', 1], teen: ['idle_teen', 1], proud: ['idle_big', 1], elder: ['idle_old', 1], lady: ['idle_f', 1], hip: ['idle', 1] };

// 動きのレシピ: 上半身の動き × 下半身の構え × 左右反転 × 速さ × 大きさ × 頭のくせ。番号1つから決まる
const UPP = Object.keys(MOVES).filter(k => MOVES[k][1] && !/^dance|charle|jj|taichi|box/.test(k)), LOW = ['idle_shift', 'idle', 'idle_f', 'idle_old', 'idle_big', 'idle_teen', 'wait', 'bus1', 'bus2', 'talk1', 'talk3', 'phone'], WLK = ['walk', 'walk_m', 'walk_cool', 'walk_f', 'walk_old', 'walk_big', 'walk_teen', 'walk_happy', 'walk_brisk', 'walk_model'], SPD = [.80, .88, .95, 1, 1.07, 1.15, 1.24], AMP = [.62, .76, .9, 1, 1.12, 1.24], HDP = [-.12, -.05, 0, .06, .13], HDY = [-.16, -.07, 0, .07, .16], LEAN = [-.06, -.025, 0, .035, .075];
export const MOTIONS = { stand: UPP.length * LOW.length * 2 * SPD.length * AMP.length * HDP.length * HDY.length, walk: WLK.length * 2 * AMP.length * HDP.length * HDY.length * LEAN.length * 7 }; // 組み合わせの数
export function recipe(id) { const r = RNG((id * 2654435761) >>> 0), k = a => a[Math.floor(r() * a.length)]; return { low: k(LOW), up: k(UPP), mir: r() < .5, spd: k(SPD), amp: k(AMP), hp: k(HDP), hy: k(HDY), walk: k(WLK), lean: k(LEAN), arm: k(AMP) }; }
let LB = null, SW = null; const q2 = new F32(NB * 4), r2 = [0, 0, 0];
function mirror(q, r) { if (!SW) { SW = []; for (const n in B) if (n.endsWith('L') && B[n.slice(0, -1) + 'R'] !== undefined) SW.push([B[n], B[n.slice(0, -1) + 'R']]); } for (let i = 0; i < NB; i++) { q[i * 4 + 1] = -q[i * 4 + 1]; q[i * 4 + 2] = -q[i * 4 + 2]; } for (const [a, b] of SW) for (let k = 0; k < 4; k++) { const t = q[a * 4 + k]; q[a * 4 + k] = q[b * 4 + k]; q[b * 4 + k] = t; } r[0] = -r[0]; }
function scaleArm(q, base, k) { for (const n of ARMS) { const i = B[n] * 4, s = q[i] * base[i] + q[i + 1] * base[i + 1] + q[i + 2] * base[i + 2] + q[i + 3] * base[i + 3] < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { q[i + c] = base[i + c] * s + (q[i + c] - base[i + c] * s) * k; l += q[i + c] ** 2; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) q[i + c] *= l; } }
const ARMS = ['spine', 'chest', 'clavL', 'armL', 'foreL', 'clavR', 'armR', 'foreR'];
const FIXP = Object.fromEntries('nurse stand stance stanceR carry guard block upper swing punch punch2 hook shove hit pull pulled getin limp rage cower call film beckon mock thumb clap crouch drinkP eatP'.split(' ').map(k => [k, 1])); // 足の裏を地面に合わせる姿勢
const pw = (u, a, b, c) => sstep(0, a, u) * sstep(c, b, u); // 立ち上がりa、保持b、戻りc
const GR = [-.10, -.07, .27], GL = [.09, -.03, .35], mv = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], FP = [.55, -.8, -.1];
const FIST = {
  guard: (t, T) => ({ k: 'hand', R: [GR[0], GR[1] + Math.sin(T * 5.2) * .012, GR[2]], L: [GL[0], GL[1] - Math.sin(T * 5.2) * .012, GL[2]], pole: FP }),
  punch: (t) => { const k = pw(t, .10, .14, .30); return { k: 'hand', R: GR, L: mv(GL, [.00, .06, .66], k), pole: FP }; },
  punch2: (t) => { const k = pw(t, .12, .16, .36); return { k: 'hand', R: mv(GR, [.03, .06, .68], k), L: GL, pole: FP }; },
  hook: (t) => { const u = clamp(t / .20), k = pw(t, .18, .20, .44), a = -1.5 + 1.9 * u; return { k: 'hand', R: k > 0 && t < .22 ? [Math.sin(a) * .48, .06, Math.cos(a) * .48 + .10] : mv(GR, [.17, .06, .55], pw(t, .01, .2, .44)), L: GL, pole: [.9, -.1, -.2] }; },
  upper: (t) => { const u = clamp(t / .24); return { k: 'hand', R: t < .26 ? [-.10 + .08 * u, -.42 + .56 * u, .30 + .22 * Math.sin(u * 2.4)] : mv(GR, [-.02, .14, .47], pw(t, .01, .26, .5)), L: GL, pole: FP }; },
  kickf: () => ({ k: 'hand', R: [-.20, -.10, .24], L: [.18, -.05, .28], pole: FP }),
  shove: (t) => { const k = pw(t, .16, .30, .55); return { k: 'hand', R: mv([-.13, -.06, .26], [-.12, .0, .62], k), L: mv([.13, -.06, .26], [.12, .0, .62], k), pole: FP, grip: .05 }; },
  block: () => ({ k: 'hand', R: [-.09, .10, .24], L: [.09, .12, .26], pole: [.7, -.7, .1] }),
  swing: (t) => { const u = clamp((t - .12) / .20), a = -2.1 + 3.0 * u * u * (3 - 2 * u), b = sstep(.62, .42, t); return { k: 'hand', R: [Math.sin(a) * .42 * b + GR[0] * (1 - b), .02 + .10 * (1 - u), Math.cos(a) * .40 * b + .12 + .10 * (1 - b)], L: [Math.sin(a) * .36 * b + GL[0] * (1 - b), -.02 + .10 * (1 - u), Math.cos(a) * .36 * b + .14 + .12 * (1 - b)], pole: [.6, -.6, -.1] }; },
  cower: () => ({ k: 'head' }), film: () => ({ k: 'hand', R: [-.05, .08, .40], L: [.05, .07, .39], pole: FP, grip: .7 }), call: () => ({ k: 'hand', R: [-.105, .245, .075], pole: [.9, -.6, .3], grip: .7 }),
  hands: (t, T) => ({ k: 'hand', R: [-.36, .33 + Math.sin(T * 8) * .006, .10], L: [.36, .33 + Math.sin(T * 9) * .006, .10], pole: [1, -.4, -.3], grip: 0 }), kneel: (t, T, o) => o.cuff ? { k: 'hand', R: [-.03, -.52, -.17], L: [.05, -.50, -.17], pole: [.8, -.2, -.7], grip: .5 } : { k: 'hand', R: [-.13, .22, -.10], L: [.13, .22, -.10], pole: [1, .1, .1], grip: .2 },
  drive: (t, T, o) => ({ k: 'wheel', st: o.st || 0 }), mock: (t, T) => ({ k: 'hand', R: [-.13, .20, .06], L: [.13, .20, .06], pole: [1, -.2, .1], grip: 0 }),
  pull: (t) => { const a = sstep(0, .22, t) * sstep(.62, .5, t), b = sstep(.5, .75, t), c = sstep(.9, 1.35, t); return { k: 'hand', R: a > .02 ? mv([-.22, -.30, .22], [-.02, -.16, .56], a) : mv([-.10, -.22, .40], [-.10, -.18, .26], c), L: mv([.24, -.45, .10], mv([.10, -.20, .58], [.13, -.16, .28], c), b), pole: FP, grip: .9 }; },
  carry: () => ({ k: 'hand', R: [-.16, -.34, .30], L: [.16, -.34, .30], pole: [.7, -.7, -.3], grip: .6 }), drinkP: (t) => { const k = pw(t, .35, 1.5, 2.0); return { k: 'hand', R: mv([-.14, -.28, .26], [-.03, .10, .17], k), pole: [.8, -.6, 0], grip: .8 }; }, eatP: (t, T) => { const k = .5 + .5 * Math.sin(T * 5.5); return { k: 'hand', R: mv([-.09, -.16, .26], [-.02, .09, .17], k), L: mv([.09, -.18, .24], [.03, .06, .18], k), pole: [.8, -.6, 0], grip: .7 }; },
};
const G4 = new F32(NB * 4), PP = new F32(NB * 3), TG = new F32(NB * 4), M9 = new F32(9), MB = Array.from({ length: NB }, () => new F32(12)), J = new F32(NB * 3), Cq = new F32(NB * 4);
export class Person {
  constructor(look) { this.cur = new F32(NB * 4); for (let i = 0; i < NB; i++) this.cur[i * 4 + 3] = 1; this.root = [0, .93, 0]; this.ph = Math.random() * 6; this.gait = Math.random(); this.look = look; this.m = new THREE.Matrix4(); this.hand = new THREE.Matrix4(); this.head = new THREE.Vector3(); this.snap = true; this.tr = 1; this.st = ''; this.t0 = 0; this.lk = [0, 0]; this.ex = new F32(6); this.gz = [0, 0]; this.bl = 1 + Math.random() * 4; this.talk = 0; this.mood = 0; this.sw = 0; this.grip = 0; }
  // st: idle walk run と、PROC・MOVES の名前
  pose(st, dt, v = 0, time = 0, o = {}) {
    if (!DB.ok) return; const L = this.look, r = this.tgt || (this.tgt = [0, 0, 0]); if (st !== this.st) { this.st = st; this.tr = 0; this.t0 = time; } const el = time - this.t0; let fixed = false, k = 30; const rs = L.leg / DB.info.leg;
    if (st === 'walk' || st === 'run') {
      const rc = this.rc, vn = v / L.h, w1 = rc && L.age < .5 && !o.plain ? rc.walk : L.walk || 'walk', wr = sstep(1.9, 3.0, vn), w2 = sstep(3.6, 5.2, vn), A = DB.info.anim, s1 = A[w1][3], s2 = A.jog[3], s3 = A.run[3], sw = Math.max(s1, Math.min(s1 * 1.5, vn * .95)), stride = lerp(lerp(sw, s2, wr), s3 * Math.max(1, vn / 6), w2) * rs * L.h; this.gait = (this.gait + dt * v / Math.max(.3, stride)) % 1; const am = wr < 1 ? clamp(sstep(0, s1 / A[w1][2] * .85, vn), .25, 1) : 1;
      sample(w1, this.gait * A[w1][2], TG, r); if (wr > 0) { const a = [0, 0, 0]; sample('jog', this.gait * A.jog[2], q1, a); nl(TG, q1, wr); for (let i = 0; i < 3; i++) r[i] = lerp(r[i], a[i], wr); if (w2 > 0) { sample('run', this.gait * A.run[2], q1, a); nl(TG, q1, w2); for (let i = 0; i < 3; i++) r[i] = lerp(r[i], a[i], w2); } } if (am < 1) { const a = [0, 0, 0]; sample('idle_shift', time, q1, a); nl(q1, TG, am); TG.set(q1); for (let i = 0; i < 3; i++) r[i] = lerp(a[i], r[i], am); } if (rc) { if (wr < .5) { sample('idle_shift', 0, q2, r2); scaleArm(TG, q2, rc.arm); } const i = B.spine * 4; eu(tq, 0, rc.lean, 0, 0); qm(q2, 0, tq, 0, TG, i); for (let c = 0; c < 4; c++) TG[i + c] = q2[c]; } for (let i = 0; i < 3; i++) r[i] *= rs; k = 40;
    } else if (PROC[st]) { o.t = el; const h = proc(st, time, this.ph, o, TG), H = L.J[1]; r[0] = 0; r[1] = H + (h ?? 0) * (H / .94); r[2] = 0; k = st === 'down' ? 11 : /^(punch|hook|upper|kickf|shove|hit|swing|block)/.test(st) ? 34 : 16; fixed = !!FIXP[st]; }
    else { const m = MOVES[st], rc = this.rc && (!m || m[1]) && !/^dance|charle|jj|taichi|box/.test(st) ? this.rc : null, n = m ? m[0] : rc ? rc.low : L.idle || 'idle_shift', tt = (m && !m[1] ? el : (m ? el : time + this.ph * 7)) * (rc ? rc.spd : 1), c = sample(n, tt, TG, r, !(m && !m[1])); if (rc) { if (rc.mir) mirror(TG, r); sample(m ? rc.low : 'idle_shift', time * .9 + this.ph * 5, q2, r2); if (m) { if (rc.mir) mirror(q2, r2); if (!LB) LB = ['hips', 'legL', 'shinL', 'footL', 'toeL', 'legR', 'shinR', 'footR', 'toeR'].map(b => B[b] * 4); for (const i of LB) for (let c2 = 0; c2 < 4; c2++) TG[i + c2] = q2[i + c2]; r[0] = r2[0]; r[1] = r2[1]; r[2] = r2[2]; } scaleArm(TG, q2, rc.amp); this.rx = rc; } else this.rx = null; for (let i = 0; i < 3; i++) r[i] *= rs; fixed = c[4] === 1; if (m && !m[1] && el > c[2] - .05) this.done = st; }
    if (st !== 'walk' && st !== 'run' && !PROC[st]) { const d = (n, k) => { const i = B[n] * 4, w = TG[i + 3] < 0 ? -1 : 1; TG[i] *= k; TG[i + 1] *= k; TG[i + 2] *= k; TG[i + 3] = TG[i + 3] * k + (1 - k) * w; const l = 1 / Math.hypot(TG[i], TG[i + 1], TG[i + 2], TG[i + 3]); for (let c = 0; c < 4; c++) TG[i + c] *= l; }; const m = MOVES[st] ? .8 : .5; d('neck', m); d('head', m); d('handL', .55); d('handR', .55); if (this.rx) { const i = B.head * 4; eu(tq, 0, this.rx.hp, this.rx.hy, 0); qm(q2, 0, tq, 0, TG, i); for (let c = 0; c < 4; c++) TG[i + c] = q2[c]; } }
    // 腕の構え（銃・こぶし・ハンドルなど）
    { let ar = o.arm || null; const f = FIST[o.fist || st]; if (!ar && f) ar = f(el, time + this.ph, o); this.arms(ar, dt); if (ar && ar.pit) { const q = ar.pit * .32; for (const n of ['spine', 'chest']) { const i = B[n] * 4; eu(tq, 0, -q * .5, 0, 0); qm(q2, 0, tq, 0, TG, i); for (let c = 0; c < 4; c++) TG[i + c] = q2[c]; } } if (ar && (ar.k === 'pistol' || ar.k === 'long')) { const i = B.head * 4; eu(tq, 0, -(ar.pit || 0) * .45 + (ar.k === 'long' ? .07 : 0), ar.k === 'long' ? .10 : 0, ar.k === 'long' ? .13 : 0); qm(q2, 0, tq, 0, TG, i); for (let c = 0; c < 4; c++) TG[i + c] = q2[c]; } if (ar) o = { ...o, grip: ar.grip ?? (ar.k === 'pistol' || ar.k === 'long' || ar.k === 'low' ? .85 : ar.k === 'wheel' ? .8 : ar.k === 'head' ? .25 : f ? 1.05 : .4) }; }
    // ほどよく丸めた指
    const g = o.grip ?? this.grip, F = (n, x) => { const i = B[n] * 4; TG[i] = 0; TG[i + 1] = 0; TG[i + 2] = Math.sin(x / 2); TG[i + 3] = Math.cos(x / 2); }; const gL = o.gripL ?? g, gR = o.gripR ?? g; F('f1L', -(.22 + gL * .9)); F('f2L', -(.34 + gL * 1.0)); F('f1R', .22 + gR * .9); F('f2R', .34 + gR * 1.0); // 手ごとのにぎり（技術テスト用に左右を分けた）
    this.tr += dt; const a = this.snap ? 1 : 1 - Math.exp(-lerp(8, k, clamp(this.tr / .28)) * dt); this.snap = false; nl(this.cur, TG, a); for (let i = 0; i < 3; i++) this.root[i] += (r[i] - this.root[i]) * a; this.fix = fixed;
    const lx = o.look ? clamp(o.look[0], -1.1, 1.1) : 0, ly = o.look ? clamp(o.look[1], -.5, .6) : 0, kl = 1 - Math.exp(-7 * dt); this.lk[0] += (lx - this.lk[0]) * kl; this.lk[1] += (ly - this.lk[1]) * kl; this.gz[0] += (clamp(lx * 1.2 - this.lk[0], -.8, .8) + (o.gaze?.[0] || 0) - this.gz[0]) * Math.min(1, dt * 14); this.gz[1] += ((o.gaze?.[1] || 0) - this.gz[1]) * Math.min(1, dt * 14); this.sw += (clamp(v / 6) - this.sw) * Math.min(1, dt * 3);
    // まばたき・口・表情
    this.bl -= dt; const E = this.ex; E[0] = this.shut ? 1 : this.bl < .16 ? Math.max(0, 1 - Math.abs(this.bl - .08) / .08) : 0; if (this.bl < 0) this.bl = 1.6 + Math.random() * 4.5; const tk = this.talk > 0 ? (this.talk -= dt, 1) : 0, op = tk * (.28 + .32 * Math.sin(time * 17 + this.ph) * Math.sin(time * 7.3)); E[2] += (Math.max(0, op) - E[2]) * Math.min(1, dt * 20); E[3] += (tk * Math.max(0, Math.sin(time * 5.1 + this.ph) - .4) * .7 - E[3]) * Math.min(1, dt * 12); E[1] += (clamp(this.mood) - E[1]) * Math.min(1, dt * 5); E[5] += (clamp(-this.mood) - E[5]) * Math.min(1, dt * 5); E[4] += (clamp(o.surprise || 0) - E[4]) * Math.min(1, dt * 9);
  }
  // 関節 n の世界の位置（n2 を渡すと n→n2 の間を t で内分）。add() のあとに使う
  jw(n, t = 0, n2 = null, out = new THREE.Vector3()) { const D = this.wD; if (!D) return out.set(0, -9, 0); const J = this.look.J, f = (b, o) => { const q = this.wRow * COLS * 4 + b * 12, x = J[b * 3], y = J[b * 3 + 1], z = J[b * 3 + 2]; o[0] = D[q] * x + D[q + 1] * y + D[q + 2] * z + D[q + 3]; o[1] = D[q + 4] * x + D[q + 5] * y + D[q + 6] * z + D[q + 7]; o[2] = D[q + 8] * x + D[q + 9] * y + D[q + 10] * z + D[q + 11]; }, a = [0, 0, 0]; f(B[n], a); if (n2) { const b = [0, 0, 0]; f(B[n2], b); for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * t; } return out.set(a[0], a[1], a[2]); }
  // 銃などの構え。kind: 'pistol' 'long' 'low'(銃口を下げて持つ) 'wheel'(ハンドル) 'bar'(バイク) 'head'(頭をかかえる) 'guard'(こぶしを構える)
  arms(o, dt) { // o: {k, pit, kick, rl(0..1 装てん), st(ハンドル), R:[x,y,z], L:[x,y,z]} なければ自然な腕にもどす
    const w = o ? 1 : 0; if (o) { if (!this.ao || this.ao.k !== o.k) this.an = 0; this.ao = { ...(this.ao || {}), ...o }; if (!o.R) this.ao.R = null; if (!o.L) this.ao.L = null; } this.an = Math.min(1, (this.an || 0) + dt * 5); this.aw = (this.aw || 0) + (w - (this.aw || 0)) * (1 - Math.exp(-dt * (w ? 13 : 9))); if (this.aw < .01 && !w) { this.aw = 0; this.ao = null; }
  }
  ikGoal() { // 体の座標で、手の目標と銃の向きを決める
    const o = this.ao, G = this.ig || (this.ig = { R: [0, 0, 0], L: [0, 0, 0], d: [0, 0, 1], o: [0, 0, 0], pR: [-.6, -.8, -.2], pL: [.6, -.8, -.1], hR: null, hL: null, gun: 0 }), cx = PP[B.chest * 3], cy = PP[B.chest * 3 + 1], cz = PP[B.chest * 3 + 2], sh = (PP[B.armR * 3 + 1] + PP[B.armL * 3 + 1]) / 2, sz = (PP[B.armR * 3 + 2] + PP[B.armL * 3 + 2]) / 2, sx = PP[B.armR * 3], lx = PP[B.armL * 3], pit = o.pit || 0, c = Math.cos(pit), s = Math.sin(pit), kk = o.kick || 0, rl = o.rl > 0 && o.rl < 1 ? Math.sin(o.rl * Math.PI) : 0; G.gun = 0; G.hR = G.hL = null; G.pR[0] = -.55; G.pR[1] = -.8; G.pR[2] = -.25; G.pL[0] = .5; G.pL[1] = -.85; G.pL[2] = -.1;
    const put = (v, x, y, z) => { v[0] = x; v[1] = y; v[2] = z; };
    if (o.k === 'pistol') { const L = .50 - kk * .07; const y = .055 + kk * .05 - rl * .16, z = L - rl * .14; put(G.o, cx - .035, sh + y * c + z * s, sz + z * c - y * s); const p2 = pit + kk * .35 + rl * .5; put(G.d, 0, Math.sin(p2), Math.cos(p2)); put(G.R, G.o[0] - .004, G.o[1] - .012, G.o[2] - .060); put(G.L, G.o[0] + .034 + rl * .03, G.o[1] - .040 - rl * .07, G.o[2] - .052 - rl * .03); G.gun = 1; }
    else if (o.k === 'long') { const y = -.015 - rl * .05, z = .235 - kk * .045; put(G.o, sx + .045, sh + y * c + z * s, sz + z * c - y * s); const p2 = pit + kk * .06 - rl * .25; put(G.d, .06, Math.sin(p2), Math.cos(p2)); put(G.R, G.o[0] - .006, G.o[1] - .020, G.o[2] - .062); const f = (o.fore || .34) * (1 - rl * .62); put(G.L, G.o[0] + G.d[0] * f + .012, G.o[1] + G.d[1] * f - .045 - rl * .11, G.o[2] + G.d[2] * f - .045); G.pL[0] = .35; G.pR[0] = -.9; G.pR[1] = -.45; G.gun = 1; }
    else if (o.k === 'low') { const f = o.fore || .34; put(G.o, sx + .04, sh - .33, sz + .20); const l = Math.hypot(.55, .42, .62); put(G.d, .55 / l, -.42 / l, .62 / l); put(G.R, G.o[0] - .02, G.o[1] + .01, G.o[2] - .05); put(G.L, G.o[0] + G.d[0] * f - .01, G.o[1] + G.d[1] * f - .02, G.o[2] + G.d[2] * f - .03); G.gun = 1; }
    else if (o.k === 'wheel') { const a = (o.st || 0) * 2.2, r = .175, X = cx, Y = o.y ?? sh - .24, Z = sz + (o.z ?? .40); put(G.R, X + Math.cos(Math.PI - .35 - a) * r, Y + Math.sin(Math.PI - .35 - a) * r * .9, Z - Math.sin(Math.PI - .35 - a) * r * .42); put(G.L, X + Math.cos(.35 - a) * r, Y + Math.sin(.35 - a) * r * .9, Z - Math.sin(.35 - a) * r * .42); }
    else if (o.k === 'head') { const hy = PP[B.head * 3 + 1], hz = PP[B.head * 3 + 2]; put(G.R, PP[B.head * 3] - .095, hy + .10, hz - .035); put(G.L, PP[B.head * 3] + .095, hy + .085, hz - .02); put(G.pR, -1, -.15, .5); put(G.pL, 1, -.15, .5); }
    else if (o.k === 'world') { const im = this.im || (this.im = new THREE.Matrix4()), v = this.iv || (this.iv = new THREE.Vector3()), s = this.look.h; im.copy(this.m).invert(); for (const sd of ['R', 'L']) { const w = o[sd]; if (w) { v.set(w[0], w[1], w[2]).applyMatrix4(im).multiplyScalar(1 / s); put(G[sd], v.x, v.y, v.z); } else G[sd][0] = NaN; } if (o.pole) { put(G.pR, -o.pole[0], o.pole[1], o.pole[2]); put(G.pL, o.pole[0], o.pole[1], o.pole[2]); } }
    else if (o.k === 'hand') { if (o.R) put(G.R, cx + o.R[0], sh + o.R[1], sz + o.R[2]); else G.R[0] = NaN; if (o.L) put(G.L, cx + o.L[0], sh + o.L[1], sz + o.L[2]); else G.L[0] = NaN; if (o.pole) { put(G.pR, -o.pole[0], o.pole[1], o.pole[2]); put(G.pL, o.pole[0], o.pole[1], o.pole[2]); } }
    if (o.only === 'R') G.L[0] = NaN; return G;
  }
  reach(w) { const G = this.ikGoal(); for (const sd of ['R', 'L']) { if (!(G[sd][0] === G[sd][0])) continue; this.solve(sd, G, w); const a = B['arm' + sd] * 4, f = B['fore' + sd] * 4, t = B['tw' + sd] * 4, h = B['hand' + sd] * 4, Q = this.iq; for (let c = 0; c < 4; c++) hq2[c] = G4[h + c]; for (let c = 0; c < 4; c++) { G4[a + c] = Q[c]; G4[f + c] = Q[4 + c]; G4[t + c] = Q[4 + c]; hq[c] = Q[4 + c]; } if (G.gun) { gunHand(G.d, sd, hq3); nlq(hq, hq3, sd === 'R' ? .92 : .7); } const s = hq2[0] * hq[0] + hq2[1] * hq[1] + hq2[2] * hq[2] + hq2[3] * hq[3] < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { G4[h + c] = hq2[c] + (hq[c] * s - hq2[c]) * w; l += G4[h + c] ** 2; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) G4[h + c] *= l; for (const n of ['fore', 'tw', 'hand', 'f1', 'f2', 'th']) { const b = B[n + sd]; if (n[0] === 'f' && n.length === 2 || n === 'th') qm(G4, b * 4, G4, DB.info.par[b] * 4, this.cur, b * 4); posOf(b); } } }
  solve(side, G, w) { // 2本の骨の腕を曲げて、手首を目標へ
    const a = B['arm' + side], f = B['fore' + side], h = B['hand' + side], T = G[side], pole = side === 'R' ? G.pR : G.pL; if (!(T[0] === T[0])) return; const L = this.look, len = (p, q) => Math.hypot(L.J[p * 3] - L.J[q * 3], L.J[p * 3 + 1] - L.J[q * 3 + 1], L.J[p * 3 + 2] - L.J[q * 3 + 2]), l1 = len(a, f), l2 = len(f, h), S = [PP[a * 3], PP[a * 3 + 1], PP[a * 3 + 2]]; let dx = T[0] - S[0], dy = T[1] - S[1], dz = T[2] - S[2], D = Math.hypot(dx, dy, dz) || 1e-4; dx /= D; dy /= D; dz /= D; D = Math.min(D, (l1 + l2) * .995); D = Math.max(D, Math.abs(l1 - l2) * 1.05 + .02); const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca); let px = pole[0], py = pole[1], pz = pole[2]; const k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const ux = dx * ca + px * sa, uy = dy * ca + py * sa, uz = dz * ca + pz * sa, ex = S[0] + ux * l1, ey = S[1] + uy * l1, ez = S[2] + uz * l1; let fx = S[0] + dx * D - ex, fy = S[1] + dy * D - ey, fz = S[2] + dz * D - ez; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    // 腕の向き: y=-(骨の向き), z=曲がる側
    const bas = (yx, yy, yz, zx, zy, zz, i) => { const d = zx * yx + zy * yy + zz * yz; zx -= yx * d; zy -= yy * d; zz -= yz * d; const l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l; const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx; bm.set(xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, 0, 0, 0, 1); bq.setFromRotationMatrix(bm); const s = G4[i] * bq.x + G4[i + 1] * bq.y + G4[i + 2] * bq.z + G4[i + 3] * bq.w < 0 ? -1 : 1; let a0 = G4[i] + (bq.x * s - G4[i]) * w, a1 = G4[i + 1] + (bq.y * s - G4[i + 1]) * w, a2 = G4[i + 2] + (bq.z * s - G4[i + 2]) * w, a3 = G4[i + 3] + (bq.w * s - G4[i + 3]) * w; const q = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2 + a3 * a3); this.iq = this.iq || new F32(8); const o = i === a * 4 ? 0 : 4; this.iq[o] = a0 * q; this.iq[o + 1] = a1 * q; this.iq[o + 2] = a2 * q; this.iq[o + 3] = a3 * q; };
    bas(-ux, -uy, -uz, fx, fy, fz, a * 4); bas(-fx, -fy, -fz, -ux, -uy, -uz, f * 4);
  }
  write(D, row) {
    this.wD = D; this.wRow = row; const L = this.look, C = this.cur, P = DB.info.par, m = this.m.elements, s = L.h; J.set(L.J); Cq.set(L.C);
    if (this.lk[0] || this.lk[1]) { for (const [n, w] of [['chest', .18], ['neck', .37], ['head', .45]]) { const i = B[n] * 4; eu(tq, 0, this.lk[1] * w, this.lk[0] * w, 0); q0.set(C.subarray(i, i + 4)); qm(q1, 0, tq, 0, q0, 0); for (let k = 0; k < 4; k++) (this.lq || (this.lq = new F32(NB * 4)))[i + k] = q1[k]; } }
    const lq = this.lk[0] || this.lk[1] ? this.lq : null; let low = 9; const aw = this.ao ? this.aw : 0;
    for (let b = 0; b < NB; b++) {
      const p = P[b], i = b * 4, j = b * 3, src = lq && (b === B.chest || b === B.neck || b === B.head) ? lq : C; if (b === NB - 1) { // スカート: 両ももの中間
        const l = B.legL * 4, rr = B.legR * 4, d = G4[l] * G4[rr] + G4[l + 1] * G4[rr + 1] + G4[l + 2] * G4[rr + 2] + G4[l + 3] * G4[rr + 3] < 0 ? -1 : 1; let x = G4[l] + G4[rr] * d, y = G4[l + 1] + G4[rr + 1] * d, z = G4[l + 2] + G4[rr + 2] * d, w = G4[l + 3] + G4[rr + 3] * d; const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w); G4[i] = x * n; G4[i + 1] = y * n; G4[i + 2] = z * n; G4[i + 3] = w * n; } else if (p < 0) { G4.set(src.subarray(i, i + 4), i); } else qm(G4, i, G4, p * 4, src, i);
      if (p < 0) { PP[j] = this.root[0]; PP[j + 1] = this.root[1]; PP[j + 2] = this.root[2]; } else { const pj = p * 3, ox = J[j] - J[pj], oy = J[j + 1] - J[pj + 1], oz = J[j + 2] - J[pj + 2]; qm(tq, 0, G4, p * 4, Cq, p * 4); const [x, y, z, w] = tq, tx = 2 * (y * oz - z * oy), ty = 2 * (z * ox - x * oz), tz = 2 * (x * oy - y * ox); PP[j] = PP[pj] + ox + w * tx + y * tz - z * ty; PP[j + 1] = PP[pj + 1] + oy + w * ty + z * tx - x * tz; PP[j + 2] = PP[pj + 2] + oz + w * tz + x * ty - y * tx; }
    }
    if (aw) this.reach(aw);
    for (let b = 0; b < NB; b++) { const i = b * 4, j = b * 3;
      qm(tq, 0, G4, i, Cq, i); const [x, y, z, w] = tq, R = MB[b]; R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w); R[4] = 2 * (x * y + z * w); R[5] = 1 - 2 * (x * x + z * z); R[6] = 2 * (y * z - x * w); R[8] = 2 * (x * z - y * w); R[9] = 2 * (y * z + x * w); R[10] = 1 - 2 * (x * x + y * y); const a = J[j], c = J[j + 1], e = J[j + 2]; R[3] = PP[j] - R[0] * a - R[1] * c - R[2] * e; R[7] = PP[j + 1] - R[4] * a - R[5] * c - R[6] * e; R[11] = PP[j + 2] - R[8] * a - R[9] * c - R[10] * e;
      if (this.fix && (b === B.footL || b === B.footR || b === B.toeL || b === B.toeR)) for (const dz of b === B.footL || b === B.footR ? [-.04, .06] : [.02]) low = Math.min(low, R[4] * a + R[5] * 0 + R[6] * (e + dz) + R[7]);
    }
    const dy = this.fix && low < 8 ? -low : 0; let o = row * COLS * 4;
    for (let b = 0; b < NB; b++) { const R = MB[b]; R[7] += dy; for (let c = 0; c < 4; c++) { const x = R[c], y = R[4 + c], z = R[8 + c], q = c === 3 ? 1 : 0; D[o + c] = (m[0] * x + m[4] * y + m[8] * z) * s + q * m[12]; D[o + 4 + c] = (m[1] * x + m[5] * y + m[9] * z) * s + q * m[13]; D[o + 8 + c] = (m[2] * x + m[6] * y + m[10] * z) * s + q * m[14]; } o += 12; }
    const at = (n, x, y, z) => { const q = row * COLS * 4 + B[n] * 12; return [D[q] * x + D[q + 1] * y + D[q + 2] * z + D[q + 3], D[q + 4] * x + D[q + 5] * y + D[q + 6] * z + D[q + 7], D[q + 8] * x + D[q + 9] * y + D[q + 10] * z + D[q + 11]]; }; const jh = B.head * 3, hp = at('head', J[jh], J[jh + 1] + .05, J[jh + 2]); this.head.set(hp[0], hp[1], hp[2]); if (this.look.hat || this.wantHead) { const g = B.head * 4; quat.set(G4[g], G4[g + 1], G4[g + 2], G4[g + 3]); this.headM = this.headM || new THREE.Matrix4(); this.headM.makeRotationFromQuaternion(quat); this.headM.premultiply(rotOf(this.m)); const a = at('head', J[jh], J[jh + 1], J[jh + 2]); this.headM.scale(sv.setScalar(s)); this.headM.setPosition(a[0], a[1], a[2]); }
    if (aw && this.ig?.gun) { const G = this.ig, v = this.gunM || (this.gunM = new THREE.Matrix4()); gz3.set(G.d[0], G.d[1], G.d[2]).normalize(); gx3.set(0, 1, 0).cross(gz3).normalize(); gy3.crossVectors(gz3, gx3); v.makeBasis(gx3, gy3, gz3); v.setPosition(G.o[0] * s, (G.o[1] + dy) * s, G.o[2] * s); v.premultiply(this.m); this.gunOk = 1; } else this.gunOk = 0;
    { const q = row * COLS * 4 + B.handR * 12, g = B.handR * 4, w = at('handR', J[B.handR * 3], J[B.handR * 3 + 1], J[B.handR * 3 + 2]); quat.set(G4[g], G4[g + 1], G4[g + 2], G4[g + 3]); this.hand.makeRotationFromQuaternion(quat); this.hand.premultiply(rotOf(this.m)); this.hand.setPosition(w[0], w[1], w[2]); if (this.wantL) { const g = B.handL * 4, w = at('handL', J[B.handL * 3], J[B.handL * 3 + 1], J[B.handL * 3 + 2]); quat.set(G4[g], G4[g + 1], G4[g + 2], G4[g + 3]); (this.handL || (this.handL = new THREE.Matrix4())).makeRotationFromQuaternion(quat); this.handL.premultiply(rotOf(this.m)); this.handL.setPosition(w[0], w[1], w[2]); } }
    const W = (k, a, w) => { const q = (row * COLS + PB + k) * 4; D[q] = a[0]; D[q + 1] = a[1]; D[q + 2] = a[2]; D[q + 3] = w; }, E = this.ex; W(0, L.skin, 0); W(1, L.hairC, L.scalp); W(2, L.top[0], 0); W(3, L.top[1], L.tpat); W(4, L.top[2], L.tgl); W(5, L.bot[0], 0); W(6, L.bot[1], L.bpat); W(7, L.sho[0], 0); W(8, L.sho[1], 0); const q = (row * COLS + PB + 9) * 4; D.set([L.build, L.f0, L.f1, L.fm, E[0], E[1], E[2], E[3], E[4], E[5], this.gz[0], this.gz[1], L.g === 'f' ? 1 : 0, L.age, L.beard, L.lip, s, L.eye, this.sw, L.cut], q); W(14, L.bot[2], L.bgl); W(15, L.sho[2], L.sgl);
  }
}
const bm = new THREE.Matrix4(), bq = new THREE.Quaternion(), hq = new F32(4), hq2 = new F32(4), hq3 = new F32(4), gz3 = new THREE.Vector3(), gx3 = new THREE.Vector3(), gy3 = new THREE.Vector3();
const nlq = (a, b, w) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { a[c] += (b[c] * s - a[c]) * w; l += a[c] * a[c]; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) a[c] *= l; };
// 銃を持つ手: 指先(-y)を銃口の向きへ、手のひらを内側（左手は少し上）へ
function gunHand(d, sd, out) { gz3.set(d[0], d[1], d[2]).normalize(); gy3.copy(gz3).negate(); if (sd === 'R') gx3.set(1, 0, 0); else gx3.set(.55, -.83, 0); gx3.addScaledVector(gy3, -gx3.dot(gy3)).normalize(); const z = new THREE.Vector3().crossVectors(gx3, gy3); bm.makeBasis(gx3, gy3, z); bq.setFromRotationMatrix(bm); out[0] = bq.x; out[1] = bq.y; out[2] = bq.z; out[3] = bq.w; }
function posOf(b) { const p = DB.info.par[b], j = b * 3, pj = p * 3, ox = J[j] - J[pj], oy = J[j + 1] - J[pj + 1], oz = J[j + 2] - J[pj + 2]; qm(tq, 0, G4, p * 4, Cq, p * 4); const x = tq[0], y = tq[1], z = tq[2], w = tq[3], tx = 2 * (y * oz - z * oy), ty = 2 * (z * ox - x * oz), tz = 2 * (x * oy - y * ox); PP[j] = PP[pj] + ox + w * tx + y * tz - z * ty; PP[j + 1] = PP[pj + 1] + oy + w * ty + z * tx - x * tz; PP[j + 2] = PP[pj + 2] + oz + w * tz + x * ty - y * tx; }
const sv = new THREE.Vector3(), quat = new THREE.Quaternion(), rm = new THREE.Matrix4(), rotOf = m => rm.extractRotation(m);

// ---------------------------------------------------------------- 服・髪の組み合わせ
const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const PAL = {
  skin: ['#e9c1a0', '#dba982', '#c08a62', '#8c5a3c', '#f2d3ba', '#5f3c28', '#e3b08c', '#a87450'], hair: ['#15110f', '#2a1c15', '#4a2e1e', '#8a5a30', '#c9a064', '#8d8a86', '#d8d4cc', '#7a2620', '#2b5f6c', '#c06a90', '#3d4f98'],
  top: ['#d8532f', '#f1efe8', '#1b1e22', '#1f7f88', '#dfa632', '#32558f', '#66743f', '#a83a4e', '#8a9099', '#54417a', '#d994a6', '#2c5a44', '#c9b795', '#6f4a35', '#a9c4d6', '#3a3f46'], bottom: ['#22262d', '#2f4667', '#8d7c60', '#d9d2c2', '#463629', '#55604c', '#7a8088', '#6e8fb3', '#121417', '#7b3b2f'], shoes: ['#efede6', '#1a1c1f', '#b2362a', '#2c5f96', '#caa046', '#6a4630', '#4d5a50'], acc: ['#ffffff', '#d8532f', '#1b1e22', '#2ba5ad', '#e4b93a', '#e08aa6', '#2c5a44', '#32558f']
};
const PC = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, v.map(C)]));
// [名前, 形, 柄の台紙, 柄番号, つや]
export const TOPS = [['Tシャツ', 'tee', 'tee0', 0, 0], ['ラグランT', 'tee', 'tee1', 0, 0], ['海と太陽T', 'tee', 'tee2', 0, 0], ['ボーダーT', 'tee', 'tee0', 1, 0], ['シャツ', 'shirt', 'long0', 0, .05], ['ストライプシャツ', 'shirt', 'long0', 2, .05], ['チェックシャツ', 'shirt', 'long0', 5, 0], ['ニット', 'knit', 'long1', 0, 0], ['カーディガン', 'knit', 'long2', 0, 0], ['パーカー', 'hood', 'hood0', 0, 0], ['ブルゾン', 'hood', 'hood1', 0, .35], ['スーツ', 'jacket', 'jacket0', 0, .03], ['作業着', 'jacket', 'jacket1', 0, .08], ['ゆかた', 'ktop', 'ktop0', 6, 0], ['しまのゆかた', 'ktop', 'ktop0', 7, 0]];
export const BOTS = [['パンツ', 'pants', 'pants0', 0], ['スリム', 'slim', 'pants0', 0], ['ジャージ', 'pants', 'pants1', 0], ['ハーフパンツ', 'shorts', 'pants0', 0], ['スカート', 'skirt', 'skirt0', 0], ['チェックスカート', 'skirt', 'skirt0', 5]];
export const SHOES = [['スニーカー', 'sneaker'], ['革ぐつ', 'leather'], ['ブーツ', 'boots']];
export const HAIR = { m: [['ショート', 'short'], ['横分け', 'side'], ['無造作', 'messy'], ['オールバック', 'back'], ['パーマ', 'perm'], ['うすめ', 'thin']], f: [['ボブ', 'bob'], ['ロング', 'long'], ['ウェーブ', 'wavy'], ['ポニーテール', 'pony'], ['おだんご', 'bun'], ['ミディアム', 'lob'], ['パーマ', 'perm']] };
export const HAIRS = 7;
// a: 0肌 1髪色 2上の色 3下の色 4くつの色 5差し色 6髪型 7体つき(0,1) 8顔 9肉づき 10上の形 11下の形 12くつ 13背 14目 15年
const I = (a, i, n, d = 0) => { const v = a[i]; return (Number.isFinite(+v) ? Math.abs(Math.floor(+v)) : d) % n; };
const HEM = {}; function hem(key) { if (HEM[key] !== undefined) return HEM[key]; const P = DB.get(key + '.p'), b = DB.get(key + '.b'), n = P.length / 3, m = new F32(20).fill(9); for (let i = 0; i < n; i++) { const d = b[i * 4]; if (d > 2 && d !== B.legL && d !== B.legR) continue; const k = Math.min(19, Math.floor((Math.atan2(P[i * 3], P[i * 3 + 2]) / Math.PI * .5 + .5) * 20)), y = P[i * 3 + 1] / 16000; if (y < m[k]) m[k] = y; } let h = 0; for (const v of m) if (v < 9 && v > h) h = v; return HEM[key] = h + .016; }
export function makeLook(a) {
  const g = I(a, 7, 2, (a[6] | 0) % 2) ? 'f' : 'm', hs = HAIR[g][I(a, 6, HAIR[g].length)], t = TOPS[I(a, 10, TOPS.length, [9, 9, 9, 0, 9, 10][(a[6] | 0) % 6])], kim = t[1] === 'ktop', b = kim ? ['', 'kskirt', 'kskirt0', t[3]] : BOTS[I(a, 11, BOTS.length)], s = kim ? ['', 'geta'] : SHOES[I(a, 12, SHOES.length)], f = I(a, 8, 28, (a[0] * 7 + a[5] * 3) | 0), bi = I(a, 9, 9, 4), age = a[15] > 0 ? clamp(a[15] / 10) : 0, hc = PC.hair[I(a, 1, PC.hair.length)], build = [-1, -.7, -.45, -.2, 0, .2, .45, .75, 1][bi], h = lerp(.955, 1.045, I(a, 13, 11, 5) / 10) * (g === 'f' ? .985 : 1.0), A = PC.top[I(a, 2, PC.top.length)], ac = PC.acc[I(a, 5, PC.acc.length)], suit = t[2] === 'jacket0';
  const L = { a, g, age, build, h, skin: PC.skin[I(a, 0, PC.skin.length)], hairC: hc, scalp: hs[1] === 'thin' ? .2 : .97, hairK: hs[1], hair: hs[1], top: suit ? [A, PC.top[1], ac] : t[2] === 'jacket1' ? [A, [.75, .74, .55], [.5, .5, .5]] : t[2] === 'hood1' ? [A, ac, [.55, .56, .58]] : t[2] === 'long0' ? [A, t[3] ? ac : A, [.82, .80, .74]] : [A, ac, t[2] === 'tee2' ? [.9, .42, .2] : ac], tpat: t[3], tgl: t[4], tm: t[2], tk: t[1], bot: kim ? [A, ac, ac] : [PC.bottom[I(a, 3, PC.bottom.length)], b[2] === 'pants1' || b[3] ? ac : PC.bottom[I(a, 3, PC.bottom.length)], [.5, .47, .4]], bpat: b[3], bgl: 0, bm: b[2], bk: b[1], sho: s[1] === 'geta' ? [C('#6b4a30'), ac, ac] : [PC.shoes[I(a, 4, PC.shoes.length)], s[1] === 'leather' ? PC.shoes[I(a, 4, PC.shoes.length)] : [.80, .79, .76], s[1] === 'leather' ? [.03, .02, .02] : [.85, .84, .80]], sk: s[1], sgl: s[1] === 'leather' ? .8 : s[1] === 'boots' ? .3 : .12, eye: I(a, 14, 4), beard: g === 'm' ? [0, .25, .5, 0, .9, 0, .35][f % 7] : 0, lip: g === 'f' ? [.2, .55, .35, .8, .1][f % 5] : 0, f0: f % 8, f1: (f * 3 + 1) % 8, fm: (f % 4) * .14, kim };
  L.top[1] = L.top[1] || A; if (DB.ok) { const jj = DB.J[g], cc = DB.C[g], w = Math.abs(build), k = build > 0 ? 2 : 1; L.J = new F32(NB * 3); L.C = new F32(NB * 4); for (let i = 0; i < NB * 3; i++) L.J[i] = lerp(jj[0][i], jj[k][i], w); for (let i = 0; i < NB; i++) { let l = 0; for (let c = 0; c < 4; c++) { L.C[i * 4 + c] = lerp(cc[0][i * 4 + c], cc[k][i * 4 + c], w); l += L.C[i * 4 + c] ** 2; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) L.C[i * 4 + c] *= l; } const d = (p, q) => Math.hypot(L.J[p * 3] - L.J[q * 3], L.J[p * 3 + 1] - L.J[q * 3 + 1], L.J[p * 3 + 2] - L.J[q * 3 + 2]); L.leg = d(B.legL, B.shinL) + d(B.shinL, B.footL); }
  L.walk = age > .5 ? 'walk' : g === 'f' ? ['walk_f', 'walk_model', 'walk', 'walk_f', 'walk_brisk'][f % 5] : ['walk', 'walk_m', 'walk_cool', 'walk_big', 'walk_teen', 'walk_brisk', 'walk'][f % 7]; L.idle = age > .5 ? 'idle_shift' : g === 'f' ? ['idle_f', 'idle_shift', 'wait'][f % 3] : ['idle_shift', 'idle', 'idle_teen', 'idle_big'][f % 4]; const NT = DB.info?.parts, G = g + '.'; if (!NT) return L; const mt = DB.info.mt, P = (k, base, m) => ({ k: G + k, t: NT[G + k]?.t || 0, b: base, m: Math.max(0, mt.indexOf(m)) }), sleeve = L.tk === 'tee', legs = L.bk === 'shorts' || L.bk === 'skirt';
  L.parts = [['skin', { k: G + 'head' }], ['skin', { k: G + 'hand' }], ['cloth', P(L.tk, 2, L.tm)], ['cloth', P(L.bk, 5, L.bm)], ['cloth', P(L.sk, 7, L.sk)], ['hair', { k: G + 'hair_' + hs[1] }]]; if (sleeve) L.parts.push(['skin', { k: G + 'arm' }]); if (kim) L.parts.push(['skin', { k: G + 'wrist' }], ['skin', { k: G + 'chest' }]); if (legs) L.parts.push(['skin', { k: G + 'leg' }]); if (L.sk === 'geta') L.parts.push(['skin', { k: G + 'foot' }]); L.cut = kim ? 9 : hem(G + L.tk); return L;
}
// 街の人: 場所(z)に合った服装
export function randLook(r, z = '') {
  const f = r() < .5 ? 1 : 0, age = r() < .16 ? 6 + r() * 4 : 0, fes = z === 'H', biz = z === 'T' || z === 'M', pick = (...l) => l[Math.floor(r() * l.length)], suit = biz && r() < (f ? .28 : .42), yuk = fes && r() < .6;
  const top = yuk ? pick(13, 13, 14) : suit ? (f ? pick(8, 4, 7) : 11) : f ? pick(0, 2, 3, 4, 6, 7, 7, 8, 9, 10, 1) : pick(0, 1, 2, 3, 4, 5, 6, 7, 9, 9, 10, 10, 12), bot = f ? pick(0, 1, 1, 4, 4, 5, 3) : suit ? 0 : pick(0, 0, 1, 1, 2, 3);
  return makeLook([pick(0, 0, 0, 1, 1, 4, 4, 6, 6, 2, 3, 7, 5), age ? pick(5, 5, 6, 0) : pick(0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 7, 8, 9), suit && !f ? pick(2, 15, 5, 8) : Math.floor(r() * 16), suit ? pick(0, 8, 0) : pick(0, 1, 1, 2, 3, 4, 5, 6, 7, 8), suit ? pick(1, 5) : pick(0, 0, 0, 1, 2, 3, 5, 6), Math.floor(r() * 8), age && !f ? pick(5, 5, 1, 3) : age ? pick(6, 0) : f ? Math.floor(r() * 6) : pick(0, 0, 1, 2, 2, 3, 4), f, Math.floor(r() * 28), pick(1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 6, 7, 8), top, bot, suit ? 1 : pick(0, 0, 0, 1, 2), Math.floor(r() * 11), r() < .8 ? 0 : 1, age]);
}

// ---------------------------------------------------------------- まとめて描く
const SK = {}; function skull(g) { if (SK[g]) return SK[g]; const P = DB.get(g + '.head.p'), ey = DB.info.eye[g][0][1] * 16000, up = 320; let rx = 0, top = 0, z0 = 9e9, z1 = -9e9; for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; if (y > top) top = y; if (y < ey + up) continue; rx = Math.max(rx, Math.abs(P[i])); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); } const cy = ey + up; return SK[g] = [cy, (z0 + z1) / 2, rx, top - cy, (z1 - z0) / 2]; } // 頭の大きさ
export class PeopleSet {
  constructor(scene, pipe) {
    this.D = new F32(COLS * ROWS * 4); this.tex = new THREE.DataTexture(this.D, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true; UN.uBone.value = this.tex; makeMats(pipe.Q.msaa >= 4); this.g = new THREE.Group(); this.g.matrixAutoUpdate = false; scene.add(this.g); this.pipe = pipe; this.mesh = new Map(); this.at = new Map(); this.n = 0; this.on = []; this.near = 3; this.mid = 11;
  }
  attrs(key) { // 頂点データは段階(LOD)どうしで共有する
    let a = this.at.get(key); if (a) return a; const P = DB.info.parts[key], n = P.n, pad = (s, T) => { const A = DB.get(key + s); if (!A) return new T(n * 4); const o = new T(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = A[i * 3]; o[i * 4 + 1] = A[i * 3 + 1]; o[i * 4 + 2] = A[i * 3 + 2]; } return o; }; const ps = pad('.p', Int16Array); if (key.includes('hair_')) { const [cy, cz, rx, ry, rz] = skull(key[0]), s = /bob|long|wavy|lob/.test(key) ? .62 : .72; for (let i = 0; i < n; i++) { const o = i * 4, x = ps[o], y = Math.max(0, ps[o + 1] - cy), z = ps[o + 2] - cz, r = Math.hypot(x / rx, y / ry, z / rz); if (r > 1.09) { const k = (1.09 + (r - 1.09) * s) / r; ps[o] = x * k; ps[o + 2] = cz + z * k; if (y > 0) ps[o + 1] = cy + y * k; } } } a = { position: new THREE.BufferAttribute(ps, 4), normal: new THREE.BufferAttribute(pad('.n', Int8Array), 4, true), uv: new THREE.BufferAttribute(DB.get(key + '.u'), 2, true), aB: new THREE.BufferAttribute(DB.get(key + '.b'), 4), aW: new THREE.BufferAttribute(DB.get(key + '.w'), 4, true), aS: new THREE.BufferAttribute(P.d ? pad('.s', Int16Array) : new Int8Array(n * 4), 4), aH: new THREE.BufferAttribute(P.d ? pad('.h', Int16Array) : new Int8Array(n * 4), 4) }; this.at.set(key, a); return a;
  }
  get(kind, key, lod, lay) { // lay: MAIN SH0 REFL
    const id = key + lod + lay; let m = this.mesh.get(id); if (m) return m; const P = DB.info.parts[key]; if (!P) return null; const g = new THREE.InstancedBufferGeometry(), a = this.attrs(key); for (const k in a) g.setAttribute(k, a[k]); g.setIndex(new THREE.BufferAttribute(DB.get(key + '.i' + Math.min(lod, P.lod - 1)), 1)); const r = new THREE.InstancedBufferAttribute(new F32(ROWS * 4), 4); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iR', r); g.instanceCount = 0;
    const mat = kind === 'cloth' ? clothMat : kind === 'hair' ? (lod > 1 ? hairFar : hairMat) : P.m ? morphMat(key, kind, lod > 1) : limbMat; m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; if (kind === 'hair' || kind === 'lash') m.renderOrder = 3; layers(m, { depth: depthM, sh0: 1 }); m.layers.set(lay); if (lay === LAY.SH0) { m.userData.depth = depthM; m.userData.low = null; } else m.userData.depth = null; this.g.add(m); this.pipe.register(m); this.mesh.set(id, m); m.visible = false; return m;
  }
  begin() { this.n = 0; for (const m of this.on) { m.geometry.instanceCount = 0; m.visible = false; } this.on.length = 0; }
  put(kind, o, lod, lay, r) { const m = this.get(kind, o.k, lod, lay); if (!m) return; const g = m.geometry, i = g.instanceCount; if (!i) { this.on.push(m); m.visible = true; } const A = g.attributes.iR.array; A[i * 4] = r; A[i * 4 + 1] = o.t || 0; A[i * 4 + 2] = o.b || 0; A[i * 4 + 3] = o.m || 0; g.instanceCount = i + 1; }
  add(p, d = 6) { // d: カメラからの距離
    if (this.n >= ROWS || !DB.ok || !p.look.parts) return; const r = this.n++; p.write(this.D, r); const k = d < this.near ? 0 : d < this.mid ? 1 : 2, g = p.look.g + '.'; for (const [kind, o] of p.look.parts) { this.put(kind, o, k, LAY.MAIN, r); if (d < 45 && !(kind === 'skin' && k > 1 && o.k.endsWith('hand'))) this.put(kind, o, d < 9 ? 1 : 2, LAY.SH0, r); if (d < 40 && kind !== 'skin') this.put(kind, o, 2, LAY.REFL, r); }
    if (d < 14) this.put('eye', { k: g + 'eye' }, k ? 1 : 0, LAY.MAIN, r); if (k === 0) { this.put('lash', { k: g + 'lash' }, 0, LAY.MAIN, r); if (p.ex[2] > .04 || p.ex[3] > .04 || p.ex[1] > .3) this.put('skin', { k: g + 'teeth' }, 0, LAY.MAIN, r); }
  }
  end() { if (!this.n) return; this.tex.needsUpdate = true; for (const m of this.on) { const a = m.geometry.attributes.iR; a.clearUpdateRanges(); a.addUpdateRange(0, m.geometry.instanceCount * 4); a.needsUpdate = true; } }
}
