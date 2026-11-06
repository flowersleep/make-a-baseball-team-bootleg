/* 立体の絵の土台。**依存なし。canvas 2D に透視投影で面を塗るだけ。**
 *
 * ■なぜ three.js を使わないか
 *   README の土台（`demo.html` を直接開く／ビルドもサーバも要らない／CDNから取らない）を壊すから。
 *   いまの three は file:// で読めない形式しか配っていない。
 *   それに WebGL にすると headless Chrome で画が合成されず、**自分で見て直す道が切れる**。
 *   ここで描く物は「芝の面・土の面・フェンスの帯・スタンドの斜面・柱」しかない。
 *   頂点を投影して面を奥から塗るだけで足りる。
 *
 * ■描く物は動かない
 *   球場は背景で、カメラも据え置き。**1回描いて画像にして使い回す**前提で作る。
 *   毎フレーム回す物ではないので、速さより素直さを取る。
 *
 * ■面の並べ方（ペインタ法）
 *   面ごとにカメラからの平均距離を出し、遠い順に塗る。
 *   球場は入れ子になった面が無いのでこれで足りる。
 *   芝の上の白線のように「同じ場所に重ねる物」は bias（メートル）で手前に寄せる。
 *
 * ■座標
 *   本塁が原点。+Z が中堅、+X が一塁側、+Y が上。単位はメートル。
 *   方向の角度 θ は中堅が0、左翼がマイナス、右翼がプラス（sim/batted.js と同じ向き）。
 */
