// 街・道路・海・木・空などの見た目（シェーダー）
import * as THREE from 'three';
import { U, LIGHT } from './glsl.js';

const mk = (vs, fs, o = {}) => {
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...(o.uniforms || {}) }, vertexShader: vs, fragmentShader: LIGHT + fs, defines: o.defines || {}, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? true, blending: o.blending ?? THREE.NormalBlending });
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = o.offset; m.polygonOffsetUnits = o.offset; }
  if (o.a2c) m.alphaToCoverage = true;
  return m;
};
// 反射・映り込み用の軽い版を対で作る
const pair = (vs, fs, o = {}) => { const m = mk(vs, fs, o); m.userData.low = mk(vs, fs, { ...o, a2c: false, defines: { ...(o.defines || {}), LOW: 1, NOSHADOW: 1 } }); return m; };
const INST = /* glsl */`
#ifdef USE_INSTANCING
#define IM instanceMatrix
#else
#define IM mat4(1.)
#endif
`;

// ---------------------------------------------------------------- 建物
const bldVS = INST + /* glsl */`
#ifdef LOFT
attribute vec3 auv;attribute vec4 iA,iB,iC;attribute vec2 iD;
#else
attribute vec4 iA,iB,iC;attribute vec2 iD;
#endif
varying vec3 vP,vN,vU;flat varying vec4 fA,fB,fC;flat varying vec2 fD;
void main(){
  fA=iA;fB=iB;fC=iC;fD=iD;
#ifdef LOFT
  vec4 w=modelMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*normal);vU=auv;
#else
  vec3 s=vec3(length(IM[0].xyz),length(IM[1].xyz),length(IM[2].xyz));vec4 w=IM*vec4(position,1.);vN=normal;
  bool X=abs(normal.x)>.5;float W=X?s.z:s.x;vU=vec3((X?-position.z*s.z*sign(normal.x):position.x*s.x*(normal.z<0.?-1.:1.))+W*.5,w.y-.15,W);
#endif
  vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;
}`;
const bldFS = /* glsl */`
#ifdef LOFT
#define WOB .007
#else
#define WOB .026
#endif
varying vec3 vP,vN,vU;flat varying vec4 fA,fB,fC;flat varying vec2 fD;
float rAA(vec2 p,vec2 a,vec2 b,vec2 w){vec2 l=sat((p-a)/w+.5),h=sat((b-p)/w+.5);return l.x*l.y*h.x*h.y;}
float lAA(float p,float a,float b,float w){return sat((p-a)/w+.5)*sat((b-p)/w+.5);}
vec3 lampTone(float h){return h<.5?vec3(1.,.70,.40):h<.78?vec3(1.,.86,.66):h<.95?vec3(.74,.88,1.):vec3(.45,.75,1.);}
// 窓の奥の部屋: 視線を箱と交差させて奥行きを出す
vec3 room(vec2 f,vec2 sz,float dp,vec3 vt,float sd,vec3 lc,float on,float shop){
  vec3 p=vec3(f*sz,0.),r=vt;r=sign(r)*max(abs(r),1e-4);
  vec3 b=vec3(r.x>0.?sz.x:0.,r.y>0.?sz.y:0.,dp),t=(b-p)/r;float m=min(t.x,min(t.y,t.z));vec3 q=p+r*m;
  float dz=q.z/dp,lamp=on*(1.25-.75*dz)*(.55+.45*q.y/sz.y);
  vec3 wall=mix(vec3(.62,.58,.52),vec3(.40,.46,.50),step(.6,fract(sd*7.3)))*(.75+.4*fract(sd*13.7)),c;
  if(m==t.z){c=wall;vec2 k=q.xy/sz;
    if(shop>.5){if(fract(sd*5.7)<.5){vec2 g=vec2(k.x*17.,k.y*7.);vec3 pr=hash3(floor(g*vec2(.5,1.))+sd*91.);float hh=.30+.55*hash1(floor(g.x)+floor(g.y)*17.+sd*7.);pr=mix(vec3(dot(pr,vec3(.33))),pr,.26);c=mix(wall*.34,pr*.55+.05,step(fract(g.y),hh)*step(.16,fract(g.x))*step(k.y,.80)*step(.12,k.y));c=mix(c,vec3(.10,.07,.05),step(.90,fract(g.y))*step(k.y,.82));}
      else{vec2 g=vec2(k.x*4.,(k.y-.34)*3.);vec2 e=abs(fract(g)-.5);vec3 pr=hash3(floor(g)+sd*23.);c=wall*.85;c=mix(c,mix(vec3(.55),pr,.4)*.7,step(max(e.x*1.25,e.y),.36)*step(0.,g.y)*step(g.y,1.)*step(.35,pr.z));c=mix(c,vec3(.20,.13,.09),step(k.y,.27));c+=vec3(1.,.8,.5)*.5*smoothstep(.05,.0,length(vec2((fract(k.x*5.)-.5)*sz.x/5./sz.y,k.y-.86)));}}
    else{float fu=step(k.y,.28+.3*hash1(floor(k.x*3.)+sd*37.))*step(.25,hash1(floor(k.x*3.)+sd*11.));c=mix(c,vec3(.12,.10,.09),fu*.8);c=mix(c,vec3(.25,.35,.42),step(abs(k.x-.5),.13)*step(abs(k.y-.62),.12)*step(.6,fract(sd*3.1)));}
  }else if(m==t.y){c=r.y>0.?vec3(.8)+on*2.2*step(abs(fract(q.x/sz.x*2.)-.5),.16)*step(abs(fract(q.z*.6)-.5),.28):vec3(.22,.17,.13);}
  else{c=wall*.82;if(shop>.5){vec2 g=vec2(q.z*2.8,q.y/sz.y*7.);vec3 pr=hash3(floor(g*vec2(.5,1.))+sd*57.);pr=mix(vec3(dot(pr,vec3(.33))),pr,.26);c=mix(wall*.34,pr*.5+.05,step(.20,fract(g.y))*step(.12,fract(g.x))*step(q.y/sz.y,.72)*step(.12,q.y/sz.y));}}
  return c*lc*lamp;
}
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float st=fA.x,fh=fA.y,ww=fA.z,sd=fA.w,h=vP.y,ty=fD.y;
  CLIP
  vec3 base=fB.rgb,glass=fC.rgb;vec2 px=max(fwidth(vU.xy),vec2(1e-4));
  vec4 n1=texture2D(uNoise,(abs(N.y)>.5?vP.xz:vec2(vU.x+sd*50.,vP.y))*.031),n2=texture2D(uNoise,(abs(N.y)>.5?vP.xz:vec2(vU.x,vP.y))*.21);
  vec3 em=vec3(0.),alb=base*(.80+.30*n1.r)*(.90+.18*n2.g);float ro=.82,ao=1.,spec=0.;vec3 col;
  if(N.y>.5){ // 屋上
    alb=mix(vec3(.17,.18,.18),base*.5,.3)*(.7+.6*n1.b);float e=min(min(vU.x,vU.z-vU.x),9.);ao=.75+.25*smoothstep(0.,2.,e);
    col=shade(vP,N,V,alb,mix(.9,.3,uWet*n1.r),0.,ao,h+20.,em);gl_FragColor=vec4(fogged(col,vP),1.);return;
  }
  vec3 T=vec3(N.z,0.,-N.x),B=vec3(0.,1.,0.);vec3 vt=vec3(dot(-V,T),-V.y,max(dot(V,N),.02)),Lt=vec3(dot(uSunDir,T),uSunDir.y,dot(uSunDir,N));
  float v=vU.y,gh=fD.x,gt=fC.w;bool gnd=v<gh;float topm=ty-vP.y;
  vec2 cs,c,f,id,w,a,b;float rec=.18,cov,dp=4.5,F0=.07,win,shop=0.,on=1.,gl=0.,k;vec3 fr=base*.45,lc=vec3(1.);float lit=fB.w;
  if(gnd){
    float n=max(1.,floor(vU.z/(gt==2.?4.2:gt==1.?4.6:gt==3.?6.:3.4)+.5));cs=vec2(vU.z/n,gh);c=vec2(vU.x,v)/cs;
    if(gt==1.){a=vec2(.05,.06);b=vec2(.95,.72);shop=1.;rec=.35;dp=4.;fr=vec3(.06,.055,.05);alb=mix(alb,base*.55,step(.74,c.y));}
    else if(gt==2.){a=vec2(.035,.02);b=vec2(.965,.86);rec=.5;dp=5.5;fr=vec3(.10);shop=step(.42,hash2(vec2(floor(c.x*.5),sd*31.)));}
    else if(gt==3.){float dr=hash2(vec2(floor(c.x),sd*77.));a=vec2(.08,.0);b=vec2(.92,.78);rec=.2;if(dr<.72){ // シャッター
        float s=rAA(fract(c),a,b,px/cs);float g=abs(fract(v*6.)-.5);alb=mix(alb,vec3(.42,.45,.46)*(.72+.3*dr)*(.75+.5*g*smoothstep(.5,.0,px.y*6.)),s);a=b=vec2(2.);}}
    else{a=vec2(.30,.30);b=vec2(.78,.74);}
  }else{
    float m0=st==4.?0.:.5;float n=max(1.,floor((vU.z-m0)/ww+.5));cs=vec2((vU.z-m0)/n,fh);c=vec2(vU.x-m0*.5,v-gh)/cs;
    if(st==0.){a=vec2(.03,.20);b=vec2(.97,.985);rec=.05;F0=.30;fr=mix(glass*.35,vec3(.25),.4);}
    else if(st==1.){a=vec2(.13,.27);b=vec2(.87,.84);rec=.3;}
    else if(st==2.){a=vec2(.0,.0);b=vec2(1.,.93);rec=1.3;}
    else if(st==3.){a=vec2(.14,.28);b=vec2(.86,.76);rec=.12;fr=vec3(.10,.065,.04);}
    else if(st==4.){a=vec2(.10,.82);b=vec2(.90,.92);rec=.05;F0=.05;float s=sin(vU.x*21.);alb*=.86+.2*s*smoothstep(.12,.0,px.x);N=normalize(N+T*cos(vU.x*21.)*.35*smoothstep(.12,.0,px.x));alb=mix(alb,vec3(.23,.12,.07),smoothstep(.62,.9,n1.r+.25*n2.b-.12*sat(v*.2))*.7);}
    else if(st==5.){a=vec2(.16,.10);b=vec2(.84,.88);rec=.22;F0=.10;}
    else{a=vec2(-.01,.34);b=vec2(1.01,.90);rec=.14;F0=.12;}
  }
  w=px/cs;id=floor(c);f=c-id;k=smoothstep(.34,.85,max(w.x,w.y));
  bool body=c.x>=0.&&c.x<floor(vU.z/cs.x+.01)&&topm>.9;
  cov=(b.x-a.x)*(b.y-a.y);win=body?mix(rAA(f,a,b,w),cov*(a.x>1.?0.:1.),k):0.;
  // 遠くでも窓明かりの粒が残るように、画面に合わせて粒の大きさを変える
  float lv=exp2(ceil(max(0.,log2(max(w.x,w.y)*2.2))));vec2 ig=floor(c/lv);vec3 hs=hash3(ig+vec2(sd*517.,dot(N,vec3(3.,0.,7.))*11.));
  float nf=uNight*smoothstep(.0,.02,win);on=gnd?1.:step(hs.x,lit)*(.55+.9*hs.y);if(lv>1.)on=mix(lit*.75,on,.62);lc=lampTone(hs.z);
  // 窓のくぼみ: 太陽の角度に合わせて縁の影が落ちる
  vec2 so=Lt.z>.02?Lt.xy/Lt.z*rec/cs:vec2(9.);float rs=win*(1.-(Lt.z>.02?rAA(f+so,a-w,b,w+.02):0.))*(1.-k);
  if(st==2.&&!gnd&&win>.01){ // ベランダ
    vec3 r=vec3(vt.xy,vt.z),p=vec3(f*cs,0.);vec3 bb=vec3(r.x>0.?cs.x:0.,r.y>0.?cs.y*.93:0.,rec),t=(bb-p)/(sign(r)*max(abs(r),1e-4));float m=min(t.x,min(t.y,t.z));vec3 q=p+r*m,qn=m==t.z?N:m==t.y?vec3(0.,-sign(r.y),0.):-T*sign(r.x);
    float gx=q.x/cs.x,dw=m==t.z?lAA(gx,.10,.88,w.x)*lAA(q.y,.05,2.05,px.y):0.;vec3 wc=base*(m==t.y&&r.y<0.?.45:.86);
    vec3 hp=q+Lt*(Lt.z<-.02?rec/-Lt.z:0.);vec3 sp=q-Lt*(q.z/min(-Lt.z,-.02)); // 奥まで日が入るか
    float se=Lt.z>.02?lAA((q.x+Lt.x/Lt.z*q.z)/cs.x,0.,1.,.02)*lAA(q.y+Lt.y/Lt.z*q.z,1.0,cs.y*.93,.05):0.;
    float ins=mix(1.,.42,q.z/rec)*(.55+.45*sat(q.y/cs.y));vec4 lm=lampAt(vP,N,h);float sh=sunShadow(vP,N);
    vec3 a0=(mix(uAmbG,uAmbS,.55)*(.25+.75*lm.a)*ins+uSunCol*se*sh*sat(dot(qn,uSunDir))+lm.rgb*ins*.8+flash(vP,N)*ins);
    vec3 ic=wc*a0;if(dw>0.){vec3 R=reflect(-V,N);vec3 cur=mix(vec3(.75,.72,.66),vec3(.5,.55,.58),hs.y);float cu=step(abs(gx-.5),.18+.2*hs.y);vec3 g=mix(vec3(.02,.025,.03),cur*.5*a0,cu);g+=nf*on*lc*mix(.95,.55,cu)*(cu>.5?cur:vec3(1.));float fr0=lAA(gx,.485,.505,w.x);g=mix(g,vec3(.3)*a0,fr0);g+=skyCol(R)*.06*(.3+.7*lm.a);ic=mix(ic,g,dw);}
    float slab=1.-lAA(f.y,.0,.93,w.y),rail=lAA(f.y*cs.y,.0,1.08,px.y);float bars=hs.y;float rk=fract(sd*9.7);
    float ra=rk<.45?1.:rk<.75?.42:mix(.42,step(.62,fract(vU.x*7.)),smoothstep(.1,.02,px.x));vec3 rc=rk<.45?alb*1.04:rk<.75?mix(ic,glass*.8+.1,.35):vec3(.13);
    vec3 fc=shade(vP,N,V,rk<.45?rc:rk<.75?glass*.55:rc,rk<.45?.8:.25,0.,1.,h,vec3(0.));ic=mix(ic,fc,rail*ra);
    vec3 av=shade(vP,N,V,alb,.8,0.,.9,h,vec3(0.));vec3 far=mix(av*.62,mix(ic,av,.4),.35)+nf*on*lc*.16;ic=mix(ic,far,k);col=mix(av,ic,win);
    gl_FragColor=vec4(fogged(col,vP),1.);return;
  }
  if(st==5.&&!gnd){float ln=lAA(f.x,.965,1.,w.x)+lAA(f.x,0.,.035,w.x);em+=ln*uNight*vec3(1.,.72,.42)*1.5*step(.35,fract(sd*5.3))*step(1.,topm);}
  if(gnd&&gt==1.&&win<.5){alb=mix(alb,vec3(.05),.0);}
  // 壁
  float sill=body?rAA(f,a-vec2(.03,.05),b+vec2(.03,.03),w)*(1.-k):0.;alb=mix(alb,fr,sill*(1.-win)*(st==1.||st==5.||gnd?1.:.7));
  if(!gnd&&(st==1.||st==5.||st==7.)){float jn=(1.-lAA(f.y,.012,.988,w.y))*(1.-k);alb*=1.-.35*jn;}
  if(st==3.&&!gnd){float bm=max(1.-lAA(f.x,.03,.97,w.x),1.-lAA(f.y,.05,.95,w.y))*(1.-k);alb=mix(alb,vec3(.11,.07,.045),bm*step(.5,fract(sd*3.7)));}
  if(topm<.9)alb*=1.12;ao=.5+.5*smoothstep(0.,2.2,v);alb*=.82+.18*smoothstep(0.,1.2,v);alb*=1.-.28*smoothstep(.52,.86,n1.g)*smoothstep(4.,0.,mod(topm,40.));
  vec3 wc=shade(vP,N,V,alb,mix(ro,.45,uWet*.5),0.,ao,h,em);col=wc;
  if(win>.003){
    vec3 Ng=N;if(st==0.||st==7.)Ng=normalize(N+(T*(hs.x-.5)+B*(hs.y-.5))*WOB*(1.-k));vec3 R=reflect(-V,Ng);float nv=sat(dot(V,Ng)),fr1=F0+(1.-F0)*pow(1.-nv,5.);
    vec4 lm=lampAt(vP,N,h);float sh=sunShadow(vP,N)*(1.-rs);
#ifdef LOW
    vec3 e=skyCol(R);vec3 g=vec3(.03)+glass*.04;float lv2=gnd&&gt<2.5?.9:nf*on*.55;g+=lc*lv2*(gnd?mix(.35,1.,uNight):1.);
#else
    float up=smoothstep(8.,40.,h);vec3 e=mix(probe(R,.02),skyCol(R),up*.75);
    float cl=texture2D(uNoise,R.xz/(abs(R.y)+.25)*.09+uTime*.0006).a;e=mix(e,e*(.72+.6*cl),up);
    vec3 g=glass*(uAmbS*.055*(.3+.7*lm.a)+uSunCol*sh*sat(Lt.z)*.035);
    float shp=gnd?(gt==1.?1.:gt==2.?.8:.3):0.;float bri=gnd?shp*mix(.34,.85,uNight):nf*on*.9;
    if(k<.98){vec3 rm=room(f,cs*vec2(1.,1.),dp,vt,hs.x+hs.y*3.+sd,gnd?vec3(1.,.88,.70):lc,1.,shop);
      float bl=gnd?0.:step(.55,hs.y)*step(f.y,b.y)*step(mix(.35,.9,hs.x),f.y+.08);vec3 cur=vec3(.7,.68,.62)*(uAmbS*.10+uSunCol*sh*sat(Lt.z)*.12+lc*nf*on*.45);
      vec3 inn=rm*(bri*1.15+uAmbS*.018);inn=mix(inn,cur,bl);
      float mu=(1.-lAA(fract(f.x*(gnd?2.:st==1.?2.:1.)),.02,.98,w.x*2.))*(st==0.?0.:1.);g=mix(g*.5+inn,fr*.5*(uAmbS*.3+lm.rgb),mu*(1.-k));}
    if(gnd&&st==3.&&gt==1.&&hash2(id+sd*61.)<.62){vec2 lt=vec2(f.x*9.,f.y*6.);vec2 lw=w*vec2(9.,6.);float ba=max(1.-lAA(fract(lt.x),.10,.90,lw.x),(1.-lAA(fract(lt.y),.06,.94,lw.y))*step(.35,f.y));vec3 pap=vec3(1.,.70,.38)*mix(.16,.52,uNight)*(.72+.4*n2.b)*(.6+.55*smoothstep(-.1,.55,f.y));g=mix(pap,vec3(.10,.055,.03)*(uAmbS*.5+lm.rgb+uSunCol*sh*sat(Lt.z)*.5),mix(ba,.24,smoothstep(.3,.9,max(lw.x,lw.y))));fr1*=.35;}
    if(k>.02){vec3 fa=glass*uAmbS*.05+lc*bri*.42;g=mix(g,fa,k);}
#endif
    e*=.35+.65*lm.a;e+=lm.rgb*.10;vec3 tint=st==0.?mix(glass*1.7,vec3(1.),pow(1.-nv,3.)):vec3(1.);
    vec3 H=normalize(uSunDir+V);float sg=pow(sat(dot(Ng,H)),900.)*24.*sh;g=g*(1.-fr1)+e*fr1*tint+uSunCol*sg*fr1+flash(vP,N)*.06;
    g*=1.-.45*rs*(1.-uNight);col=mix(wc,g,win);
  }
  gl_FragColor=vec4(fogged(col,vP),1.);
}`;
export const buildingMat = pair(bldVS, bldFS);
export const loftMat = pair(bldVS, bldFS, { defines: { LOFT: 1, SHB: '5.5' }, side: THREE.DoubleSide });

