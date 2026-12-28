// 技術テスト（方法論Ⅳ）の手順を3Dで見るページ
// 人のモデルと動きは「アオナギ オンライン」の people.js をコピーして使う（lib/）。アオナギ本体は変えていない。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U } from './lib/glsl.js';
import { mk } from './lib/materials.js';
import { PeopleSet, Person, makeLook, loadPeople, DB } from './lib/people.js';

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
let userCam = -1e9; ctl.addEventListener('start', () => { userCam = performance.now(); });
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
const matt = box(.92, .14, 1.96, mat('#e9ecef', .9), 0, -.08, 0, bedG); // マットレス
const sheet = box(.95, .01, 1.99, mat('#f7f8f7', .95), 0, .0, 0, bedG); // シーツ
box(.012, .14, 1.99, mat('#f4f5f3', .95), -.475, -.07, 0, bedG); box(.012, .14, 1.99, mat('#f4f5f3', .95), .475, -.07, 0, bedG);
const pillow = box(.55, .1, .34, mat('#f2f4f6', .95), 0, .05, -.80, bedG);
box(.98, .5, .04, mat('#b8a07c', .55), 0, .12, -1.04, bedG); box(.98, .4, .04, mat('#b8a07c', .55), 0, .07, 1.04, bedG); // 頭側・足側の板
box(.03, .03, 1.1, mat('#c6ccd0', .3, .7), .5, .2, -.25, bedG); for (const z of [-.75, -.25, .25]) box(.025, .2, .025, mat('#c6ccd0', .3, .7), .5, .1, z, bedG); // 奥側の柵
const blanket = box(.97, .24, 1.32, mat('#dfe9ef', .95), 0, .1, .34, bedG); // かけもの（足がつき出ない厚さ）
const sw = box(.06, .1, .025, mat('#e1e3e4', .5), -.52, -.12, .35, bedG); box(.03, .02, .01, mat('#2f7a5b', .5, 0, .6), -.52, -.1, .34, bedG); // 高さのスイッチ
// しわ
const wr = []; for (const [x, z, r] of [[-.25, -.2, .3], [-.18, .55, -.4], [-.3, .2, .9], [.1, .65, .2]]) { const w = cyl(.012, .012, .32, mat('#eef0ef', .95), x, .012, z, bedG); w.rotation.set(Math.PI / 2, 0, 0); w.rotation.z = r; w.scale.set(1.2, 1, .7); wr.push(w); }
// 三角コーナー（足側・手前の角）
const corner = grp(bedG); corner.position.set(-.475, 0, 1.0);
const triGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, -.38, 0, -.38, 0], 3)); triGeo.computeVertexNormals();
const tri = new THREE.Mesh(triGeo, mat('#f9faf9', .95)); corner.add(tri); tri.visible = false;
const flap = box(.01, .22, .4, mat('#f2f3f2', .95), -.005, -.25, -.2, corner); flap.visible = false;

// オーバーテーブル・床頭台・いす・ワゴン・ごみ箱
const table = grp(); { box(.75, .03, .4, mat('#d8cdb9', .5), 0, .78, 0, table); box(.05, .75, .05, mat('#9aa1a6', .4, .6), -.32, .4, .15, table); box(.06, .03, .5, mat('#9aa1a6', .4, .6), -.32, .04, 0, table); for (const z of [-.2, .2]) cyl(.03, .03, .03, mat('#2b2e31', .6), -.32, .02, z, table).rotation.z = Math.PI / 2; }
const tableStop = box(.04, .015, .04, mat('#c8402e', .5), -.27, .05, -.2, table);
const cabinet = grp(); box(.45, .75, .45, mat('#cbb798', .55), 0, .375, 0, cabinet); box(.47, .02, .47, mat('#b9a483', .5), 0, .76, 0, cabinet); box(.2, .2, .1, mat('#ece9e2', .7), -.05, .86, .05, cabinet); // 床頭台
const chair = grp(); box(.42, .04, .42, mat('#5d7f95', .6), 0, .45, 0, chair); box(.42, .42, .04, mat('#5d7f95', .6), 0, .68, .2, chair); for (const [x, z] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]]) box(.03, .45, .03, mat('#888', .4, .6), x, .22, z, chair);
const cart = grp(); cart.position.set(-1.95, 0, -.95); box(.6, .03, .42, mat('#e6e8ea', .4, .3), 0, .82, 0, cart); box(.6, .03, .42, mat('#e6e8ea', .4, .3), 0, .35, 0, cart); for (const [x, z] of [[-.28, -.19], [.28, -.19], [-.28, .19], [.28, .19]]) box(.02, .82, .02, mat('#aab', .3, .7), x, .41, z, cart);
const bottle = grp(cart); bottle.position.set(.2, .835, -.1); cyl(.035, .035, .16, mat('#dfeef5', .2), 0, .08, 0, bottle); cyl(.012, .012, .05, mat('#fff', .4), 0, .18, 0, bottle);
const bins = [[-2.25, -.25, '#d8a32a', '感染性廃棄物'], [-2.25, .2, '#5b8fb9', '一般ごみ']].map(([x, z, c, n]) => { const g = grp(); g.position.set(x, 0, z); cyl(.15, .13, .4, mat(c, .6), 0, .2, 0, g); cyl(.155, .155, .02, mat('#333', .5), 0, .41, 0, g); g.userData.name = n; return g; });
const door = box(.9, 2.05, .04, mat('#b59a74', .6), -2.6, 1.02, 1.9); door.rotation.y = Math.PI / 2;

// 物品
const P = {}; const tray = grp(); { box(.36, .015, .26, mat('#e9eef2', .4), 0, .008, 0, tray); for (const [w, d, x, z] of [[.36, .01, 0, .13], [.36, .01, 0, -.13], [.01, .26, .18, 0], [.01, .26, -.18, 0]]) box(w === .01 ? .01 : w, .025, w === .01 ? d : .01, mat('#d5dde3', .4), x, .02, z, tray); } P.tray = tray;
P.thermo = grp(); { box(.016, .011, .13, mat('#cfdbe6', .3), 0, 0, 0, P.thermo); box(.008, .011, .025, mat('#9aa3a8', .3, .8), 0, 0, -.07, P.thermo); box(.011, .002, .03, mat('#38464d', .2, 0, .15), 0, .006, .03, P.thermo); }
P.swab = grp(); { box(.04, .004, .04, mat('#ffffff', .9), 0, 0, 0, P.swab); }
P.wrap = grp(); { box(.045, .003, .045, mat('#7fb2d8', .5), 0, 0, 0, P.wrap); }
P.memo = grp(); { box(.075, .006, .1, mat('#fbfaf3', .9), 0, 0, 0, P.memo); box(.006, .006, .12, mat('#24425f', .4), .05, .006, 0, P.memo); }
P.cloth = grp(); { box(.18, .012, .12, mat('#9fd0b0', .95), 0, 0, 0, P.cloth); }
P.gauge = grp(); { cyl(.045, .045, .02, mat('#e8eaec', .3, .5), 0, 0, 0, P.gauge, 28); const f = cyl(.04, .04, .002, mat('#ffffff', .6), 0, .011, 0, P.gauge, 28); P.needle = box(.003, .003, .035, mat('#c22', .4), 0, .013, 0, P.gauge); P.needle.geometry.translate(0, 0, -.016); }
P.bulb = grp(); { const b = sph(.028, mat('#25282b', .6), 0, 0, 0, P.bulb); b.scale.set(1, 1, 1.5); cyl(.009, .009, .03, mat('#888', .3, .8), 0, 0, -.05, P.bulb).rotation.x = Math.PI / 2; }
P.cuffFlat = grp(); { box(.13, .012, .5, mat('#2c4f7a', .8), 0, 0, 0, P.cuffFlat); }
P.cuffArm = grp(); { const c = cyl(.062, .062, .13, mat('#2c4f7a', .8), 0, 0, 0, P.cuffArm, 24); c.geometry = new THREE.CylinderGeometry(.062, .062, .13, 24, 1, true); }
P.watch = grp(); { cyl(.016, .016, .008, mat('#ddd', .3, .6), 0, 0, 0, P.watch); }
P.chest = grp(); { cyl(.022, .022, .012, mat('#c9ced2', .25, .8), 0, 0, 0, P.chest); }
P.steth = grp(); { for (const s of [-1, 1]) { const t = cyl(.003, .003, .14, mat('#c9ced2', .25, .8), s * .02, .07, 0, P.steth); t.rotation.z = s * .25; sph(.006, mat('#222', .5), s * .038, .14, 0, P.steth); } }
for (const k in P) if (k !== 'needle') scene.add(P[k]);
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
  return { bedH: test === 'vital' ? .6 : .45, n: { ...NHOME, st: 'nurse', nu: {}, R: null, L: null, talk: 0, lookAt: null }, pat: {}, hold: {}, place: { tray: test === 'vital' ? 'table' : 'none', thermo: 'tray', swab: 'tray', wrap: 'none', memo: 'tray', gauge: 'tray', bulb: 'tray', cuff: 'tray', steth: 'tray', cloth: test === 'env' ? 'cabinet' : 'none' }, table: { x: -.85, z: .62 }, chair: { x: -1.3, z: .05 }, stop: 1, tStop: 1, wr: 1, corner: -1, gauge: null, clock: null, sub: '', tags: [], cam: null, base: null, ring: null, arc: null };
}
// 患者の腕（R=手前・看護師側）。値は肩の [前後, ねじり, 開き, ひじ]
const ARM = { side: [.22, 0, -.15, 0], up: [.08, 0, -.75, -.1], palm: [.25, 0, -.32, 0], out: [.22, 0, -.45, 0], L: [.22, 0, .15, 0] }; // ベッドの面に腕がのる値（めりこまない・浮かない）
const SC = {}; // 'test/sec/ii' -> (st, ki) => 状態の調整
const def = (k, f) => { SC[k] = f; };
const camAt = (px, py, pz, tx, ty, tz) => [px, py, pz, tx, ty, tz];
const CAM_BED = camAt(.95, 1.75, 1.35, -.35, .7, -.3), CAM_ARM = camAt(.8, 1.75, .65, -.5, .76, -.3), CAM_CART = camAt(-.95, 1.6, .15, -1.95, .95, -.75), CAM_TOP = camAt(.6, 2.5, 2.2, -.4, .5, .1), CAM_TALK = camAt(.85, 1.55, -.05, -.55, .95, -.55);