(function (P) {
'use strict';

/* ===== ベクトル ===== */
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) {
  const l = Math.sqrt(dot(a, a)) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/* ===== 色 =====
   面ごとに明るさを変えるので、16進を数値で持ち回る。 */
function rgbOf(hex) {
  const s = String(hex).replace('#', '');
  const v = parseInt(s.length === 3
    ? s[0] + s[0] + s[1] + s[1] + s[2] + s[2] : s, 16) | 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function hexOf(c) {
  function f(n) { const v = Math.max(0, Math.min(255, Math.round(n))); return (v < 16 ? '0' : '') + v.toString(16); }
  return '#' + f(c[0]) + f(c[1]) + f(c[2]);
}
/* 明るさを掛ける。**1を超えても白に飛ばさない**（照明の下の芝が白くなると嘘になる） */
function shade(hex, k) {
  const c = rgbOf(hex);
  return hexOf([c[0] * k, c[1] * k, c[2] * k]);
}
function mix(a, b, t) {
  const x = rgbOf(a), y = rgbOf(b);
  return hexOf([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/* ===== 決定論の散らし =====
   席の色むらに乱数を使わない。**同じ球場は何度描いても同じ絵**にする。 */
function hash2(a, b) {
  let h = 2166136261 ^ ((a | 0) * 374761393) ^ ((b | 0) * 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ===== カメラ =====
   eye … 目の位置 / target … 見る先 / fov … 縦の画角（度）
   基底（右・上・前）は1回だけ作る。面ごとに作り直すと、面の数だけ平方根を引くことになる。 */
function camera(o) {
  const opt = o || {};
  const eye = opt.eye || [0, 25, -55];
  const target = opt.target || [0, 6, 50];
  /* 右 = 上×前、上 = 前×右。**順番を逆にすると左右が入れ替わる。**
     球場はほぼ左右対称なので絵では気付けないが、打球の方向（左翼がマイナス）を
     載せた瞬間に、左中間の当たりが右中間へ飛ぶ。 */
  const f = norm(sub(target, eye));
  const r = norm(cross([0, 1, 0], f));
  const u = cross(f, r);
  return { eye: eye, f: f, r: r, u: u, fov: opt.fov || 40, near: opt.near || 0.6 };
}

/* カメラ座標へ。zv が前方向で、正なら目の前。 */
function viewOf(cam, p) {
  const d = sub(p, cam.eye);
  return [dot(d, cam.r), dot(d, cam.u), dot(d, cam.f)];
}

/* カメラ座標 → 画素。**縦の画角で決める**（横は幅なりに広がる） */
function screenOf(cam, v, w, h) {
  const s = (h / 2) / Math.tan(cam.fov * Math.PI / 360);
  return [w / 2 + v[0] * s / v[2], h / 2 - v[1] * s / v[2]];
}

/* 世界の点 → 画素。目の後ろなら null（呼ぶ側が「出さない」を選べるように） */
function project(cam, p, w, h) {
  const v = viewOf(cam, p);
  if (v[2] <= cam.near) return null;
  return screenOf(cam, v, w, h);
}

/* 近平面で切る。**切らずに割ると、目の後ろの頂点が画面の反対側へ飛ぶ。**
   スタンドは目の横まで回り込むので、ここを省くと必ず壊れる。 */
function clipNear(vs, near) {
  const out = [];
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i], b = vs[(i + 1) % vs.length];
    const ain = a[2] > near, bin = b[2] > near;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

/* 面の向き。陰影に使う。頂点が3つ未満、または潰れている面は 0 を返す。 */
function normalOf(p) {
  if (p.length < 3) return null;
  const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  const l = Math.sqrt(dot(n, n));
  if (l < 1e-9) return null;
  return [n[0] / l, n[1] / l, n[2] / l];
}

const LIGHT = norm([0.35, 0.9, -0.25]);

/* 多角形の面積（画面の座標）。粒をいくつ撒くかを決めるのに使う。 */
function areaOf(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/* 面の中に粒を撒く。**客席に人を入れるための道具。**
 * 席を面で塗っただけの客席は、遠くから見ると「模様の壁」にしか見えない。
 * 人が居る所は、色の違う粒が不規則に詰まっている。
 * 面の四隅から双一次で位置を出すので、遠い列は自動的に密で小さくなる。
 * 位置も色も決定論（同じ球場は何度描いても同じ客の入り）。
 */
function scatter(g, pts, d, key) {
  const area = areaOf(pts);
  if (area < 8) return;
  const n = Math.min(d.max || 30, Math.max(1, Math.round(area / (d.per || 24))));
  const sz = Math.max(0.9, Math.sqrt(area / n) * (d.size || 0.52));
  const cols = d.cols;
  for (let i = 0; i < n; i++) {
    const u = hash2(key, i * 3 + 1), v = hash2(key, i * 3 + 2);
    const ax = pts[0][0] + (pts[1][0] - pts[0][0]) * u;
    const ay = pts[0][1] + (pts[1][1] - pts[0][1]) * u;
    const bx = pts[3][0] + (pts[2][0] - pts[3][0]) * u;
    const by = pts[3][1] + (pts[2][1] - pts[3][1]) * u;
    g.fillStyle = cols[(hash2(key, i * 3 + 3) * cols.length) | 0];
    g.fillRect(ax + (bx - ax) * v - sz / 2, ay + (by - ay) * v - sz / 2, sz, sz * 1.2);
  }
}

/* ===== 質感（テクスチャ） =====
 *
 * ■なぜ要るか
 *   面を単色で塗る限り、芝も土もコンクリートも「色の違う板」にしかならない。
 *   遠くから見て本物に見えるかどうかは、**面の中に細かい粒があるか**で決まる。
 *
 * ■画像は持ち込まない
 *   同梱の画像を canvas に描くと file:// では書き出せなくなる（例外が飛ぶ）。
 *   だから**その場で作る**。作り方は決定論（乱数を使わない）なので、
 *   同じ球場は何度描いても同じ模様になる。
 *
 * ■灰色で作って、上から重ねる
 *   模様に色は持たせない。灰色の粒を作って overlay で重ねると、
 *   **下の色（時間帯ごとに調整済み）を壊さずに**質感だけが乗る。
 *   ここで色を持たせると、昼と夜で作り直しになる。
 */
const texCache = new Map();
/* Host lifecycle: discard retained texture canvases when a league/view closes. */
function clearTextureCache() {
  texCache.forEach(function (canvas) { canvas.width = 0; canvas.height = 0; });
  texCache.clear();
}
function textureCacheInfo() {
  let pixels = 0;
  texCache.forEach(function (canvas) { pixels += canvas.width * canvas.height; });
  return { entries: texCache.size, backingBytes: pixels * 4 };
}

function noiseTile(kind) {
  const hit = texCache.get(kind);
  if (hit) return hit;
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = N; cv.height = N;
  const g = cv.getContext('2d');
  const im = g.createImageData(N, N);
  const d = im.data;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let v = 128;
      if (kind === 'grass') {
        /* 細かい粒＋縦に伸びた筋（草の目）。**粒だけだと砂に見える。** */
        v += (hash2(x * 7 + y * 131, 1) - 0.5) * 62;
        v += (hash2(x, (y / 5) | 0) - 0.5) * 26;
        v += Math.sin(x * 0.9 + hash2(x, 3) * 2) * 4;
      } else if (kind === 'dirt') {
        /* 粗い斑＋小石。均された土は筋が出る */
        v += (hash2((x / 3) | 0, (y / 3) | 0) - 0.5) * 40;
        v += (hash2(x * 31 + y * 17, 9) - 0.5) * 34;
        if (hash2(x * 13 + y * 7, 11) > 0.985) v += 42;
        v += Math.sin(y * 0.35) * 3;
      } else {
        /* コンクリート。むらは大きく、粒は細かい */
        v += (hash2((x / 8) | 0, (y / 8) | 0) - 0.5) * 26;
        v += (hash2(x * 3 + y * 71, 5) - 0.5) * 20;
      }
      const i = (y * N + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v));
      d[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  texCache.set(kind, cv);
  return cv;
}

/* 3点から affine を解いて、面に模様を貼る。
   **4隅ではなく3点で決める。**canvas は台形に貼れないので、
   面を細かく割ってあること（グラウンドは扇に割ってある）が前提。 */
function texFill(g, pat, pts, uv) {
  const u0 = uv[0], u1 = uv[1], u2 = uv[2];
  const p0 = pts[0], p1 = pts[1], p2 = pts[2];
  const det = u0[0] * (u1[1] - u2[1]) - u0[1] * (u1[0] - u2[0]) + (u1[0] * u2[1] - u2[0] * u1[1]);
  if (!det || !isFinite(det)) return;
  const a = (p0[0] * (u1[1] - u2[1]) - u0[1] * (p1[0] - p2[0]) + (p1[0] * u2[1] - p2[0] * u1[1])) / det;
  const c = (u0[0] * (p1[0] - p2[0]) - p0[0] * (u1[0] - u2[0]) + (u1[0] * p2[0] - u2[0] * p1[0])) / det;
  const e = (u0[0] * (u1[1] * p2[0] - u2[1] * p1[0]) - u0[1] * (u1[0] * p2[0] - u2[0] * p1[0]) +
    p0[0] * (u1[0] * u2[1] - u2[0] * u1[1])) / det;
  const b = (p0[1] * (u1[1] - u2[1]) - u0[1] * (p1[1] - p2[1]) + (p1[1] * u2[1] - p2[1] * u1[1])) / det;
  const d2 = (u0[0] * (p1[1] - p2[1]) - p0[1] * (u1[0] - u2[0]) + (u1[0] * p2[1] - u2[0] * p1[1])) / det;
  const f = (u0[0] * (u1[1] * p2[1] - u2[1] * p1[1]) - u0[1] * (u1[0] * p2[1] - u2[0] * p1[1]) +
    p0[1] * (u1[0] * u2[1] - u2[0] * u1[1])) / det;
  g.transform(a, b, c, d2, e, f);
  let lo0 = Infinity, lo1 = Infinity, hi0 = -Infinity, hi1 = -Infinity;
  for (let i = 0; i < uv.length; i++) {
    if (uv[i][0] < lo0) lo0 = uv[i][0];
    if (uv[i][0] > hi0) hi0 = uv[i][0];
    if (uv[i][1] < lo1) lo1 = uv[i][1];
    if (uv[i][1] > hi1) hi1 = uv[i][1];
  }
  g.fillStyle = pat;
  g.fillRect(lo0 - 2, lo1 - 2, hi0 - lo0 + 4, hi1 - lo1 + 4);
}

/* 面をまとめて塗る。
 *   faces … [{ p:[[x,y,z]…], c:'#rrggbb', bias:m, flat:true, alpha:0..1 }]
 *     bias … 同じ場所に重ねる物を手前に寄せる（芝の上の白線など）
 *     flat … 陰影を掛けない（芝の刈り跡のように、色を自分で決めている面）
 *     grad … ['上の色','下の色']。**面の中の明暗はこれでしか作れない。**
 *            庇の下の暗がりも、壁の根元の陰も、面を割らずにここで出す
 *     dots … { cols:[…], per, size, max, key } 面の中に粒を撒く（客席の人）
 *   opt.sky    … 背景の縦グラデーション ['上','下']
 *   opt.before … 面を塗る前に呼ぶ（雲など、球場の後ろに来る物）
 *   opt.after  … 塗り終えたあとに呼ぶ（照明の光・選手など、手前に来る物）
 */
function render(faces, cam, w, h, o) {
  const opt = o || {};
  const cv = opt.canvas || document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');

  if (opt.sky) {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, opt.sky[0]);
    gr.addColorStop(1, opt.sky[1]);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
  if (opt.before) {
    opt.before(g, function (p) { return project(cam, p, w, h); }, w, h);
  }

  /* カメラ座標へ移してから並べる。**画素にしてから並べても奥行きは分からない。** */
  const draw = [];
  for (let i = 0; i < faces.length; i++) {
    const fc = faces[i];
    const vs = [];
    let zsum = 0;
    for (let k = 0; k < fc.p.length; k++) {
      const v = viewOf(cam, fc.p[k]);
      vs.push(v);
      zsum += v[2];
    }
    const depth = zsum / fc.p.length - (fc.bias || 0);
    if (depth <= 0 && zsum / fc.p.length <= cam.near) continue;   // まるごと後ろ
    const cl = clipNear(vs, cam.near);
    if (cl.length < 3) continue;
    draw.push({ v: cl, d: depth, c: fc.c, flat: fc.flat, alpha: fc.alpha, noSeam: fc.noSeam,
      grad: fc.grad, dots: fc.dots, key: fc.key || i, clipped: cl.length !== vs.length,
      tex: fc.tex, uv: fc.uv,
      n: fc.flat ? null : normalOf(fc.p) });
  }
  draw.sort(function (a, b) { return b.d - a.d; });      // 遠い順

  /* 模様は描画1回につき1度だけ作る（面ごとに作ると、面の数だけ画像を読み込むことになる） */
  const pats = {};
  function patOf(kind) {
    if (pats[kind] === undefined) pats[kind] = g.createPattern(noiseTile(kind), 'repeat');
    return pats[kind];
  }

  const amb = opt.ambient === undefined ? 0.72 : opt.ambient;
  const dirL = opt.directional === undefined ? 0.28 : opt.directional;
  for (let i = 0; i < draw.length; i++) {
    const f = draw[i];
    let col = f.c;
    if (f.n) {
      const k = amb + dirL * Math.abs(dot(f.n, LIGHT));
      col = shade(f.c, k);
    }
    const pts = [];
    let minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < f.v.length; k++) {
      const s = screenOf(cam, f.v[k], w, h);
      pts.push(s);
      if (s[1] < minY) minY = s[1];
      if (s[1] > maxY) maxY = s[1];
    }
    if (f.alpha !== undefined) g.globalAlpha = f.alpha;
    if (f.grad && maxY - minY > 0.5) {
      const gr = g.createLinearGradient(0, minY, 0, maxY);
      const k = f.n ? amb + dirL * Math.abs(dot(f.n, LIGHT)) : 1;
      gr.addColorStop(0, shade(f.grad[0], k));
      gr.addColorStop(1, shade(f.grad[1], k));
      g.fillStyle = gr;
    } else {
      g.fillStyle = col;
    }
    g.beginPath();
    for (let k = 0; k < pts.length; k++) {
      if (k === 0) g.moveTo(pts[0][0], pts[0][1]); else g.lineTo(pts[k][0], pts[k][1]);
    }
    g.closePath();
    g.fill();
    /* **同じ色で縁もなぞる。**隣り合う面を塗るだけだと、境目に下地が半画素ぶん残り、
       面を並べた所（芝の扇・客席の升目）が細かい網目に見える（撮って見つけた）。 */
    if (!f.noSeam && !f.grad) { g.strokeStyle = col; g.lineWidth = 1; g.stroke(); }
    /* 質感。**塗ったあとに、同じ形へ灰色の粒を重ねる。**
       色は下の面が持っているので、ここでは明暗だけを足す。 */
    if (f.tex && f.uv && !f.clipped && pts.length === f.uv.length) {
      const pat = patOf(f.tex.kind);
      if (pat) {
        g.save();
        g.clip();
        g.globalCompositeOperation = f.tex.mode || 'overlay';
        g.globalAlpha = f.tex.alpha === undefined ? 0.55 : f.tex.alpha;
        texFill(g, pat, pts, f.uv);
        g.restore();
      }
    }
    if (f.dots && pts.length === 4 && !f.clipped) scatter(g, pts, f.dots, f.key);
    if (f.alpha !== undefined) g.globalAlpha = 1;
  }

  if (opt.after) {
    opt.after(g, function (p) { return project(cam, p, w, h); }, w, h);
  }
  return cv;
}

P.stage3d = {
  camera: camera, project: project, viewOf: viewOf, screenOf: screenOf,
  render: render, clipNear: clipNear, normalOf: normalOf, areaOf: areaOf,
  noiseTile: noiseTile, clearTextureCache: clearTextureCache, textureCacheInfo: textureCacheInfo,
  shade: shade, mix: mix, hash2: hash2, rgbOf: rgbOf, hexOf: hexOf,
  sub: sub, cross: cross, dot: dot, norm: norm,
};
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