// ---------------------------------------------------------------- 路面（街の平面）
const flatVS = /* glsl */`varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const WETF = /* glsl */`
// 濡れた路面: 平面反射を縦にのばしてにじませる
vec3 wetRefl(vec3 P,vec3 N,float ro){
#ifdef LOW
  return vec3(0.);
#else
  vec4 c=uReflVP*vec4(P,1.);vec2 u=c.xy/c.w*.5+.5;float L=length(P-cameraPosition);u+=N.xz*(.030+.9/(L+8.));
  float l=1.4+ro*4.2;float s=(.014+ro*.12)*min(1.,18./L+.35);
  vec3 a=textureLod(uRefl,u,l).rgb*.34+textureLod(uRefl,u+vec2(0.,-s),l+.4).rgb*.27+textureLod(uRefl,u+vec2(0.,s),l+.4).rgb*.22+textureLod(uRefl,u+vec2(0.,-s*2.2),l+1.).rgb*.17;
  return a;
#endif
}
float puddle(vec3 P,float e){float n=texture2D(uNoise,P.xz*.011).r*.62+texture2D(uNoise,P.zx*.045).b*.38;return smoothstep(.60,.44,n-.10*e-(uWet-.55)*.42)*smoothstep(.12,.4,uWet);}
vec3 rainN(vec3 P){ // 雨粒の波紋
  if(uRain<.02)return vec3(0.);vec3 o=vec3(0.);for(int i=0;i<2;i++){vec2 q=P.xz*(1.7+float(i)*.9)+float(i)*7.3,g=floor(q),f=fract(q)-.5;vec3 h=hash3(g);float t=fract(uTime*(1.1+h.z*.5)+h.x);vec2 d=f-(h.xy-.5)*.5;float r=length(d),w=sin((r-t*.42)*46.)*exp(-abs(r-t*.42)*26.)*(1.-t);o.xz+=d/(r+.02)*w;}return o*uRain*.55;
}
vec3 road(vec3 P,vec3 V,vec3 alb,float mark,float edge,float h,vec3 em){
  vec4 a=texture2D(uNrm,P.xz*.55),b=texture2D(uNoise,P.xz*.07),d=texture2D(uNoise,P.xz*.9);float L=length(P-cameraPosition);
  float pd=puddle(P,edge),wt=sat(uWet*1.15);float ns=.24*smoothstep(46.,5.,L);vec3 N=normalize(vec3((a.r-.5)*ns*(1.-mark*.5),1.,(a.g-.5)*ns));
  alb*=mix(1.,.80+.42*d.g,smoothstep(70.,12.,L));N=normalize(mix(N,vec3(0.,1.,0.),pd*.96)+rainN(P)*(.35+pd));
  float ro=mix(mix(.88,.42,wt),.05,pd)+.10*b.b*(1.-pd);alb*=mix(1.,.52,max(wt*.8,pd));
  vec3 c=shade(P,N,V,alb,max(ro,.16),0.,1.,h,em);float nv=sat(dot(N,V)),F=.02+.98*pow(1.-nv,5.);
  float k=(mix(.06,1.,pd)+wt*.20*(1.-pd))*uReflOn*smoothstep(260.,120.,L);vec3 rf=min(wetRefl(P,N,mix(.8,.10,pd)),vec3(3.));
  float w=sat(F*1.05+.03)*k*.8;return mix(c,rf,sat(w))+rf*wt*.028*k;
}
`;
export const groundMat = pair(flatVS, WETF + /* glsl */`
varying vec3 vP;uniform highp sampler2D uLUT;
float bd(float p,float a,float b,float w){return sat((p-a)/w+.5)*sat((b-p)/w+.5);}
void main(){
  vec3 V=normalize(cameraPosition-vP);vec2 px=max(fwidth(vP.xz),vec2(1e-4));
  vec4 n=texelFetch(uLUT,ivec2(int(vP.x+512.),0),0),e=texelFetch(uLUT,ivec2(int(vP.z+512.),1),0);
  float dx=vP.x-n.x,dz=vP.z-e.x,ax=abs(dx),az=abs(dz);bool iN=ax<n.y&&vP.z<304.,iE=az<e.y;
  vec4 a=texture2D(uNoise,vP.xz*.013),b=texture2D(uNoise,vP.xz*.11);
  vec3 alb=vec3(.082,.086,.092)*(.70+.62*a.r)*(.86+.28*b.b);float mk=0.,ed=9.;
  float yel=0.;
  if(vP.z>299.5){ // 港のコンクリート
    vec2 g=vP.xz/6.;vec2 f=abs(fract(g)-.5);float j=smoothstep(.5-.012-px.x*.12,.5,max(f.x,f.y));alb=vec3(.25,.25,.24)*(.7+.5*a.b)*(.85+.3*b.r)*(1.-.4*j);
    float ln=bd(abs(vP.z-372.),2.6,2.75,px.y)+bd(abs(vP.z-326.),3.4,3.55,px.y);mk=ln*.8;yel=1.;float hz=bd(vP.z,416.6,417.6,px.y);yel=max(yel,hz);mk=max(mk,hz*step(.5,fract((vP.x+vP.z)*.5)));ed=2.;
  }else if(iN||iE){
    bool X=iN&&iE;bool ns=iN&&!iE;
    float l=ns?dx:dz,s=ns?vP.z:vP.x,g=ns?az-e.y:ax-n.y,hw=ns?n.y:e.y,ln=ns?n.z:e.z,md=ns?n.w:e.w;float wl=ns?px.x:px.y,ws=ns?px.y:px.x,al=abs(l);
    if(X){ed=6.;float c=bd(abs(max(ax/n.y,az/e.y)-.5),0.,.0,1.);alb*=.96;float rr=length(vP.xz-vec2(n.x,e.x));alb*=1.-.18*bd(rr,3.,5.5,1.6);}
    else{
      ed=hw-al;float lc=md>0.?3.6:1.9,m=0.;
      float wt=min(abs(al-lc-.75),abs(al-lc+.75));if(ln>1.5)wt=min(wt,min(abs(al-lc-3.4-.75),abs(al-lc-3.4+.75)));alb*=1.-.22*smoothstep(.55,.0,wt);
      float side=ns?-sign(dz):sign(dx);bool inc=(ns?dx*-dz>0.:dz*-dx<0.); // 進入側（左側通行）
      if(g>1.2&&g<5.0){float z=abs(fract(l/.95)-.5);m=sat((z-.235)/(wl/.95)+.5)*bd(g,1.35,4.75,ws)*step(al,hw-.35);if(wl>.6)m=.5*bd(g,1.35,4.75,ws);}
      else{
        if(g>5.0){
          if(ln<1.5){float ds=ns?1.:1.;m=bd(al,-1.,.07,wl)*step(fract(s/10.),.5);yel=0.;m=max(m,bd(al,3.62,3.76,wl));}
          else if(md>0.){m=bd(abs(al-md-.45),-1.,.07,wl);m=max(m,bd(al,5.23,5.37,wl)*step(fract(s/10.),.5));m=max(m,bd(al,8.75,8.9,wl));}
          else{m=bd(abs(al-.16),-1.,.055,wl);yel=1.;float q=max(bd(al,3.53,3.67,wl)*step(fract(s/10.),.5),bd(al,7.05,7.2,wl));if(q>m){m=q;yel=0.;}}
          if(g<30.&&ln>1.5&&yel<.5)m=max(m,0.);
        }
        if(inc&&g>6.0&&g<6.5&&al>md+.2&&al<hw-.6){m=max(m,bd(g,6.05,6.45,ws));yel=0.;}
      }
      m*=.60+.45*smoothstep(.30,.62,b.r+.25*a.b);mk=m*smoothstep(1.4,.3,min(wl,ws)*.8);
    }
    // 補修跡とひび
    vec2 pc=floor(vP.xz/vec2(7.,9.));vec3 ph=hash3(pc);vec2 pf=(fract(vP.xz/vec2(7.,9.))-.5)*vec2(7.,9.)-(ph.xy-.5)*3.;float pt=step(.80,ph.z)*bd(abs(pf.x),-1.,.6+ph.x*1.3,px.x+.03)*bd(abs(pf.y),-1.,.8+ph.y*2.,px.y+.03);alb*=1.-.26*pt;
    float cr=abs(texture2D(uNoise,vP.xz*.028).b-.5);alb*=1.-.45*smoothstep(.012,.0,cr)*smoothstep(.5,.62,a.g)*smoothstep(50.,10.,length(vP-cameraPosition));
    alb*=1.-.30*smoothstep(.9,.0,ed);
  }
  alb=mix(alb,yel>.5?vec3(.72,.46,.07):vec3(.70,.71,.70),mk*.86);
  gl_FragColor=vec4(fogged(road(vP,V,alb,mk,sat(ed*.4),0.,vec3(0.)),vP),1.);
}`, { uniforms: { uLUT: { value: null } } });

// 曲線の道路（高速・峠・ランプ）
export const ribbonMat = pair(/* glsl */`
attribute vec4 rd;varying vec3 vP,vN;varying vec4 vR;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normal;vR=rd;gl_Position=projectionMatrix*viewMatrix*w;}`, WETF + /* glsl */`
varying vec3 vP,vN;varying vec4 vR; // 横位置, 縦位置, 半幅, 種類(0高速 1峠 2ランプ 3構造物)
float bd(float p,float a,float b,float w){return sat((p-a)/w+.5)*sat((b-p)/w+.5);}
void main(){
  CLIP
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);float l=vR.x,s=vR.y,hw=vR.z,al=abs(l),wl=max(fwidth(l),1e-4);vec4 a=texture2D(uNoise,vP.xz*.013),b=texture2D(uNoise,vP.xz*.11);
  if(vR.w>2.5){vec3 q=vec3(.47,.47,.46)*(.72+.42*a.b)*(.85+.25*b.r);q*=1.-.35*smoothstep(.45,.75,texture2D(uNoise,vec2(s*.12,vP.y*.02)).r);vec3 c=shade(vP,N,V,q,.85,0.,1.,N.y<-.5?-30.:60.,vec3(0.));gl_FragColor=vec4(fogged(c,vP),1.);return;}
  vec3 alb=vec3(.086,.088,.094)*(.72+.58*a.r)*(.86+.28*b.b);float m=0.,y=0.;
  if(vR.w<.5){m=max(bd(abs(al-.22),-1.,.075,wl),0.);y=1.;float q=max(bd(al,3.78,3.93,wl)*step(fract(s/16.),.45),bd(al,7.35,7.55,wl));if(q>m){m=q;y=0.;}alb*=1.-.2*smoothstep(.6,.0,min(abs(abs(al-2.1)-.75),abs(abs(al-5.7)-.75)));}
  else if(vR.w<1.5){m=bd(al,-1.,.075,wl);y=1.;float q=bd(al,hw-.42,hw-.27,wl);if(q>m){m=q;y=0.;}alb*=1.-.24*smoothstep(.6,.0,abs(abs(al-2.2)-.75));}
  else{m=bd(al,hw-.5,hw-.36,wl);m=max(m,bd(al,-1.,.07,wl)*step(fract(s/8.),.5));}
  m*=.6+.45*smoothstep(.3,.62,b.r);alb=mix(alb,y>.5?vec3(.72,.46,.07):vec3(.7,.71,.7),m*.86);
  vec4 g=texture2D(uNrm,vP.xz*.55);float L=length(vP-cameraPosition);N=normalize(N+vec3(g.r-.5,0.,g.g-.5)*.22*smoothstep(46.,5.,L));float pd=puddle(vP,1.)*.7;
  alb*=mix(1.,.55,max(uWet*.8,pd));vec3 c=shade(vP,N,V,alb,mix(mix(.85,.42,uWet),.1,pd),0.,1.,vR.w==1.?0.:60.,vec3(0.));
  if(vR.w!=1.){vec4 lm=texture2D(uLM,(vP.xz-uLMx.xy)*uLMx.z);c+=alb*0.*lm.rgb;}
  gl_FragColor=vec4(fogged(c,vP),1.);
}`);

// ---------------------------------------------------------------- 歩道・街区の地面
export const slabMat = pair(/* glsl */`
attribute vec4 rc;attribute vec3 ry;varying vec3 vP,vN;flat varying vec4 fR;flat varying vec3 fY;
void main(){vP=position;vN=normal;fR=rc;fY=ry;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, WETF + /* glsl */`
varying vec3 vP,vN;flat varying vec4 fR;flat varying vec3 fY; // rc: 中心xz,半サイズ / ry: 角丸,歩道幅,種類
float bd(float p,float a,float b,float w){return sat((p-a)/w+.5)*sat((b-p)/w+.5);}
void main(){
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);vec2 q=abs(vP.xz-fR.xy)-fR.zw+fY.x;float d=-(length(max(q,0.))+min(max(q.x,q.y),0.)-fY.x);
  vec2 px=max(fwidth(vP.xz),vec2(1e-4));float w=max(px.x,px.y);vec4 a=texture2D(uNoise,vP.xz*.017),b=texture2D(uNoise,vP.xz*.13);float ty=fY.z,L=length(vP-cameraPosition);
  vec3 alb;float ro=.85;
  if(N.y<.5||d<.22){alb=vec3(.42,.42,.41)*(.75+.4*b.r);}
  else if(d<fY.y){ // 舗装
    float fade=smoothstep(.35,.06,w);vec2 g;float j;
    if(ty==2.||ty==5.){g=vP.xz/vec2(.9,.9);vec2 f=abs(fract(g)-.5);j=smoothstep(.485,.5,max(f.x,f.y));alb=mix(vec3(.40,.385,.36),vec3(.31,.30,.29),step(.72,hash2(floor(g))));}
    else if(ty==4.){g=vP.xz/vec2(.7,.35);g.x+=.5*mod(floor(g.y),2.);vec2 f=abs(fract(g)-.5);j=smoothstep(.45,.5,max(f.x,f.y));alb=vec3(.29,.265,.24)*(.78+.44*hash2(floor(g)));}
    else{g=vP.xz/vec2(.3,.6);g.x+=.5*mod(floor(g.y),2.);vec2 f=abs(fract(g)-.5);j=smoothstep(.45,.5,max(f.x,f.y));alb=vec3(.355,.34,.325)*(.82+.32*hash2(floor(g)));}
    alb=mix(vec3(.34,.33,.315),alb*(1.-.45*j),fade);
    if(fY.y>3.&&ty!=5.){float t=bd(d,1.55,1.95,w);vec2 f=fract(vP.xz/.2)-.5;float dt=smoothstep(.36,.22,length(f))*smoothstep(.09,.03,w);alb=mix(alb,vec3(.62,.44,.10)*(.82+.4*dt),t*.92);} // 点字ブロック
    alb*=.72+.5*a.r;
  }else{
    if(ty==1.){float gr=smoothstep(.50,.62,a.b+.15*b.r);alb=mix(vec3(.30,.29,.27)*(.75+.4*b.r),vec3(.075,.115,.035)*(.7+.7*b.g),gr);}
    else if(ty==3.){vec2 p=vP.xz-fR.xy;float pa=min(abs(p.x+sin(p.y*.08)*5.),abs(p.y+16.+sin(p.x*.07)*4.));float ph=smoothstep(1.7,1.5,pa)*step(12.,fR.z);vec3 gs=vec3(.075,.125,.035)*(.62+.8*b.g)*(.7+.6*a.r);alb=mix(gs,vec3(.40,.34,.26)*(.75+.4*b.r),ph);ro=.92;}
    else if(ty==5.){float r=length(vP.xz-fR.xy);float rg=step(.5,fract(r/7.));alb=mix(vec3(.36,.30,.24),vec3(.29,.25,.215),rg)*(.72+.5*a.r)*(.85+.3*b.b);}
    else if(ty==4.){vec2 g=vP.xz/vec2(1.1,.55);g.x+=.5*mod(floor(g.y),2.);vec2 f=abs(fract(g)-.5);float j=smoothstep(.46,.5,max(f.x,f.y));alb=vec3(.25,.235,.22)*(.72+.5*hash2(floor(g)))*(1.-.4*j*smoothstep(.3,.05,w));}
    else if(ty==7.){vec2 g=vec2(vP.x/2.6+hash1(floor(vP.z/.16))*3.,vP.z/.16);vec2 f=abs(fract(g)-.5);float fd=smoothstep(.09,.02,w);alb=vec3(.30,.215,.145)*(.70+.55*mix(.5,hash2(floor(g)),fd))*(.8+.35*b.r)*(1.-.6*fd*smoothstep(.40,.5,f.y))*(1.-.5*fd*smoothstep(.490,.5,f.x));}
    else if(ty==6.)alb=vec3(.24,.24,.235)*(.68+.55*a.b)*(.85+.3*b.r);
    else{alb=vec3(.20,.20,.20)*(.7+.55*a.r)*(.86+.3*b.b);if(ty==0.){float ln=bd(abs(fract(vP.x/2.7)-.5)*2.7,1.29,1.36,px.x)*step(abs(vP.z-fR.y),5.);alb=mix(alb,vec3(.6),ln*.6);}}
  }
  if(N.y<.5){gl_FragColor=vec4(fogged(shade(vP,N,V,alb,.8,0.,.7,0.,vec3(0.)),vP),1.);return;}
  bool gs=ty==3.&&d>=fY.y;if(gs){vec4 nn=texture2D(uNrm,vP.xz*.35);gl_FragColor=vec4(fogged(shade(vP,normalize(vec3(nn.r-.5,1.5,nn.g-.5)),V,alb,.9,0.,1.,0.,vec3(0.)),vP),1.);return;}
  gl_FragColor=vec4(fogged(road(vP,V,alb,0.,sat(d*.5)+.4,0.,vec3(0.)),vP),1.);
}`);

