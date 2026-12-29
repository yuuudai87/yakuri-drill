// 技術テスト（方法論Ⅳ）の手順を3Dで見るページ
// 人のモデルと動きは「アオナギ オンライン」の people.js をコピーして使う（lib/）。アオナギ本体は変えていない。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U } from './lib/glsl.js';
import { mk } from './lib/materials.js';
import { PeopleSet, Person, makeLook, loadPeople, DB } from './lib/people.js?v=3';

const $ = id => document.getElementById(id);
const DATA = window.GJ_DATA;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- 描画の準備
const cv = $('view'), stage = $('stage');
const R = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
R.autoClear = true;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(42, 1, .05, 60);
cam.position.set(-2.5, 1.9, 1.7);
const ctl = new OrbitControls(cam, cv); ctl.target.set(-.3, .75, -.15); ctl.enableDamping = true; ctl.maxDistance = 7; ctl.minDistance = .5; ctl.maxPolarAngle = Math.PI * .52; ctl.update();
let userCam = -1e9, camHold = false; ctl.addEventListener('start', () => { userCam = performance.now(); camHold = true; $('camR').style.display = 'block'; });
let RT = null;
const post = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, ex: { value: 1.05 } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vU;void main(){vU=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
  // 明るさの丸め方はアオナギの pipeline.js と同じ
  fragmentShader: `uniform sampler2D t;uniform float ex;varying vec2 vU;
  vec3 tone(vec3 x){const float P=1.,a=1.04,m=.24,l=.38,c=1.30,b=.004;float l0=(P-m)*l/a;vec3 T=m*pow(x/m,vec3(c))+b,S=P-(P-(m+a*l0))*exp(-(a*P/(P-(m+a*l0)))*(x-(m+l0))/P),L=m+a*(x-m);vec3 w0=1.-smoothstep(0.,m,x),w2=step(m+l0,x),w1=1.-w0-w2;return T*w0+L*w1+S*w2;}
  void main(){vec3 c=texture2D(t,vU).rgb*ex;c=tone(max(c,0.));c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c,1.);}`
});
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
{ const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const m = new THREE.Mesh(g, post); m.frustumCulled = false; fsScene.add(m); }
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  R.setPixelRatio(dpr); R.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.fov = cam.aspect < .8 ? 55 : 42; cam.updateProjectionMatrix();
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (!RT) RT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }); else RT.setSize(W, H);
}
new ResizeObserver(resize).observe(stage); resize();

// 部屋の光（アオナギの shops.js の室内の値をもとにした）
{ const w = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); w.needsUpdate = true;
  U.uLM.value = w; U.uLMx.value.set(0, 0, 1, 0); U.uNight.value = 0; U.uWet.value = 0; U.uRain.value = 0; U.uFog.value.set(0, 0);
  U.uSunDir.value.set(-.25, .95, .30).normalize(); U.uSunCol.value.set(1.05, 1.01, .95); U.uAmbS.value.set(.46, .46, .46); U.uAmbG.value.set(.36, .34, .31);
  U.uZen.value.set(.55, .56, .57); U.uMid.value.set(.5, .5, .5); U.uHor.value.set(.45, .44, .42); U.uGlow.value.set(0, 0, 0); U.uClip.value = -1e4; }

// ---------------------------------------------------------------- 形と色
const VSF = 'varying vec3 vP,vN;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*w;}';
const FSF = 'uniform vec3 uC;uniform float uRo,uMe,uEm;varying vec3 vP,vN;void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(cameraPosition-vP);gl_FragColor=vec4(shade(vP,N,V,uC,uRo,uMe,1.,1.,uC*uEm),1.);}';
const MAT = {};
const mat = (hex, ro = .75, me = 0, em = 0) => { const k = hex + ro + me + em; if (MAT[k]) return MAT[k]; const c = new THREE.Color(hex); return MAT[k] = mk(VSF, FSF, { uniforms: { uC: { value: v3(c.r, c.g, c.b) }, uRo: { value: ro }, uMe: { value: me }, uEm: { value: em } }, side: THREE.DoubleSide }); };
const glow = (hex, op = .55) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(1.2), transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
const box = (w, h, d, m, x = 0, y = 0, z = 0, par) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); (par || scene).add(o); return o; };
const cyl = (r1, r2, h, m, x = 0, y = 0, z = 0, par, seg = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); o.position.set(x, y, z); (par || scene).add(o); return o; };
const sph = (r, m, x = 0, y = 0, z = 0, par) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m); o.position.set(x, y, z); (par || scene).add(o); return o; };
const grp = (par) => { const g = new THREE.Group(); (par || scene).add(g); return g; };

// 部屋
box(9, .02, 9, mat('#c9c6bd', .8), 0, -.01, 0);
box(9, 3, .05, mat('#e8e4da', .9), 0, 1.5, -1.65);
box(.05, 3, 9, mat('#e3dfd4', .9), 1.45, 1.5, 0); box(.05, 3, 9, mat('#e3dfd4', .9), -3.05, 1.5, 0); box(9, 3, .05, mat('#e8e4da', .9), 0, 1.5, 2.7); box(9, .05, 9, mat('#f1efe9', .9), 0, 2.8, 0);
box(9, .1, .03, mat('#b7b2a6', .7), 0, .05, -1.62);
box(1.2, .9, .02, mat('#cfe3ee', .2, 0, .25), .3, 1.6, -1.63); // 窓

// ベッド（高さが変わる部分は bedG にまとめる）
const BX = .46, BZ0 = -1.0, BZ1 = 1.0;
const bedBase = grp(); const bedG = grp();
box(.86, .08, 1.9, mat('#8d949a', .5, .5), 0, .14, 0, bedBase);
const casters = []; for (const [x, z] of [[-.42, -.92], [.42, -.92], [-.42, .92], [.42, .92]]) { const c = grp(bedBase); c.position.set(x, 0, z); cyl(.045, .045, .03, mat('#2b2e31', .6), 0, .045, 0, c).rotation.z = Math.PI / 2; box(.03, .12, .03, mat('#7d8489', .4, .6), 0, .12, 0, c); const pd = box(.06, .015, .05, mat('#c8402e', .5), x < 0 ? -.05 : .05, .1, 0, c); casters.push({ g: c, pd, x, z }); }
const lift = box(.5, 1, .9, mat('#9aa1a6', .45, .4), 0, 0, 0, bedBase); // 高さで伸びる脚
box(.98, .07, 2.04, mat('#a6adb2', .4, .5), 0, -.19, 0, bedG); // 台
const mattG = grp(bedG); // マットレスとシーツ（角を少し持ち上げられるように分ける）
const matt = box(.92, .14, 1.96, mat('#7f9fbd', .85), 0, -.08, 0, mattG); // マットレス（シーツと見分けやすい青）
const sheet = box(.95, .028, 1.99, mat('#f7f8f7', .95), 0, .004, 0, mattG); // シーツ（見やすいように厚めに描く） // シーツ
for (const sx of [-1, 1]) { box(.028, .15, 1.99, mat('#f4f5f3', .95), sx * .48, -.07, 0, mattG); box(.03, .018, 1.99, mat('#5b8fd6', .7), sx * .481, -.142, 0, mattG); } // 横に垂れたシーツと、すその青い線（端の位置が分かるように）
const pillow = box(.55, .1, .34, mat('#f2f4f6', .95), 0, .05, -.80, bedG);
const BOARDS = [box(.98, .5, .04, mat('#b8a07c', .55), 0, .12, -1.04, bedG), box(.98, .4, .04, mat('#b8a07c', .55), 0, .07, 1.04, bedG)]; // 頭側・足側の板
box(.03, .03, 1.1, mat('#c6ccd0', .3, .7), .5, .2, -.25, bedG); for (const z of [-.75, -.25, .25]) box(.025, .2, .025, mat('#c6ccd0', .3, .7), .5, .1, z, bedG); // 奥側の柵
// かけもの: ピンクのうすい綿毛布。上面とまわりに垂れる布だけで作る（中は人形）
const BLM = mat('#f2b3c4', .95); const blanket = grp(bedG); blanket.position.set(0, 0, .34);
box(.97, .012, 1.32, BLM, 0, .232, 0, blanket); box(.012, .23, 1.32, BLM, -.486, .12, 0, blanket); box(.012, .23, 1.32, BLM, .486, .12, 0, blanket); box(.97, .23, .012, BLM, 0, .12, .66, blanket);
const blanketF = grp(); box(.4, .07, .34, BLM, 0, .035, 0, blanketF); box(.4, .004, .34, mat('#d98ea3', .9), 0, .036, 0, blanketF); blanketF.visible = false; // たたんだ綿毛布
const sw = box(.06, .1, .025, mat('#e1e3e4', .5), -.52, -.12, .35, bedG); box(.03, .02, .01, mat('#2f7a5b', .5, 0, .6), -.52, -.1, .34, bedG); // 高さのスイッチ
// しわ
const wr = []; for (const [x, z, r] of [[-.25, -.2, .3], [-.18, .55, -.4], [-.3, .2, .9], [-.15, -.55, -.3], [.25, -.3, .5], [.3, .45, -.6], [.2, .1, .2]]) { const w = cyl(.012, .012, .32, mat('#dfe3e1', .95), x, .012, z, mattG); w.userData.near = x < 0; w.rotation.set(Math.PI / 2, 0, 0); w.rotation.z = r; w.scale.set(1.2, 1, .7); wr.push(w); }
// 三角コーナー（四つ角すべて）。角ごとに ①頭側（足側）の端を入れる ②側面のシーツを持ち上げて上に三角を作る
// ③横に垂れた下の部分を入れる ④三角を下ろして、垂れた部分を入れる。動く布は色と輪郭で分ける（動きはClaudeの補足）
// 角の中の向き: 上面 y=0、側面 x=0（外が +x）、端の面 z=0（外が -z）。ベッドの内側は x<0, z>0
const FLAP = mat('#5fc6a5', .9, 0, .12), DRAPE = mat('#b9a6ee', .9, 0, .1), ENDF = mat('#f2d36b', .9, 0, .1), SHEETM = mat('#f7f8f7', .95), CREASE = mat('#3d5d55', .8);
// 持ち上げる三角: 角 C(0,0,0)・角から L の所 B(0,0,L)・その下の垂れた端 D(0,-L,L)。持ち上げると D が上面の内側 (-L,0,L) に来て、底辺 BD が内側を向く
const triP = a => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g; };
const triG = L => { const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(L, 0), new THREE.Vector2(L, -L)]); const g = new THREE.ExtrudeGeometry(sh, { depth: .022, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(.011, 0, 0); return g; }; // 厚みのある三角（形の面は x=0、z が角からの長さ、y が下向き）
const EDGE = new THREE.LineBasicMaterial({ color: '#16302b' });
const outline = (m) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), EDGE); m.add(l); return m; };
const CORN = [[-1, -1, '頭側・手前'], [-1, 1, '足側・手前'], [1, 1, '足側・奥'], [1, -1, '頭側・奥']].map(([sx, sz, name]) => {
  const g = grp(mattG); g.position.set(sx * .482, 0, sz * .998); if (sx === 1 && sz === -1) g.rotation.y = 0; else if (sx === -1 && sz === 1) g.rotation.y = Math.PI; else { g.rotation.y = sx === 1 ? 0 : Math.PI; g.scale.z = -1; }
  const tri = outline(new THREE.Mesh(triG(.3), FLAP)); tri.position.x = .007; g.add(tri);
  const side = outline(box(.022, .15, .3, DRAPE, .013, -.075, .15, g));
  const end = outline(box(.34, .15, .022, ENDF, -.17, -.075, -.013, g));
  const fin = outline(new THREE.Mesh(triP([0, 0, 0, 0, -.15, .15, 0, -.15, 0]), SHEETM)); fin.position.x = .016; g.add(fin); // 仕上がり: 角から斜め下へ折り目
  const cr = box(.006, .009, .21, CREASE, .019, -.075, .075, g); cr.rotation.x = Math.PI / 4;
  return { g, tri, side, end, fin, cr, sx, sz, name };
});
// 角ごとの進み q（0〜1）での布の形
// 頭側・足側の端のシーツ（しわ伸ばしで引いて入れ込む）
const ENDS = [-1, 1].map(sz => { const m = outline(box(.86, .15, .022, SHEETM, 0, -.075, sz * 1.011, mattG)); return { m, sz }; });
const CPH = { a: .2, b: .42, c: .62 }; // ①〜②〜③〜④ の境
// E=角の端に近い手（端側の手）、M=もう一方の手。看護師が手前にいるとき右手は足側、奥にいるとき右手は頭側
const cornerHands = c => { const E = -c.sx === c.sz ? 'R' : 'L'; return { E, M: E === 'R' ? 'L' : 'R' }; };
// マットレスの持ち上げ（その角だけ約4cm）: e=端の側 / s=横の側
const mattLift = q => q < 0 ? { e: 0, s: 0 } : { e: .06 * (ss(.03, .08, q) - ss(.18, .21, q)), s: .06 * (ss(.8, .85, q) - ss(.96, 1, q)) };
function cornerShape(c, q) {
  const done = q >= 1, none = q < 0; c.fin.visible = c.cr.visible = done;
  const qq = clamp(q, 0, 1);
  // ① 端の布: 持ち上げたマットレスの下に入る
  const e = ss(.07, .18, qq); c.end.visible = !done && (none || e < .98); c.end.scale.y = 1 - e * .95; c.end.position.y = -.075 * c.end.scale.y - e * .01; c.end.material = !none && qq < CPH.a ? ENDF : SHEETM;
  // ② 三角を持ち上げる / ④ 下ろす
  const up = ss(.24, .38, qq), dn = ss(.66, .78, qq); const ang = up * (1 - dn);
  c.tri.visible = !done; c.tri.rotation.z = -Math.PI / 2 * ang; c.tri.position.y = .032 * ang; c.tri.position.x = .017 * (1 - ang); const k = lerp(1, .5, ss(.86, .98, qq)); c.tri.scale.set(1, k, 1); c.tri.material = !none && qq > CPH.a - .02 ? FLAP : SHEETM;
  // ③ 横に垂れた下の部分を入れる
  const t = ss(.45, .6, qq); c.side.visible = !done && t < .98; c.side.scale.y = 1 - t * .95; c.side.position.y = -.075 * c.side.scale.y; c.side.material = !none && qq > CPH.a && qq < CPH.c ? DRAPE : SHEETM;
}
// 動く向きの矢印（オレンジ）。どの向きに引く・入れる・持ち上げるかを見せる
const ARW = [0, 1, 2].map(() => { const g = grp(), m = new THREE.MeshBasicMaterial({ color: '#ff7a1a', depthTest: false, transparent: true, opacity: .92 }); const sh = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, 1, 8), m), hd = new THREE.Mesh(new THREE.ConeGeometry(.02, .05, 12), m); sh.renderOrder = hd.renderOrder = 98; g.add(sh, hd); g.visible = false; return { g, sh, hd }; });
function setArrows(list) { ARW.forEach((a, i) => { const it = list && list[i]; a.g.visible = !!it; if (!it) return; const p = it[0].isVector3 ? it[0] : v3(...it[0]), d = (it[1].isVector3 ? it[1].clone() : v3(...it[1])).normalize(), L = it[2] || .14, k = .75 + .25 * Math.sin(performance.now() / 160); a.g.position.copy(p); a.g.quaternion.setFromUnitVectors(v3(0, 1, 0), d); a.sh.scale.y = L * k; a.sh.position.y = L * k / 2; a.hd.position.y = L * k + .02; }); }
// 三角コーナーの点（世界の位置）
const cornerPts = i => { const c = CORN[i]; c.g.updateMatrixWorld(true); const W = (x, y, z) => c.g.localToWorld(v3(x, y, z)); const D = (x, y, z) => W(x, y, z).sub(W(0, 0, 0)).normalize(); return { D, tip: c.tri.localToWorld(v3(0, -.3, .3)), C: W(-.03, .012, .03), liftE: W(-.1, -.175, .05), endP: W(-.22, -.06, -.025), endU: W(-.22, -.18, .08), sideP: W(.016, -.07, .12), sideU: W(-.06, -.18, .12), fold: W(.014, -.02, .05), out: W(.09, -.06, .02), liftS: W(-.05, -.175, .36), triU: W(-.06, -.18, .22), triD: W(.015, -.12, .26) }; };
// オーバーテーブル・床頭台・いす・ワゴン・ごみ箱
const table = grp(); { box(.75, .03, .4, mat('#d8cdb9', .5), 0, .78, 0, table); box(.05, .75, .05, mat('#9aa1a6', .4, .6), -.32, .4, .15, table); box(.06, .03, .5, mat('#9aa1a6', .4, .6), -.32, .04, 0, table); for (const z of [-.2, .2]) cyl(.03, .03, .03, mat('#2b2e31', .6), -.32, .02, z, table).rotation.z = Math.PI / 2; }
const tableStop = box(.04, .015, .04, mat('#c8402e', .5), -.27, .05, -.2, table);
const cabinet = grp(); box(.45, .75, .45, mat('#cbb798', .55), 0, .375, 0, cabinet); box(.47, .02, .47, mat('#b9a483', .5), 0, .76, 0, cabinet); box(.2, .2, .1, mat('#ece9e2', .7), -.05, .86, .05, cabinet); // 床頭台
const chair = grp(); box(.42, .04, .42, mat('#5d7f95', .6), 0, .45, 0, chair); box(.42, .42, .04, mat('#5d7f95', .6), 0, .68, .2, chair); for (const [x, z] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]]) box(.03, .45, .03, mat('#888', .4, .6), x, .22, z, chair);
const cart = grp(); cart.position.set(-1.95, 0, -.95); box(.6, .03, .42, mat('#e6e8ea', .4, .3), 0, .82, 0, cart); box(.6, .03, .42, mat('#e6e8ea', .4, .3), 0, .35, 0, cart); for (const [x, z] of [[-.28, -.19], [.28, -.19], [-.28, .19], [.28, .19]]) box(.02, .82, .02, mat('#aab', .3, .7), x, .41, z, cart);
const bottle = grp(cart); bottle.position.set(.2, .835, -.1); cyl(.035, .035, .16, mat('#dfeef5', .2), 0, .08, 0, bottle); cyl(.012, .012, .05, mat('#fff', .4), 0, .18, 0, bottle);
const bins = [[-2.25, -.25, '#d8a32a', '感染性廃棄物'], [-2.25, .2, '#5b8fb9', '一般ごみ']].map(([x, z, c, n]) => { const g = grp(); g.position.set(x, 0, z); cyl(.15, .13, .4, mat(c, .6), 0, .2, 0, g); cyl(.155, .155, .02, mat('#333', .5), 0, .41, 0, g); g.userData.name = n; return g; });
const door = box(.9, 2.05, .04, mat('#b59a74', .6), -2.6, 1.02, 1.9); door.rotation.y = Math.PI / 2;