// ---- バイタル
const handRub = (st, n) => { st.n.R = t => circ(nw(n, .3, 1.08, .02), t, .03, 8); st.n.L = t => circ(nw(n, .3, 1.08, -.02), t + 1.4, .03, 8); st.n.nu = { hd: .35 }; };
def('vital/物品準備/0', (st, ki) => { st.n = { ...st.n, ...CART }; handRub(st, CART); st.place.tray = 'cart'; st.cam = CAM_CART; st.tags = [{ p: () => A3(bottle.getWorldPosition(v3(0, 0, 0))).map((v, i) => i === 1 ? v + .22 : v), l: '手指消毒剤' }]; });
def('vital/物品準備/1', (st, ki) => {
  const n = CART; st.n = { ...st.n, ...n, nu: { hd: .45, lean: .1 } }; st.place.tray = 'cart'; st.cam = camAt(-1.05, 1.5, -.15, -1.95, 1.0, -.75);
  st.hold.R = 'thermo'; st.place.thermo = 'handR'; st.n.R = nw(n, .34, 1.05, .06);
  if (ki === 0) { st.n.L = t => nw(n, .3, 1.05, -.03 + Math.sin(t * 2) * .005); st.tags = [{ p: 'thermo', l: '電源を入れて表示を確認' }]; }
  if (ki === 1) { st.n.L = nw(n, .36, 1.07, -.0); st.tags = [{ p: 'thermo', l: '感温部の汚れ・破損', k: 1 }]; }
  if (ki === 2) { st.hold.L = 'swab'; st.place.swab = 'handL'; st.n.L = t => nw(n, .34 + ((t * .45) % 1) * .0, 1.06, .06 - (.05 - ((t * .5) % 1) * .12)); st.tags = [{ p: 'thermo', l: '感温部から全体へ' }]; }
});
def('vital/物品準備/2', (st, ki) => {
  const n = CART; st.n = { ...st.n, ...n, nu: { hd: .4, lean: .1 } }; st.place.tray = 'cart'; st.cam = camAt(-1.05, 1.5, -.15, -1.95, 1.0, -.75);
  st.place.steth = 'front';
  if (ki === 0) { st.n.R = nw(n, .33, 1.18, .06); st.n.L = nw(n, .33, 1.18, -.06); st.tags = [{ p: 'steth', l: 'イヤーピース' }]; }
  if (ki === 1) { st.n.R = t => nw(n, .33, 1.08, .12 - Math.sin(t * 1.5) * .05); st.n.L = nw(n, .33, 1.08, -.12); st.tags = [{ p: 'steth', l: 'チューブに亀裂がないか' }]; }
  if (ki === 2) { st.place.steth = 'ears'; st.hold.R = 'chest'; st.place.chest = 'handR'; st.n.R = nw(n, .3, 1.05, .05); st.n.L = t => nw(n, .3, 1.05 + ping(t, .5) * .03, -.0); st.tags = [{ p: 'chest', l: '膜面とベル面を軽くたたく' }]; }
  if (ki === 3) { st.hold.R = 'chest'; st.place.chest = 'handR'; st.hold.L = 'swab'; st.place.swab = 'handL'; st.n.R = nw(n, .3, 1.05, .05); st.n.L = t => circ(nw(n, .3, 1.07, .05), t, .012, 9); st.tags = [{ p: 'chest', l: '最後は膜面に戻す', k: 1 }]; }
});
def('vital/物品準備/3', (st, ki) => {
  const n = CART; st.n = { ...st.n, ...n, nu: { hd: .45, lean: .15 } }; st.place.tray = 'cart'; st.cam = camAt(-1.05, 1.5, -.15, -1.95, 1.0, -.75);
  st.place.gauge = 'cartFront'; st.place.cuff = 'cartFlat'; st.place.bulb = 'handL'; st.hold.L = 'bulb'; st.n.L = nw(n, .3, .98, -.12);
  if (ki === 0) { st.gauge = 0; st.n.L = nw(n, .25, .95, -.15); st.tags = [{ p: 'gauge', l: '0点を確認', k: 1 }]; }
  if (ki === 1) { st.gauge = t => Math.min(120, t * 45); st.n.L = t => nw(n, .3, .98 + ping(t, .6) * .01, -.12); st.tags = [{ p: 'cuff', l: '空気がもれないか' }]; }
  if (ki === 2) { st.gauge = 120; st.n.R = nw(n, .3, .99, -.08); st.tags = [{ p: 'bulb', l: '送気球のネジ' }]; }
  if (ki === 3) { st.gauge = t => Math.max(0, 120 - t * 120); st.n.R = t => circ(nw(n, .3, .99, -.08), t, .006, 5); st.tags = [{ p: 'gauge', l: 'すみやかに下がるか' }]; }
  if (ki === 4) { st.gauge = 0; st.place.bulb = 'cartFront'; st.hold.L = null; st.n.R = t => nw(n, .3, .86 - ping(t, .7) * .02, .02); st.n.L = t => nw(n, .3, .86 - ping(t + .3, .7) * .02, -.1); st.tags = [{ p: 'cuff', l: '空気を完全に抜く' }]; }
  if (ki === 5) { st.hold.L = null; st.place.bulb = 'cartFront'; st.hold.R = 'swab'; st.place.swab = 'handR'; st.n.R = t => nw(n, .3 + Math.sin(t * 3) * .06, .87, .0); st.n.L = nw(n, .3, .87, -.15); st.tags = [{ p: 'cuff', l: 'マンシェットと送気球を拭く' }]; }
});
def('vital/物品準備/4', (st, ki) => {
  const n = CART; st.n = { ...st.n, ...n }; st.place.tray = 'cart'; st.cam = CAM_CART;
  if (ki === 0) { st.n.nu = { lean: .25, hd: .4 }; st.n.R = t => nw(n, .38, .9 + ping(t, 1.5) * .06, .0); st.n.L = nw(n, .35, .86, -.15); st.tags = [{ p: 'tray', l: 'トレイに物品を入れる' }]; }
  if (ki === 1) { st.n = { ...st.n, ...BINS, nu: { lean: .2, hd: .4 } }; st.cam = camAt(-1.2, 1.5, .6, -2.2, .4, 0); st.place.swab = 'handR'; st.place.wrap = 'handL'; st.hold.R = 'swab'; st.hold.L = 'wrap'; st.n.R = t => [-2.25, .55 - ss(1, 2, t) * .12, -.25]; st.n.L = t => [-2.25, .55 - ss(2.5, 3.5, t) * .12, .2]; if (0) st; st.tags = [{ p: () => [-2.25, .75, -.25], l: 'アルコール綿→感染性廃棄物' }, { p: () => [-2.25, .75, .2], l: '外装→一般ごみ' }]; }
  if (ki === 2) { st.carry = 1; st.sub = '手指を消毒してから、トレイを持って患者のもとへ'; st.cam = CAM_BED; }
});
def('vital/説明/0', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .25, hy: -.15, lean: .08 }; st.n.lookAt = 'head'; st.cam = CAM_TALK; if (ki === 0) st.tags = [{ p: 'head', l: '目的・2回測ることを説明' }]; if (ki === 1) st.tags = [{ p: 'head', l: '同意を得る' }]; if (ki === 2) st.tags = [{ p: 'head', l: '次に行うことを伝える' }]; });
def('vital/説明/1', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .25, hy: -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: '30分以内の運動・入浴・食事・排泄、室温' }]; });
def('vital/体温/0', (st, ki, c) => {
  st.cam = CAM_ARM; st.n.nu = { lean: .45, knee: .12, hd: .3 };
  if (ki === 0) { st.place.swab = 'handL'; st.hold.L = 'swab'; st.place.wrap = 'handR'; st.hold.R = 'wrap'; st.n.R = t => nw(NHOME, .35, .88 + ss(.5, 1.5, t) * .03, .1 + ss(.5, 1.5, t) * .04); st.n.L = nw(NHOME, .35, .88, .02); st.tags = [{ p: 'swabL', l: '観音開きで開ける' }]; }
  if (ki === 1) { st.pat.R = ARM.up; st.n.talk = 1; st.hold.R = 'thermo'; st.place.thermo = 'handR'; st.n.R = t => { const a = c.pj('armR', -.0, 'chest', 0); const u = ss(.8, 2.6, t); return [a[0] - .06 + u * .03, a[1] - .02 - (1 - u) * .05, a[2] + .16 - u * .1]; }; st.n.L = () => { const e = c.pj('foreR', 0); return [e[0], e[1] + .05, e[2]]; }; st.arc = 1; st.tags = [{ p: 'axilla', l: '腋窩中央へ、下から30〜45°', k: 1 }]; }
  if (ki === 2) { st.pat.R = ARM.side; st.place.thermo = 'axilla'; st.n.L = () => { const e = c.pj('armR', .5, 'foreR'); return [e[0] - .02, e[1] + .06, e[2]]; }; st.arc = 1; st.n.nu = { lean: .48, knee: .14, hd: .45 }; st.tags = [{ p: 'axilla', l: '挿入角度を確認' }]; }
  if (ki === 3) { st.place.thermo = 'tray'; st.hold.L = 'memo'; st.place.memo = 'handL'; st.n.talk = 1; st.n.nu = { hd: .45 }; st.n.L = nw(NHOME, .3, 1.0, -.05); st.n.R = t => circ(nw(NHOME, .3, 1.02, .02), t, .01, 6); st.tags = [{ p: 'memo', l: '了承を得てメモ' }]; }
});
// 指先がそこに触れるように、手首の目標を看護師側へ少しずらす
const touch = (p, lift = .02, back = .075) => { const sx = cur.n.x, sz = cur.n.z, dx = sx - p[0], dy = 1.3 - p[1], dz = sz - p[2], l = Math.hypot(dx, dy, dz) || 1; return [p[0] + dx / l * back, p[1] + lift + dy / l * back * .5, p[2] + dz / l * back]; };
const wristR = c => { const w = c.pj('foreR', .9, 'handR'); return touch([w[0] + .01, w[1] + .03, w[2]]); };
def('vital/脈拍/0', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.palm; st.n.nu = { lean: .46, knee: .14, hd: .35 }; st.n.R = () => wristR(c); st.n.L = nw(NHOME, .28, 1.0, -.12); st.place.watch = 'handL'; st.tags = [{ p: 'wrist', l: ['示指・中指・薬指の3指', '圧痕がつかない力で軽く', '1分間'][ki], k: ki === 1 }]; if (ki === 2) st.clock = t => '脈拍 ' + Math.min(60, Math.floor(t * 12)) + '秒 / 60秒（早送り）'; });
def('vital/呼吸/0', (st, ki, c) => { st.cam = camAt(.75, 1.5, .25, -.35, .75, -.4); st.pat.R = ARM.palm; st.n.nu = { lean: .46, knee: .14, hd: .3, hy: -.25 }; st.n.R = () => wristR(c); st.n.L = nw(NHOME, .28, 1.0, -.12); st.place.watch = 'handL'; st.ring = 'chest';
  st.tags = [{ p: 'pchest', l: ['脈拍に続けて、手はそのまま', '胸郭の動き（胸腹式か腹式か）', '呼吸数を1分間', '了承を得てメモ'][ki], k: ki === 0 }];
  if (ki === 0) st.sub = '呼吸を測ると言わずに、脈拍を測るふりのまま観察する';
  if (ki === 2) st.clock = t => '呼吸 ' + Math.min(60, Math.floor(t * 12)) + '秒 / 60秒（早送り）';
  if (ki === 3) { st.ring = null; st.n.R = t => circ(nw(NHOME, .3, 1.02, .02), t, .01, 6); st.hold.L = 'memo'; st.place.memo = 'handL'; st.n.L = nw(NHOME, .3, 1.0, -.05); st.n.nu = { hd: .45 }; st.n.talk = 1; st.tags = [{ p: 'memo', l: '脈拍数・呼吸数・呼吸状態' }]; }
});
const cuffPos = c => c.pj('armR', .58, 'foreR');
const brach = c => { const e = c.pj('foreR', 0); return touch([e[0] + .015, e[1] + .035, e[2] - .01]); };
def('vital/血圧（触診法）/0', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .35 };
  if (ki === 0) { st.n.R = t => { const a = c.pj('armR', .45, 'foreR'); return [a[0], a[1] + .06, a[2] - ss(0, 2, t) * .1]; }; st.n.L = () => { const a = c.pj('armR', .7, 'foreR'); return [a[0], a[1] + .05, a[2]]; }; st.tags = [{ p: 'upper', l: '上腕を十分に露出' }]; }
  if (ki === 1) { st.n.R = t => { const u = (t * .35) % 1; const w = wristR(c), b = brach(c), a = c.pj('armR', .5, 'foreR'); return u < .5 ? [lerp(w[0], b[0], u * 2), lerp(w[1], b[1], u * 2), lerp(w[2], b[2], u * 2)] : [lerp(b[0], a[0], (u - .5) * 2), lerp(b[1], a[1] + .05, (u - .5) * 2), lerp(b[2], a[2], (u - .5) * 2)]; }; st.n.L = nw(NHOME, .3, .95, -.15); st.tags = [{ p: 'wrist', l: '橈骨動脈' }, { p: 'brach', l: '上腕動脈の走行' }]; }
});
const wrapCuff = (st, ki, c) => { st.place.cuff = 'arm'; st.place.gauge = 'bedEdge'; st.place.bulb = 'bedEdge'; st.n.R = () => { const a = cuffPos(c); return [a[0] - .02, a[1] + .07, a[2]]; }; st.n.L = () => { const a = cuffPos(c); return [a[0] + .0, a[1] + .07, a[2] + .07]; };
  st.tags = [[{ p: 'cuff', l: 'ゴム嚢の中心を上腕動脈の上に' }], [{ p: 'brach', l: '下縁は肘窩より2〜3cm上', k: 1 }], [{ p: 'cuff', l: '指が1〜2本入るきつさ' }]][ki]; };