// ---------------------------------------------------------------- 地形
export const terrainMat = pair(/* glsl */`varying vec3 vP,vN;void main(){vP=position;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, /* glsl */`
varying vec3 vP,vN;void main(){
  CLIP
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);float L=length(vP-cameraPosition);vec4 a=texture2D(uNoise,vP.xz*.0061),b=texture2D(uNoise,vP.xz*.057),c=texture2D(uNoise,vP.xz*.41);
  float sl=1.-N.y,near=smoothstep(90.,10.,L);
  vec3 gr=mix(vec3(.070,.105,.030),vec3(.125,.135,.045),smoothstep(.35,.65,a.r+.2*b.r-.1))*(.62+.75*b.g)*mix(1.,.65+.7*c.g,near);
  vec3 fo=vec3(.050,.062,.026)*(.6+.8*b.r),rk=vec3(.23,.21,.185)*(.55+.8*b.b)*mix(1.,.7+.6*c.b,near),sd=vec3(.47,.395,.285)*(.86+.22*b.r)*mix(1.,.90+.2*c.g,near);
  float hh=vP.y;vec3 al=mix(gr,fo,smoothstep(2.,14.,hh)*.75);al=mix(al,rk,smoothstep(.22,.42,sl+.12*(b.b-.5)));
  float beach=smoothstep(302.,306.,vP.z)*step(vP.x,62.);float sa=max(beach,smoothstep(-.35,-.75,hh+.35*(b.r-.5)));al=mix(al,sd,sa);
  float wet=smoothstep(-.95,-1.5,hh+.12*sin(uTime*.5+vP.x*.05))*sa;al*=1.-.45*wet;
  vec4 nn=texture2D(uNrm,vP.xz*.23);N=normalize(N+vec3(nn.r-.5,0.,nn.g-.5)*.42*near*(1.-wet)*(1.-.6*sa));
  if(sa>.5){float rp=texture2D(uNrm,vP.xz*vec2(.11,.17)).b-.5;N=normalize(N+vec3(rp*.35,0.,rp*.5)*near*(1.-wet));}
  gl_FragColor=vec4(fogged(shade(vP,N,V,al,mix(.93,.18,wet),0.,1.,0.,vec3(0.)),vP),1.);
}`);

// ---------------------------------------------------------------- 海
export const waterMat = mk(/* glsl */`varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`, /* glsl */`
varying vec3 vP;uniform sampler2D uHgt;uniform vec4 uHx;
vec2 wv(vec2 p,float s,vec2 d){return texture2D(uNrm,p*s+d*uTime).ba-.5;}
void main(){
  vec3 V=cameraPosition-vP;float L=length(V);V/=L;
  vec2 hu=(vP.xz-uHx.xy)*uHx.z;float g=texture2D(uHgt,hu).r*16.-14.,in1=step(0.,hu.x)*step(hu.x,1.)*step(0.,hu.y)*step(hu.y,1.);float dep=mix(14.,max(0.,-1.6-g),in1);
  float fd=1./(1.+L*.0035);vec2 n=(wv(vP.xz,.021,vec2(.006,.009))*1.+wv(vP.zx,.047,vec2(-.011,.008))*.8*fd+wv(vP.xz,.13,vec2(.021,.017))*.7*smoothstep(160.,20.,L))*(.55+.45*smoothstep(0.,4.,dep));
  vec3 N=normalize(vec3(n.x*.62*fd,1.,n.y*.62*fd));float nv=sat(dot(N,V)),F=.02+.98*pow(1.-nv,5.);vec3 R=reflect(-V,N);R.y=abs(R.y)+.01;
  vec3 sk=skyCol(normalize(R));float cl=texture2D(uNoise,R.xz/(R.y+.2)*.075+uTime*.0004).a;sk=mix(sk,sk*(.7+.75*cl),.55);
  vec4 c=uReflVP*vec4(vP.x,0.,vP.z,1.);vec2 u=c.xy/c.w*.5+.5+N.xz*vec2(.16,.20)*fd;vec2 eg=smoothstep(vec2(0.),vec2(.06),u)*smoothstep(vec2(1.),vec2(.94),u);
  vec4 rf=textureLod(uRefl,u,1.+min(L*.008,2.));vec3 e=mix(sk,rf.rgb,uReflOn*eg.x*eg.y);
  vec3 deep=vec3(.006,.040,.060),shal=vec3(.05,.24,.24);vec3 body=mix(shal,deep,1.-exp(-dep*.42))*(uAmbS*1.05+uSunCol*sat(uSunDir.y)*.55);
  vec4 lm=texture2D(uLM,(vP.xz-uLMx.xy)*uLMx.z);body+=lm.rgb*lm.rgb*uNight*.22;
  vec3 H=normalize(uSunDir+V);float sp=pow(sat(dot(N,H)),380.)*9.+pow(sat(dot(N,H)),60.)*.22;float spk=texture2D(uNoise,vP.xz*.31+uTime*.05).g;
  vec3 col=mix(body,e,F*.92+.03)+uSunCol*sp*(.35+1.3*spk);col+=uFlC*pow(sat(dot(N,normalize(normalize(uFlP-vP)+V))),50.)*2.;
  float fl=texture2D(uNoise,vP.xz*.045+vec2(uTime*.006,0.)).b,wl=.5+.5*sin(uTime*.55-dep*3.+fl*5.);float fm=smoothstep(.95,.05,dep)*smoothstep(.42,.72,fl+.35*wl)*in1;fm=max(fm,smoothstep(.13,.0,dep)*in1*.8);
  col=mix(col,vec3(.82)*(uAmbS+uSunCol*sat(uSunDir.y)*.8+lm.rgb*lm.rgb*uNight),fm*.8);
  float al=mix(1.,smoothstep(0.,1.1,dep)*.9+.08,in1);al=max(al,max(fm*.85,F));gl_FragColor=vec4(fogged(col,vP),al);
}`, { uniforms: { uHgt: { value: null }, uHx: { value: new THREE.Vector4() } }, transparent: true, depthWrite: false });

// ---------------------------------------------------------------- 空
export const skyMat = pair(/* glsl */`varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*900.,1.);gl_Position=p.xyww;}`, /* glsl */`
varying vec3 vD;uniform float uStar;
void main(){
  vec3 d=normalize(vD),c=skyCol(d);float s=dot(d,uDisc),y=d.y;
#ifndef LOW
  if(uStar>.01&&y>0.){vec3 q=d*190.;vec3 i=floor(q),f=fract(q)-.5;float h=hash2(i.xy+i.z*17.3);float tw=.6+.4*sin(uTime*(1.+h*3.)+h*40.);c+=uStar*step(.9965,h)*smoothstep(.34,.0,length(f))*tw*(.5+1.5*hash1(h*91.))*smoothstep(0.,.25,y);
    float mw=texture2D(uNoise,d.xz*.55+.3).a*texture2D(uNoise,d.zx*1.7).r;c+=uStar*vec3(.05,.06,.10)*smoothstep(.22,.55,mw)*smoothstep(.1,.5,y);}
#endif
  float sd=smoothstep(.99952,.99978,s);c+=uDiscCol*sd;
  if(y>.004){ // 雲
    vec2 p=d.xz/(y+.10);vec2 w=vec2(uTime*.0011,uTime*.0005);float n=texture2D(uNoise,p*.040+w).a*.62+texture2D(uNoise,p*.13+w*1.8).a*.26+texture2D(uNoise,p*.41+w*2.6).b*.12;
    float cv=mix(.74,.36,uCloud),k=smoothstep(cv,cv+.24,n);
    if(k>0.){vec2 ld=normalize(uDisc.xz+1e-3)*.05*(1.2-abs(uDisc.y));float n2=texture2D(uNoise,(p+ld*6.)*.040+w).a*.62+texture2D(uNoise,(p+ld*3.)*.13+w*1.8).a*.26+.06;float sh=sat(.5+(n-n2)*3.4);
      float g=pow(sat(s*.5+.5),6.);vec3 lit=uSunCol*(.17+.36*g)+uAmbS*.62,dk=uAmbS*.52+uHor*.18;vec3 cc=mix(dk,lit,sh*(1.-.35*k));cc+=uSunCol*pow(sat(s),40.)*.5*(1.-k);cc=mix(cc,c,exp(-y*7.)*.75);cc+=uFlC*.15;
      cc=mix(cc,uAmbS*.42+uHor*.2,uRain*.7);c=mix(c,cc,k*.94*smoothstep(.0,.09,y));}
  }
  gl_FragColor=vec4(c,1.);
}`, { uniforms: { uStar: { value: 0 } }, side: THREE.BackSide, depthWrite: false });
skyMat.depthFunc = THREE.LessEqualDepth; skyMat.userData.low.depthFunc = THREE.LessEqualDepth;

// ---------------------------------------------------------------- 小物（頂点カラー）
// 色 color, mt=(粗さ, 金属, 発光, 特殊)  特殊: 1=個体色で染める 2=点滅 3=夜だけ光る 4=個体色で夜光る
const propVS = INST + /* glsl */`
attribute vec3 color;attribute vec4 mt;
#ifdef USE_INSTANCING
attribute vec4 iT;
#endif
varying vec3 vP,vN,vC;varying vec4 vM;varying float vH;uniform float uTime,uSig;
void main(){
  vec4 T=vec4(1.);
#ifdef USE_INSTANCING
  T=iT;
#endif
  vec3 p=position;
#ifdef FLAG
  p.z+=sin(uTime*3.+p.y*2.+IM[3].x)*max(0.,p.x)*.22;
#endif
  vec4 w=modelMatrix*IM*vec4(p,1.);vP=w.xyz;mat3 m=mat3(modelMatrix)*mat3(IM);vec3 s=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));vN=normalize(m*(normal/s));
  float k=mt.w;vC=color*((k>.5&&k<1.5)||(k>3.5&&k<4.5)?T.rgb:vec3(1.));vM=mt;if(k>1.5&&k<2.5)vM.z*=step(.5,fract(uTime*.5+T.w*7.));if(k>4.5){float q=fract(uSig+(T.w>.5?.5:0.)),st=q<.40?5.:q<.46?6.:7.;vM.z=abs(k-st)<.1?5.5:.03;vM.w=0.;}vH=max(0.,position.y);