// 机と腕の模型（バイタル用。腕の模型は机にのせ、手のひらを上にする）
const DY = .72, AX = -.58, AY = DY + .054;
const deskG = grp(); { box(.78, .03, 1.15, mat('#d9cfbd', .55), -.36, DY - .015, -.05, deskG); for (const [x, z] of [[-.72, -.58], [-.72, .48], [0, -.58], [0, .48]]) box(.04, DY - .03, .04, mat('#8c939a', .4, .6), x, (DY - .03) / 2, z, deskG); }
const skin = mat('#f0d6c0', .45);
const armM = grp(); {
  const cap = (r, len, x, y, z) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 16), skin); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); armM.add(o); return o; };
  box(.2, .14, .18, skin, AX + .03, DY + .07, .36, armM); // 肩の部分
  box(.16, .03, .2, mat('#9aa3ab', .5), AX + .03, DY + .015, .36, armM); // 台
  cap(.044, .24, AX, AY, .085); // 上腕（肩から肘まで約30cm）
  cap(.034, .17, AX, AY - .008, -.2); // 前腕
  box(.078, .024, .085, skin, AX, DY + .026, -.36, armM); // 手のひら
  for (let i = 0; i < 4; i++) box(.015, .015, .06, skin, AX + .028 - i * .019, DY + .022, -.43 + Math.abs(i - 1.5) * .006, armM);
  const th = box(.018, .017, .045, skin, AX - .05, DY + .027, -.34, armM); th.rotation.y = -.5; // 親指（看護師側）
}
// 腕の模型の上の点（x:看護師側が小さい）
const AM = { ax: [AX - .04, AY - .012, .245], cuff: [AX, AY, .005], cuffLow: [AX, AY + .05, -.06], brach: [AX + .012, AY + .036, -.09], radial: [AX - .021, AY + .026, -.29], upper: [AX, AY + .046, .06], elbowTop: [AX, AY + .04, -.08], shoulder: [AX + .03, DY + .15, .36] };
const chairN = grp(); chairN.position.set(-1.29, 0, -.12); { box(.42, .04, .42, mat('#5d7f95', .6), 0, .45, 0, chairN); box(.04, .42, .42, mat('#5d7f95', .6), -.2, .68, 0, chairN); for (const [x, z] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]]) box(.03, .45, .03, mat('#888', .4, .6), x, .22, z, chairN); }
const TRAY_D = [-.2, DY, -.33], MEMO_D = [-.86 + .2, DY, -.42], GAUGE_D = [-.3, DY, .12], BULB_D = [-.68, DY, -.17], FLAT_D = [-.28, DY, -.02];

// 物品
const P = {}; const tray = grp(); { box(.44, .012, .32, mat('#e9eef2', .4), 0, .006, 0, tray); for (const [w, d, x, z] of [[.44, .012, 0, .16], [.44, .012, 0, -.16], [.012, .32, .22, 0], [.012, .32, -.22, 0]]) box(w, .03, d, mat('#d5dde3', .4), x, .015, z, tray); } P.tray = tray;
P.thermo = grp(); { const W = mat('#f4f6f6', .35); box(.02, .011, .06, W, 0, .0065, .035, P.thermo); box(.015, .009, .04, W, 0, .0055, -.012, P.thermo); box(.009, .007, .035, W, 0, .0045, -.048, P.thermo); box(.02, .012, .022, mat('#cfe0da', .4), 0, .007, .072, P.thermo); cyl(.0045, .0045, .0015, mat('#d6dcdc', .3), 0, .0125, .045, P.thermo); box(.011, .0015, .02, mat('#9fb3a6', .2, 0, .25), 0, .012, .018, P.thermo); box(.005, .005, .014, mat('#b9bec2', .2, .9), 0, .004, -.071, P.thermo); }
P.swab = grp(); { box(.045, .008, .045, mat('#ffffff', .95), 0, .004, 0, P.swab); }
P.wrap = grp(); { box(.05, .003, .05, mat('#7fb2d8', .5), 0, .0015, 0, P.wrap); }
P.memo = grp(); { box(.09, .006, .12, mat('#fbfaf3', .9), 0, .003, 0, P.memo); for (let i = 0; i < 5; i++) box(.07, .001, .002, mat('#9bb', .6), 0, .0065, -.04 + i * .02, P.memo); }
P.pen = grp(); { box(.007, .007, .13, mat('#24425f', .4), 0, .0035, 0, P.pen); }
P.cloth = grp(); { box(.18, .014, .12, mat('#9fd0b0', .95), 0, .007, 0, P.cloth); }
P.gauge = grp(); { cyl(.05, .05, .024, mat('#e8eaec', .3, .5), 0, .012, 0, P.gauge, 28); cyl(.044, .044, .002, mat('#ffffff', .6), 0, .025, 0, P.gauge, 28); for (let i = 0; i < 12; i++) { const a = -2.36 + i * .43, t = box(.002, .002, .008, mat('#333', .5), Math.sin(a) * .036, .027, -Math.cos(a) * .036, P.gauge); t.rotation.y = -a; } P.needle = box(.003, .003, .036, mat('#c22', .4), 0, .028, 0, P.gauge); P.needle.geometry.translate(0, 0, -.016); }
P.bulb = grp(); { const b = sph(.028, mat('#25282b', .6), 0, .028, 0, P.bulb); b.scale.set(1, 1, 1.5); cyl(.008, .008, .03, mat('#999', .3, .8), 0, .028, -.055, P.bulb).rotation.x = Math.PI / 2; P.screw = box(.012, .02, .012, mat('#bbb', .3, .8), 0, .03, -.075, P.bulb); }
P.cuffFlat = grp(); { box(.14, .012, .5, mat('#9c9a95', .9), 0, .006, 0, P.cuffFlat); box(.12, .003, .28, mat('#8b8984', .9), 0, .0135, .06, P.cuffFlat); }
P.cuffArm = grp(); { const m = new THREE.Mesh(new THREE.CylinderGeometry(.058, .058, .13, 28, 1, true), mat('#9c9a95', .9)); P.cuffArm.add(m); }
P.watch = grp(); { cyl(.017, .017, .008, mat('#e4e4e4', .3, .6), 0, 0, 0, P.watch); }
P.chest = grp(); { cyl(.022, .022, .013, mat('#c9ced2', .25, .8), 0, 0, 0, P.chest); cyl(.006, .006, .03, mat('#c9ced2', .25, .8), 0, 0, .025, P.chest).rotation.x = Math.PI / 2; }
P.steth = grp(); { for (const s of [-1, 1]) { const t = cyl(.0032, .0032, .14, mat('#c9ced2', .25, .8), s * .02, .07, 0, P.steth); t.rotation.z = s * .25; sph(.0065, mat('#222', .5), s * .038, .14, 0, P.steth); } }
for (const k in P) if (k !== 'needle' && k !== 'screw') scene.add(P[k]);
const tubeMat = mat('#34383c', .5);
let tube = null, tube2 = null;
function setTube(old, pts) { if (old) { old.geometry.dispose(); scene.remove(old); } if (!pts) return null; const c = new THREE.CatmullRomCurve3(pts); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 20, .004, 5), tubeMat); scene.add(m); return m; }

// 目印（床の支持基底面・角度の目安・光る輪）
const base = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow('#2f7a5b', .35)); base.rotation.x = -Math.PI / 2; base.position.y = .005; scene.add(base); base.visible = false;
const ring = new THREE.Mesh(new THREE.TorusGeometry(.08, .006, 8, 40), glow('#ffb000', .9)); scene.add(ring); ring.visible = false;
const arc = grp(); { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, .16, Math.PI / 6, Math.PI / 4, false); sh.lineTo(0, 0); new THREE.Mesh(new THREE.ShapeGeometry(sh), glow('#ff7a00', .6)).parent = null; const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), glow('#ff7a00', .6)); arc.add(m); } arc.visible = false;

// ---------------------------------------------------------------- 人
const look = a => makeLook(a);
let nurse, pat, teacher, ppl;
const NHOME = { x: -.7, z: -.28, yaw: Math.PI / 2 };

// ---------------------------------------------------------------- 手順の一覧
const TESTS = { vital: DATA.vital, env: DATA.env };
let test = 'vital', list = [], idx = 0;
function build() { list = []; TESTS[test].secs.forEach((sec, si) => sec.items.forEach((it, ii) => it.steps.forEach((s, ki) => list.push({ si, ii, ki, sec: sec.name, item: it.name, n: it.steps.length, t: s.t, k: s.k, say: s.say, note: s.note, extra: it.extra })))); }

// 声かけの例（Claudeが作った例。練習表にはセリフは書いていない）
const SAY = {
  'vital/説明/0/0': 'これから体温、脈拍、呼吸、血圧を測らせていただきます。今の体の状態を知るためです。体温と脈拍、それから血圧は触診法と聴診法の2回測ります。',
  'vital/説明/0/1': 'よろしいでしょうか。',
  'vital/説明/0/2': 'では、まず体温から測りますね。',
  'vital/説明/1/0': 'この30分の間に、運動やお風呂、お食事、トイレはありましたか。お部屋は寒くないですか。',
  'vital/体温/0/1': 'わきの下に体温計を入れます。少し腕を上げてください。はい、腕を下ろして、ひじを軽く体につけていてください。',
  'vital/体温/0/3': '測れました。数字をメモさせていただきますね。',
  'vital/呼吸/0/3': '脈拍の数をメモさせていただきますね。',
  'vital/血圧（触診法）/3/3': '血圧の値をメモさせていただきますね。',
  'vital/血圧（聴診法）/3/2': '血圧の値をメモさせていただきますね。',
  'vital/測定終了/0/2': 'お疲れさまでした。これで測定は終わりです。ご協力ありがとうございました。',
  'env/説明/0/0': 'これからベッドの周りを整えさせていただきます。気持ちよく過ごしていただくためです。',
  'env/説明/0/1': 'よろしいでしょうか。',
  'env/説明/0/2': 'まず、まわりの物を少し動かしますね。',
  'env/説明/1/0': 'その前に、おトイレは大丈夫ですか。',
  'env/説明/1/1': 'このあと、お食事や面会のご予定はありますか。',
  'env/終了と片付け/1/0': 'お疲れさまでした。ベッドの周りを整え終わりました。',
  'env/終了と片付け/1/1': '物の位置や明るさなど、気になるところはありませんか。'
};
const sayKey = s => test + '/' + s.sec + '/' + s.ii + '/' + s.ki;

// ---------------------------------------------------------------- 各手順の場面
// 場面は関数 f(t, c) が返す。t: 手順を始めてからの秒、c: 手がかり（患者の関節など）
const nw = (n, f, y, r) => { const s = Math.sin(n.yaw), c = Math.cos(n.yaw); return [n.x + s * f - c * r, y, n.z + c * f + s * r]; }; // 看護師から見て 前f・高さy・右r
const circ = (p, t, r = .015, sp = 7) => [p[0] + Math.cos(t * sp) * r, p[1] + Math.sin(t * sp * 1.3) * r * .5, p[2] + Math.sin(t * sp) * r];
const ping = (t, p = 1.2) => (Math.sin(t / p * Math.PI * 2) * .5 + .5);
const A3 = v => [v.x, v.y, v.z];
const CART = { x: -1.95, z: -.42, yaw: Math.PI }; // ワゴンの前
const BINS = { x: -1.95, z: -.02, yaw: -Math.PI / 2 };
const DOOR = { x: -2.1, z: 1.3, yaw: Math.PI * .75 };
const TEACH = { x: -2.05, z: .95, yaw: -Math.PI * .8 };
const ON_T = (x, z) => ({ at: 'table', x, z }); // テーブルの上の置き場
// 基本の状態
function base0() {
  return { blk: 0, bedH: test === 'vital' ? .6 : .45, n: { ...(test === 'vital' ? SEATP : { ...NHOME, st: 'nurse' }), nu: {}, R: null, L: null, talk: 0, lookAt: null }, pat: {}, hold: {}, place: { tray: test === 'vital' ? 'desk' : 'none', thermo: 'tray', swab: 'tray', wrap: 'none', memo: 'tray', gauge: 'tray', bulb: 'tray', cuff: 'tray', steth: 'tray', cloth: test === 'env' ? 'cabinet' : 'none' }, table: { x: -.85, z: .62 }, chair: { x: -1.3, z: .05 }, stop: 1, tStop: 1, wr: 1, corner: -1, gauge: null, clock: null, sub: '', tags: [], cam: null, base: null, ring: null, arc: null };
}
// 患者の腕（R=手前・看護師側）。値は肩の [前後, ねじり, 開き, ひじ]
const ARM = { side: [.22, 0, -.15, 0], up: [.08, 0, -.75, -.1], palm: [.25, 0, -.32, 0], out: [.22, 0, -.45, 0], L: [.22, 0, .15, 0] }; // ベッドの面に腕がのる値（めりこまない・浮かない）
const SC = {}; // 'test/sec/ii' -> (st, ki) => 状態の調整
const def = (k, f) => { SC[k] = f; };
const camAt = (px, py, pz, tx, ty, tz) => [px, py, pz, tx, ty, tz];
const CAM_BED = camAt(.95, 1.75, 1.35, -.35, .7, -.3), CAM_ARM = camAt(.8, 1.75, .65, -.5, .76, -.3), CAM_CART = camAt(-.95, 1.6, .15, -1.95, .95, -.75), CAM_TOP = camAt(.6, 2.5, 2.2, -.4, .5, .1), CAM_TALK = camAt(.85, 1.55, -.05, -.55, .95, -.55);

