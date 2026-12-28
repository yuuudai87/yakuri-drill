// 共通の数学ユーティリティ
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));

// 種つき乱数。同じ種なら全員の端末で同じ街になる
export function RNG(seed) {
  let s = seed >>> 0;
  const r = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
  r.pick = a => a[Math.floor(r() * a.length)];
  r.chance = p => r() < p;
  return r;
}
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

// 勾配ノイズ
function grad(ix, iy, dx, dy) { const a = hash2(ix, iy) * TAU; return Math.cos(a) * dx + Math.sin(a) * dy; }
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(
    lerp(grad(ix, iy, fx, fy), grad(ix + 1, iy, fx - 1, fy), u),
    lerp(grad(ix, iy + 1, fx, fy - 1), grad(ix + 1, iy + 1, fx - 1, fy - 1), u), v) * 1.5;
}
export function fbm(x, y, o = 4, g = 0.5) { let a = 1, s = 0, n = 0; for (let i = 0; i < o; i++) { s += a * noise2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= g; } return s / n; }

// Catmull-Rom を等間隔に打ち直した道路の中心線
export function makeSpline(ctrl, closed, step) {
  const n = ctrl.length, raw = [];
  const P = i => closed ? ctrl[(i + n) % n] : ctrl[clamp(i, 0, n - 1)];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t, o = [0, 0, 0];
      for (let j = 0; j < 3; j++) o[j] = 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      raw.push(o);
    }
  }
  raw.push(closed ? raw[0].slice() : ctrl[n - 1].slice());
  const len = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][2] - raw[i - 1][2]));
  const L = len[len.length - 1], cnt = Math.round(L / step), pts = [];
  let j = 0;
  for (let i = 0; i <= cnt; i++) {
    const s = L * i / cnt;
    while (j < len.length - 2 && len[j + 1] < s) j++;
    const t = (s - len[j]) / Math.max(1e-6, len[j + 1] - len[j]);
    pts.push({ x: lerp(raw[j][0], raw[j + 1][0], t), y: lerp(raw[j][1], raw[j + 1][1], t), z: lerp(raw[j][2], raw[j + 1][2], t), s });
  }
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const a = pts[closed ? (i - 1 + m - 1) % (m - 1) : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % (m - 1) : Math.min(m - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    pts[i].tx = dx / l; pts[i].tz = dz / l; pts[i].g = (b.y - a.y) / l;
  }
  for (let i = 0; i < m; i++) { // 曲率（符号つき）
    const a = pts[closed ? (i - 2 + m - 1) % (m - 1) : Math.max(0, i - 2)], b = pts[closed ? (i + 2) % (m - 1) : Math.min(m - 1, i + 2)];
    const ds = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
    pts[i].k = (a.tx * b.tz - a.tz * b.tx) / ds;
  }
  return { pts, len: L, closed, step: L / cnt };
}