def('vital/血圧（触診法）/1', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .4 }; wrapCuff(st, ki, c); if (ki === 2) st.n.L = () => { const a = cuffPos(c); return [a[0] + .02, a[1] + .065, a[2] + .065]; }; });
const PALP = { lost: 120, top: 145, first: 118 };
def('vital/血圧（触診法）/2', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.place.cuff = 'arm'; st.place.gauge = 'bedEdge'; st.place.bulb = 'handL'; st.hold.L = 'bulb'; st.n.nu = { lean: .48, knee: .14, hd: .35 }; st.n.R = () => wristR(c); st.n.L = t => nw(NHOME, .32, .86, -.12);
  const pump = t => nw(NHOME, .32, .86 + ping(t, .55) * .012, -.12);
  if (ki === 0) { st.gauge = 0; st.tags = [{ p: 'wrist', l: '3指で脈拍を触診' }]; }
  if (ki === 1) { st.n.L = pump; st.gauge = t => Math.min(PALP.lost, t * 30); st.tags = [{ p: 'wrist', l: '脈拍を感じながら徐々に加圧' }]; }
  if (ki === 2) { st.n.L = pump; st.gauge = t => Math.min(PALP.top, PALP.lost + t * 12); st.sub = '例：脈が120で触れなくなったら、140〜150まで上げる'; st.tags = [{ p: 'gauge', l: '触れなくなった値＋20〜30mmHg', k: 1 }]; }
  if (ki === 3) { st.gauge = t => Math.max(PALP.first, PALP.top - t * 6); st.n.R = () => wristR(c); st.tags = [{ p: 'bulb', l: 'ネジをゆるめて徐々に減圧' }]; }
  if (ki === 4) { st.gauge = PALP.first; st.sub = '例：118で脈が戻った → 触診法の値は118'; st.tags = [{ p: 'wrist', l: 'はじめて触れた値を確認', k: 1 }]; }
  if (ki === 5) { st.gauge = t => Math.max(0, PALP.first - t * 80); st.tags = [{ p: 'gauge', l: '速やかに減圧' }]; }
});
def('vital/血圧（触診法）/3', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .35, knee: .1, hd: .4 }; st.place.gauge = 'bedEdge'; st.place.bulb = 'bedEdge';
  if (ki === 0) { st.place.cuff = 'handR'; st.hold.R = 'cuffFlat'; st.n.R = t => { const a = cuffPos(c); return [a[0] - .05 - ss(0, 2, t) * .1, a[1] + .08 + ss(0, 2, t) * .08, a[2]]; }; st.n.L = () => { const a = cuffPos(c); return [a[0], a[1] + .07, a[2] + .06]; }; st.tags = [{ p: 'upper', l: 'マンシェットを外す' }]; }
  if (ki === 1) { st.place.cuff = 'tableFlat'; st.gauge = 0; st.n.R = t => nw(NHOME, .4, .84 - ping(t, .7) * .02, .55); st.n.L = t => nw(NHOME, .4, .84 - ping(t + .3, .7) * .02, .4); st.n = { ...st.n, z: NHOME.z + .3 }; st.tags = [{ p: 'cuff', l: 'ゴム嚢を押して空気を完全に抜く' }]; }
  if (ki === 2) { st.place.cuff = 'tableFlat'; st.gauge = 0; st.tags = [{ p: 'gauge', l: '0点を確認', k: 1 }]; }
  if (ki === 3) { st.place.cuff = 'tableFlat'; st.n.talk = 1; st.hold.L = 'memo'; st.place.memo = 'handL'; st.n.L = nw(NHOME, .3, 1.0, -.05); st.n.R = t => circ(nw(NHOME, .3, 1.02, .02), t, .01, 6); st.n.nu = { hd: .45 }; st.tags = [{ p: 'memo', l: '了承を得てメモ' }]; }
});
def('vital/血圧（聴診法）/0', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .4 };
  if (ki === 0) { st.n.R = () => brach(c); st.n.L = nw(NHOME, .3, .95, -.15); st.tags = [{ p: 'brach', l: '肘関節の上腕動脈を触知' }]; }
  else wrapCuff(st, ki - 1, c);
});
const stethOn = (st, c) => { st.place.steth = 'ears'; st.place.cuff = 'arm'; st.place.gauge = 'bedEdge'; st.hold.R = 'chest'; st.place.chest = 'handR'; st.n.R = () => brach(c); };
def('vital/血圧（聴診法）/1', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .4 }; st.place.cuff = 'arm'; st.place.gauge = 'bedEdge'; st.place.bulb = 'bedEdge';
  if (ki === 0) { st.place.steth = 'ears'; st.n.R = () => brach(c); st.n.L = nw(NHOME, .3, .95, -.15); st.tags = [{ p: 'brach', l: '上腕動脈を触知' }]; }
  if (ki === 1) { stethOn(st, c); st.n.L = nw(NHOME, .3, .95, -.15); st.tags = [{ p: 'brach', l: '膜面を上腕動脈の上に' }]; }
  if (ki === 2) { stethOn(st, c); st.n.L = () => { const b = brach(c); return [b[0] - .02, b[1] + .03, b[2] + .03]; }; st.tags = [{ p: 'brach', l: '片手で軽く固定' }]; }
});
const AUSC = { top: 145, sys: 122, dia: 78 };
def('vital/血圧（聴診法）/2', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .35 }; stethOn(st, c); st.place.bulb = 'handL'; st.hold.L = 'bulb'; st.n.L = t => nw(NHOME, .32, .86 + ping(t, .55) * .012, -.12);
  if (ki === 0) { st.gauge = t => Math.min(118, t * 24); st.tags = [{ p: 'bulb', l: '一定のリズムで加圧' }]; }
  if (ki === 1) { st.gauge = t => Math.min(AUSC.top, 118 + t * 10); st.sub = '例：触診法が118なら、140〜150まで'; st.tags = [{ p: 'gauge', l: '触診法の値＋20〜30mmHg', k: 1 }]; }
});
def('vital/血圧（聴診法）/3', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .35 }; stethOn(st, c); st.place.bulb = 'handL'; st.hold.L = 'bulb'; st.n.L = nw(NHOME, .32, .86, -.12);
  if (ki === 0) { st.gauge = t => Math.max(AUSC.dia - 8, AUSC.top - t * 4); st.tags = [{ p: 'gauge', l: '1拍動に2〜4mmHg（1〜2目盛り）', k: 1 }]; }
  if (ki === 1) { st.gauge = t => Math.max(AUSC.dia - 8, AUSC.top - t * 8); st.sub = '例：122で音が聞こえはじめ、78で消えた → 122/78mmHg'; st.tags = [{ p: 'gauge', l: '聞こえた値＝最高、消えた値＝最低' }]; }
  if (ki === 2) { st.place.steth = 'neck'; st.hold.R = null; st.place.chest = 'neck'; st.gauge = 0; st.n.talk = 1; st.hold.L = 'memo'; st.place.memo = 'handL'; st.place.bulb = 'bedEdge'; st.n.L = nw(NHOME, .3, 1.0, -.05); st.n.R = t => circ(nw(NHOME, .3, 1.02, .02), t, .01, 6); st.n.nu = { hd: .45 }; st.tags = [{ p: 'memo', l: '了承を得てメモ' }]; }
});
def('vital/血圧（聴診法）/4', (st, ki, c) => { st.cam = CAM_ARM; st.pat.R = ARM.out; st.n.nu = { lean: .48, knee: .14, hd: .35 }; stethOn(st, c); st.place.bulb = 'handL'; st.hold.L = 'bulb'; st.n.L = nw(NHOME, .32, .86, -.12);
  if (ki === 0) { st.gauge = t => Math.max(0, 140 - t * 60); st.tags = [{ p: 'gauge', l: '再加圧は絶対にしない', k: 1 }]; }
  if (ki === 1) { st.gauge = 0; st.place.steth = 'neck'; st.place.chest = 'neck'; st.hold.R = null; st.n.R = () => { const a = cuffPos(c); return [a[0] - .02, a[1] + .07, a[2]]; }; st.n.L = () => { const a = cuffPos(c); return [a[0], a[1] + .07, a[2] + .07]; }; st.tags = [{ p: 'cuff', l: '速やかに減圧→巻き直して再測定' }]; }
});
def('vital/測定終了/0', (st, ki, c) => { st.cam = CAM_BED; st.place.steth = 'neck'; st.place.chest = 'neck'; st.place.gauge = 'tray'; st.place.bulb = 'tray';
  if (ki === 0) { st.pat.R = ARM.out; st.place.cuff = 'handR'; st.hold.R = 'cuffFlat'; st.n.nu = { lean: .35, knee: .1, hd: .4 }; st.n.R = t => { const a = cuffPos(c); return [a[0] - .05 - ss(0, 1.5, t) * .1, a[1] + .08 + ss(0, 1.5, t) * .1, a[2]]; }; st.n.L = () => { const a = cuffPos(c); return [a[0], a[1] + .07, a[2] + .06]; }; st.tags = [{ p: 'upper', l: 'すみやかに外す' }]; }
  if (ki === 1) { st.place.cuff = 'tray'; st.n.nu = { lean: .48, knee: .14, hd: .4 }; st.n.R = t => { const a = c.pj('chest'); return touch([a[0] - .04, a[1] + .07, a[2] - .05 + Math.sin(t * 2) * .08], .0); }; st.n.L = () => { const a = c.pj('armR', .4, 'foreR'); return [a[0], a[1] + .07, a[2]]; }; st.tags = [{ p: 'pchest', l: '寝衣を直し、露出を避ける' }]; }
  if (ki === 2) { st.place.cuff = 'tray'; st.n.talk = 1; st.n.nu = { hd: .25, hy: -.15, lean: .1 }; st.tags = [{ p: 'head', l: 'ねぎらいの言葉' }]; }
});
def('vital/測定終了/1', (st, ki, c) => { st.n = { ...st.n, ...TEACH, nu: { hd: .1 }, talk: 1 }; st.place.cuff = 'tray'; st.place.steth = 'neck'; st.place.chest = 'neck'; st.hold.L = 'memo'; st.place.memo = 'handL'; st.n.L = t => nw(TEACH, .28, 1.0, -.05); st.cam = camAt(-.9, 1.6, 2.1, -2.3, 1.1, .8); st.teacher = 1; st.tags = [{ p: 'teacher', l: '指導者に報告' }]; });
def('vital/測定終了/2', (st, ki, c) => { st.n = { ...st.n, nu: { hd: .45 } }; st.place.cuff = 'tray'; st.place.steth = 'neck'; st.place.chest = 'neck'; st.hold.L = 'memo'; st.place.memo = 'handL'; st.n.L = nw(NHOME, .3, 1.0, -.05); st.n.R = t => circ(nw(NHOME, .3, 1.02, .02), t, .01, 6); st.cam = camAt(-1.6, 1.5, .4, -.7, 1.0, -.3); st.tags = [{ p: 'memo', l: '値・単位・アセスメントを記録' }]; });