// ---- バイタル（机にのせた腕の模型。看護師はいすに座って行う）
const SEATP = { x: -1.12, z: -.12, yaw: Math.PI / 2, st: 'sit' };
const CAM_DESK = camAt(.4, 1.45, -.8, -.62, .86, -.1), CAM_ARMD = camAt(-.05, 1.22, -.62, -.55, .77, -.12), CAM_TALKD = camAt(.45, 1.35, .55, -.8, .95, -.15);
const handRub = (st, n, y = 1.08) => { st.n.R = t => circ(nw(n, .3, y, .02), t, .03, 8); st.n.L = t => circ(nw(n, .3, y, -.02), t + 1.4, .03, 8); st.n.nu = { hd: .35 }; st.hold.rub = 1; };
const CARTV = camAt(-1.35, 1.5, -1.42, -1.95, 1.0, -.6);
const sit = st => { st.n = { ...st.n, ...SEATP }; };
// 指先がその点にとどくように、手首の目標を決める（c.tip）
def('vital/物品準備/0', (st) => { st.n = { ...st.n, ...CART, st: 'nurse' }; handRub(st, CART); st.place.tray = 'cart'; st.cam = CARTV; st.tags = [{ p: () => A3(bottle.getWorldPosition(v3(0, 0, 0))).map((v, i) => i === 1 ? v + .22 : v), l: '手指消毒剤' }]; });
def('vital/物品準備/1', (st, ki, c) => {
  const n = CART; st.n = { ...st.n, ...n, st: 'nurse', nu: { hd: .45, lean: .1 } }; st.place.tray = 'cart'; st.cam = CARTV;
  st.place.thermo = 'handR'; st.n.R = nw(n, .3, 1.04, .1);
  if (ki === 0) { st.n.L = t => c.tip('L', c.obj('thermoDisp', 0)); st.tags = [{ p: 'thermo', l: '電源を入れて表示を確認' }]; }
  if (ki === 1) { st.n.L = nw(n, .32, 1.06, -.06); st.tags = [{ p: 'thermoTip', l: '感温部の汚れ・破損', k: 1 }]; }
  if (ki === 2) { st.place.swab = 'handL'; st.n.L = t => c.tip('L', c.along('thermo', ((t * .5) % 1) * 1.1 - .55, .012)); st.tags = [{ p: 'thermoTip', l: '感温部から全体へ拭く' }]; }
});
def('vital/物品準備/2', (st, ki, c) => {
  const n = CART; st.n = { ...st.n, ...n, st: 'nurse', nu: { hd: .4, lean: .1 } }; st.place.tray = 'cart'; st.cam = CARTV; st.place.steth = 'front';
  if (ki === 0) { st.n.R = nw(n, .3, 1.16, .07); st.n.L = nw(n, .3, 1.16, -.07); st.tags = [{ p: 'steth', l: 'イヤーピースに破損がないか' }]; }
  if (ki === 1) { st.n.R = t => nw(n, .3, 1.06, .1 + Math.sin(t * 1.5) * .04); st.n.L = nw(n, .3, 1.06, -.12); st.tags = [{ p: 'tube', l: 'チューブに亀裂がないか' }]; }
  if (ki === 2) { st.place.steth = 'ears'; st.place.chest = 'handR'; st.n.R = nw(n, .3, 1.02, .07); st.n.L = t => c.tip('L', c.obj('chest', .02 + ping(t, .45) * .03)); st.tags = [{ p: 'chest', l: '膜面とベル面を軽くたたく' }]; }
  if (ki === 3) { st.place.chest = 'handR'; st.place.swab = 'handL'; st.n.R = nw(n, .3, 1.02, .07); st.n.L = t => c.tip('L', c.circOn('chest', t, .015, .012)); st.tags = [{ p: 'chest', l: '拭いたあと膜面に戻す', k: 1 }]; }
});
def('vital/物品準備/3', (st, ki, c) => {
  const n = CART; st.n = { ...st.n, ...n, st: 'nurse', nu: { hd: .45, lean: .15 } }; st.place.tray = 'cart'; st.cam = CARTV;
  st.place.gauge = 'cartFront'; st.place.cuff = 'cartFlat'; st.place.bulb = 'handL'; st.n.L = nw(n, .3, .98, -.12);
  if (ki === 0) { st.gauge = 0; st.place.bulb = 'cartFront'; st.n.L = null; st.n.R = () => c.tip('R', c.obj('gauge', .03)); st.tags = [{ p: 'gauge', l: '0点を確認', k: 1 }]; }
  if (ki === 1) { st.gauge = t => Math.min(120, t * 45); st.squeeze = 'L'; st.tags = [{ p: 'cuff', l: '加圧して空気もれがないか' }]; }
  if (ki === 2) { st.gauge = 120; st.n.R = () => c.tip('R', c.obj('bulbScrew', 0)); st.tags = [{ p: 'bulb', l: '送気球のネジ' }]; }
  if (ki === 3) { st.gauge = t => Math.max(0, 120 - t * 120); st.n.R = () => c.tip('R', c.obj('bulbScrew', 0)); st.tags = [{ p: 'gauge', l: 'すみやかに下がるか' }]; }
  if (ki === 4) { st.gauge = 0; st.place.bulb = 'cartFront'; st.n.R = t => c.tip('R', c.onCuff(.2, .012 - ping(t, .7) * .01)); st.n.L = t => c.tip('L', c.onCuff(-.1, .012 - ping(t + .3, .7) * .01)); st.tags = [{ p: 'cuff', l: '空気を完全に抜く' }]; }
  if (ki === 5) { st.place.swab = 'handR'; st.n.R = t => { const u = t % 6; return u < 3.4 ? c.tip('R', c.onCuff(-.22 + ((u / 3.4 * 2) % 1) * .44, .014)) : c.tip('R', c.circOn('bulb', u, .02, .03)); }; st.n.L = t => (t % 6) < 3.4 ? nw(n, .3, .9, -.18) : nw(n, .3, .98, -.12); st.place.bulb = t => (t % 6) < 3.4 ? 'cartFront' : 'handL'; st.tags = [{ p: 'cuff', l: 'マンシェット→送気球の順に拭く' }]; }
});
def('vital/物品準備/4', (st, ki, c) => {
  const n = CART; st.n = { ...st.n, ...n, st: 'nurse' }; st.place.tray = 'cart'; st.cam = CARTV;
  if (ki === 0) { st.n.nu = { lean: .25, hd: .45 }; st.place.thermo = t => (t % 4) < 2 ? 'handR' : 'tray'; st.n.R = t => { const u = (t % 4) / 2; return u < 1 ? nw(n, .3, 1.0, .1) : c.tip('R', c.slot('thermo', .03)); }; st.tags = [{ p: 'tray', l: 'トレイに物品を入れる' }]; }
  if (ki === 1) { st.n = { ...st.n, ...BINS, nu: { lean: .2, hd: .45 } }; st.cam = camAt(-1.3, 1.5, .8, -2.2, .45, -.05); st.place.swab = t => t < 1.6 ? 'handR' : 'bin1'; st.place.wrap = t => t < 3 ? 'handL' : 'bin2'; st.n.R = t => [-2.25, .62 - ss(.8, 1.6, t) * .05, -.25]; st.n.L = t => [-2.25, .62 - ss(2.2, 3, t) * .05, .2]; st.tags = [{ p: () => [-2.25, .78, -.25], l: 'アルコール綿→感染性廃棄物' }, { p: () => [-2.25, .78, .2], l: '外装→一般ごみ' }]; }
  if (ki === 2) { st.carry = 1; st.sub = '手指を消毒してから、トレイを持って患者（腕の模型）のもとへ'; st.cam = CAM_DESK; }
});
const talkD = (st, l) => { sit(st); st.n.talk = 1; st.n.nu = {}; st.cam = CAM_TALKD; st.tags = [{ p: 'shoulder', l }]; };
def('vital/説明/0', (st, ki) => talkD(st, ['目的と、2回測ることを説明', '同意を得る', '次に行うことを伝える'][ki]));
def('vital/説明/1', (st) => talkD(st, '30分以内の運動・入浴・食事・排泄、室温'));
def('vital/体温/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD;
  if (ki === 0) { st.place.swab = 'handL'; st.place.wrap = 'handR'; st.n.R = t => nw(SEATP, .38, .9, .05 + ss(.5, 1.5, t) * .05); st.n.L = nw(SEATP, .38, .9, -.02); st.tags = [{ p: 'swab', l: '観音開きで開ける' }]; }
  if (ki === 1) { st.n.talk = 1; st.place.thermo = t => t < 2.6 ? 'handR' : 'axilla'; st.n.R = t => { const a = c.axIn(1 - ss(.6, 2.6, t)); return c.tip('R', a); }; st.arc = 1; st.tags = [{ p: 'axilla', l: '腋窩中央へ、下から30〜45°', k: 1 }]; }
  if (ki === 2) { st.place.thermo = 'axilla'; st.arc = 1; st.n.R = () => c.tip('R', c.pt('upper', .02)); st.tags = [{ p: 'axilla', l: '挿入角度を確認' }]; }
  if (ki === 3) { st.place.thermo = t => t < 1.2 ? 'axilla' : 'tray'; st.n.talk = 1; memoW(st); st.tags = [{ p: 'memo', l: '了承を得て測定値をメモ' }]; }
});
const memoW = st => { st.place.memo = 'desk'; st.n.R = t => [MEMO_D[0] - .01 + Math.sin(t * 6) * .02, MEMO_D[1] + .09, MEMO_D[2] + Math.cos(t * 3) * .015]; st.n.L = [MEMO_D[0] + .02, MEMO_D[1] + .07, MEMO_D[2] - .09]; st.place.pen = 'handR'; st.cam = camAt(-.35, 1.35, -.75, -.8, .78, -.3); };
def('vital/脈拍/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; st.n.L = () => c.tip('L', c.pt('radial', .006)); st.n.R = null; st.n.nu = { hd: .3 }; st.place.watch = 1; st.tags = [{ p: 'radial', l: ['示指・中指・薬指の3指を動脈にそって', '圧痕がつかない力で軽く', '脈拍を1分間'][ki], k: ki === 1 }]; if (ki === 2) st.clock = t => '脈拍 ' + Math.min(60, Math.floor(t * 12)) + '秒 / 60秒（早送り）'; });
def('vital/呼吸/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; st.n.L = () => c.tip('L', c.pt('radial', .006)); st.n.R = null; st.n.nu = { hd: .3 }; st.place.watch = 1;
  st.tags = [{ p: 'shoulder', l: ['脈拍に続けて、指はそのまま', '胸郭の動き（胸腹式か腹式か）', '呼吸数を1分間', '了承を得てメモ'][ki], k: ki === 0 }];
  if (ki === 0) st.sub = '呼吸を測ると言わずに、脈拍を測るふりのまま観察する';
  if (ki === 1) st.sub = '腕の模型には胸がないので、3Dでは胸の動きは出していません';
  if (ki === 2) st.clock = t => '呼吸 ' + Math.min(60, Math.floor(t * 12)) + '秒 / 60秒（早送り）';
  if (ki === 3) { st.n.talk = 1; memoW(st); st.place.watch = 0; st.tags = [{ p: 'memo', l: '脈拍数・呼吸数・呼吸状態をメモ' }]; }
});
const palpPath = (c, t) => { const u = (t * .3) % 1, w = c.pt('radial', .006), b = c.pt('brach', .006), a = c.pt('upper', .006); const L3 = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]; return u < .5 ? L3(w, b, u * 2) : L3(b, a, (u - .5) * 2); };
def('vital/血圧（触診法）/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD;
  if (ki === 0) { st.n.R = t => c.tip('R', c.pt('upper', .01 + ss(0, 2, t) * .01)); st.n.L = () => c.tip('L', c.pt('elbowTop', .01)); st.tags = [{ p: 'upper', l: '上腕を十分に露出' }]; }
  if (ki === 1) { st.n.R = t => c.tip('R', palpPath(c, t)); st.n.L = () => nw(SEATP, .3, .9, -.15); st.tags = [{ p: 'radial', l: '橈骨動脈' }, { p: 'brach', l: '上腕動脈の走行' }]; }
});
const wrapCuff = (st, ki, c) => { st.place.cuff = ki === 0 ? (t => t < 1.5 ? 'deskFlat' : 'arm') : 'arm'; st.place.gauge = 'deskG'; st.place.bulb = 'deskB'; st.n.R = () => c.tip('R', c.onCuffArm(.05, .9)); st.n.L = () => c.tip('L', c.onCuffArm(-.05, .9));
  st.tags = [[{ p: 'cuff', l: 'ゴム嚢の中心を上腕動脈の上に' }], [{ p: 'cuffLow', l: '下縁は肘窩より2〜3cm上', k: 1 }], [{ p: 'cuff', l: '指が1〜2本入るきつさ' }]][ki];
  if (ki === 2) st.n.L = () => c.tip('L', c.onCuffArm(-.06, .2)); };