#ifdef GEAR
  vH=1.5;
#endif
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const propFS = /* glsl */`
varying vec3 vP,vN,vC;varying vec4 vM;varying float vH;
void main(){
  CLIP
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
#ifdef DSIDE
  if(!gl_FrontFacing)N=-N;
#endif
  float e=vM.z*(vM.w>2.5?uNight:1.);vec3 al=vC;
#ifndef LOW
#ifdef GEAR
  vec4 n=texture2D(uNoise,(vP.xz+vP.y*.7)*.23);al*=.945+.10*n.b;
#else
  vec4 n=texture2D(uNoise,(vP.xz+vP.y*.7)*.35);al*=.84+.3*n.b;
#endif
#endif
  vec3 c=shade(vP,N,V,al,mix(vM.x,vM.x*.55,uWet*step(.3,N.y)),vM.y,.55+.45*smoothstep(-.1,.7,vH),min(vH,3.),vC*e);
  gl_FragColor=vec4(fogged(c,vP),1.);
}`;
export const propMat = pair(propVS, propFS);
export const propMat2 = pair(propVS, propFS, { side: THREE.DoubleSide, defines: { DSIDE: 1 } });
export const gearMat = pair(propVS, propFS, { side: THREE.DoubleSide, defines: { DSIDE: 1, GEAR: 1 } });
export const flagMat = pair(propVS, propFS, { side: THREE.DoubleSide, defines: { DSIDE: 1, FLAG: 1 } });