// ---- 環境整備
const ENV_TABLE0 = { x: -.85, z: .62 }, ENV_TABLE1 = { x: -1.45, z: 1.55 }, ENV_CHAIR0 = { x: -1.3, z: .05 }, ENV_CHAIR1 = { x: -2.0, z: 1.25 };
const NHIGH = { ...NHOME, z: -.1 };
const envMoved = (st, on) => { if (on) { st.table = ENV_TABLE1; st.chair = ENV_CHAIR1; } };
def('env/準備/0', (st) => { st.n = { ...st.n, ...DOOR }; handRub(st, DOOR); st.cam = camAt(-1.2, 1.7, 2.4, -2.0, 1.0, 1.2); });
def('env/準備/1', (st) => { st.cam = CAM_TOP; st.sub = 'ベッドサイドへ'; });
def('env/説明/0', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .3, hy: -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['目的を説明', '同意を得る', '次に行うことを伝える'][ki] }]; });
def('env/説明/1', (st, ki) => { st.n.talk = 1; st.n.nu = { hd: .3, hy: -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['排泄の有無', '食事・面会の予定'][ki] }]; });
def('env/作業域の確保/0', (st) => { st.cam = CAM_TOP; st.n.nu = { hy: .35, hd: .2 }; st.tags = [{ p: () => [st.table.x, .95, st.table.z], l: '元の位置を覚える' }, { p: () => [-.2, st.bedH + .25, .3], l: 'ベッドの高さ' }, { p: () => [-.85, 1.0, -1.2], l: '床頭台' }]; });
def('env/作業域の確保/1', (st) => { envMoved(st, 1); st.cam = CAM_TOP; st.moveT = 1; st.tags = [{ p: () => [ENV_TABLE1.x, .95, ENV_TABLE1.z], l: 'オーバーテーブル' }, { p: () => [ENV_CHAIR1.x, .95, ENV_CHAIR1.z], l: 'いす' }]; });
def('env/作業域の確保/2', (st) => { envMoved(st, 1); st.n = { ...st.n, x: -.75, z: -.75, yaw: Math.PI * .75, nu: { knee: .55, lean: .35, hd: .3 } }; st.n.R = [-.47, .14, -.92]; st.cam = camAt(-.05, 1.05, -.15, -.5, .15, -.9); st.tags = [{ p: () => [-.47, .3, -.92], l: 'ストッパーがかかっている', k: 1 }]; });
def('env/作業域の確保/3', (st) => { envMoved(st, 1); st.n = { ...st.n, x: -.85, z: .32, nu: { lean: .2, hd: .35 } }; st.n.R = () => [-.53, st.bedNow - .1, .35]; st.bedH = t => lerp(.45, .72, ss(.8, 3, t)); st.cam = camAt(.9, 1.35, 1.35, -.45, .5, .15); st.tags = [{ p: () => [-.2, st.bedNow + .25, .3], l: '作業しやすい高さへ' }]; });
const ENVH = .72;
def('env/環境整備/0', (st, ki, c) => { envMoved(st, 1); st.bedH = ENVH; st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .15, hd: .4, wide: .14 } };
  if (ki === 0) { st.wr = t => 1 - ss(.5, 3.5, t); st.cam = CAM_BED; st.n.R = t => { const u = (t * .3) % 1; return [-.32, ENVH + .02, lerp(-.5, .8, u)]; }; st.n.L = t => { const u = (t * .3) % 1; return [-.36, ENVH + .02, lerp(-.6, .7, u) - .1]; }; st.tags = [{ p: () => [-.3, ENVH + .1, .2], l: 'しわを伸ばす' }]; }
  if (ki === 1) { st.wr = 0; st.n = { ...st.n, z: .78, nu: { lean: .35, knee: .25, hd: .45, wide: .16 } }; st.corner = t => (t * .22) % 1; st.cam = camAt(-.1, 1.4, 2.0, -.5, ENVH - .05, .9); st.n.R = t => { const p = (t * .22) % 1; return p < .33 ? [-.48, ENVH + .02 + p * .3, 1.02] : p < .66 ? [-.5, ENVH - .1, .98] : [-.5, ENVH - .05 - (p - .66) * .2, .8]; }; st.n.L = t => [-.48, ENVH + .01, .75]; st.tags = [{ p: () => [-.48, ENVH + .15, .98], l: '角を三角に処理（三角コーナー）', k: 1 }]; }
  if (ki === 2) { st.wr = 0; st.corner = 1; st.cam = CAM_BED; st.n.R = t => { const a = c.pj('chest'); return touch([a[0] - .04, a[1] + .07, a[2] + Math.sin(t * 2) * .08], .0); }; st.n.L = () => { const a = c.pj('head'); return [a[0] - .1, a[1] - .02, a[2] + .06]; }; st.tags = [{ p: 'pchest', l: '身体の位置・寝衣を整える' }]; }
});
def('env/環境整備/1', (st) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 1; st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .3, hd: .4, wide: .22 } }; st.n.R = [-.35, ENVH + .02, .0]; st.n.L = [-.35, ENVH + .02, -.3]; st.base = 1; st.cam = camAt(-2.1, 1.0, .9, -.6, .5, -.1); st.tags = [{ p: () => [-.85, .1, -.1], l: '足を開き、重心を低く', k: 1 }]; });
def('env/環境整備/2', (st, ki) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 1; st.hold.R = 'cloth'; st.place.cloth = 'handR';
  if (ki === 0) { st.n = { ...st.n, x: -.85, z: -.85, yaw: Math.PI * .95, nu: { lean: .2, hd: .4 } }; st.n.R = t => [-.85 + Math.sin(t * 3) * .12, .8, -1.2 + ((t * .25) % 1) * .2]; st.cam = camAt(.05, 1.55, -.35, -.85, .8, -1.15); st.tags = [{ p: () => [-.85, 1.0, -1.2], l: 'よく触れる所を拭く' }]; }
  if (ki === 1) { st.n = { ...st.n, ...NHIGH, nu: { lean: .3, knee: .15, hd: .4 } }; st.n.R = t => { const u = (t * .2) % 1; return u < .3 ? [-.25 + Math.sin(t * 6) * .15, ENVH + .37 - u * .6, -1.04] : [-.5, ENVH - .12, lerp(-.9, .9, (u - .3) / .7)]; }; st.cam = CAM_BED; st.tags = [{ p: () => [-.2, ENVH + .45, -1.04], l: '上から下へ' }, { p: () => [-.5, ENVH, .5], l: '頭側から足側へ', k: 1 }]; }
});
def('env/環境整備/3', (st) => { envMoved(st, 1); st.bedH = ENVH; st.wr = 0; st.corner = 1; st.n = { ...st.n, x: ENV_TABLE1.x + .1, z: ENV_TABLE1.z - .55, yaw: 0, nu: { knee: .55, lean: .35, hd: .3 } }; st.n.R = () => [ENV_TABLE1.x - .27, .1, ENV_TABLE1.z - .2]; st.cam = camAt(-.6, .9, 1.2, ENV_TABLE1.x, .2, ENV_TABLE1.z); st.tags = [{ p: () => [ENV_TABLE1.x - .27, .3, ENV_TABLE1.z - .2], l: 'テーブルのストッパー', k: 1 }, { p: () => [-.42, .3, .92], l: 'ベッドのストッパー' }]; });
def('env/終了と片付け/0', (st, ki) => { st.wr = 0; st.corner = 1;
  if (ki === 0) { envMoved(st, 1); st.n = { ...st.n, x: -.85, z: .32, nu: { lean: .2, hd: .35 } }; st.n.R = () => [-.53, st.bedNow - .1, .35]; st.bedH = t => lerp(ENVH, .45, ss(.5, 2.8, t)); st.cam = camAt(.9, 1.35, 1.35, -.45, .5, .15); st.tags = [{ p: () => [-.2, st.bedNow + .25, .3], l: '高さを下げる', k: 1 }]; }
  if (ki === 1) { st.cam = CAM_TOP; st.moveT = 1; st.tags = [{ p: () => [ENV_TABLE0.x, .95, ENV_TABLE0.z], l: '元の位置、または使いやすい位置へ' }]; }
});
def('env/終了と片付け/1', (st, ki) => { st.wr = 0; st.corner = 1; st.n.talk = 1; st.n.nu = { hd: .3, hy: ki ? .3 : -.15, lean: .08 }; st.cam = CAM_TALK; st.tags = [{ p: 'head', l: ['終了を告げる', '快適な療養環境か確認'][ki] }]; });

