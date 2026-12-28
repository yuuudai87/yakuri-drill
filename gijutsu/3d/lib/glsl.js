// 全マテリアル共通の光の計算（太陽・空・街灯・影・映り込み・かすみ）
import * as THREE from 'three';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// どのシェーダーも同じ uniform オブジェクトを共有する
export const U = {
  uTime: { value: 0 }, uSunDir: { value: v3(.4, .5, .3) }, uSunCol: { value: v3(3, 2.6, 2) }, uDiscCol: { value: v3(1, 1, 1) }, uDisc: { value: v3(0, 1, 0) },
  uZen: { value: v3() }, uMid: { value: v3() }, uHor: { value: v3() }, uGlow: { value: v3() }, uAmbS: { value: v3() }, uAmbG: { value: v3() },
  uFog: { value: new THREE.Vector2(.0006, .0008) }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uCloud: { value: .4 },
  uLM: { value: null }, uLMx: { value: new THREE.Vector4() }, uNoise: { value: null }, uNrm: { value: null }, uProbe: { value: null },
  uSh0: { value: null }, uSh1: { value: null }, uShM0: { value: new THREE.Matrix4() }, uShM1: { value: new THREE.Matrix4() }, uShS: { value: new THREE.Vector4(1 / 2048, 1 / 1024, .05, .6) },
  uRefl: { value: null }, uReflVP: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  uHLp: { value: v3() }, uHLd: { value: v3(0, 0, 1) }, uHLc: { value: v3() },
  uSig: { value: 0 }, uFlC: { value: v3() }, uFlP: { value: v3(0, 150, 700) }, uClip: { value: -1e4 },
};