def('vital/血圧（触診法）/1', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; wrapCuff(st, ki, c); });
const PALP = { lost: 120, top: 145, first: 118 };
const cuffOn = st => { st.place.cuff = 'arm'; st.place.gauge = 'deskG'; st.place.bulb = 'handL'; st.squeeze = 0; };
def('vital/血圧（触診法）/2', (st, ki, c) => { sit(st); st.cam = CAM_DESK; cuffOn(st); st.n.R = () => c.tip('R', c.pt('radial', .006)); st.n.L = nw(SEATP, .34, .86, -.2);
  if (ki === 0) { st.gauge = 0; st.tags = [{ p: 'radial', l: '3指の指腹で脈拍を触診' }]; }
  if (ki === 1) { st.squeeze = 'L'; st.gauge = t => Math.min(PALP.lost, t * 30); st.tags = [{ p: 'radial', l: '脈を感じながら徐々に加圧' }]; }
  if (ki === 2) { st.squeeze = 'L'; st.gauge = t => Math.min(PALP.top, PALP.lost + t * 12); st.sub = '例：脈が120で触れなくなったら、140〜150まで上げる'; st.tags = [{ p: 'gauge', l: '触れなくなった値＋20〜30mmHg', k: 1 }]; }
  if (ki === 3) { st.gauge = t => Math.max(PALP.first, PALP.top - t * 6); st.tags = [{ p: 'bulb', l: 'ネジを少しゆるめて徐々に減圧' }]; }
  if (ki === 4) { st.gauge = PALP.first; st.sub = '例：118で脈がもどった → 触診法の値は118'; st.tags = [{ p: 'radial', l: 'はじめて触れた値を確認', k: 1 }]; }
  if (ki === 5) { st.gauge = t => Math.max(0, PALP.first - t * 80); st.tags = [{ p: 'gauge', l: '速やかに減圧' }]; }
});
def('vital/血圧（触診法）/3', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; st.place.gauge = 'deskG'; st.place.bulb = 'deskB';
  if (ki === 0) { st.place.cuff = t => t < 1.6 ? 'arm' : 'deskFlat'; st.n.R = () => c.tip('R', c.onCuffArm(.04, .9)); st.n.L = () => c.tip('L', c.onCuffArm(-.04, .9)); st.tags = [{ p: 'cuff', l: 'マンシェットを外す' }]; }
  if (ki === 1) { st.place.cuff = 'deskFlat'; st.gauge = 0; st.n.R = t => c.tip('R', c.onFlat(.12, .012 - ping(t, .7) * .01)); st.n.L = t => c.tip('L', c.onFlat(-.1, .012 - ping(t + .3, .7) * .01)); st.tags = [{ p: 'cuff', l: 'ゴム嚢を押して空気を完全に抜く' }]; }
  if (ki === 2) { st.place.cuff = 'deskFlat'; st.gauge = 0; st.n.R = () => c.tip('R', c.obj('gauge', .03)); st.tags = [{ p: 'gauge', l: '0点を確認', k: 1 }]; }
  if (ki === 3) { st.place.cuff = 'deskFlat'; st.n.talk = 1; memoW(st); st.tags = [{ p: 'memo', l: '了承を得てメモ' }]; }
});
def('vital/血圧（聴診法）/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD;
  if (ki === 0) { st.n.R = () => c.tip('R', c.pt('brach', .006)); st.n.L = () => nw(SEATP, .3, .9, -.15); st.tags = [{ p: 'brach', l: '肘関節の上腕動脈を触知' }]; }
  else wrapCuff(st, ki - 1, c);
});
const stethOn = (st, c) => { st.place.steth = 'ears'; st.place.cuff = 'arm'; st.place.gauge = 'deskG'; st.place.chest = 'brach'; st.n.L = () => c.tip('L', c.pt('brach', .03)); };
def('vital/血圧（聴診法）/1', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; st.place.cuff = 'arm'; st.place.gauge = 'deskG'; st.place.bulb = 'deskB';
  if (ki === 0) { st.place.steth = 'ears'; st.n.L = () => c.tip('L', c.pt('brach', .006)); st.tags = [{ p: 'brach', l: '上腕動脈を触知' }]; }
  if (ki === 1) { stethOn(st, c); st.tags = [{ p: 'brach', l: 'チェストピース（膜面）を上腕動脈の上に' }]; }
  if (ki === 2) { stethOn(st, c); st.tags = [{ p: 'brach', l: '片手で軽く固定' }]; }
});
const AUSC = { top: 145, sys: 122, dia: 78 };
const ausc = (st, c) => { sit(st); st.cam = CAM_DESK; stethOn(st, c); st.place.bulb = 'handR'; st.n.R = nw(SEATP, .36, .86, .12); };
def('vital/血圧（聴診法）/2', (st, ki, c) => { ausc(st, c); st.squeeze = 'R';
  if (ki === 0) { st.gauge = t => Math.min(118, t * 24); st.tags = [{ p: 'bulb', l: '一定のリズムで加圧' }]; }
  if (ki === 1) { st.gauge = t => Math.min(AUSC.top, 118 + t * 10); st.sub = '例：触診法が118なら、140〜150まで'; st.tags = [{ p: 'gauge', l: '触診法の値＋20〜30mmHg', k: 1 }]; }
});
def('vital/血圧（聴診法）/3', (st, ki, c) => { ausc(st, c);
  if (ki === 0) { st.gauge = t => Math.max(AUSC.dia - 8, AUSC.top - t * 4); st.tags = [{ p: 'gauge', l: '1拍動に2〜4mmHg（1〜2目盛り）', k: 1 }]; }
  if (ki === 1) { st.gauge = t => Math.max(AUSC.dia - 8, AUSC.top - t * 8); st.sub = '例：122で音が聞こえはじめ、78で消えた → 122/78mmHg'; st.tags = [{ p: 'gauge', l: '聞こえた値＝最高、消えた値＝最低' }]; }
  if (ki === 2) { st.place.steth = 'neck'; st.place.chest = 'neck'; st.place.bulb = 'deskB'; st.gauge = 0; st.n.talk = 1; memoW(st); st.tags = [{ p: 'memo', l: '了承を得てメモ' }]; }
});
def('vital/血圧（聴診法）/4', (st, ki, c) => { ausc(st, c);
  if (ki === 0) { st.gauge = t => Math.max(0, 140 - t * 60); st.tags = [{ p: 'gauge', l: '再加圧は絶対にしない', k: 1 }]; }
  if (ki === 1) { st.gauge = 0; st.place.steth = 'neck'; st.place.chest = 'neck'; st.place.bulb = 'deskB'; st.n.R = () => c.tip('R', c.onCuffArm(.05, .9)); st.n.L = () => c.tip('L', c.onCuffArm(-.05, .9)); st.tags = [{ p: 'cuff', l: '速やかに減圧→巻き直して再測定' }]; }
});
def('vital/測定終了/0', (st, ki, c) => { sit(st); st.cam = CAM_ARMD; st.place.steth = 'neck'; st.place.chest = 'neck'; st.place.gauge = 'deskG'; st.place.bulb = 'deskB';
  if (ki === 0) { st.place.cuff = t => t < 1.4 ? 'arm' : 'deskFlat'; st.n.R = () => c.tip('R', c.onCuffArm(.04, .9)); st.n.L = () => c.tip('L', c.onCuffArm(-.04, .9)); st.tags = [{ p: 'cuff', l: 'すみやかに外す' }]; }
  if (ki === 1) { st.place.cuff = 'deskFlat'; st.n.R = t => c.tip('R', c.pt('upper', .03 + Math.sin(t * 2) * .01)); st.n.L = t => c.tip('L', c.pt('shoulder', .02)); st.tags = [{ p: 'upper', l: '寝衣を直し、露出を避ける' }]; }
  if (ki === 2) { st.place.cuff = 'deskFlat'; talkD(st, 'ねぎらいの言葉'); }
});
def('vital/測定終了/1', (st) => { st.n = { ...st.n, ...TEACH, st: 'nurse', nu: { hd: .1 }, talk: 1 }; st.place.cuff = 'deskFlat'; st.place.gauge = 'deskG'; st.place.bulb = 'deskB'; st.place.steth = 'neck'; st.place.chest = 'neck'; st.place.memo = 'handL'; st.n.L = nw(TEACH, .28, 1.02, -.06); st.cam = camAt(-.9, 1.6, 2.1, -2.3, 1.1, .8); st.teacher = 1; st.tags = [{ p: 'teacher', l: '指導者に報告' }]; });
def('vital/測定終了/2', (st) => { sit(st); st.place.cuff = 'deskFlat'; st.place.gauge = 'deskG'; st.place.bulb = 'deskB'; st.place.steth = 'neck'; st.place.chest = 'neck'; memoW(st); st.tags = [{ p: 'memo', l: '値・単位・アセスメントを記録' }]; });

// ---- 環境整備
const ENV_TABLE0 = { x: -.85, z: .62 }, ENV_TABLE1 = { x: -1.45, z: 1.55 }, ENV_CHAIR0 = { x: -1.3, z: .05 }, ENV_CHAIR1 = { x: -2.0, z: 1.25 }, ENV_CAB0 = { x: -.85, z: -1.2 }, ENV_CAB1 = { x: -1.55, z: -1.3 }; // 床頭台は作業域の確保でベッドから離す
const NHIGH = { ...NHOME, z: -.1 };
const envMoved = (st, on) => { if (on) { st.table = ENV_TABLE1; st.chair = ENV_CHAIR1; st.cab = ENV_CAB1; } };
def('env/準備/0', (st) => { st.n = { ...st.n, ...DOOR }; handRub(st, DOOR); st.cam = camAt(-1.2, 1.7, 2.4, -2.0, 1.0, 1.2); });
def('env/準備/1', (st) => { st.cam = CAM_TOP; st.sub = 'ベッドサイドへ'; });
def('env/説明/0', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .3, hy: -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['目的を説明', '同意を得る', '次に行うことを伝える'][ki] }]; });
def('env/説明/1', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .3, hy: -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['排泄の有無', '食事・面会の予定'][ki] }]; });
def('env/作業域の確保/0', (st) => { st.cam = CAM_TOP; st.n.nu = { hy: .35, hd: .2 }; st.tags = [{ p: () => [st.table.x, .95, st.table.z], l: '元の位置を覚える' }, { p: () => [-.2, st.bedH + .25, .3], l: 'ベッドの高さ' }, { p: () => [-.85, 1.0, -1.2], l: '床頭台' }]; });
def('env/作業域の確保/1', (st) => { envMoved(st, 1); st.cam = CAM_TOP; st.moveT = 1; st.tags = [{ p: () => [ENV_TABLE1.x, .95, ENV_TABLE1.z], l: 'オーバーテーブル' }, { p: () => [ENV_CHAIR1.x, .95, ENV_CHAIR1.z], l: 'いす' }, { p: () => [ENV_CAB1.x, 1.0, ENV_CAB1.z], l: '床頭台' }]; });
def('env/作業域の確保/2', (st) => { envMoved(st, 1); st.n = { ...st.n, x: -.75, z: -.75, yaw: Math.PI * .75, nu: { knee: .55, lean: .35, hd: .3 } }; st.n.R = [-.47, .14, -.92]; st.cam = camAt(-.05, 1.05, -.15, -.5, .15, -.9); st.tags = [{ p: () => [-.47, .3, -.92], l: 'ストッパーがかかっている', k: 1 }]; });
def('env/作業域の確保/3', (st) => { envMoved(st, 1); st.n = { ...st.n, x: -.85, z: .32, nu: { lean: .2, hd: .35 } }; st.n.R = () => [-.53, st.bedNow - .1, .35]; st.bedH = t => lerp(.45, .72, ss(.8, 3, t)); st.cam = camAt(.9, 1.35, 1.35, -.45, .5, .15); st.tags = [{ p: () => [-.2, st.bedNow + .25, .3], l: '作業しやすい高さへ' }]; });
const ENVH = .72;
def('env/環境整備/0', (st, ki, c) => { envMoved(st, 1); st.bedH = ENVH; st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .15, hd: .4, wide: .14 } };
  if (ki === 0) { // しわ伸ばし: 患者（人形）は動かさない。手前側→奥側の順に、頭側から足側へ（動きはClaudeの補足）
    const T1 = 1.9, T2 = 5.3, T3 = 6.6, T4 = 8.5, T5 = 10.4, T6 = 13.6, T7 = 15.4, F0 = 16.9, F1 = 19.7, H0 = 24.4, H1 = 27.2, Y = ENVH + .018;
    const sd = t => t < T4 + .3 ? -1 : 1; // -1=手前 1=奥
    st.blk = t => ss(.2, 1.8, t);
    st.wr = t => ({ n: 1 - ss(T1 + .2, T2, t) * .75 - ss(T3, T4, t) * .25, f: 1 - ss(T5 + .1, T6, t) * .75 - ss(T6, T7, t) * .25 });
    const zz = t => { const u = t < T4 ? (t - T1) / (T2 - T1) : (t - T5) / (T6 - T5); return lerp(-.55, .55, clamp(u)); }; // 頭側→足側
    // 足側→頭側の端: シーツを端の方へ引いてしわを伸ばし、マットレスを少し持ち上げて入れ込む（ゆうの指定）
    const endQ = t => t >= F0 && t < F1 ? { a: 'f', q: (t - F0) / (F1 - F0) } : t >= H0 && t < H1 ? { a: 'h', q: (t - H0) / (H1 - H0) } : null;
    st.ends = t => { const e = endQ(t), f = t < F0 ? 0 : t >= F1 ? 1 : ss(.5, .9, e.q), h = t < H0 ? 0 : t >= H1 ? 1 : ss(.5, .9, e.q); return { f, h, a: e ? e.a : null }; };
    st.noBoard = t => t > T7;
    st.mlift = t => { const e = endQ(t); if (!e) return null; return { i: e.a === 'f' ? 1 : 0, e: .06 * (ss(.4, .5, e.q) - ss(.9, 1, e.q)), s: 0 }; };
    const NX = t => t < T7 ? (sd(t) < 0 ? -.74 : .76) : t < F1 ? 0 : t < F1 + .9 ? .85 : t < H0 - 1.2 ? .85 : 0, NZ = t => t < T1 ? -.1 : t < T7 ? clamp(zz(t), -.45, .45) * .8 : t < F1 ? 1.33 : t < F1 + .9 ? 1.2 : t < H0 - 1.2 ? -1.15 : -1.33;
    st.n = { ...st.n, x: NX, z: NZ, yaw: t => t < T7 ? (sd(t) < 0 ? Math.PI / 2 : -Math.PI / 2) : t < F1 + .5 ? Math.PI : t < H0 - 1 ? -Math.PI / 2 : 0, nu: t => ({ lean: .4, knee: (t > T3 && t < T4) || t > T6 ? .45 : .28, hd: .45, wide: .17 }) };
    // ひとなで: 体の横から外へ、手のひらをベッドと平行にして少し足側へ
    const stroke = (t, s, off) => { const z0 = zz(t) + off, ph = ((t - (t < T4 ? T1 : T5)) * 1.6) % 1; return [s * lerp(.16, .43, ss(.05, .85, ph)), Y + .02 * Math.sin(ph * Math.PI) * 0, z0 + .06 * ph]; };
    const tuck = (t, s, z0, t0) => { const u = clamp((t - t0) / 1.7); return u < .5 ? [s * lerp(.47, .52, u * 2), ENVH - .07, z0 + .1 * u] : [s * lerp(.5, .4, (u - .5) * 2), ENVH - .17, z0 + .05]; };
    const hand = side => t => { const s = sd(t), off = side === 'R' ? (s < 0 ? .09 : -.09) : (s < 0 ? -.09 : .09);
      if (t < T1) return [s * .36 + (side === 'R' ? 0 : -.04) * s, ENVH + .26, lerp(-.2, .9, ss(.2, 1.8, t)) + (side === 'R' ? .1 : 0)];
      if (t < T2 || (t > T5 && t < T6)) return c.tip(side, stroke(t, s, off));
      if (t < T3) { const u = clamp((t - T2) / (T3 - T2)), zb = side === 'R' ? (s < 0 ? .05 : -.45) : (s < 0 ? -.45 : .05); return c.tip(side, [s * lerp(.1, .4, ss(.35, 1, u)), Y - .004, zb]); } // 背抜き
      if (t < T4) return c.tip(side, tuck(t, s, side === 'R' ? (s < 0 ? .25 : -.25) : (s < 0 ? -.25 : .25), T3));
      if (t < T5) return null;
      if (t < T7 + .2) return c.tip(side, tuck(t, s, side === 'R' ? (s < 0 ? .25 : -.25) : (s < 0 ? -.25 : .25), T6));
      const e = endQ(t); if (!e) return null; const sz = e.a === 'f' ? 1 : -1, xs = (side === 'R' ? 1 : -1) * (sz > 0 ? 1 : -1); // 端に向いて立ったときの左右
      if (e.q < .4) { const u = ss(0, .4, e.q); return c.tip(side, [xs * .2, Y, sz * lerp(.7, .96, u)]); } // 端の方へ引いて伸ばす
      return side === 'L' ? c.tip(side, [xs * .22, ENVH - .17, sz * .93]) : c.tip(side, [xs * .1, lerp(ENVH - .06, ENVH - .17, ss(.5, .85, e.q)), sz * lerp(1.03, .9, ss(.5, .85, e.q))]); }; // 左手でマットレスを持ち上げ、右手は手の甲を上にして入れ込む
    st.n.R = hand('R'); st.n.L = hand('L');
    st.tip = t => t < T1 ? '毛布はたたんで、床につけないように、いすにのせる' : t < T2 || (t > T5 && t < T6) ? '頭側→足側、体の近く→外へ。手のひらをベッドと平行にしてなでる。ベッドは腰の高さ' : t < T3 ? '人形は動かさない。体の下に手を平らに差し入れ、しわを外へ逃がす' : t < T4 || (t > T6 && t < T7) ? '横は対角線の方向に引く。張りすぎると体圧分散マットレスが沈まない' : t < T5 || (t > T7 && t < F0) || (t > F1 && t < H0) ? '回るときは近道せず、ベッドの足側を回る' : (endQ(t)?.q ?? 1) < .4 ? '端を先に引いてから入れると、上下のしわも取れる' : 'ひざを曲げて腰を落とし、片手でマットレスを少し上げる。もう片方は手の甲を上にして入れる';
    st.arrows = t => { const s = sd(t); if (t > T1 && (t < T2 || (t > T5 && t < T6))) { const p = stroke(t, s, 0); return [[[s * .2, Y + .03, p[2]], [s, 0, .25], .2]]; } if (t > T2 && t < T3) return [[[s * .12, Y + .03, -.2], [s, 0, 0], .18]]; if ((t > T3 && t < T4) || (t > T6 && t < T7)) return [[[s * .5, ENVH - .05, .1], [s * .3, 0, .4], .14], [[s * .52, ENVH - .1, -.1], [-s, -1, 0], .1]]; const e = endQ(t); if (e) { const sz = e.a === 'f' ? 1 : -1; return e.q < .4 ? [[[0, Y + .03, sz * .7], [0, 0, sz], .2]] : [[[.1, ENVH - .1, sz * 1.03], [0, -1, -sz], .1], [[-.22, ENVH - .2, sz * .93], [0, 1, 0], .1]]; } return null; };
    st.gripOv = t => { const e = endQ(t); return e && e.q > .4 ? { R: .08, L: .35, tR: .1, tL: .2 } : { R: .06, L: .06, tR: .1, tL: .1 }; };
    st.sub = t => (t < T1 ? 'かけもの（綿毛布）をたたんで、いすにのせる' : t < T2 ? '手前側：頭側から足側へ、手のひらをベッドと平行にして外へ伸ばす' : t < T3 ? '体の下は手を差し入れて、しわを外へ逃がす（患者は動かさない）' : t < T4 ? '横のシーツを対角線の方向に引き、手の甲を上にして入れ直す（張りすぎない）' : t < T5 ? '奥側へ回る' : t < T6 ? '奥側も、頭側から足側へ外へ伸ばす' : t < T7 ? '奥側も入れ直す' : t < F0 ? '足側へ回る' : t < F1 ? (endQ(t).q < .4 ? '足側：シーツを足側へ引いてしわを伸ばす' : '足側：左手でマットレスを少し持ち上げ、右手は手の甲を上にして入れ込む') : t < H0 ? '頭側へ回る' : (endQ(t)?.q ?? 1) < .4 ? '頭側：シーツを頭側へ引いてしわを伸ばす' : '頭側：左手でマットレスを少し持ち上げ、右手は手の甲を上にして入れ込む') + '（Claudeの補足）';
    st.cam = t => t < T1 ? camAt(-1.6, 1.75, .9, -.1, ENVH, -.05) : t < T4 + .5 ? camAt(.95, 1.85, .95, -.35, ENVH, -.05) : t < T7 ? camAt(-.95, 1.85, .95, .35, ENVH, -.05) : t < F1 + .5 ? camAt(1.05, 1.45, 1.75, 0, ENVH - .06, .95) : camAt(1.05, 1.5, -1.5, 0, ENVH - .06, -.95); // 手前の作業は奥の上から、奥の作業は手前の上から映す
    st.tags = [{ p: () => [0, ENVH + .32, .15], l: 'しわを伸ばす（患者は動かさない）' }]; }
  if (ki === 1) { st.wr = 0; st.blk = 1; st.noBoard = 1; const CT = 6, W0 = 1.3, ci = t => Math.min(3, Math.floor(t / CT)), C0 = t => CORN[ci(t)], lq = t => t >= 4 * CT ? 1 : clamp(((t % CT) - W0) / (CT - W0 - .2), 0, 1);
    st.corner = t => Math.min(4, ci(t) + lq(t));
    st.n = { ...st.n, x: t => C0(t).sx < 0 ? -.76 : .78, z: t => C0(t).sz * (lq(t) < .21 ? .8 : .68), yaw: t => C0(t).sx < 0 ? Math.PI / 2 : -Math.PI / 2, nu: t => { const q = lq(t), low = q < .21 || q > .8 || (q > .44 && q < .61); return { lean: low ? .55 : .35, knee: low ? .5 : .25, hd: .5, wide: .18 }; } }; // 低い所はひざを曲げて腰を落とす（ボディメカニクス）
    // 両手で布を持つ: 右手は横の布の先をつまんで持ち上げ・下ろす。左手は角を押さえ、垂れた布を下に入れる（手の動きはClaudeの補足）
    const A = v => [v.x, v.y, v.z];
    const hE = (q, P) => q < .03 ? P.liftE.clone().lerp(P.endP, .5) : q < .2 ? P.liftE : q < .22 ? P.C : q < .42 ? P.C : q < .45 ? P.sideP : q < .61 ? P.sideP.clone().lerp(P.sideU, ss(.45, .6, q)) : q < .78 ? P.fold : q < .81 ? P.fold.clone().lerp(P.out, ss(.78, .81, q)) : q < .97 ? P.out.clone().lerp(P.liftS, ss(.81, .84, q)) : P.liftS.clone().lerp(P.out, ss(.97, 1, q));
    const hM = (q, P) => q < .06 ? P.endP : q < .2 ? P.endP.clone().lerp(P.endU, ss(.07, .18, q)) : q < .24 ? P.endU.clone().lerp(P.tip, ss(.2, .24, q)) : q < .84 ? P.tip : q < .97 ? P.triD.clone().lerp(P.triU, ss(.85, .96, q)) : P.triU;
    st.n.R = t => { const i = ci(t), q = lq(t), P = cornerPts(i), H = cornerHands(CORN[i]); return c.tip('R', A(H.E === 'R' ? hE(q, P) : hM(q, P))); };
    st.n.L = t => { const i = ci(t), q = lq(t), P = cornerPts(i), H = cornerHands(CORN[i]); return c.tip('L', A(H.E === 'L' ? hE(q, P) : hM(q, P))); };
    st.mlift = t => t >= 4 * CT ? null : { i: ci(t), ...mattLift(lq(t)) };
    // コツ（調べた手順の要点を短く）と、動く向きの矢印
    st.tip = t => { const q = lq(t); if (t >= 4 * CT) return ''; return q < CPH.a ? 'マットレスは数cmだけ持ち上げる。手の甲を上にして押し込むと、手を抜くときにシーツがよれない' : q < CPH.b ? '角から約30〜45cmの所を持つ。持ち上げた端が縁と直角になると、底辺が内側の三角になる' : q < CPH.c ? '三角は上にのせたまま。先に垂れた下を入れると、角がずれにくい' : q < .8 ? '交点を押さえる手が折り目の芯になる。三角はその手の上にかぶせる' : '手を抜いたら、角から対角線の方向に引きながら入れる。斜めの折り目がまっすぐ出れば成功'; };
    st.arrows = t => { if (t >= 4 * CT) return null; const i = ci(t), q = lq(t), P = cornerPts(i); if (q <= 0) return null;
      if (q < CPH.a) return [[P.endP, P.D(0, -1, .9), .13], [P.liftE, [0, 1, 0], .1]];
      if (q < CPH.b) return [[P.tip, [0, 1, 0], .15]];
      if (q < CPH.c) return [[P.sideP, P.D(-.8, -1, 0), .13]];
      if (q < .8) return [[P.tip, [0, -1, 0], .15], [P.fold, P.D(1, 0, 0), .06]];
      return [[P.triD, P.D(-.7, -.6, .5), .14], [P.liftS, [0, 1, 0], .1]]; };
    st.gripOv = t => { const i = ci(t), q = lq(t), H = cornerHands(CORN[i]); const gE = q < .2 ? .35 : q < .42 ? .05 : q < .62 ? .1 : q < .8 ? .05 : .35, gM = q < .2 ? .1 : q < .84 ? .72 : .1, tM = q >= .2 && q < .84 ? .95 : .25; const o = {}; o[H.E] = gE; o[H.M] = gM; o.tR = H.M === 'R' ? tM : .25; o.tL = H.M === 'L' ? tM : .25; return o; };
    st.cam = t => { const c = C0(t); return camAt(c.sx * 1.15, 1.42, c.sz * 1.45, c.sx * .46, ENVH - .07, c.sz * .9); };
    st.tags = [{ p: () => { const c = C0(stepT); return [c.sx * .5, ENVH + .14, c.sz * .98]; }, l: '四隅を三角に処理（三角コーナー）', k: 1 }]; }
  if (ki === 2) { st.wr = 0; st.corner = 4; st.blk = t => 1 - ss(3, 4.6, t); st.sub = t => t > 2.9 ? 'たたんだかけものを戻す（Claudeの補足）' : ''; st.cam = CAM_BED; st.n.R = t => { const a = c.pj('chest'); return c.tip('R', [a[0] - .06, a[1] + .13, a[2] + Math.sin(t * 2) * .08]); }; st.n.L = () => { const a = c.pj('armR', .3, 'foreR'); return c.tip('L', [a[0], a[1] + .07, a[2]]); }; st.tags = [{ p: 'pchest', l: '身体の位置・寝衣を整える' }]; }
});
def('env/環境整備/1', (st) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 4; st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .3, hd: .4, wide: .22 } }; st.n.R = [-.35, ENVH + .02, .0]; st.n.L = [-.35, ENVH + .02, -.3]; st.base = 1; st.cam = camAt(-2.1, 1.0, .9, -.6, .5, -.1); st.tags = [{ p: () => [-.85, .1, -.1], l: '足を開き、重心を低く', k: 1 }]; });
def('env/環境整備/2', (st, ki) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 4; st.hold.R = 'cloth'; st.place.cloth = 'handR';
  if (ki === 0) { st.n = { ...st.n, x: -.85, z: -.85, yaw: Math.PI * .95, nu: { lean: .2, hd: .4 } }; st.n.R = t => [-.85 + Math.sin(t * 3) * .12, .8, -1.2 + ((t * .25) % 1) * .2]; st.cam = camAt(.05, 1.55, -.35, -.85, .8, -1.15); st.tags = [{ p: () => [-.85, 1.0, -1.2], l: 'よく触れる所を拭く' }]; }
  if (ki === 1) { st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .15, hd: .4 } }; st.n.R = t => { const u = (t * .2) % 1; return u < .3 ? [-.25 + Math.sin(t * 6) * .15, ENVH + .37 - u * .6, -1.04] : [-.5, ENVH - .12, lerp(-.9, .9, (u - .3) / .7)]; }; st.cam = CAM_BED; st.tags = [{ p: () => [-.2, ENVH + .45, -1.04], l: '上から下へ' }, { p: () => [-.5, ENVH, .5], l: '頭側から足側へ', k: 1 }]; }
});
def('env/環境整備/3', (st) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 4; st.n = { ...st.n, x: ENV_TABLE1.x + .1, z: ENV_TABLE1.z - .55, yaw: 0, nu: { knee: .55, lean: .35, hd: .3 } }; st.n.R = () => [ENV_TABLE1.x - .27, .1, ENV_TABLE1.z - .2]; st.cam = camAt(-.6, .9, 1.2, ENV_TABLE1.x, .2, ENV_TABLE1.z); st.tags = [{ p: () => [ENV_TABLE1.x - .27, .3, ENV_TABLE1.z - .2], l: 'テーブルのストッパー', k: 1 }, { p: () => [-.42, .3, .92], l: 'ベッドのストッパー' }]; });
def('env/終了と片付け/0', (st, ki) => { st.wr = 0; st.corner = 4;
  if (ki === 0) { envMoved(st, 1); st.n = { ...st.n, x: -.85, z: .32, nu: { lean: .2, hd: .35 } }; st.n.R = () => [-.53, st.bedNow - .1, .35]; st.bedH = t => lerp(ENVH, .45, ss(.5, 2.8, t)); st.cam = camAt(.9, 1.35, 1.35, -.45, .5, .15); st.tags = [{ p: () => [-.2, st.bedNow + .25, .3], l: '高さを下げる', k: 1 }]; }
  if (ki === 1) { st.cam = CAM_TOP; st.moveT = 1; st.tags = [{ p: () => [ENV_TABLE0.x, .95, ENV_TABLE0.z], l: '元の位置、または使いやすい位置へ' }]; }
});
def('env/終了と片付け/1', (st, ki) => { st.wr = 0; st.corner = 4; st.n.talk = 1; st.n.nu = { hd: .3, hy: ki ? .3 : -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['終了を告げる', '快適な療養環境か確認'][ki] }]; });

