/* 本物の3D描画。**WebGL2。依存なし。**
 *
 * ■なぜ書き直したか
 *   面を奥から順に塗る絵（ui/stage3d.js）では、原理的に作れない物が4つある。
 *     1 奥行きの判定（面の重なりを平均距離で並べているだけ）
 *     2 画素ごとの光（面ごとにしか明るさを決められない）
 *     3 落ちる影（壁際の暗がりは手で塗った帯であって影ではない）
 *     4 テクスチャの縮小処理（遠くがざらつくので距離で薄めて誤魔化していた）
 *   この4つが「3Dに見えるか」を決めている。磨いて埋まる差ではなかった。
 *
 * ■WebGLを避けた判断は間違いだった
 *   「headless Chrome では画が合成されず、撮って直す道が切れる」と書いたが、実際は
 *   WebGL2 が動き、MSAA・深度テクスチャ・異方性フィルタが使え、
 *   readPixels も toDataURL も通る（GPU でもソフトウェア描画でも同じ）。
 *   **自己検証ループは切れない。**
 *
 * ■それでも three.js は使わない
 *   描く物は「地面・壁・階段・箱」しかない。材質は5種類。
 *   それだけのために `file://` 直開き／ビルド不要／CDNなし の土台を崩す必要はない。
 *
 * ■出す物は今までと同じ
 *   1枚の画像にして SVG の中へ入れる。呼ぶ側は変わらない。
 *   WebGL が無い環境では ui/stage3d.js の塗り、それも駄目なら平面のSVGへ落ちる。
 */
(function (P) {
'use strict';

/* ===== 行列（必要な分だけ） ===== */
function mat4() {
  return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] +
        a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    }
  }
  return o;
}
function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(fovDeg * Math.PI / 360);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[11] = -1;
  o[10] = (far + near) / (near - far);
  o[14] = (2 * far * near) / (near - far);
  return o;
}
function ortho(l, r, b, t, n, f) {
  const o = mat4();
  o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
  o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n);
  return o;
}
/* **右手系の教科書どおりに組むと、この球場では左右が反転する。**
 * 標準の lookAt は「カメラは -Z を向く」前提で右方向を cross(up, 後ろ) から作る。
 * こちらの世界はバックネットから +Z（中堅）を向いて見るので、その式だと
 * 一塁側（+X）が画面の左に出る。実際、スコアボードの映像面が右端に出て気付いた。
 * **欲しいのは「+X が画面の右」**なので、右方向を cross(後ろ, up) から作る。
 * 像が鏡に映るぶん面の裏表は入れ替わるが、裏面も描いているので影響しない。 */
function lookAt(eye, at, up) {
  const z = norm(sub(eye, at));
  const x = norm(cross(z, up));
  const y = cross(x, z);
  const o = mat4();
  o[0] = x[0]; o[1] = y[0]; o[2] = z[0];
  o[4] = x[1]; o[5] = y[1]; o[6] = z[1];
  o[8] = x[2]; o[9] = y[2]; o[10] = z[2];
  o[12] = -dot(x, eye); o[13] = -dot(y, eye); o[14] = -dot(z, eye);
  return o;
}
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/* ===== 面を集める =====
 * 材質ごとに1本の配列へ積む。**材質ごとに1回だけ描く**ので、
 * 面の数がいくら増えても描画の呼び出しは5回で済む。
 * 頂点は 位置3 / 法線3 / 模様の座標2 / 色3 = 11 個の数。
 */
function Mesh() { this.a = []; this.n = 0; }

Mesh.prototype.tri = function (p0, p1, p2, uv0, uv1, uv2, col, nrm) {
  let n = nrm;
  if (!n) {
    n = cross(sub(p1, p0), sub(p2, p0));
    const l = Math.hypot(n[0], n[1], n[2]);
    n = l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0];
  }
  const a = this.a;
  const ps = [p0, p1, p2], uv = [uv0, uv1, uv2];
  for (let i = 0; i < 3; i++) {
    a.push(ps[i][0], ps[i][1], ps[i][2], n[0], n[1], n[2],
      uv[i][0], uv[i][1], col[0], col[1], col[2]);
  }
  this.n += 3;
};

Mesh.prototype.quad = function (p0, p1, p2, p3, uv, col, nrm) {
  const u = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
  this.tri(p0, p1, p2, u[0], u[1], u[2], col, nrm);
  this.tri(p0, p2, p3, u[0], u[2], u[3], col, nrm);
};