// ---------------------------------------------------------------- 看板（文字アトラス）
export const signMat = pair(INST + /* glsl */`
attribute vec4 iR;attribute vec2 iE;attribute float face;varying vec3 vP,vN;varying vec2 vT;varying float vF,vE;flat varying float fV;
void main(){vec4 w=IM*vec4(position,1.);vP=w.xyz;mat3 m=mat3(IM);vN=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));vF=face;vT=iR.xy+uv*iR.zw;vE=iE.x;fV=iE.y;gl_Position=projectionMatrix*viewMatrix*w;}`, /* glsl */`
uniform sampler2D uAtlas;varying vec3 vP,vN;varying vec2 vT;varying float vF,vE;flat varying float fV;
void main(){
  CLIP
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
  if(vF<.5){gl_FragColor=vec4(fogged(shade(vP,N,V,vec3(.09,.09,.095),.5,.3,1.,vP.y,vec3(0.)),vP),1.);return;}
  vec3 t=texture2D(uAtlas,vT).rgb;t*=t;float fl=1.-.75*step(.985,fV)*step(.6,fract(sin(floor(uTime*11.)*12.9)*437.5));
  vec3 e=t*vE*uNight*fl;gl_FragColor=vec4(fogged(shade(vP,N,V,t*.8,.35,0.,1.,vP.y,e),vP),1.);
}`, { uniforms: { uAtlas: { value: null } } });