// 前の手順までの物の動きを引きつぐ（テーブル・高さ・しわ）
function stateFor(i) {
  const s = list[i], st = base0(); if (!s) return st;
  // 環境整備は、前の区分で動かした物をそのままにする
  if (test === 'env') { const done = k => list.findIndex(x => x.sec + '/' + x.ii === k); const at = s.si * 100 + s.ii;
    const moved = at >= 201 && at < 400 || (at === 400 && s.ki === 0); if (moved) envMoved(st, 1); if (at >= 300 && at < 400) st.bedH = ENVH; if (at >= 300 && !(at === 300 && s.ki === 0)) { st.wr = 0; st.corner = 4; } if (at === 300 && s.ki === 1) st.blk = 1; }
  return st;
}

// ---------------------------------------------------------------- 動かす
let SPEED = 1; // 「ゆっくり」で半分の速さ
const clock = new THREE.Clock(); let T = 0, stepT = 0, playing = false, voiceOn = true;
const cur = { bedH: .6, table: { x: -.85, z: .62 }, chair: { x: -1.3, z: .05 }, cab: { x: -.85, z: -1.2 }, wr: 1, n: { x: -.8, z: -.28, yaw: Math.PI / 2, path: [], key: '' }, gauge: 0 };
const CH_F = { x: -.97, z: -.12 }, CH_W = { x: -.95, z: -.66 };
const nearSeat = p => Math.hypot(p.x - SEATP.x, p.z - SEATP.z) < .12;
function route(f, t) { if (test !== 'vital') { if (f.x * t.x < 0 && Math.abs(f.x) > .45 && Math.abs(t.x) > .45 && Math.abs(f.z) < 1.3) { const zz = 1.42; return [{ x: f.x, z: zz }, { x: t.x, z: zz }, t]; } return [t]; } const fs = nearSeat(f), ts = nearSeat(t); if (fs && ts) return [{ ...t, sit: 1 }]; if (ts) return [CH_W, CH_F, { x: t.x, z: t.z, sit: 1 }]; if (fs) return [CH_F, CH_W, t]; return [t]; }
let ST = null, C = null;
const pj = (n, t = 0, n2 = null) => { const v = pat ? pat.jw(n, t, n2) : v3(0, 0, 0); return [v.x, v.y, v.z]; };
C = { pj };
const tagsEl = $('tags'); let tagEls = [];
function setTags(tags) { tagsEl.textContent = ''; tagEls = (tags || []).map(t => { const d = document.createElement('div'); d.className = 'tag' + (t.k ? ' k' : ''); d.textContent = t.l; tagsEl.appendChild(d); return { d, t }; }); }
const ev = (x, t) => typeof x === 'function' ? x(t, C) : x;
let camSnap = true;
function enter(i, sp = true, jump = false) {
  camHold = false; $('camR').style.display = 'none'; idx = clamp(i, 0, list.length - 1); const s = list[idx]; try { vpre(idx); } catch { } ST = stateFor(idx); const f = SC[test + '/' + s.sec + '/' + s.ii]; if (f) f(ST, s.ki, C);
  stepT = 0; setTags(ST.tags); ui(); if (sp) speak(s); else stopVoice();
  if (jump) { const g = ST.n; cur.n.x = ev(g.x, 0); cur.n.z = ev(g.z, 0); cur.n.yaw = ev(g.yaw, 0); cur.n.path = []; cur.n.key = ''; camSnap = true; }
}
// 物の置き場の世界の位置
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = v3(0, 0, 0), tmpS = v3(1, 1, 1), up = v3(0, 1, 0);
const plc = k => { const v = ST.place[k]; return typeof v === 'function' ? v(stepT) : v; };
function onTop(obj, x, y, z, ry = 0) { obj.visible = true; obj.position.set(x, y, z); obj.rotation.set(0, ry, 0); obj.scale.set(1, 1, 1); }
// 手の向き（指の向き fd・親指の向き td・手のひらの向き pn）を関節から出す
// 手のひらの向きは、曲げた指の2つ目の節が向く側から決める（向きの符号を見た目で決めずにすむ）
function handFrame(side) {
  const h = nurse.jw('hand' + side), f1 = nurse.jw('f1' + side), f2 = nurse.jw('f2' + side), th = nurse.jw('th' + side);
  const fd = f1.clone().sub(h); if (fd.lengthSq() < 1e-6) fd.set(0, -1, 0); fd.normalize();
  const td = th.clone().sub(h); td.addScaledVector(fd, -td.dot(fd)); if (td.lengthSq() < 1e-8) td.set(1, 0, 0); td.normalize();
  let pn = f2.clone().sub(f1); pn.addScaledVector(fd, -pn.dot(fd)); pn.addScaledVector(td, -pn.dot(td));
  const cx = v3(0, 0, 0).crossVectors(fd, td).normalize(); if (side === 'L') cx.negate();
  if (pn.lengthSq() < 1e-7) pn.copy(cx); else { pn.normalize(); cx.copy(pn); }
  const ft = nurse.jx('f2' + side, 'f1' + side, .8), tt = nurse.jx('th' + side, 'hand' + side, .9);
  return { h, f1, f2, th, fd, td, pn, ft, tt };
}
// 持ち方: pinch=親指と指先でつまむ / power=手のひら全体でにぎる / flat=手のひらにのせる
// at: つまむ点から物の中心までの長さ（物の長い向き＝指の向き）
const GRIP = { thermo: { k: 'pinch', at: .045 }, swab: { k: 'pinch', at: .004 }, wrap: { k: 'pinch', at: .01 }, pen: { k: 'pinch', at: .035 }, chest: { k: 'pinch', at: .0, n: -.004 }, memo: { k: 'flat', n: .012 }, bulb: { k: 'power', n: .026 }, cloth: { k: 'power', n: .018 } };
const GQ = { pinch: [.62, .95], power: [.95, .7], flat: [.18, .25] }; // [指の曲げ, 親指の曲げ]
function grip(obj, side, k) {
  const F = handFrame(side), g = GRIP[k] || { k: 'power', n: .02 }; obj.visible = true; obj.scale.set(1, 1, 1);
  if (g.k === 'pinch') { const p = F.ft.clone().add(F.tt).multiplyScalar(.5); obj.position.copy(p).addScaledVector(F.fd, g.at || 0).addScaledVector(F.pn, g.n || 0); }
  else { const p = F.h.clone().lerp(F.f1, g.k === 'flat' ? .75 : .85); obj.position.copy(p).addScaledVector(F.pn, g.n || .02); }
  const z = F.fd, y = F.pn, x = v3(0, 0, 0).crossVectors(y, z); obj.quaternion.setFromRotationMatrix(tmpM.makeBasis(x, y, z));
}
const fingerTip = side => handFrame(side).ft.clone();
function trayPos() { const tp = plc('tray'); if (tp === 'cart') return [-1.95, .835, -.95]; if (tp === 'hands') { const a = nurse.jw('handR'), b = nurse.jw('handL'); return [(a.x + b.x) / 2, Math.min(a.y, b.y) + .01, (a.z + b.z) / 2]; } if (tp === 'desk') return TRAY_D; return [cur.table.x + .08, .795, cur.table.z]; }
const SLOT = { thermo: [-.17, -.09], swab: [-.17, .08], memo: [.15, .09], gauge: [.08, -.08], bulb: [.17, -.07], cuff: [-.03, .06], steth: [-.03, -.1] };
const slotW = k => { const t = trayPos(), o = SLOT[k] || [0, 0]; return [t[0] + o[0], t[1] + .012, t[2] + o[1]]; };
const ARMDIR = v3(0, 0, -1); // 腕の模型の向き（肩→手）
function placeProps() {
  const tp = trayPos(), trayAt = plc('tray'); P.tray.visible = trayAt !== 'none'; if (P.tray.visible) onTop(P.tray, tp[0], tp[1], tp[2], 0);
  const put = (k, where, o = {}) => { const ob = P[k]; if (!ob) return; ob.visible = true; ob.scale.set(1, 1, 1);
    if (!where || where === 'none') { ob.visible = false; return; }
    if (where === 'tray') { const s = slotW(k); onTop(ob, s[0], s[1], s[2], o.ry || 0); return; }
    if (where === 'handR') return grip(ob, 'R', k); if (where === 'handL') return grip(ob, 'L', k);
    if (where === 'cartFront') { onTop(ob, -1.95 + (o.cx || 0), .835, -.82, o.ry || 0); return; }
    if (where === 'deskG') { onTop(ob, GAUGE_D[0], GAUGE_D[1], GAUGE_D[2], -Math.PI / 2); return; } if (where === 'deskB') { onTop(ob, BULB_D[0], BULB_D[1], BULB_D[2], Math.PI / 2); return; }
    if (where === 'desk') { onTop(ob, MEMO_D[0], MEMO_D[1], MEMO_D[2], 0); return; }
    if (where === 'bin1') { onTop(ob, -2.25, .3, -.25, .5); return; } if (where === 'bin2') { onTop(ob, -2.25, .3, .2, .5); return; }
    if (where === 'cabinet') { onTop(ob, cur.cab.x, .77, cur.cab.z + .08, .3); return; }
    ob.visible = false; };
  // 体温計
  const th = plc('thermo'); if (th === 'axilla') { const ob = P.thermo, a = v3(...AM.ax), dir = v3(.55, .2, .8).normalize(); ob.visible = true; ob.scale.set(1, 1, 1); ob.position.copy(a).addScaledVector(dir, -.045); ob.quaternion.setFromUnitVectors(v3(0, 0, -1), dir); } else put('thermo', th);
  put('swab', plc('swab')); put('wrap', plc('wrap')); put('memo', plc('memo')); put('pen', plc('pen'));
  if (plc('memo') === 'desk' && plc('pen') !== 'handR') { onTop(P.pen, MEMO_D[0] + .07, MEMO_D[1], MEMO_D[2], .2); }
  const bl = plc('bulb'); put('bulb', bl, { cx: -.02, ry: Math.PI / 2 }); if ((bl === 'handL' || bl === 'handR') && ST.squeeze) P.bulb.children[0].scale.set(1, 1 - ping(stepT, .55) * .25, 1.5); else P.bulb.children[0].scale.set(1, 1, 1.5);
  // 計器は送気球のネジのすぐ先についている（写真の血圧計と同じ形）。目盛りは看護師の顔に向ける
  P.bulb.updateMatrixWorld(); const gp = P.bulb.localToWorld(v3(0, .03, -.115)); P.gauge.visible = true; P.gauge.scale.set(1, 1, 1); const inHandB = bl === 'handL' || bl === 'handR'; const fdir = inHandB ? nurse.jw('head').sub(gp).normalize() : up.clone(); P.gauge.position.copy(gp).addScaledVector(fdir, -.012); if (!inHandB) P.gauge.position.y = Math.max(P.gauge.position.y, P.bulb.position.y + .002); P.gauge.quaternion.setFromUnitVectors(up, fdir);
  // マンシェット
  const cf = plc('cuff'); P.cuffFlat.visible = false; P.cuffArm.visible = false;
  if (cf === 'arm') { const ob = P.cuffArm; ob.visible = true; ob.position.set(AM.cuff[0], AM.cuff[1], AM.cuff[2]); ob.quaternion.setFromUnitVectors(up, ARMDIR); }
  else if (cf === 'tray') { const s = slotW('cuff'); onTop(P.cuffFlat, s[0], s[1], s[2], 0); P.cuffFlat.scale.set(1, 1, .4); }
  else if (cf === 'cartFlat') onTop(P.cuffFlat, -1.8, .835, -.95, 0); else if (cf === 'deskFlat') onTop(P.cuffFlat, FLAT_D[0], FLAT_D[1], FLAT_D[2], 0); else if (cf === 'tableFlat') onTop(P.cuffFlat, cur.table.x - .1, .795, cur.table.z, 0);
  // 聴診器
  const sp = plc('steth') || 'tray', cpl = plc('chest'), hd = nurse.jw('head'), nk = nurse.jw('neck'), yw = cur.n.yaw, fw = v3(Math.sin(yw), 0, Math.cos(yw));
  P.steth.visible = true; P.chest.visible = true; P.chest.scale.set(1, 1, 1);
  if (sp === 'tray') { const s = slotW('steth'); P.steth.position.set(s[0] + .05, s[1] + .004, s[2]); P.steth.rotation.set(-Math.PI / 2, 0, 0); P.chest.position.set(s[0] - .06, s[1] + .007, s[2]); P.chest.rotation.set(0, 0, 0); }
  else {
    if (sp === 'front') { const r = nurse.jw('handR'), l = nurse.jw('handL'); P.steth.position.copy(r).lerp(l, .5).add(v3(0, -.1, 0)); P.steth.rotation.set(0, yw + Math.PI / 2, 0); }
    else if (sp === 'ears') { P.steth.position.copy(hd).add(v3(0, -.165, 0)).addScaledVector(fw, .01); P.steth.rotation.set(0, yw + Math.PI / 2, 0); }
    else { P.steth.position.copy(nk).add(v3(0, -.16, 0)).addScaledVector(fw, .1); P.steth.rotation.set(Math.PI, yw + Math.PI / 2, 0); }
    if (cpl === 'handR' || cpl === 'handL') grip(P.chest, cpl === 'handR' ? 'R' : 'L', 'chest');
    else if (cpl === 'brach') { P.chest.position.set(AM.brach[0], AM.brach[1] + .006, AM.brach[2]); P.chest.rotation.set(0, 0, 0); }
    else { P.chest.position.copy(nk).add(v3(0, -.3, 0)).addScaledVector(fw, .13); P.chest.rotation.set(Math.PI / 2, yw, 0); }
  }
  { const y0 = P.steth.position.clone(), c0 = P.chest.position.clone(); tube = setTube(tube, sp === 'tray' ? [y0, v3((y0.x + c0.x) / 2, y0.y + .004, y0.z + .07), c0] : [y0, y0.clone().add(v3(0, -.08, 0)).addScaledVector(fw, .05), c0.clone().add(v3(0, .08, 0)).lerp(y0, .2), c0]); }
  // 血圧計の管（マンシェット→送気球・マンシェット→血圧計）
  if (P.cuffArm.visible || P.cuffFlat.visible) { const cu = P.cuffArm.visible ? P.cuffArm : P.cuffFlat, cp = cu.position.clone().add(v3(-.03, P.cuffArm.visible ? -.03 : .012, 0)), gp = P.gauge.position.clone(); const low = Math.min(cp.y, gp.y) - .01, floorY = (cu === P.cuffFlat && plc('cuff') === 'cartFlat') ? .835 : DY; const mid = cp.clone().lerp(gp, .5).setY(Math.max(floorY + .008, low - .05)); tube2 = setTube(tube2, [cp, mid, gp.clone().add(v3(0, -.005, 0))]); tube3 = setTube(tube3, [cp.clone().add(v3(0, 0, .02)), mid.clone().add(v3(.02, 0, .02)), gp.clone().add(v3(0, -.005, .01))]); } else { tube2 = setTube(tube2, null); tube3 = setTube(tube3, null); }
  put('cloth', plc('cloth'));
  // 時計（看護師の左手首）
  P.watch.visible = test === 'vital' && !!nurse.handL; if (P.watch.visible) { const F = handFrame('L'), w = nurse.jw('foreL', .92, 'handL'); P.watch.position.copy(w).addScaledVector(F.pn, -.03); P.watch.quaternion.setFromUnitVectors(up, F.pn.clone().negate()); }
}
let tube3 = null;
// 場面の関数に渡す手がかり
Object.assign(C, {
  tip: (side, p) => { if (!p) return null; const h = nurse.jw('hand' + side), t = fingerTip(side); const off = t.sub(h); if (off.lengthSq() < 1e-4 || off.length() > .3) off.set(0, -.1, 0); return [p[0] - off.x, p[1] - off.y, p[2] - off.z]; },
  pt: (k, lift = 0) => { const a = AM[k]; return [a[0], a[1] + lift, a[2]]; },
  obj: (k, lift = 0) => { const o = k === 'thermoDisp' ? P.thermo : k === 'bulbScrew' ? P.screw : P[k]; if (!o) return null; const v = o.getWorldPosition(v3(0, 0, 0)); return [v.x, v.y + lift + (k === 'gauge' ? .03 : 0), v.z]; },
  along: (k, u, lift = 0) => { const o = P[k]; const z = v3(0, 0, 1).applyQuaternion(o.quaternion), y = v3(0, 1, 0).applyQuaternion(o.quaternion); const v = o.position.clone().addScaledVector(z, u * .065).addScaledVector(y, lift + .006); return [v.x, v.y, v.z]; },
  circOn: (k, t, r, lift) => { const o = P[k]; const v = o.getWorldPosition(v3(0, 0, 0)); return [v.x + Math.cos(t * 8) * r, v.y + lift, v.z + Math.sin(t * 8) * r]; },
  slot: (k, lift = 0) => { const s = slotW(k); return [s[0], s[1] + lift, s[2]]; },
  onCuff: (off, lift) => [-1.8, .835 + .013 + lift, -.95 + off],
  onFlat: (off, lift) => [FLAT_D[0], FLAT_D[1] + .013 + lift, FLAT_D[2] + off],
  onCuffArm: (dz, k) => [AM.cuff[0] - .03 * k, AM.cuff[1] + .06, AM.cuff[2] + dz],
  axIn: u => { const dir = v3(.55, .2, .8).normalize(), a = v3(...AM.ax).addScaledVector(dir, -(.1 + u * .14)); return [a.x, a.y, a.z]; }
});
const TP = { thermo: () => P.thermo.position, thermoTip: () => v3(0, 0, -.07).applyQuaternion(P.thermo.quaternion).add(P.thermo.position), chest: () => P.chest.position, steth: () => P.steth.position, tube: () => P.steth.position.clone().lerp(P.chest.position, .5), gauge: () => P.gauge.position, bulb: () => P.bulb.position, cuff: () => (P.cuffArm.visible ? P.cuffArm : P.cuffFlat).position, memo: () => P.memo.position, tray: () => P.tray.position, swab: () => P.swab.position, swabL: () => P.swab.position,
  head: () => pat.jw('head'), pchest: () => pat.jw('chest'), teacher: () => teacher.jw('head') };