/* 箱。選手や柱に使う。**影を落とすので、板ではなく箱で作る。** */
Mesh.prototype.box = function (cx, cy, cz, sx, sy, sz, col) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy, y1 = cy + sy;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  const u = [[0, 0], [1, 0], [1, 1], [0, 1]];
  this.quad([x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1], u, col, [0,1,0]);
  this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], u, col, [0,0,1]);
  this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], u, col, [0,0,-1]);
  this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], u, col, [1,0,0]);
  this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], u, col, [-1,0,0]);
};

/* ===== 模様（その場で作る） =====
   同梱の画像は canvas を汚して書き出せなくするので使わない。
   ここで作った物は**ミップマップを持つ**ので、遠くでも砂嵐にならない。 */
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
function hash2(a, b) {
  let h = 2166136261 ^ ((a | 0) * 374761393) ^ ((b | 0) * 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function texCanvas(kind) {
  const hit = texCache.get(kind);
  if (hit) return hit;

  if (kind === 'crowd') {
    /* 客席の1段ぶん。**横8m × 縦1m を 512x64 で持つ。**
       正方形の絵を細長い蹴上げに貼ると人が横に潰れる（撮って見つけた）。
       1人=0.5m幅で16人並ぶ。上下に繰り返すので、次の段の頭が覗いて密に見える。 */
    const W = 512, H = 64;
    const cv2 = document.createElement('canvas');
    cv2.width = W; cv2.height = H;
    const g2 = cv2.getContext('2d');
    g2.fillStyle = '#232b38';                       // 席そのもの
    g2.fillRect(0, 0, W, H);
    g2.fillStyle = 'rgba(0,0,0,.45)';
    g2.fillRect(0, 0, W, 5);                        // 段の影
    const cols = ['#d9dee7', '#b6bfcd', '#8d95a5', '#69707e', '#494f5b', '#c3a68d',
      '#9c7f6b', '#7b90a9', '#a97a8b', '#8b9b7f', '#5c6472', '#39404c'];
    const skin = ['#b98d6d', '#96745c', '#caa285'];
    for (let i = 0; i < 16; i++) {
      if (hash2(i, 21) > 0.88) continue;            // 空席
      const w = W / 16;
      const x = i * w + w * 0.16;
      const bw = w * 0.68;
      const top = H * (0.20 + hash2(i, 5) * 0.10);
      g2.fillStyle = cols[(hash2(i, 3) * cols.length) | 0];
      g2.fillRect(x, top + bw * 0.55, bw, H - top);            // 胴
      g2.fillStyle = skin[(hash2(i, 7) * 3) | 0];
      g2.beginPath();
      g2.arc(x + bw / 2, top + bw * 0.42, bw * 0.38, 0, Math.PI * 2);
      g2.fill();                                                // 頭
    }
    texCache.set(kind, cv2);
    return cv2;
  }

  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = N; cv.height = N;
  const g = cv.getContext('2d');

  /* **明暗だけでなく、凹凸も焼き込む。**
     R に明暗、G と B に「面がどちらへ傾いているか」を入れる。
     こうすると光の向きで粒に陰影が付き、面が平らでなくなる。 */
  const im = g.createImageData(N, N);
  const d = im.data;
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let v = 190;
      if (kind === 'grass') {
        /* 芝。**粒は細かく弱く。**強いとフェルトに見える */
        v = 188 + (hash2(x * 7 + y * 131, 1) - 0.5) * 26
          + (hash2(x, (y / 4) | 0) - 0.5) * 14
          + (hash2((x / 24) | 0, (y / 24) | 0) - 0.5) * 12;
      } else if (kind === 'dirt') {
        /* 土。**均された土に小石は無い。**
           内野の土は毎日ローラーで均されていて、遠目にはほぼ無地。
           粒を立てると砂利敷きに見える（撮って見つけた）。
           残すのは、大きなむらと、トンボを掛けた跡の緩い筋だけ。 */
        v = 190 + (hash2((x / 12) | 0, (y / 12) | 0) - 0.5) * 13
          + (hash2(x * 31 + y * 17, 9) - 0.5) * 9
          + Math.sin(y * 0.10 + Math.sin(x * 0.03) * 2.5) * 4;
      } else {                                                  // concrete
        v = 188 + (hash2((x / 10) | 0, (y / 10) | 0) - 0.5) * 22
          + (hash2(x * 3 + y * 71, 5) - 0.5) * 16;
        if (x % 64 < 2 || y % 32 < 2) v -= 16;                  // 継ぎ目
      }
      hgt[y * N + x] = v;
    }
  }
  const bump = kind === 'grass' ? 0.030 : kind === 'dirt' ? 0.012 : 0.022;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const l = hgt[y * N + ((x + N - 1) % N)], r = hgt[y * N + ((x + 1) % N)];
      const u = hgt[((y + N - 1) % N) * N + x], dn = hgt[((y + 1) % N) * N + x];
      const nx = -(r - l) * bump, ny = -(dn - u) * bump;
      const i = (y * N + x) * 4;
      d[i] = Math.max(0, Math.min(255, hgt[y * N + x]));
      d[i + 1] = Math.max(0, Math.min(255, 128 + nx * 127));
      d[i + 2] = Math.max(0, Math.min(255, 128 + ny * 127));
      d[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  texCache.set(kind, cv);
  return cv;
}

/* ===== シェーダ ===== */
const VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec2 aUv; in vec3 aCol;
uniform mat4 uVP, uLightVP;
out vec3 vPos; out vec3 vNrm; out vec2 vUv; out vec3 vCol; out vec4 vShadow;
void main() {
  vPos = aPos; vNrm = aNrm; vUv = aUv; vCol = aCol;
  vShadow = uLightVP * vec4(aPos, 1.0);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

/* 画素ごとに光を計算する。ここが「面ごとの明るさ」との決定的な差。
   sRGB → 線形 → 光の計算 → sRGB に戻す。この往復をやらないと、
   影の中が濁って、明るい所が白く飛ぶ。 */
const FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNrm; in vec2 vUv; in vec3 vCol; in vec4 vShadow;
uniform sampler2D uTex; uniform highp sampler2DShadow uShadow;
uniform vec3 uEye, uSunDir, uSunCol, uSkyCol, uGndCol, uFogCol, uSkyTop;
uniform float uUvScale, uFogDen, uTexAmt, uShadowSoft, uTexRGB, uRough, uNormAmt, uMow;
uniform vec3 uLampPos[4]; uniform float uLampPow;
out vec4 outColor;

float shadowAt() {
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float s = 0.0;
  float o = uShadowSoft;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      s += texture(uShadow, vec3(p.xy + vec2(float(i), float(j)) * o, p.z - 0.0016));
    }
  }
  return s / 9.0;
}