// 大型ビジョン（オリジナルの映像）
const visionMk = u => pair(/* glsl */`varying vec2 vT;varying vec3 vP;void main(){vT=uv;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`, /* glsl */`
varying vec2 vT;varying vec3 vP;uniform float uKind;uniform sampler2D uAtlas;uniform vec4 uRect;
float fish(vec2 p,float t){p.y+=.02*sin(p.x*14.+t*9.);float b=length(p*vec2(1.,2.3))-.075;vec2 q=p-vec2(-.095,0.);float tl=max(abs(q.y)-(-q.x+.012)*.9,max(q.x-.01,-q.x-.055));return min(b,tl);}
void main(){
  CLIP
  vec2 u=vT;float T=mod(uTime+uKind*7.,24.);vec3 c;
  if(T<9.){vec2 p=u*vec2(1.7,1.);c=mix(vec3(.00,.10,.22),vec3(.02,.42,.52),u.y+.18*sin(p.x*5.+uTime*.6)*sin(p.y*7.-uTime*.4));c+=.35*pow(sat(texture2D(uNoise,p*.35+uTime*.02).b*1.35-.25),3.);
    for(int i=0;i<7;i++){float f=float(i),h=hash1(f+uKind*9.),s=mix(.6,1.5,hash1(f*3.1)),x=fract(h+uTime*.045*s)*2.3-.3;vec2 q=(p-vec2(x,.14+.12*f+.05*sin(uTime*.9+f)))/s;float d=fish(q,uTime+f);vec3 fc=i%3==0?vec3(1.,.28,.12):i%3==1?vec3(1.,.86,.72):vec3(1.,.55,.12);c=mix(c,fc*1.3,smoothstep(.006,-.004,d));}}
  else if(T<16.){vec2 g=vec2(.5)+(u-.5)*vec2(1.7,1.);c=vec3(.035,.02,.09);for(int i=0;i<4;i++){float f=float(i),t=fract(uTime*.45+f*.27),s=floor(uTime*.45+f*.27);vec2 o=vec2(hash1(s*3.1+f)*1.5-.25,.45+.4*hash1(s*1.7+f*2.));vec2 q=g-o;float r=length(q),a=atan(q.y,q.x);float rr=.36*(1.-exp(-t*4.));float ray=pow(abs(cos(a*9.)),24.);c+=(.5+.5*cos(vec3(0.,2.1,4.2)+s*2.+f))*ray*smoothstep(.05,.0,abs(r-rr*.85))*(1.-t)*3.4;c+=vec3(1.)*exp(-r*50.)*(1.-t);}}
  else c=pow(texture2D(uAtlas,uRect.xy+u*uRect.zw).rgb,vec3(2.));
  vec2 lp=u*vec2(220.,128.);float w=max(fwidth(lp.x),fwidth(lp.y));vec2 lf=abs(fract(lp)-.5);float led=mix(1.,smoothstep(.5,.34,max(lf.x,lf.y))*1.55,smoothstep(.55,.2,w));
  float b=mix(1.35,2.3,uNight);gl_FragColor=vec4(fogged(c*led*b+.02*uAmbS,vP),1.);
}`, { uniforms: u });
export const visionMat = (kind, rect) => visionMk({ uKind: { value: kind }, uAtlas: signMat.uniforms.uAtlas, uRect: { value: new THREE.Vector4(...rect) } });