for (const k in AM) TP[k] = () => v3(...AM[k]);
const proj = v3(0, 0, 0);
function hud(dt) {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const { d, t } of tagEls) { let p = typeof t.p === 'function' ? v3(...t.p()) : (TP[t.p] ? TP[t.p]() : null); if (!p) { d.style.display = 'none'; continue; } proj.copy(p).add(v3(0, .06, 0)).project(cam); if (proj.z > 1) { d.style.display = 'none'; continue; } d.style.display = ''; d.style.left = clamp((proj.x * .5 + .5) * w, 60, w - 60) + 'px'; d.style.top = clamp((-proj.y * .5 + .5) * h, 30, h - 10) + 'px'; }
  const g = ST.gauge == null ? null : ev(ST.gauge, stepT); const gs = $('gauge'); gs.style.display = g == null ? 'none' : 'block'; if (g != null) { cur.gauge = lerp(cur.gauge, g, 1 - Math.exp(-dt * 10)); const a = -135 + clamp(cur.gauge / 300) * 270; $('needle').setAttribute('transform', 'rotate(' + a + ' 50 50)'); $('gv').textContent = Math.round(cur.gauge); P.needle.rotation.y = -a * Math.PI / 180; }
  const ck = ST.clock ? ev(ST.clock, stepT) : null; $('clock').style.display = ck ? 'block' : 'none'; if (ck) $('clock').textContent = ck;
  const tp = ST.tip ? ev(ST.tip, stepT) : ''; $('tip').style.display = tp ? 'block' : 'none'; if (tp && $('tip').dataset.t !== tp) { $('tip').dataset.t = tp; $('tip').innerHTML = '<b>コツ</b>'; $('tip').append(tp); } setArrows(ST.arrows ? ev(ST.arrows, stepT) : null);
  const sub = (ST.sub ? ev(ST.sub, stepT) : '') || (ST.corner !== -1 && typeof ST.corner === 'function' && ev(ST.corner, stepT) < 4 ? cornerText(ev(ST.corner, stepT)) : ''); $('sub').style.display = sub ? 'block' : 'none'; if (sub) $('sub').textContent = sub;
}
function cornerText(p) { const i = Math.min(3, Math.floor(p)), q = p - i, H = cornerHands(CORN[i]), N = { R: '右手', L: '左手' }, E = N[H.E], M = N[H.M];
  const t = q < CPH.a ? `① ${E}でマットレスの端を少し持ち上げ、${M}は手の甲を上にして端のシーツを押し込む` : q < CPH.b ? `② ${M}で角から約30〜45cmの端を持ち、縁と直角に持ち上げて上に三角を作る。${E}は角を押さえる` : q < CPH.c ? `③ ${M}で三角を上にのせたまま、${E}で垂れた下の部分を手の甲を上にして入れる` : q < .8 ? `④ ${E}の手のひらで角の交点を押さえ、${M}で三角をその上に下ろす` : `④ ${E}を抜いてマットレスを少し上げ、${M}で角から対角線の方向に引きながら入れる`;
  return (i + 1) + '/4 ' + CORN[i].name + '　' + t + '（動きはClaudeの補足）'; }
{ const g = $('ticks'); let s = ''; for (let i = 0; i <= 30; i++) { const a = (-135 + i * 9) * Math.PI / 180, r1 = i % 5 ? 40 : 36; s += `<line x1="${50 + Math.sin(a) * r1}" y1="${50 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 44}" y2="${50 - Math.cos(a) * 44}" stroke="#333" stroke-width="${i % 5 ? .8 : 1.6}"/>`; if (i % 5 === 0) s += `<text x="${50 + Math.sin(a) * 28}" y="${52 - Math.cos(a) * 28}" font-size="7" text-anchor="middle" fill="#333">${i * 10}</text>`; } g.innerHTML = s; }