// 前の手順までの物の動きを引きつぐ（テーブル・高さ・しわ）
function stateFor(i) {
  const s = list[i], st = base0(); if (!s) return st;
  // 環境整備は、前の区分で動かした物をそのままにする
  if (test === 'env') { const done = k => list.findIndex(x => x.sec + '/' + x.ii === k); const at = s.si * 100 + s.ii;
    const moved = at >= 201 && at < 400 || (at === 400 && s.ki === 0); if (moved) envMoved(st, 1); if (at >= 300 && at < 400) st.bedH = ENVH; if (at >= 300) { st.wr = 0; st.corner = 1; } }
  return st;
}

// ---------------------------------------------------------------- 動かす
const clock = new THREE.Clock(); let T = 0, stepT = 0, playing = false, voiceOn = true;
const cur = { bedH: .6, table: { x: -.85, z: .62 }, chair: { x: -1.3, z: .05 }, wr: 1, n: { x: -.8, z: -.28, yaw: Math.PI / 2 }, gauge: 0 };
let ST = null, C = null;
const pj = (n, t = 0, n2 = null) => { const v = pat ? pat.jw(n, t, n2) : v3(0, 0, 0); return [v.x, v.y, v.z]; };
C = { pj };
const tagsEl = $('tags'); let tagEls = [];
function setTags(tags) { tagsEl.textContent = ''; tagEls = (tags || []).map(t => { const d = document.createElement('div'); d.className = 'tag' + (t.k ? ' k' : ''); d.textContent = t.l; tagsEl.appendChild(d); return { d, t }; }); }
const ev = (x, t) => typeof x === 'function' ? x(t, C) : x;
function enter(i, sp = true) {
  idx = clamp(i, 0, list.length - 1); const s = list[idx]; ST = stateFor(idx); const f = SC[test + '/' + s.sec + '/' + s.ii]; if (f) f(ST, s.ki, C);
  stepT = 0; setTags(ST.tags); ui(); if (sp) speak(s); else stopVoice();
}
// 物の置き場の世界の位置
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = v3(0, 0, 0), tmpS = v3(1, 1, 1), up = v3(0, 1, 0);
function onTop(obj, x, y, z, ry = 0) { obj.visible = true; obj.position.set(x, y, z); obj.rotation.set(0, ry, 0); obj.scale.set(1, 1, 1); }
function inHand(obj, m, off = [0, -.07, .02], rot = null) { obj.visible = true; m.decompose(tmpV, tmpQ, tmpS); obj.quaternion.copy(tmpQ); if (rot) obj.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))); obj.position.copy(v3(...off).applyQuaternion(tmpQ).add(tmpV)); obj.scale.set(1, 1, 1); }
function trayPos() { const tp = ST.place.tray; if (tp === 'cart') return [-1.95, .84, -.95]; if (tp === 'hands') { const a = nurse.jw('handR'), b = nurse.jw('handL'); return [(a.x + b.x) / 2, (a.y + b.y) / 2 - .02, (a.z + b.z) / 2]; } return [cur.table.x + .08, .8, cur.table.z]; }
function placeProps() {
  const pl = ST.place, tp = trayPos(); const tray = P.tray; tray.visible = pl.tray !== 'none'; if (tray.visible) onTop(tray, tp[0], tp[1], tp[2], ST.place.tray === 'cart' ? 0 : Math.PI / 2);
  const slot = (k, dx, dz) => [tp[0] + (pl.tray === 'cart' ? dx : dz), tp[1] + .02, tp[2] + (pl.tray === 'cart' ? dz : -dx)];
  const put = (k, where, dx, dz, o = {}) => { const ob = P[k]; if (!ob) return; ob.visible = true; ob.scale.set(1, 1, 1);
    if (where === 'tray') { const s = slot(k, dx, dz); onTop(ob, s[0], s[1] + (o.y || 0), s[2], o.ry || 0); return; }
    if (where === 'handR') return inHand(ob, nurse.hand, o.off, o.rot); if (where === 'handL') return inHand(ob, nurse.handL || nurse.hand, o.offL || o.off, o.rotL || o.rot);
    if (where === 'cartFront') { onTop(ob, -1.95 + dx * .6, .85, -.78 + dz * .4, 0); return; } if (where === 'cartFlat') { onTop(ob, -1.82, .845, -.95, Math.PI / 2); return; }
    if (where === 'bedEdge') { onTop(ob, -.4 + dz * .3, cur.bedH + .02, .12 + dx * .5, 0); return; } if (where === 'tableFlat') { onTop(ob, cur.table.x - .15, .8, cur.table.z, 0); return; }
    if (where === 'cabinet') { onTop(ob, -.85, .78, -1.12, .3); return; }
    ob.visible = false; };
  put('thermo', pl.thermo === 'axilla' ? 'none' : pl.thermo, -.1, -.06, { off: [0, -.08, .0], rot: [Math.PI / 2, 0, 0] });
  if (pl.thermo === 'axilla') { // わきの下（腋窩中央）へ、足側の下から30〜45°で差しこんだ形。半分は体の外に出す
    const a = pat.jw('armR'), p = a.clone().add(v3(-.03, -.05, .06)); const ob = P.thermo; ob.visible = true; const dir = v3(.35, .12, -.8).normalize(); ob.position.copy(p).addScaledVector(dir, -.045); ob.quaternion.setFromUnitVectors(v3(0, 0, -1), dir); }
  put('swab', pl.swab, -.12, .06, { off: [0, -.06, .01] }); put('wrap', pl.wrap, 0, 0, { off: [0, -.06, .01] }); put('memo', pl.memo, .1, .07, { off: [0, -.06, .02], rot: [Math.PI / 2, 0, 0] });
  put('gauge', pl.gauge, .05, -.02, { ry: 0 }); put('bulb', pl.bulb, .12, -.07, { off: [0, -.05, .02] });
  P.cuffFlat.visible = false; P.cuffArm.visible = false;
  if (pl.cuff === 'arm') { const a = pat.jw('armR'), b = pat.jw('foreR'); const p = a.clone().lerp(b, .58); const ob = P.cuffArm; ob.visible = true; ob.position.copy(p); ob.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); }
  else if (pl.cuff === 'tray') { const s = slot('cuff', -.02, .05); onTop(P.cuffFlat, s[0], s[1] + .01, s[2], pl.tray === 'cart' ? 0 : Math.PI / 2); P.cuffFlat.scale.set(1, 1, .5); }
  else if (pl.cuff === 'handR') { inHand(P.cuffFlat, nurse.hand, [0, -.08, .03], [Math.PI / 2, 0, 0]); P.cuffFlat.scale.set(1, 1, .55); }
  else if (pl.cuff === 'cartFlat') onTop(P.cuffFlat, -1.8, .845, -.95, 0); else if (pl.cuff === 'tableFlat') onTop(P.cuffFlat, cur.table.x - .1, .8, cur.table.z, 0);
  // 聴診器
  const hd = nurse.jw('head'), nk = nurse.jw('neck'); P.steth.visible = pl.steth !== 'none' && pl.steth !== 'tray'; P.chest.visible = true;
  if (pl.steth === 'tray') { const s = slot('steth', .09, -.07); P.chest.position.set(s[0], s[1], s[2]); P.chest.rotation.set(0, 0, 0); tube = setTube(tube, [v3(s[0], s[1], s[2]), v3(s[0] + .05, s[1] + .005, s[2] + .03), v3(s[0] + .02, s[1] + .005, s[2] + .08)]); }
  else {
    if (pl.steth === 'front') { const r = nurse.jw('handR'), l = nurse.jw('handL'); const mid = r.clone().lerp(l, .5); P.steth.position.copy(mid).add(v3(0, -.06, 0)); P.steth.rotation.set(0, nurse.yaw + Math.PI / 2 * 0 + Math.PI / 2, 0); }
    else if (pl.steth === 'ears') { P.steth.position.copy(hd).add(v3(0, -.17, 0)); P.steth.rotation.set(0, cur.n.yaw + Math.PI / 2, 0); }
    else { P.steth.position.copy(nk).add(v3(0, -.13, 0)); P.steth.rotation.set(Math.PI, cur.n.yaw + Math.PI / 2, 0); }
    if (pl.chest === 'handR') inHand(P.chest, nurse.hand, [0, -.08, .02]); else if (pl.chest === 'neck' || pl.steth === 'neck') { P.chest.position.copy(nk).add(v3(Math.sin(cur.n.yaw) * .1, -.22, Math.cos(cur.n.yaw) * .1)); P.chest.rotation.set(Math.PI / 2, 0, 0); } else { P.chest.position.copy(P.steth.position).add(v3(Math.sin(cur.n.yaw) * .06, -.12, Math.cos(cur.n.yaw) * .06)); }
    const y0 = P.steth.position.clone(); tube = setTube(tube, [y0, y0.clone().add(v3(Math.sin(cur.n.yaw) * .05, -.12, Math.cos(cur.n.yaw) * .05)), P.chest.position.clone().add(v3(0, .06, 0)), P.chest.position.clone()]);
  }
  // 血圧計の管
  if (P.cuffArm.visible || P.cuffFlat.visible) { const cp = (P.cuffArm.visible ? P.cuffArm : P.cuffFlat).position; tube2 = setTube(tube2, [cp.clone(), cp.clone().lerp(P.bulb.position, .5).add(v3(0, -.02, 0)), P.bulb.position.clone()]); } else tube2 = setTube(tube2, null);
  put('cloth', pl.cloth, 0, 0, { off: [0, -.07, .03] });
  // 時計（看護師の左手首）
  P.watch.visible = !!nurse.handL; if (nurse.handL) inHand(P.watch, nurse.handL, [0, .03, 0], [0, 0, Math.PI / 2]);
}
const TP = { thermo: () => P.thermo.position, chest: () => P.chest.position, steth: () => P.steth.position, gauge: () => P.gauge.position, bulb: () => P.bulb.position, cuff: () => (P.cuffArm.visible ? P.cuffArm : P.cuffFlat).position, memo: () => P.memo.position, tray: () => P.tray.position, swabL: () => P.swab.position,
  head: () => pat.jw('head'), axilla: () => pat.jw('armR').lerp(pat.jw('chest'), .15), wrist: () => v3(...wristR(C)), brach: () => v3(...brach(C)), upper: () => pat.jw('armR', .45, 'foreR'), teacher: () => teacher.jw('head') };