/* 接線の枠。**模様の凹凸を面に載せるのに要る。**
   頂点に接線を持たせる代わりに、画素の位置と模様の座標の変化量から作る。 */
vec3 bumpNormal(vec3 N, vec2 uv, vec2 nxy) {
  vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);
  vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
  vec3 T = p2 * du1.x + p1 * du2.x;
  vec3 Bt = p2 * du1.y + p1 * du2.y;
  float inv = inversesqrt(max(dot(T, T), dot(Bt, Bt)));
  if (!(inv < 1e18)) return N;
  return normalize(T * inv * nxy.x + Bt * inv * nxy.y + N);
}

void main() {
  vec3 N = normalize(vNrm);
  if (dot(N, uEye - vPos) < 0.0) N = -N;              // 裏返った面も光を受ける
  vec2 uv = vUv * uUvScale;
  vec4 tx = texture(uTex, uv);

  /* 模様の使い方は2通り。**明暗だけ載せるか、色ごと使うか。** */
  vec3 base = pow(vCol, vec3(2.2));
  base = mix(base * mix(1.0, tx.r * 1.35, uTexAmt), base * pow(tx.rgb, vec3(2.2)), uTexRGB);

  /* 刈り跡。**世界の座標で正方形に切る。**
     面の分け方（扇）で色を変えると、外野へ行くほど升目が広がって曲がり、
     芝がぐにゃぐにゃに見える（真上から見て分かる）。
     地面のどこに居るかだけで決めれば、どんな面の切り方でも正方形になる。 */
  if (uMow > 0.0) {
    float c = mod(floor(vPos.x / uMow) + floor(vPos.z / uMow), 2.0);
    base *= mix(0.94, 1.06, c);
  }

  if (uNormAmt > 0.0) N = bumpNormal(N, uv, (tx.gb * 2.0 - 1.0) * uNormAmt);

  vec3 V = normalize(uEye - vPos);
  float ndv = max(dot(N, V), 0.0);
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = shadowAt();

  vec3 diff = uSunCol * ndl * sh;
  float up = N.y * 0.5 + 0.5;
  diff += mix(uGndCol, uSkyCol, up);

  /* 照明塔。夜だけ効く */
  if (uLampPow > 0.0) {
    for (int i = 0; i < 4; i++) {
      vec3 d = uLampPos[i] - vPos;
      float dist = length(d);
      float f = max(dot(N, d / dist), 0.0) / (1.0 + dist * dist * 0.00019);
      diff += vec3(0.95, 0.97, 1.0) * f * uLampPow;
    }
  }

  /* ===== 照り返し =====
     拡散反射だけだと、芝も土もコンクリートも全部チョークになる。
     **粗さに応じて空を映す**。これが「そこに物がある」感を作っている。 */
  float rough = clamp(uRough, 0.05, 1.0);
  float a = rough * rough;
  vec3 H = normalize(V + uSunDir);
  float ndh = max(dot(N, H), 0.0);
  float den = ndh * ndh * (a * a - 1.0) + 1.0;
  float D = a * a / max(3.14159 * den * den, 1e-5);
  float k = a * 0.5;
  float G = (ndl / (ndl * (1.0 - k) + k)) * (ndv / (ndv * (1.0 - k) + k));
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = uSunCol * sh * (D * G * F / 4.0) * ndl;

  /* 空の映り込み。地面に近いほど地の色、上を向くほど空の色 */
  vec3 R = reflect(-V, N);
  vec3 env = mix(uGndCol * 1.6, pow(uSkyTop, vec3(2.2)) * 1.1, clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
  float fres = 0.04 + 0.34 * pow(1.0 - ndv, 5.0);
  spec += env * fres * (1.0 - rough * 0.85);

  vec3 col = base * diff + spec;
  float fog = 1.0 - exp(-length(vPos - uEye) * uFogDen);
  col = mix(col, pow(uFogCol, vec3(2.2)), clamp(fog, 0.0, 1.0));
  outColor = vec4(col, 1.0);
}`;

const SHADOW_VS = `#version 300 es
in vec3 aPos; uniform mat4 uLightVP;
void main() { gl_Position = uLightVP * vec4(aPos, 1.0); }`;
const SHADOW_FS = `#version 300 es
precision highp float; void main() {}`;

/* 空。**球場より先に、奥行きを書かずに1枚だけ塗る。** */
const SKY_VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform vec3 uTop, uBot; uniform float uCloud, uSeed;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float y = 1.0 - vUv.y;
  vec3 c = mix(uTop, uBot, pow(y, 1.35));
  if (uCloud > 0.0) {
    vec2 p = vec2(vUv.x * 5.0, y * 2.2);
    float n = noise(p) * 0.5 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.2;
    float cl = smoothstep(0.52, 0.86, n) * smoothstep(0.9, 0.35, y);
    c = mix(c, vec3(1.0), cl * uCloud);
  }
  outColor = vec4(pow(c, vec3(2.2)), 1.0);
}`;

/* ===== 後処理 =====
 *
 * 本物の3Dゲームが写真っぽく見えるのは、最後に掛けているこの処理のほう。
 *   ・隅の陰り（AO） … 物と物が接している所を暗くする。これが無いと全部が浮く
 *   ・滲み（ブルーム）… 明るい所が滲む。照明とスコアボードが「光っている」に変わる
 *   ・露出の圧縮 … 明るい所を白飛びさせずに畳む。線形のまま出すと必ず飛ぶ
 *   ・色の傾け・四隅・粒 … 最後の味付け
 */
const QUAD_VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uSrc; uniform float uThresh;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  outColor = vec4(c * clamp((l - uThresh) / max(l, 1e-4), 0.0, 1.0), 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uSrc; uniform vec2 uDir;
void main() {
  vec3 c = texture(uSrc, vUv).rgb * 0.227;
  c += (texture(uSrc, vUv + uDir * 1.385).rgb + texture(uSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture(uSrc, vUv + uDir * 3.231).rgb + texture(uSrc, vUv - uDir * 3.231).rgb) * 0.070;
  outColor = vec4(c, 1.0);
}`;

const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uSrc, uBloom, uDepth, uBlur;
uniform vec2 uPix;
uniform float uNear, uFar, uExposure, uBloomAmt, uAoAmt, uVig, uGrain;
uniform float uDofNear, uDofFar, uDofAmt;
uniform vec3 uLift, uGain;

float linDepth(vec2 uv) {
  float z = texture(uDepth, uv).r * 2.0 - 1.0;
  return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
}

float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

/* 隅の陰り。**深度の差だけで作る。**近い物が隣にあるほど暗くする。
   物理的には正しくないが、接している所が締まるかどうかが全て。 */
float ao() {
  float d0 = linDepth(vUv);
  if (d0 > uFar * 0.9) return 1.0;
  float r = 14.0 / max(d0, 1.0) + 1.5;
  float sum = 0.0;
  float ang = rnd(vUv * 917.0) * 6.283;
  for (int i = 0; i < 12; i++) {
    float t = float(i) / 12.0;
    float a = ang + t * 6.283 * 3.0;
    vec2 o = vec2(cos(a), sin(a)) * r * (0.35 + t) * uPix;
    float d = linDepth(vUv + o);
    float diff = d0 - d;
    sum += clamp(diff / 1.4, 0.0, 1.0) * smoothstep(9.0, 0.4, abs(diff));
  }
  return clamp(1.0 - sum / 12.0 * uAoAmt, 0.0, 1.0);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  /* **奥をわずかにぼかす。**目は「どこにピントが合っているか」で距離を測る。
     全部くっきりしている絵は、絵として正しくても書き割りに見える。 */
  float zDist = linDepth(vUv);
  float coc = clamp((zDist - uDofNear) / max(uDofFar - uDofNear, 1.0), 0.0, 1.0);
  vec3 c = mix(texture(uSrc, vUv).rgb, texture(uBlur, vUv).rgb, coc * uDofAmt);
  c *= ao();
  c += texture(uBloom, vUv).rgb * uBloomAmt;
  c *= uExposure;
  c = aces(c);
  c = clamp(c * uGain + uLift, 0.0, 1.0);
  float d = distance(vUv, vec2(0.5)) * 1.42;
  c *= 1.0 - uVig * d * d;
  c += (rnd(vUv * 1731.0) - 0.5) * uGrain;
  outColor = vec4(pow(max(c, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;

function compile(gl, vs, fs) {
  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function makeTex(gl, kind) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas(kind));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext) {
    gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  return t;
}

function supported() {
  let c;
  try { c = document.createElement('canvas'); return !!c.getContext('webgl2'); }
  catch (e) { return false; }
  finally { if (c) releaseCanvas(c); }
}

// C7: the render call chooses shadow resolution; other callers keep the original defaults.
/* 奥行きの範囲。**scene.far で場面ごとに変えられる。**
 *
 * ずっと 1400m の決め打ちだった。球場だけを描いていたころはそれで足りたが、
 * 街を引いて見ると **地面が 1400m の所でまっすぐ切り落とされ、
 * その先は空の色の虚無**になる。街が板に乗って宙に浮いて見えていた正体はこれ。
 * 霧は 1400m ではまだ32%しか掛かっていない（昼の den 0.00028）ので、
 * 切り口が丸見えだった。
 *
 * **球場の画は 1400m のままにする。**近くから見る画なので、
 * 遠くまで見えるようにすると奥行きの精度を捨てるだけで何の得も無い。 */
const NEAR = 0.5, FAR = 1400;
function farOf(scene) {
  const f = scene && scene.far;
  return (f && f > NEAR * 10) ? f : FAR;
}

/* ===== 世界の座標 → 画面の座標 =====
 *
 * **絵の上に札や印を置くには、これが要る。**
 * 守備位置の札も、走者のいる塁も、打球の落ちた所も、
 * 「世界のどこか」を「画像のどこか」に直せなければ置けない。
 *
 * 描画に使うのと**同じ行列**から作る。別々に持つと、片方だけ直したときに
 * 札が球場からずれる（そして絵は正しいので原因が分からなくなる）。
 *
 * 返すのは百分率（0〜100）。画像を CSS で伸ばしても札が付いてくる。
 */
function projector(cam, aspect) {
  const vp = mul(perspective(cam.fov, aspect, NEAR, FAR),
    lookAt(cam.eye, cam.target, [0, 1, 0]));
  return function (p) {
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    if (!(w > 0)) return null;                      // 目の後ろ
    return [(x / w * 0.5 + 0.5) * 100, (0.5 - y / w * 0.5) * 100];
  };
}

/* scene = {
 *   groups: { grass:Mesh, dirt:Mesh, concrete:Mesh, crowd:Mesh, plain:Mesh },
 *   cam: { eye, target, fov },
 *   sun: { dir:[x,y,z], col:[r,g,b] },
 *   sky: { top:[r,g,b], bot:[r,g,b], cloud:0..1 },
 *   amb: { sky:[r,g,b], gnd:[r,g,b] },
 *   fog: { col:[r,g,b], den:0.0009 },
 *   lamps: [[x,y,z] x4], lampPow: 0..1,
 *   radius: 影を掛ける範囲（m）
 * } */
function render(scene, w, h, o) {
  const opt = o || {};
  const SHADOW_SIZE = opt.shadowSize === 1024 ? 1024 : 2048;
  const bloom = opt.bloom !== false, dof = opt.dof !== false;
  const cv = opt.canvas || document.createElement('canvas');
  try {
  cv.width = w; cv.height = h;
  const gl = cv.getContext('webgl2', {
    antialias: false, preserveDrawingBuffer: true, alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  /* 明るさを1.0で頭打ちにしない入れ物が使えるか。
     **使えないと、照明もスコアボードも滲まない**（既に白で潰れているので）。 */
  const hdr = !!gl.getExtension('EXT_color_buffer_float');
  const CF = hdr ? gl.RGBA16F : gl.RGBA8;
  const samples = Math.min(opt.samples === 2 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES) || 4);

  const prog = compile(gl, VS, FS);
  const sProg = compile(gl, SHADOW_VS, SHADOW_FS);
  const skyProg = compile(gl, SKY_VS, SKY_FS);
  const brightProg = bloom ? compile(gl, QUAD_VS, BRIGHT_FS) : null;
  const blurProg = bloom || dof ? compile(gl, QUAD_VS, BLUR_FS) : null;
  const postProg = compile(gl, QUAD_VS, POST_FS);

  function tex2d(tw, th, fmt, filt) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, tw, th);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function fbOf(tex) {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  /* 多重サンプリングして描き、あとで1枚に落とす（輪郭のギザギザ取り） */
  const msFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
  const msC = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, msC);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, CF, w, h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msC);
  const msD = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, msD);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msD);

  const sceneTex = tex2d(w, h, CF, gl.LINEAR);
  const sceneFb = fbOf(sceneTex);
  const depthTex = tex2d(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);

  const bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
  const brightTex = bloom ? tex2d(bw, bh, CF, gl.LINEAR) : null, brightFb = bloom ? fbOf(brightTex) : null;
  const blurTex = bloom ? tex2d(bw, bh, CF, gl.LINEAR) : null, blurFb = bloom ? fbOf(blurTex) : null;
  const blur2Tex = bloom ? tex2d(bw, bh, CF, gl.LINEAR) : null, blur2Fb = bloom ? fbOf(blur2Tex) : null;
  const dofTex = dof ? tex2d(bw, bh, CF, gl.LINEAR) : null, dofFb = dof ? fbOf(dofTex) : null;
  const dof2Tex = dof ? tex2d(bw, bh, CF, gl.LINEAR) : null, dof2Fb = dof ? fbOf(dof2Tex) : null;

  /* 影の地図 */
  const shTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0,
    gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const shFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /* 材質ごとに1本の頂点配列 */
  const kinds = ['grass', 'dirt', 'concrete', 'crowd', 'plain'];
  const bufs = [];
  kinds.forEach(function (k) {
    const m = scene.groups[k];
    if (!m || !m.n) return;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.a), gl.STATIC_DRAW);
    bufs.push({ kind: k, buf: b, n: m.n, tex: k === 'plain' ? null : makeTex(gl, k) });
  });

  const white = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, white);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([255, 255, 255, 255]));

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  function drawQuad(pr) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const a = gl.getAttribLocation(pr, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const cam = scene.cam;
  const eye = cam.eye, at = cam.target;
  const view = lookAt(eye, at, [0, 1, 0]);
  const zFar = farOf(scene);
  const proj = perspective(cam.fov, w / h, NEAR, zFar);
  const vp = mul(proj, view);

  const R = scene.radius || 200;
  const sd = scene.sun.dir;
  const lightEye = [sd[0] * R * 1.6, sd[1] * R * 1.6, sd[2] * R * 1.6 + 60];
  const lightVP = mul(ortho(-R, R, -R, R, 1, R * 3.4), lookAt(lightEye, [0, 0, 60], [0, 1, 0]));

  function bindAttrs(pr, b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    const stride = 11 * 4;
    const pos = gl.getAttribLocation(pr, 'aPos');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, stride, 0);
    const nrm = gl.getAttribLocation(pr, 'aNrm');
    if (nrm >= 0) { gl.enableVertexAttribArray(nrm); gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, stride, 12); }
    const uv = gl.getAttribLocation(pr, 'aUv');
    if (uv >= 0) { gl.enableVertexAttribArray(uv); gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, stride, 24); }
    const col = gl.getAttribLocation(pr, 'aCol');
    if (col >= 0) { gl.enableVertexAttribArray(col); gl.vertexAttribPointer(col, 3, gl.FLOAT, false, stride, 32); }
  }

  /* --- 1回目：影の地図 --- */
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
  gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(sProg);
  gl.uniformMatrix4fv(gl.getUniformLocation(sProg, 'uLightVP'), false, lightVP);
  bufs.forEach(function (b) { bindAttrs(sProg, b); gl.drawArrays(gl.TRIANGLES, 0, b.n); });

  /* --- 2回目：本番（多重サンプリングの入れ物へ） --- */
  gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(skyProg);
  gl.uniform3fv(gl.getUniformLocation(skyProg, 'uTop'), scene.sky.top);
  gl.uniform3fv(gl.getUniformLocation(skyProg, 'uBot'), scene.sky.bot);
  gl.uniform1f(gl.getUniformLocation(skyProg, 'uCloud'), scene.sky.cloud || 0);
  gl.uniform1f(gl.getUniformLocation(skyProg, 'uSeed'), scene.sky.seed || 0);
  drawQuad(skyProg);
  gl.enable(gl.DEPTH_TEST);

  gl.useProgram(prog);
  function u(name) { return gl.getUniformLocation(prog, name); }
  gl.uniformMatrix4fv(u('uVP'), false, vp);
  gl.uniformMatrix4fv(u('uLightVP'), false, lightVP);
  gl.uniform3fv(u('uEye'), eye);
  gl.uniform3fv(u('uSunDir'), norm(sd));
  gl.uniform3fv(u('uSunCol'), scene.sun.col);
  gl.uniform3fv(u('uSkyCol'), scene.amb.sky);
  gl.uniform3fv(u('uGndCol'), scene.amb.gnd);
  gl.uniform3fv(u('uSkyTop'), scene.sky.top);
  gl.uniform3fv(u('uFogCol'), scene.fog.col);
  gl.uniform1f(u('uFogDen'), scene.fog.den);
  gl.uniform1f(u('uShadowSoft'), (scene.shadowSoft || 1.2) / SHADOW_SIZE);
  gl.uniform1f(u('uLampPow'), scene.lampPow || 0);
  const lp = new Float32Array(12);
  (scene.lamps || []).forEach(function (p, i) {
    if (i < 4) { lp[i * 3] = p[0]; lp[i * 3 + 1] = p[1]; lp[i * 3 + 2] = p[2]; }
  });
  /* 配列の uniform は 名前[0] で引く。名前だけだと環境によっては null が返り、
     照明が全部原点に集まる（グラウンドが暗いままスタンドだけ光って気付いた）。 */
  gl.uniform3fv(u('uLampPos[0]') || u('uLampPos'), lp);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, shTex);
  gl.uniform1i(u('uShadow'), 1);
  gl.uniform1i(u('uTex'), 0);

  const UVSCALE = { grass: 0.13, dirt: 0.075, concrete: 0.05, crowd: 1, plain: 1 };
  const TEXAMT = { grass: 0.75, dirt: 0.45, concrete: 0.55, crowd: 0, plain: 0 };
  const TEXRGB = { grass: 0, dirt: 0, concrete: 0, crowd: 1, plain: 0 };
  const ROUGH = { grass: 0.92, dirt: 0.95, concrete: 0.78, crowd: 0.9, plain: 0.55 };
  const NORMAMT = { grass: 0.55, dirt: 0.30, concrete: 0.55, crowd: 0, plain: 0 };
  /* 刈り跡の升目の大きさ（m）。芝だけ */
  const MOW = { grass: 9.5, dirt: 0, concrete: 0, crowd: 0, plain: 0 };
  bufs.forEach(function (b) {
    bindAttrs(prog, b);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, b.tex || white);
    gl.uniform1f(u('uUvScale'), UVSCALE[b.kind]);
    gl.uniform1f(u('uTexAmt'), TEXAMT[b.kind]);
    gl.uniform1f(u('uTexRGB'), TEXRGB[b.kind]);
    gl.uniform1f(u('uRough'), ROUGH[b.kind]);
    gl.uniform1f(u('uNormAmt'), NORMAMT[b.kind]);
    gl.uniform1f(u('uMow'), MOW[b.kind]);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  });

  /* --- 多重サンプリングを1枚に落とす --- */
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFb);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);

  /* --- 滲み（明るい所を抜いて、ぼかす） --- */
  gl.disable(gl.DEPTH_TEST);
  gl.viewport(0, 0, bw, bh);
  if (bloom) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, brightFb);
  gl.useProgram(brightProg);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sceneTex);
  gl.uniform1i(gl.getUniformLocation(brightProg, 'uSrc'), 0);
  gl.uniform1f(gl.getUniformLocation(brightProg, 'uThresh'), scene.bloomThresh || 1.7);
  drawQuad(brightProg);
  }

  if (bloom || dof) { gl.useProgram(blurProg); gl.uniform1i(gl.getUniformLocation(blurProg, 'uSrc'), 0); }
  /* 奥をぼかす用に、画そのものも半分の大きさで2回ぼかしておく */
  if (dof) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, dofFb);
  gl.bindTexture(gl.TEXTURE_2D, sceneTex);
  gl.uniform2f(gl.getUniformLocation(blurProg, 'uDir'), 1 / bw, 0);
  drawQuad(blurProg);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dof2Fb);
  gl.bindTexture(gl.TEXTURE_2D, dofTex);
  gl.uniform2f(gl.getUniformLocation(blurProg, 'uDir'), 0, 1 / bh);
  drawQuad(blurProg);

  }
  if (bloom) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, blurFb);
  gl.bindTexture(gl.TEXTURE_2D, brightTex);
  gl.uniform2f(gl.getUniformLocation(blurProg, 'uDir'), 1 / bw, 0);
  drawQuad(blurProg);
  gl.bindFramebuffer(gl.FRAMEBUFFER, blur2Fb);
  gl.bindTexture(gl.TEXTURE_2D, blurTex);
  gl.uniform2f(gl.getUniformLocation(blurProg, 'uDir'), 0, 1 / bh);
  drawQuad(blurProg);

  }
  /* --- 仕上げ（隅の陰り・滲み・露出・色・四隅・粒） --- */
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.useProgram(postProg);
  function pu(n2) { return gl.getUniformLocation(postProg, n2); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, blur2Tex || sceneTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, depthTex);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, dof2Tex || sceneTex);
  gl.uniform1i(pu('uSrc'), 0); gl.uniform1i(pu('uBloom'), 1); gl.uniform1i(pu('uDepth'), 2);
  gl.uniform1i(pu('uBlur'), 3);
  gl.uniform1f(pu('uDofNear'), scene.dofNear === undefined ? 165 : scene.dofNear);
  gl.uniform1f(pu('uDofFar'), scene.dofFar === undefined ? 430 : scene.dofFar);
  gl.uniform1f(pu('uDofAmt'), dof ? (scene.dof === undefined ? 0.38 : scene.dof) : 0);
  gl.uniform2f(pu('uPix'), 1 / w, 1 / h);
  gl.uniform1f(pu('uNear'), NEAR); gl.uniform1f(pu('uFar'), zFar);
  gl.uniform1f(pu('uExposure'), scene.exposure === undefined ? 1 : scene.exposure);
  gl.uniform1f(pu('uBloomAmt'), bloom ? (hdr ? (scene.bloom === undefined ? 0.5 : scene.bloom) : 0.25) : 0);
  gl.uniform1f(pu('uAoAmt'), scene.ao === undefined ? 0.85 : scene.ao);
  gl.uniform1f(pu('uVig'), scene.vig === undefined ? 0.22 : scene.vig);
  gl.uniform1f(pu('uGrain'), scene.grain === undefined ? 0.012 : scene.grain);
  gl.uniform3fv(pu('uLift'), scene.lift || [0.006, 0.008, 0.014]);
  gl.uniform3fv(pu('uGain'), scene.gain || [1.04, 1.005, 0.965]);
  drawQuad(postProg);
  gl.finish();
  return cv;
  } catch (error) {
    // A failed bake never reaches stadium's JPEG-finally block.
    releaseCanvas(cv);
    throw error;
  }
}

/* A baked JPEG owns its pixels; its temporary WebGL attachments are no longer needed. */
function releaseCanvas(canvas) {
  try {
    const gl = canvas.getContext('webgl2');
    if (gl) {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (e) { /* Disposal cannot mask the original render failure or successful JPEG. */ }
  finally { canvas.width = 0; canvas.height = 0; }
}

P.gl3d = {
  supported: supported, render: render, Mesh: Mesh, texCanvas: texCanvas,
  projector: projector, clearTextureCache: clearTextureCache, textureCacheInfo: textureCacheInfo, releaseCanvas: releaseCanvas,
  mat: { mul: mul, perspective: perspective, ortho: ortho, lookAt: lookAt },
};
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