// ---------------------------------------------------------------- 木の葉
const leafVS = INST + /* glsl */`
attribute vec3 cen;attribute vec4 iT;varying vec3 vP,vN;varying vec2 vT;varying float vA;varying vec3 vC;varying float vG;uniform float uTime;
void main(){
  vG=cen.y;vec3 p=position;float ph=IM[3].x*.3+IM[3].z*.2;float sw=.055*sin(uTime*1.25+ph+cen.y*.4)+.03*sin(uTime*2.7+ph*2.+cen.x*3.);p.x+=sw*cen.y*.35;p.z+=sw*cen.y*.22;p+=normal*.05*sin(uTime*4.+cen.x*9.+cen.z*7.);
  vec4 w=IM*vec4(p,1.);vP=w.xyz;vN=normalize(mat3(IM)*normal);vT=uv;vA=cen.z>90.?1.:.42+.58*smoothstep(.0,1.,length(cen-vec3(0.,iT.w,0.))*.42);vC=iT.rgb;gl_Position=projectionMatrix*viewMatrix*w;
}`;
const leafFS = /* glsl */`
uniform sampler2D uLeaf;varying vec3 vP,vN,vC;varying vec2 vT;varying float vA,vG;
void main(){
  CLIP
  vec4 t=texture2D(uLeaf,vT);float a=t.a;
#ifdef A2C
  a=sat((a-.42)/max(fwidth(a),1e-3)+.5);if(a<.02)discard;
#else
  if(a<.42)discard;
#endif
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);vec3 al=vC*(.55+.9*t.r)*(vA>.99?mix(.16,.62,vG):1.);float nl=dot(N,uSunDir),sh=sunShadow(vP,N.y>-.3?normalize(N+uSunDir*1.2):N);
  vec4 lm=lampAt(vP,N,0.);float bk=pow(sat(dot(-V,uSunDir)),3.);
  vec3 c=al*((uSunCol*(sat(nl*.6+.4)*.70+bk*.62*vec3(1.,1.02,.5)))*sh*vA+mix(uAmbG,uAmbS,N.y*.4+.6)*(.3+.7*lm.a)*vA*1.05+lm.rgb*.42*(.5+.5*vA)*(1.-.35*N.y)+flash(vP,N)+headLight(vP,V)*.8);
  c+=pow(sat(dot(reflect(-V,N),uSunDir)),18.)*.05*uSunCol*sh;gl_FragColor=vec4(fogged(c,vP),a);
}`;
export const leafU = { uLeaf: { value: null } };
export const leafMat = pair(leafVS, leafFS, { uniforms: leafU, side: THREE.DoubleSide, defines: { A2C: 1 }, a2c: true });
// 4倍のアンチエイリアスがないときは、ふちを切り抜きに切り替える
export function leafMode(msaa) { const on = msaa >= 4; if (!!leafMat.defines.A2C === on) return; if (on) leafMat.defines.A2C = 1; else delete leafMat.defines.A2C; leafMat.alphaToCoverage = on; leafMat.needsUpdate = true; }