TP.pchest = () => pat.jw('chest');
const proj = v3(0, 0, 0);
function hud(dt) {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const { d, t } of tagEls) { let p = typeof t.p === 'function' ? v3(...t.p()) : (TP[t.p] ? TP[t.p]() : null); if (!p) { d.style.display = 'none'; continue; } proj.copy(p).add(v3(0, .06, 0)).project(cam); if (proj.z > 1) { d.style.display = 'none'; continue; } d.style.display = ''; d.style.left = clamp((proj.x * .5 + .5) * w, 60, w - 60) + 'px'; d.style.top = clamp((-proj.y * .5 + .5) * h, 30, h - 10) + 'px'; }
  const g = ST.gauge == null ? null : ev(ST.gauge, stepT); const gs = $('gauge'); gs.style.display = g == null ? 'none' : 'block'; if (g != null) { cur.gauge = lerp(cur.gauge, g, 1 - Math.exp(-dt * 10)); const a = -135 + clamp(cur.gauge / 300) * 270; $('needle').setAttribute('transform', 'rotate(' + a + ' 50 50)'); $('gv').textContent = Math.round(cur.gauge); P.needle.rotation.y = -a * Math.PI / 180; }
  const ck = ST.clock ? ev(ST.clock, stepT) : null; $('clock').style.display = ck ? 'block' : 'none'; if (ck) $('clock').textContent = ck;
  const sub = ST.sub || (ST.corner !== -1 && typeof ST.corner === 'function' ? cornerText(ev(ST.corner, stepT)) : ''); $('sub').style.display = sub ? 'block' : 'none'; if (sub) $('sub').textContent = sub;
}
function cornerText(p) { return p < .33 ? '① 横に垂れたシーツを持ち上げ、角に三角を作る（動きはClaudeの補足）' : p < .66 ? '② 下に垂れた部分をマットレスの下に入れる' : '③ 三角を下ろして、マットレスの下に入れこむ'; }
{ const g = $('ticks'); let s = ''; for (let i = 0; i <= 30; i++) { const a = (-135 + i * 9) * Math.PI / 180, r1 = i % 5 ? 40 : 36; s += `<line x1="${50 + Math.sin(a) * r1}" y1="${50 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 44}" y2="${50 - Math.cos(a) * 44}" stroke="#333" stroke-width="${i % 5 ? .8 : 1.6}"/>`; if (i % 5 === 0) s += `<text x="${50 + Math.sin(a) * 28}" y="${52 - Math.cos(a) * 28}" font-size="7" text-anchor="middle" fill="#333">${i * 10}</text>`; } g.innerHTML = s; }