const camGoal = { p: cam.position.clone(), t: ctl.target.clone() };
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, clock.getDelta()); T += dt; stepT += dt * SPEED; if (!ST || !DB.ok) return;
  const k = 1 - Math.exp(-dt * 3.5);
  // ベッド・テーブル・いす
  const bh = ev(ST.bedH, stepT); cur.bedH = typeof ST.bedH === 'function' ? bh : lerp(cur.bedH, bh, k); ST.bedNow = cur.bedH; bedG.position.y = cur.bedH; lift.scale.y = Math.max(.05, cur.bedH - .3); lift.position.y = .18 + (cur.bedH - .3) / 2;
  const mt = ST.moveT ? ss(.3, 2.5, stepT) : 1; for (const [o, key] of [[table, 'table'], [chair, 'chair'], [cabinet, 'cab']]) { const g = ST[key] || ENV_CAB0; const kk = ST.moveT ? 1 - Math.exp(-dt * 2) : k; cur[key].x = lerp(cur[key].x, g.x, kk); cur[key].z = lerp(cur[key].z, g.z, kk); o.position.set(cur[key].x, 0, cur[key].z); }
  const wv = ev(ST.wr, stepT), wn = typeof wv === 'object' ? wv.n : wv, wf = typeof wv === 'object' ? wv.f : wv; cur.wrN = typeof ST.wr === 'function' ? wn : lerp(cur.wrN ?? wn, wn, k); cur.wrF = typeof ST.wr === 'function' ? wf : lerp(cur.wrF ?? wf, wf, k); wr.forEach(w => { const v = w.userData.near ? cur.wrN : cur.wrF; w.visible = v > .02; w.scale.set(1.2 * v + .01, 1, .7); });
  const cp = ev(ST.corner, stepT);
  CORN.forEach((c, i) => cornerShape(c, cp < 0 || cp < i ? -1 : Math.min(1, cp - i)));
  { const ml = ST.mlift ? ev(ST.mlift, stepT) : null; if (ml && (ml.e > 1e-4 || ml.s > 1e-4)) { const c = CORN[ml.i], ax = -ml.e / (c.sz * 1.96), az = ml.s / (c.sx * .94), p = v3(-c.sx * .47, -.15, -c.sz * .98); mattG.quaternion.setFromEuler(new THREE.Euler(ax, 0, az)); mattG.position.copy(p).sub(p.clone().applyQuaternion(mattG.quaternion)); } else { mattG.quaternion.identity(); mattG.position.set(0, 0, 0); } } BOARDS.forEach(b => { b.visible = !ev(ST.noBoard, stepT); }); { const ee = ST.ends ? ev(ST.ends, stepT) : null; ENDS.forEach(E => { const v = ee ? ee[E.sz < 0 ? 'h' : 'f'] : 1, act = ee && ee.a === (E.sz < 0 ? 'h' : 'f'); E.m.visible = v < .98; E.m.scale.y = 1 - clamp(v) * .95; E.m.position.y = -.075 * E.m.scale.y; E.m.material = act ? ENDF : SHEETM; }); }
  { const bo = clamp(ev(ST.blk, stepT) || 0, 0, 1); cur.blk = typeof ST.blk === 'function' ? bo : lerp(cur.blk ?? bo, bo, k); const o = cur.blk; const f = ss(0, .55, o);
    blanket.visible = test === 'env' && o < .6; blanket.scale.set(1, 1, Math.max(.08, 1 - f * .92)); blanket.position.set(0, .01 * f, .34 + .66 * f * .92);
    blanketF.visible = test === 'env' && o >= .6; if (blanketF.visible) { bedG.updateMatrixWorld(true); const a = bedG.localToWorld(v3(0, .26, 1.0)), b = v3(cur.chair.x, .47, cur.chair.z), u = ss(.6, 1, o); blanketF.position.copy(a.lerp(b, u)); blanketF.position.y += Math.sin(u * Math.PI) * .25; } }
  for (const c of casters) c.pd.material = mat(ST.stop ? '#2f9a5b' : '#c8402e', .5);
  // 看護師
  const g = ST.n; let tx = ev(g.x, stepT), tz = ev(g.z, stepT), tyaw = ev(g.yaw, stepT);
  if (ST.carry) { if (stepT < 2.4) { tx = CART.x; tz = CART.z; tyaw = CART.yaw; ST.place.tray = 'cart'; } else { tx = SEATP.x; tz = SEATP.z; tyaw = SEATP.yaw; ST.place.tray = cur.n.sitting ? 'desk' : 'hands'; } }
  // 通り道（いすと机をよけて、いすの前から座る）
  const key = tx.toFixed(2) + ',' + tz.toFixed(2); if (cur.n.key !== key) { cur.n.key = key; cur.n.path = route(cur.n, { x: tx, z: tz }); }
  let st = g.st || 'nurse', sp = 0; const wp = cur.n.path[0] || { x: tx, z: tz }; const dx = wp.x - cur.n.x, dz = wp.z - cur.n.z, dist = Math.hypot(dx, dz);
  if (dist > .02) { const sitMove = wp.sit; const v = sitMove ? .5 : 1.0, mv = Math.min(dist, v * dt); cur.n.x += dx / dist * mv; cur.n.z += dz / dist * mv; if (!sitMove) { const wy = Math.atan2(dx, dz); cur.n.yaw += angD(cur.n.yaw, wy) * (1 - Math.exp(-dt * 9)); st = 'walk'; sp = v; } else { cur.n.yaw += angD(cur.n.yaw, SEATP.yaw) * (1 - Math.exp(-dt * 8)); st = 'sit'; } }
  else { if (cur.n.path.length) cur.n.path.shift(); if (!cur.n.path.length) cur.n.yaw += angD(cur.n.yaw, tyaw) * (1 - Math.exp(-dt * 7)); else st = 'walk'; }
  if (st !== 'walk' && cur.n.path.length === 0 && Math.abs(angD(cur.n.yaw, tyaw)) > .5) st = 'nurse';
  cur.n.sitting = st === 'sit';
  const walking = st === 'walk'; const nn = { x: cur.n.x, z: cur.n.z, yaw: cur.n.yaw };
  nurse.m.makeRotationY(cur.n.yaw).setPosition(cur.n.x, 0, cur.n.z); nurse.yaw = cur.n.yaw;
  let arm = null; const Rt = walking ? null : ev(g.R, stepT), Lt = walking ? null : ev(g.L, stepT);
  if (plc('tray') === 'hands') arm = { k: 'world', R: nw(nn, .32, .97, .2), L: nw(nn, .32, .97, -.2), pole: [.6, -.8, -.2] };
  else if (Rt || Lt) arm = { k: 'world', R: Rt, L: Lt, pole: [.7, -.9, -.4] };
  const held = side => ['thermo', 'swab', 'wrap', 'memo', 'pen', 'bulb', 'cloth'].some(k => plc(k) === 'hand' + side) || plc('chest') === 'hand' + side || plc('tray') === 'hands';
  const kindOf = side => { for (const k of ['thermo', 'swab', 'wrap', 'memo', 'pen', 'bulb', 'cloth']) if (plc(k) === 'hand' + side) return GRIP[k].k; if (plc('chest') === 'hand' + side) return 'pinch'; if (plc('tray') === 'hands') return 'flat'; return null; };
  const go = ST.gripOv ? ev(ST.gripOv, stepT) : null;
  const gq = side => { if (go) return go[side]; if (ST.squeeze === side) return .75 + ping(stepT, .55) * .25; const k = kindOf(side); return k ? GQ[k][0] : ST.hold.rub ? .1 : null; };
  const tq = side => { if (go) return side === 'R' ? go.tR : (go.tL ?? .2); if (ST.squeeze === side) return .75; const k = kindOf(side); return k ? GQ[k][1] : ST.hold.rub ? .2 : 0; };
  nurse.talk = g.talk && (stepT % 3.2) < 2.4 && !walking ? .12 : 0; nurse.mood = .35; nurse.wantL = true;
  let lk = null; if (!walking && (g.lookAt === 'head' || g.talk)) lk = [0, 0];
  nurse.pose(walking ? 'walk' : st, dt, sp, T, { nu: typeof g.nu === 'function' ? g.nu(stepT) : g.nu, arm, look: lk, gripR: gq('R'), gripL: gq('L'), thumbR: tq('R'), thumbL: tq('L') });
  // 患者（人形）
  if (test === 'env') { pat.m.makeRotationY(0).setPosition(0, cur.bedH + .015, -.1); const pr = ST.pat; pat.pose('bedP', dt, 0, T, { bed: { R: pr.R || ARM.side, L: pr.L || ARM.L, hd: -.12 } }); }
  // 指導者
  teacher.m.makeRotationY(TEACH_POS.yaw).setPosition(TEACH_POS.x, 0, TEACH_POS.z); teacher.pose(ST.tpose || 'idle', dt, 0, T, ST.teacher ? { look: [0, 0] } : {}); teacher.talk = 0;
  // カメラ
  const CMv = ev(ST.cam, stepT); if (CMv && !camHold) { camGoal.p.set(CMv[0], CMv[1], CMv[2]); camGoal.t.set(CMv[3], CMv[4], CMv[5]); if (cam.aspect < .8) { camGoal.p.sub(camGoal.t).multiplyScalar(1.25).add(camGoal.t); } const kc = 1 - Math.exp(-dt * (camSnap ? 40 : 2.6)); if (camSnap && cam.position.distanceTo(camGoal.p) < .02) camSnap = false; cam.position.lerp(camGoal.p, kc); ctl.target.lerp(camGoal.t, kc); }
  ctl.update(); cam.position.x = clamp(cam.position.x, -2.95, 1.35); cam.position.z = clamp(cam.position.z, -1.55, 2.6); cam.position.y = clamp(cam.position.y, .3, 2.7);
  // 描く
  ppl.begin(); const cp3 = cam.position; if (test === 'env') ppl.add(pat, cp3.distanceTo(pat.head)); ppl.add(nurse, cp3.distanceTo(nurse.head)); ppl.add(teacher, cp3.distanceTo(teacher.head)); ppl.end();
  placeProps();
  if (window.DBGAX) { if (!window._ax) { window._ax = new THREE.AxesHelper(.15); window._ax2 = new THREE.AxesHelper(.15); scene.add(window._ax, window._ax2); } nurse.hand.decompose(window._ax.position, window._ax.quaternion, tmpS); if (nurse.handL) nurse.handL.decompose(window._ax2.position, window._ax2.quaternion, tmpS); }
  ring.visible = !!ST.ring && test === 'env'; if (ring.visible) { const c = pat.jw('chest'); ring.position.set(c.x, c.y + .24 + Math.sin(T * 2.2) * .02, c.z); ring.rotation.x = Math.PI / 2; ring.scale.setScalar(1.2 + Math.sin(T * 2.2) * .1); }
  arc.visible = !!ST.arc && test === 'vital'; if (arc.visible) { arc.position.set(AM.ax[0], AM.ax[1], AM.ax[2]); arc.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + .1); }
  base.visible = !!ST.base; if (base.visible) { base.position.set(cur.n.x - .05, .006, cur.n.z); base.scale.set(.42, .55, 1); }
  U.uTime.value = T; R.setRenderTarget(RT); R.render(scene, cam); post.uniforms.t.value = RT.texture; R.setRenderTarget(null); R.render(fsScene, fsCam);
  hud(dt);
  if (mode === 'watch' && playing && stepT > stepDur(list[idx]) && !speaking) { if (idx < list.length - 1) enter(idx + 1); else { playing = false; ui(); } }
}
const TEACH_POS = { x: -2.55, z: .6, yaw: Math.PI * .35 };
const angD = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const stepDur = s => s.sec === '物品準備' && s.ii === 4 && s.ki === 2 ? 7 : /1分間|呼吸数を測定/.test(s.t) ? 6 : /三角/.test(s.t) ? 24.5 : /シーツのしわ/.test(s.t) ? 27.7 : /身体の位置や寝衣/.test(s.t) ? 6 : 5;

// ---------------------------------------------------------------- 声（オン/オフ）
// アオナギの声はゲームの決まったセリフだけで、看護の声かけは入っていない。
// 声かけは ElevenLabs で作った mp3（voice/）を Web Audio で流す。LINE の中のブラウザは読み上げに対応していないため。
// 最初に画面をさわったときに音を鳴らせる状態にする（スマホは、さわる前は音を出せない）。
const VOICE_FILES = {"vital/説明/0/0": "voice/s00.mp3", "vital/説明/0/1": "voice/s01.mp3", "vital/説明/0/2": "voice/s02.mp3", "vital/説明/1/0": "voice/s03.mp3", "vital/体温/0/1": "voice/s04.mp3", "vital/体温/0/3": "voice/s05.mp3", "vital/呼吸/0/3": "voice/s06.mp3", "vital/血圧（触診法）/3/3": "voice/s07.mp3", "vital/血圧（聴診法）/3/2": "voice/s07.mp3", "vital/測定終了/0/2": "voice/s08.mp3", "env/説明/0/0": "voice/s09.mp3", "env/説明/0/1": "voice/s01.mp3", "env/説明/0/2": "voice/s10.mp3", "env/説明/1/0": "voice/s11.mp3", "env/説明/1/1": "voice/s12.mp3", "env/終了と片付け/1/0": "voice/s13.mp3", "env/終了と片付け/1/1": "voice/s14.mp3"};
let speaking = false, audio = null, AC = null; const VBUF = new Map();
function actx() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (C) AC = new C(); } if (AC && AC.state === 'suspended') AC.resume().catch(() => { }); return AC; }
addEventListener('pointerdown', () => { const c = actx(); if (c && !c._ok) { const b = c.createBuffer(1, 1, 22050), q = c.createBufferSource(); q.buffer = b; q.connect(c.destination); q.start(0); c._ok = 1; } }, { capture: true });
function vload(f) { let p = VBUF.get(f); if (p) return p; const c = actx(); if (!c) return Promise.reject(); p = fetch(f).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(d => new Promise((ok, ng) => c.decodeAudioData(d, ok, ng))); p.catch(() => VBUF.delete(f)); VBUF.set(f, p); return p; }
function vpre(i) { for (const j of [i, i + 1]) { const t = list[j]; const f = t && VOICE_FILES[sayKey(t)]; if (f) vload(f).catch(() => { }); } }
function speak(s) {
  stopVoice(); const txt = SAY[sayKey(s)]; if (!txt || !voiceOn) return;
  const f = VOICE_FILES[sayKey(s)];
  if (f && actx()) { const my = {}; audio = my; speaking = true; setTimeout(() => { if (audio === my) speaking = false; }, 20000); vload(f).then(b => { if (audio !== my) return; const q = AC.createBufferSource(); q.buffer = b; q.connect(AC.destination); my.src = q; q.onended = () => { if (audio === my) speaking = false; }; q.start(0); }).catch(() => { if (audio === my) speaking = false; }); return; }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(txt); u.lang = 'ja-JP'; u.rate = 1.05; u.pitch = 1.1; const vs = speechSynthesis.getVoices().filter(v => /ja/i.test(v.lang)); const fv = vs.find(v => /female|Kyoko|Haruka|Nanami|O-ren|女性/i.test(v.name)) || vs[0]; if (fv) u.voice = fv;
  speaking = true; u.onend = u.onerror = () => { speaking = false; }; setTimeout(() => { speaking = false; }, 20000); speechSynthesis.speak(u);
}
function stopVoice() { speaking = false; if (audio) { try { audio.src && audio.src.stop(); } catch { } audio = null; } if ('speechSynthesis' in window) speechSynthesis.cancel(); }

// ---------------------------------------------------------------- 画面
function fillPick() { const sel = $('pick'); sel.textContent = ''; const seen = new Set(); list.forEach((s, i) => { const k = s.si + '/' + s.ii; if (seen.has(k)) return; seen.add(k); const o = document.createElement('option'); o.value = i; o.textContent = s.sec + '　' + s.item; sel.appendChild(o); }); }
function ui() {
  const s = list[idx]; if (!s) return;
  $('sec').innerHTML = ''; const sp = document.createElement('span'); sp.textContent = (test === 'vital' ? 'バイタルサイン測定' : '環境整備') + '　' + s.sec + '　' + s.item + '（' + (s.ki + 1) + '/' + s.n + '）'; $('sec').appendChild(sp);
  const sel = $('pick'); const first = list.findIndex(x => x.si === s.si && x.ii === s.ii); sel.value = first;
  $('step').innerHTML = ''; if (s.say) { const b = document.createElement('span'); b.className = 'badge b-say'; b.textContent = '声かけ'; $('step').appendChild(b); } if (s.k) { const b = document.createElement('span'); b.className = 'badge b-key'; b.textContent = '抜けやすい'; $('step').appendChild(b); } $('step').appendChild(document.createTextNode(s.t));
  $('note').textContent = s.note || ''; const sy = SAY[sayKey(s)]; $('say').style.display = sy ? 'block' : 'none'; $('sayT').textContent = sy || '';
  $('play').textContent = playing ? '❚❚ 止める' : '▶ 自動で見る'; $('prog').textContent = (idx + 1) + ' / ' + list.length + '　手順';
}
function setTest(t) { test = t; { const v = t === 'vital'; deskG.visible = armM.visible = chairN.visible = v; bedBase.visible = bedG.visible = table.visible = chair.visible = !v; } if (mode === 'game') { setTimeout(gameMenu, 0); } $('tV').setAttribute('aria-pressed', t === 'vital'); $('tE').setAttribute('aria-pressed', t === 'env'); build(); fillPick(); const b = base0(); cur.bedH = b.bedH; cur.table = { ...b.table }; cur.chair = { ...b.chair }; cur.wr = 1; enter(0, true, true); try { localStorage.setItem('gj3d-test', t); } catch { } }
$('tV').onclick = () => { playing = false; setTest('vital'); }; $('tE').onclick = () => { playing = false; setTest('env'); };
$('prev').onclick = () => { enter(idx - 1); }; $('next').onclick = () => { enter(idx + 1); };
$('slow').onclick = () => { SPEED = SPEED === 1 ? .5 : 1; $('slow').setAttribute('aria-pressed', SPEED < 1); $('slow').textContent = SPEED < 1 ? 'ふつう' : 'ゆっくり'; };
$('play').onclick = () => { playing = !playing; if (playing && idx >= list.length - 1) enter(0); else if (playing) speak(list[idx]); ui(); };
$('pick').onchange = e => { enter(+e.target.value, true, true); };
$('camR').onclick = () => { camHold = false; camSnap = false; $('camR').style.display = 'none'; };
$('voice').onclick = () => { voiceOn = !voiceOn; $('voice').textContent = voiceOn ? '声 ON' : '声 OFF'; $('voice').setAttribute('aria-pressed', voiceOn); if (!voiceOn) stopVoice(); else speak(list[idx]); try { localStorage.setItem('gj3d-voice', voiceOn ? 1 : 0); } catch { } };
try { if (localStorage.getItem('gj3d-voice') === '0') { voiceOn = false; $('voice').textContent = '声 OFF'; $('voice').setAttribute('aria-pressed', 'false'); } } catch { }
window.addEventListener('keydown', e => { if (e.key === 'ArrowRight') enter(idx + 1); if (e.key === 'ArrowLeft') enter(idx - 1); });