// ---------------------------------------------------------------- 影の描き込み
const dfs = `void main(){gl_FragColor=vec4(1.);}`;
export const depthMat = new THREE.ShaderMaterial({ vertexShader: INST + `void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*IM*vec4(position,1.);}`, fragmentShader: dfs, side: THREE.DoubleSide, colorWrite: false });
export const leafDepthMat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, ...leafU }, vertexShader: leafVS.replace('varying vec3 vP,vN;', 'varying vec3 vP,vN;'), fragmentShader: `uniform sampler2D uLeaf;varying vec2 vT;void main(){if(texture2D(uLeaf,vT).a<.42)discard;gl_FragColor=vec4(1.);}`, side: THREE.DoubleSide, colorWrite: false });

// ---------------------------------------------------------------- 光の筋・グロー（加算）
export const glowMat = mk(INST + /* glsl */`
attribute vec4 iT;varying vec2 vT;varying vec3 vC;varying vec3 vP;uniform float uNight;
void main(){vec3 o=IM[3].xyz;float s=length(IM[0].xyz);vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);float d=length(cameraPosition-o);vec3 w=o+(r*position.x+u*position.y)*s*(1.+d*.004)+normalize(cameraPosition-o)*.35;vP=w;vT=position.xy;float ns=iT.w>.5?1.:uNight;vC=iT.rgb*ns;if(ns<.01)w=vec3(0.,-999.,0.);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, /* glsl */`
varying vec2 vT;varying vec3 vC,vP;void main(){float r=length(vT)*2.;float g=exp(-r*r*7.)*.5+exp(-r*3.2)*.22*smoothstep(1.,.5,r);float L=length(vP-cameraPosition);gl_FragColor=vec4(vC*g*exp(-L*.0012),1.);}`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
export { mk, pair, INST, WETF, propVS, propFS };