export const LIGHT = /* glsl */`
#ifndef NOSHADOW
#define NOSHADOW 1
#endif
#ifndef LOW
#define LOW 1
#endif
uniform float uTime,uNight,uWet,uRain,uCloud,uReflOn,uClip;
uniform vec3 uSunDir,uSunCol,uZen,uMid,uHor,uGlow,uAmbS,uAmbG,uHLp,uHLd,uHLc,uFlC,uFlP,uDisc,uDiscCol;
uniform vec2 uFog; uniform vec4 uLMx,uShS; uniform mat4 uShM0,uShM1,uReflVP;
uniform sampler2D uLM,uNoise,uNrm,uRefl; uniform samplerCube uProbe;
uniform highp sampler2DShadow uSh0,uSh1;
#define sat(x) clamp(x,0.,1.)
#ifdef LOW
#define CLIP if(vP.y<uClip)discard;
#else
#define CLIP
#endif
float hash1(float n){return fract(sin(n)*43758.5453);}
float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 hash3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
// 空の色（方向だけで決まる）
vec3 skyCol(vec3 d){
  float h=max(d.y,0.),s=dot(d,uDisc)*.5+.5;
  vec3 c=mix(uHor,uMid,smoothstep(0.,.26,h));c=mix(c,uZen,smoothstep(.08,.8,h));
  float g=s*s*s;g*=g;return c+uGlow*(g*exp(-h*4.5)+.35*g*g*g);
}
vec3 fogged(vec3 c,vec3 P){
  vec3 d=P-cameraPosition;float L=length(d);d/=L;
  float hf=exp(-max(0.,min(P.y,cameraPosition.y)-4.)*.012);
  float f=1.-exp(-L*uFog.x*hf-L*L*uFog.y*uFog.y);
  return mix(c,skyCol(normalize(vec3(d.x,abs(d.y)*.35+.015,d.z))),f);
}
#ifndef SHB
#define SHB 1.
#endif
float shTap(highp sampler2DShadow s,vec3 c,float t){
  float r=textureLod(s,c,0.)*2.;
  r+=textureLod(s,c+vec3(t,t*.45,0.),0.)+textureLod(s,c+vec3(-t*.45,t,0.),0.)+textureLod(s,c+vec3(-t,-t*.45,0.),0.)+textureLod(s,c+vec3(t*.45,-t,0.),0.);
  return r/6.;
}
float sunShadow(vec3 P,vec3 N){
#ifdef NOSHADOW
  return 1.;
#else
  float nl=dot(N,uSunDir);if(nl<=0.||uSunDir.y<.01)return 0.;
  float b=1.3-nl;
  vec3 c=(uShM0*vec4(P+N*uShS.z*b*SHB,1.)).xyz;vec2 e=abs(c.xy-.5);float m=max(e.x,e.y),k=smoothstep(.44,.49,m),r=0.;
  if(k<1.&&c.z<1.)r=shTap(uSh0,c,uShS.x*1.4)*(1.-k);
  if(k>0.){vec3 q=(uShM1*vec4(P+N*uShS.w*b*SHB,1.)).xyz;vec2 g=abs(q.xy-.5);float o=smoothstep(.45,.5,max(g.x,g.y));r+=k*mix(shTap(uSh1,q,uShS.y*1.1),1.,o);}
  return r;
#endif
}
vec3 envB(vec3 F0,float r,float nv){vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y;vec2 ab=vec2(-1.04,1.04)*a+q.zw;return F0*ab.x+ab.y;}
float ggx(float nh,float r){float a=r*r;a*=a;float d=nh*nh*(a-1.)+1.;return a/(3.14159*d*d+1e-5);}
// 街灯などの夜の明かり（上から見た光の地図）と空の開け具合
vec4 lampAt(vec3 P,vec3 N,float h){
  vec4 l=texture2D(uLM,(P.xz+N.xz*2.2-uLMx.xy)*uLMx.z);
  l.rgb=l.rgb*l.rgb*5.*uNight*exp(-max(0.,h-5.)*.13)*(.72+.28*N.y);
  l.a=mix(l.a,1.,smoothstep(0.,34.,h));return l;
}
vec3 headLight(vec3 P,vec3 N){
  vec3 d=P-uHLp;float L=length(d);d/=max(L,.01);float c=dot(d,uHLd);
  float s=smoothstep(.80,.985,c)*(.35+.65*smoothstep(.93,.998,c));
  return uHLc*s*sat(dot(N,-d)*.85+.15)/(1.+L*L*.012)*smoothstep(75.,25.,L);
}
vec3 flash(vec3 P,vec3 N){return uFlC*(.35+.65*sat(dot(N,normalize(uFlP-P))));}
vec3 probe(vec3 R,float r){return textureLod(uProbe,R,r*5.5).rgb;}
// 1点の明るさをまとめて計算。h=足元からの高さ, ao=くぼみの暗さ, em=自分で光る色
vec3 shade(vec3 P,vec3 N,vec3 V,vec3 alb,float ro,float me,float ao,float h,vec3 em){
  vec4 lm=lampAt(P,N,h);float nl=sat(dot(N,uSunDir)),nv=sat(dot(N,V))+1e-4,sh=sunShadow(P,N);
  vec3 F0=mix(vec3(.04),alb,me),df=alb*(1.-me);
  vec3 amb=mix(uAmbG,uAmbS,N.y*.5+.5)*(.25+.75*lm.a)*ao;
  vec3 c=df*(uSunCol*nl*sh+amb+lm.rgb*(.4+.6*ao)+headLight(P,N)+flash(P,N));
  vec3 H=normalize(uSunDir+V);float r2=max(ro,.06);
  c+=uSunCol*sh*nl*(F0+(1.-F0)*pow(1.-sat(dot(H,V)),5.))*ggx(sat(dot(N,H)),r2)*.25/mix(1.,nv,.6)*.6;
  vec3 R=reflect(-V,N);
#ifdef LOW
  vec3 e=skyCol(R);
#else
  vec3 e=mix(probe(R,ro),skyCol(R),ro*ro*.5);
#endif
  c+=(e*(.3+.7*lm.a)*ao+lm.rgb*.12)*envB(F0,ro,nv);
  return c+em;
}
`;

export const NOISE_VAL = /* glsl */`
vec4 nz(vec2 p){return texture2D(uNoise,p);}
`;