// ---------------------------------------------------------------- 4択ゲーム
// まちがいの選択肢と結末の文は Claude が作ったもの。正解は練習表の手順の順番。
let mode = 'watch';
const WRONG = {
  vital: [
    ['声をかけずに、すぐ体温計を入れる', '説明と同意がないまま始めることになります。何をするか伝えてから行います。', 0],
    ['15秒だけ脈拍を測って4倍する', '練習表では、脈拍は1分間測ります。', 0],
    ['母指（親指）を当てて脈拍を測る', '脈拍は示指・中指・薬指の3指の指腹で測ります。', 0],
    ['「呼吸を数えますね」と伝えてから数える', '呼吸は意識すると変わるので、脈拍に続けてそのまま観察します。', 0],
    ['マンシェットを指が入らないくらいきつく巻く', 'きつさは指が1〜2本入る程度です。', 0],
    ['マンシェットの下縁を肘窩にかぶせて巻く', '下縁は肘窩より2〜3cm上に巻きます。', 0],
    ['一気に加圧する', '加圧は一気にせず、一定のリズムで行います。', 0],
    ['音が聞こえなかったので、その場で再加圧する', '再加圧は絶対に行いません。速やかに減圧し、巻き直して測り直します。', 1],
    ['了承を得ずに測定値をメモする', 'メモの前に、患者に了承を得ます。', 0],
    ['手指消毒をしないで患者のもとへ行く', '物品をそろえたら、手指消毒をしてから行きます。', 1],
    ['アルコール綿も外装も一般ごみに捨てる', 'アルコール綿は感染性廃棄物、外装は一般ごみに分けます。', 0],
    ['マンシェットの空気を抜かずにしまう', 'マンシェット内の空気は完全に抜きます。', 0],
    ['測定が終わってもマンシェットを巻いたままにする', '終わったらすみやかに外し、寝衣を直します。', 0]
  ],
  env: [
    ['ストッパーを確かめずにベッドを上げる', 'ベッドが動かないよう、作業の前にストッパーを確認します。', 1],
    ['足側から頭側へ拭く', '清拭は頭側から足側へ行います。', 0],
    ['下から上へ拭く', '清拭は上から下へ行います。', 0],
    ['ベッドを上げたまま終わる', '終わったらベッドの高さを下げます。上げたままだと転落の危険があります。', 1],
    ['動かした物を戻さずに終わる', '物品は元の位置か、使いやすい位置に戻します。', 0],
    ['声をかけずにシーツを引っぱる', '援助ごとに、次に行うことを説明します。', 0],
    ['足を閉じて腰だけ曲げて作業する', '足を開いて支持基底面を広くし、重心を低くします。', 0],
    ['排泄や予定を確かめずに始める', '排泄の有無や食事・面会の予定を確認してから行います。', 0],
    ['物の位置を確かめずに動かす', '終わったあと戻せるように、先に位置と高さを確認します。', 0],
    ['シーツの角を丸めて押しこむ', '角は三角に処理します（三角コーナー）。', 0]
  ]
};
const G = {};
const gEl = () => $('game');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
function setMode(m) { mode = m; $('mW').setAttribute('aria-pressed', m === 'watch'); $('mG').setAttribute('aria-pressed', m === 'game'); $('watch').style.display = m === 'watch' ? '' : 'none'; gEl().style.display = m === 'game' ? 'block' : 'none'; playing = false; stopVoice(); if (m === 'game') gameMenu(); else enter(idx); ui(); try { localStorage.setItem('gj3d-mode', m); } catch { } }
function gameMenu() {
  const g = gEl(); g.textContent = ''; showBefore(0);
  g.appendChild(el('div', 'gq', '次は何をする？ 4択ゲーム'));
  g.appendChild(el('p', 'small', '看護師になったつもりで、次の動作を4つから選びます。まちがえると❤が減り、選び方で結末が変わります。❤は5つです。'));
  const b = el('button', 'opt', '▶ 最初から通しで挑戦（' + list.length + '問）'); b.onclick = () => gameStart(0, list.length); g.appendChild(b);
  const seen = new Set(); TESTS[test].secs.forEach((sec, si) => { const from = list.findIndex(x => x.si === si), to = list.length - [...list].reverse().findIndex(x => x.si === si); if (from < 0 || seen.has(si)) return; seen.add(si); const o = el('button', 'opt', sec.name + 'だけ（' + (to - from) + '問）'); o.onclick = () => gameStart(from, to); g.appendChild(o); });
  const best = (() => { try { return JSON.parse(localStorage.getItem('gj3d-best-' + test) || 'null'); } catch { return null; } })();
  if (best) g.appendChild(el('p', 'small', '通しの最高記録：' + best.ok + '/' + best.n + '問正解（' + best.end + '）'));
}
function showBefore(i) { if (i > 0) enter(i - 1, false, true); else { idx = 0; ST = stateFor(0); ST.tags = []; stepT = 0; setTags([]); stopVoice(); } }
function gameStart(from, to) { Object.assign(G, { i: from, from, to, life: 5, miss: [], ok: 0, danger: 0, done: false }); showBefore(from); ask(); }
function options(i) {
  const s = list[i], used = new Set([s.t]), out = [{ t: s.t, ok: 1 }];
  const later = list.slice(i + 1).filter(x => !used.has(x.t));
  const take = arr => { const c = arr.filter(x => !used.has(x.t)); if (!c.length) return null; const x = c[Math.floor(Math.random() * c.length)]; used.add(x.t); return x; };
  const a = take(later.slice(0, 3)); if (a) out.push({ t: a.t, early: 1 });
  const b = take(later.slice(3)) || take(list.slice(0, i)); if (b) out.push({ t: b.t, early: !!later.includes(b), past: !later.includes(b) });
  const pool = shuffle(WRONG[test].slice()); for (const w of pool) { if (out.length >= 4) break; if (used.has(w[0])) continue; used.add(w[0]); out.push({ t: w[0], why: w[1], d: w[2] }); }
  return shuffle(out);
}
function hearts() { return '❤'.repeat(Math.max(0, G.life)) + '♡'.repeat(Math.max(0, 5 - G.life)); }
function ask() {
  if (G.i >= G.to) return gameEnd(); const s = list[G.i], g = gEl(); g.textContent = '';
  const top = el('div', 'gtop'); top.appendChild(el('span', '', (G.i - G.from + 1) + ' / ' + (G.to - G.from) + '問　' + s.sec)); top.appendChild(el('span', 'hearts', hearts())); g.appendChild(top);
  g.appendChild(el('div', 'gq', '次は何をする？'));
  for (const o of options(G.i)) { const b = el('button', 'opt', o.t); b.onclick = () => answer(o, b); g.appendChild(b); }
}
function answer(o, btn) {
  const s = list[G.i], g = gEl(); [...g.querySelectorAll('.opt')].forEach(b => { b.disabled = true; if (b.textContent === s.t) b.classList.add('ok'); }); 
  let msg;
  if (o.ok) { G.ok++; msg = el('div', 'res ok', '◯ 正解！ 動きを見てみよう。'); }
  else { btn.classList.add('ng'); G.life--; const skipKey = s.k && o.early; if (o.d || skipKey) G.danger++; G.miss.push({ i: G.i, t: s.t, sec: s.sec, why: o.why || null, d: !!(o.d || skipKey) });
    msg = el('div', 'res ng', '× ' + (o.why ? o.why : o.past ? 'それはもう終わった手順です。' : 'まだ早いです。') + ' 正しくは「' + s.t + '」' + (s.k ? '（抜けやすい手順）' : '') + '。'); }
  const hs = g.querySelector('.hearts'); if (hs) hs.textContent = hearts();
  g.appendChild(msg); enter(G.i, true);
  const nx = el('button', 'opt', G.life <= 0 ? '結末を見る' : G.i + 1 >= G.to ? '結末を見る' : '次の問題へ ▶'); nx.style.textAlign = 'center'; nx.style.fontWeight = '700'; nx.onclick = () => { if (G.life <= 0) return gameEnd(); G.i++; ask(); }; g.appendChild(nx);
  nx.scrollIntoView({ block: 'nearest' });
}
function gameEnd() {
  const g = gEl(); g.textContent = ''; const n = G.to - G.from, over = G.life <= 0, perfect = !over && G.miss.length === 0, retry = !over && (G.danger > 0 || G.miss.length >= 3);
  const kind = over ? 'over' : perfect ? 'perfect' : retry ? 'retry' : 'good';
  const E = {
    perfect: ['🎉 完璧エンディング', '指導者「手順も声かけも完璧です。この流れなら本番も大丈夫！」', 'clap'],
    good: ['👍 合格エンディング', '指導者「合格ラインです。まちがえた所だけ見直しておきましょう」', 'thumb'],
    retry: ['📝 再テストエンディング', '指導者「手順は覚えてきていますね。ただ、安全にかかわる所でミスがありました。もう一度練習しましょう」', 'shrug'],
    over: ['💥 ゲームオーバー', '指導者「ストップ。いったん止めて、手順を確かめ直しましょう」', 'shrug']
  }[kind];
  const box = el('div', 'end'); box.appendChild(el('h2', '', E[0])); box.appendChild(el('p', '', E[1])); box.appendChild(el('p', '', '正解 ' + G.ok + ' / ' + (over ? (G.i - G.from + 1) : n) + '問' + (over ? '（' + n + '問中）' : '') + '　' + hearts()));
  if (G.miss.length) { box.appendChild(el('p', '', 'まちがえた手順')); const ul = el('ul'); for (const m of G.miss) ul.appendChild(el('li', '', (m.d ? '⚠ ' : '') + m.sec + '：' + m.t)); box.appendChild(ul); }
  g.appendChild(box);
  const again = el('button', 'opt', '▶ もう一度挑戦'); again.onclick = () => gameStart(G.from, G.to); g.appendChild(again);
  if (G.miss.length) { const w = el('button', 'opt', 'まちがえた所から始める'); w.onclick = () => gameStart(G.miss[0].i, G.to); g.appendChild(w); }
  const m = el('button', 'opt', 'ゲームのメニューへ'); m.onclick = gameMenu; g.appendChild(m);
  if (G.from === 0 && G.to === list.length && !over) { try { const k = 'gj3d-best-' + test, b = JSON.parse(localStorage.getItem(k) || 'null'); if (!b || G.ok > b.ok) localStorage.setItem(k, JSON.stringify({ ok: G.ok, n, end: E[0].replace(/^\S+\s/, '') })); } catch { } }
  // 3Dの結末：看護師が指導者のところへ行き、指導者が反応する
  ST = base0(); ST.n = { ...ST.n, ...TEACH, nu: { hd: .1 } }; ST.teacher = 1; ST.tpose = E[2]; ST.cam = camAt(-.9, 1.6, 2.1, -2.3, 1.1, .8); ST.tags = [{ p: 'teacher', l: E[1].replace(/^指導者/, '').slice(0, 22) + '…' }];
  if (test === 'env') { ST.bedH = kind === 'perfect' || kind === 'good' ? .45 : ENVH; ST.wr = 0; ST.corner = 1; }
  stepT = 0; setTags(ST.tags); stopVoice();
}
$('mW').onclick = () => setMode('watch'); $('mG').onclick = () => setMode('game');
// ---------------------------------------------------------------- 読みこみ
(async () => {
  let pr = 0; const bar = $('lbar'); const tick = setInterval(() => { pr = Math.min(90, pr + 7); bar.style.width = pr + '%'; }, 300);
  await loadPeople('./assets/', 'high');
  clearInterval(tick); bar.style.width = '100%';
  ppl = new PeopleSet(scene, { Q: { msaa: 4 }, register() { } });
  // 看護師：水色の上下・白いくつ・ポニーテール
  nurse = new Person(look([0, 1, 14, 7, 0, 0, 3, 1, 5, 4, 0, 0, 0, 5, 1, 0])); nurse.wantL = true;
  // 患者役の人形：半そでの寝衣（上腕を出してマンシェットを巻けるように）、はだし
  const pl = look([4, 5, 14, 7, 0, 0, 5, 0, 3, 4, 0, 0, 0, 5, 0, 0]); pl.parts = pl.parts.filter(p => !/sneaker|leather|boots|geta/.test(p[1].k)); pat = new Person(pl); pat.wantHead = false;
  // 指導者
  teacher = new Person(look([1, 0, 1, 0, 1, 0, 0, 1, 9, 4, 4, 0, 1, 5, 2, 0]));
  for (const p of [nurse, pat, teacher]) p.snap = true;
  $('load').style.display = 'none';
  let t0 = 'vital'; try { t0 = localStorage.getItem('gj3d-test') || 'vital'; } catch { } const h = location.hash.slice(1); if (h === 'env' || h === 'vital') t0 = h;
  setTest(t0 === 'env' ? 'env' : 'vital'); let m0 = 'watch'; try { m0 = localStorage.getItem('gj3d-mode') || 'watch'; } catch { } if (m0 === 'game') setMode('game');
  frame(); window.GJ3D = { seek: t => { stepT = t; }, bk: () => [blanket.visible, blanketF.visible, cur.blk, stepT.toFixed(2)].join(","), mk: (pts) => { (window.__MK || []).forEach(m => scene.remove(m)); window.__MK = pts.map((p, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.004, 8, 6), new THREE.MeshBasicMaterial({ color: ['#f00', '#0a0', '#00f', '#f0f'][i % 4], depthTest: false })); m.position.copy(p); m.renderOrder = 99; scene.add(m); return m; }); }, vb: async () => { const r = []; for (const [k, p] of VBUF) { try { const b = await p; r.push(k + ":" + b.duration.toFixed(2)); } catch (e) { r.push(k + ":err"); } } return r.join(" ") + " spk=" + speaking + " ac=" + (AC && AC.state); }, hold: (a, b, c, x, y, z) => { camHold = true; cam.position.set(a, b, c); ctl.target.set(x, y, z); ctl.update(); }, cur, insp: (who, j, f, u, r) => { const P0 = (who === 'n' ? nurse : pat).jw(j); const n = { x: P0.x, z: P0.z, yaw: cur.n.yaw }; const q = nw(n, f, P0.y + u, r); userCam = performance.now() + 1e9; cam.position.set(q[0], q[1], q[2]); ctl.target.copy(P0); }, cam, ctl, st: () => ST, P, pat: () => pat, nurse: () => nurse, lockJ: (n, a, b, c) => { const j = pat.jw(n); userCam = performance.now() + 1e9; cam.position.set(j.x + a, j.y + b, j.z + c); ctl.target.copy(j); }, lock: (a, b, c, d, e, f) => { userCam = performance.now() + 1e9; cam.position.set(a, b, c); ctl.target.set(d, e, f); }, enter, setTest, setMode, G, ask, answerFirst: ok => { const b = [...document.querySelectorAll('#game .opt')].find(x => ok ? x.textContent === list[G.i].t : x.textContent !== list[G.i].t); b && b.click(); }, get i() { return idx; }, list: () => list };
})().catch(e => { $('lmsg').textContent = '3Dを読みこめませんでした。' + (e && e.message || e); });