const camGoal = { p: cam.position.clone(), t: ctl.target.clone() };
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, clock.getDelta()); T += dt; stepT += dt; if (!ST || !DB.ok) return;
  const k = 1 - Math.exp(-dt * 3.5);
  // ベッド・テーブル・いす
  const bh = ev(ST.bedH, stepT); cur.bedH = typeof ST.bedH === 'function' ? bh : lerp(cur.bedH, bh, k); ST.bedNow = cur.bedH; bedG.position.y = cur.bedH; lift.scale.y = Math.max(.05, cur.bedH - .3); lift.position.y = .18 + (cur.bedH - .3) / 2;
  const mt = ST.moveT ? ss(.3, 2.5, stepT) : 1; for (const [o, key] of [[table, 'table'], [chair, 'chair']]) { const g = ST[key]; const kk = ST.moveT ? 1 - Math.exp(-dt * 2) : k; cur[key].x = lerp(cur[key].x, g.x, kk); cur[key].z = lerp(cur[key].z, g.z, kk); o.position.set(cur[key].x, 0, cur[key].z); }
  cabinet.position.set(-.85, 0, -1.2);
  const wv = ev(ST.wr, stepT); cur.wr = typeof ST.wr === 'function' ? wv : lerp(cur.wr, wv, k); wr.forEach(w => { w.visible = cur.wr > .02; w.scale.set(1.2 * cur.wr + .01, 1, .7); });
  const cp = ev(ST.corner, stepT); tri.visible = flap.visible = cp >= 0;
  if (cp >= 0) { const p = cp; const lifted = p < .33 ? ss(0, .3, p) : 1, tuck = p < .33 ? 0 : p < .66 ? ss(.36, .62, p) : 1, drop = p < .66 ? 0 : ss(.7, .95, p); tri.rotation.set(0, 0, (1 - drop) * (Math.PI / 2 * lifted) * -1 + 0); tri.visible = true; tri.rotation.z = Math.PI / 2 * lifted * (1 - drop); tri.position.y = .005; flap.scale.y = 1 - tuck * .95; flap.position.y = -.25 + tuck * .12; tri.scale.set(1, 1, 1); if (p >= 1) { tri.rotation.z = 0; } }
  for (const c of casters) c.pd.material = mat(ST.stop ? '#2f9a5b' : '#c8402e', .5);
  // 看護師
  const g = ST.n; let tx = g.x, tz = g.z, tyaw = g.yaw;
  if (ST.carry) { const u = ss(2.4, 5.5, stepT); if (stepT < 2.4) { tx = CART.x; tz = CART.z; tyaw = CART.yaw; } else { tx = lerp(CART.x, NHOME.x, u); tz = lerp(CART.z, NHOME.z + .25, u); tyaw = Math.atan2(NHOME.x - CART.x, NHOME.z + .25 - CART.z); if (u >= 1) tyaw = NHOME.yaw; } ST.place.tray = stepT < 2.4 ? 'cart' : u < 1 ? 'hands' : 'table'; }
  const dx = tx - cur.n.x, dz = tz - cur.n.z, dist = Math.hypot(dx, dz); let st = g.st || 'nurse', sp = 0;
  if (dist > .06) { const v = Math.min(1.1, dist * 3 + .2); const mv = Math.min(dist, v * dt); cur.n.x += dx / dist * mv; cur.n.z += dz / dist * mv; const wy = Math.atan2(dx, dz); cur.n.yaw += angD(cur.n.yaw, wy) * (1 - Math.exp(-dt * 8)); st = 'walk'; sp = v; } else { cur.n.x = lerp(cur.n.x, tx, k); cur.n.z = lerp(cur.n.z, tz, k); cur.n.yaw += angD(cur.n.yaw, tyaw) * (1 - Math.exp(-dt * 6)); }
  const walking = st === 'walk'; const nn = { x: cur.n.x, z: cur.n.z, yaw: cur.n.yaw };
  nurse.m.makeRotationY(cur.n.yaw).setPosition(cur.n.x, 0, cur.n.z); nurse.yaw = cur.n.yaw;
  let arm = null; const Rt = walking ? null : ev(g.R, stepT), Lt = walking ? null : ev(g.L, stepT);
  if (ST.place.tray === 'hands') arm = { k: 'world', R: nw(nn, .3, .95, .16), L: nw(nn, .3, .95, -.16), pole: [.6, -.8, -.2] };
  else if (Rt || Lt) arm = { k: 'world', R: Rt, L: Lt, pole: [.7, -.9, -.4] };
  nurse.talk = g.talk && (stepT % 3.2) < 2.4 && !walking ? .12 : 0; nurse.mood = .35; nurse.wantL = true;
  let lk = null; if (!walking && (g.lookAt === 'head' || g.talk)) lk = [0, 0];
  nurse.pose(walking ? 'walk' : st, dt, sp, T, { nu: g.nu, arm, look: lk });
  // 患者（人形）
  pat.m.makeRotationY(0).setPosition(0, cur.bedH + .03, -.1);
  const pr = ST.pat; pat.pose('bedP', dt, 0, T, { bed: { R: pr.R || ARM.side, L: pr.L || ARM.L, hd: -.12 } });
  // 指導者
  teacher.m.makeRotationY(TEACH_POS.yaw).setPosition(TEACH_POS.x, 0, TEACH_POS.z); teacher.pose(ST.tpose || 'idle', dt, 0, T, ST.teacher ? { look: [0, 0] } : {}); teacher.talk = 0;
  // カメラ
  if (ST.cam && performance.now() - userCam > 6000) { camGoal.p.set(ST.cam[0], ST.cam[1], ST.cam[2]); camGoal.t.set(ST.cam[3], ST.cam[4], ST.cam[5]); if (cam.aspect < .8) { camGoal.p.sub(camGoal.t).multiplyScalar(1.25).add(camGoal.t); } const kc = 1 - Math.exp(-dt * (stepT < .1 ? 30 : 2.2)); cam.position.lerp(camGoal.p, kc); ctl.target.lerp(camGoal.t, kc); }
  ctl.update(); cam.position.x = clamp(cam.position.x, -2.95, 1.35); cam.position.z = clamp(cam.position.z, -1.55, 2.6); cam.position.y = clamp(cam.position.y, .3, 2.7);
  // 描く
  ppl.begin(); const cp3 = cam.position; ppl.add(pat, cp3.distanceTo(pat.head)); ppl.add(nurse, cp3.distanceTo(nurse.head)); ppl.add(teacher, cp3.distanceTo(teacher.head)); ppl.end();
  placeProps();
  ring.visible = !!ST.ring; if (ring.visible) { const c = pat.jw('chest'); ring.position.set(c.x, c.y + .24 + Math.sin(T * 2.2) * .02, c.z); ring.rotation.x = Math.PI / 2; ring.scale.setScalar(1.2 + Math.sin(T * 2.2) * .1); }
  arc.visible = !!ST.arc; if (arc.visible) { const a = pat.jw('armR'); arc.position.set(a.x - .02, a.y - .01, a.z + .02); arc.rotation.set(0, -Math.PI / 2, Math.PI); }
  base.visible = !!ST.base; if (base.visible) { base.position.set(cur.n.x - .05, .006, cur.n.z); base.scale.set(.42, .55, 1); }
  U.uTime.value = T; R.setRenderTarget(RT); R.render(scene, cam); post.uniforms.t.value = RT.texture; R.setRenderTarget(null); R.render(fsScene, fsCam);
  hud(dt);
  if (mode === 'watch' && playing && stepT > stepDur(list[idx]) && !speaking) { if (idx < list.length - 1) enter(idx + 1); else { playing = false; ui(); } }
}
const TEACH_POS = { x: -2.55, z: .6, yaw: Math.PI * .35 };
const angD = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const stepDur = s => s.sec === '物品準備' && s.ii === 4 && s.ki === 2 ? 7 : /1分間|呼吸数を測定/.test(s.t) ? 6 : /三角/.test(s.t) ? 14 : 5;

// ---------------------------------------------------------------- 声（オン/オフ）
// アオナギの声はゲームの決まったセリフだけで、看護の声かけは入っていない。
// voice/ に同じ名前の mp3 があればそれを流し、無いときはブラウザの読み上げで代わりにする。
const VOICE_FILES = {}; // 例: { 'vital/説明/0/0': 'voice/v_setsumei0.mp3' }
let speaking = false, audio = null;
function speak(s) {
  stopVoice(); const txt = SAY[sayKey(s)]; if (!txt || !voiceOn) return;
  const f = VOICE_FILES[sayKey(s)];
  if (f) { audio = new Audio(f); speaking = true; audio.onended = audio.onerror = () => { speaking = false; }; audio.play().catch(() => { speaking = false; }); return; }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(txt); u.lang = 'ja-JP'; u.rate = 1.05; u.pitch = 1.1; const vs = speechSynthesis.getVoices().filter(v => /ja/i.test(v.lang)); const fv = vs.find(v => /female|Kyoko|Haruka|Nanami|O-ren|女性/i.test(v.name)) || vs[0]; if (fv) u.voice = fv;
  speaking = true; u.onend = u.onerror = () => { speaking = false; }; setTimeout(() => { speaking = false; }, 20000); speechSynthesis.speak(u);
}
function stopVoice() { speaking = false; if (audio) { audio.pause(); audio = null; } if ('speechSynthesis' in window) speechSynthesis.cancel(); }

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
function setTest(t) { test = t; if (mode === 'game') { setTimeout(gameMenu, 0); } $('tV').setAttribute('aria-pressed', t === 'vital'); $('tE').setAttribute('aria-pressed', t === 'env'); build(); fillPick(); const b = base0(); cur.bedH = b.bedH; cur.table = { ...b.table }; cur.chair = { ...b.chair }; cur.wr = 1; enter(0); try { localStorage.setItem('gj3d-test', t); } catch { } }
$('tV').onclick = () => { playing = false; setTest('vital'); }; $('tE').onclick = () => { playing = false; setTest('env'); };
$('prev').onclick = () => { enter(idx - 1); }; $('next').onclick = () => { enter(idx + 1); };
$('play').onclick = () => { playing = !playing; if (playing && idx >= list.length - 1) enter(0); else if (playing) speak(list[idx]); ui(); };
$('pick').onchange = e => { enter(+e.target.value); };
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
function showBefore(i) { if (i > 0) enter(i - 1, false); else { idx = 0; ST = stateFor(0); ST.tags = []; stepT = 0; setTags([]); stopVoice(); } }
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
  frame(); window.GJ3D = { st: () => ST, P, pat: () => pat, nurse: () => nurse, lockJ: (n, a, b, c) => { const j = pat.jw(n); userCam = performance.now() + 1e9; cam.position.set(j.x + a, j.y + b, j.z + c); ctl.target.copy(j); }, lock: (a, b, c, d, e, f) => { userCam = performance.now() + 1e9; cam.position.set(a, b, c); ctl.target.set(d, e, f); }, enter, setTest, setMode, G, ask, answerFirst: ok => { const b = [...document.querySelectorAll('#game .opt')].find(x => ok ? x.textContent === list[G.i].t : x.textContent !== list[G.i].t); b && b.click(); }, get i() { return idx; }, list: () => list };
})().catch(e => { $('lmsg').textContent = '3Dを読みこめませんでした。' + (e && e.message || e); });
