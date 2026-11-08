/* 球場の形。**数字（park）から立体の面を組み立てる。**
 *
 * ■なぜ形をデータにするか
 *   いまの絵は12球場すべて同じで、`hr 0.88` と `hr 1.18` の違いが画のどこにも出ていない。
 *   本塁打が出にくい球場は「遠くて壁が高い」から出にくいはずで、
 *   **その理由が見えるなら、数字は設定ではなく情報になる。**
 *
 * ■シムには一切効かせない
 *   形から hr/hit を計算し直すと、リーグの均衡が動いて既存のテストが全部ずれる。
 *   ここは**既にある数字の説明**であって、逆流はさせない。
 *
 * ■形の出どころ
 *   park の hr と収容人数と roof から導く。league 定義に `park.shape` があればそちらが勝つ。
 *   MODで球場を作るときは shape を書けばよく、書かなければ数字から自動で決まる。
 *
 * ■「形が正しい」だけでは球場に見えない（作って分かった）
 *   面の形が合っていても、**人が一人も居らず、影が一つも無く、看板もポールも無い**絵は
 *   模型にしか見えない。遠くから見て現実だと思わせているのは輪郭ではなく、
 *   「粒（客）」「暗がり（影）」「読めない細かい物（看板・手すり・通路）」のほう。
 *   ここでは形と同じだけの手間を、その3つに割いている。
 *
 * ■乱数を使わない
 *   球団IDから決定論で散らす。同じ球場は何度描いても同じ形・同じ客の入り。
 */
(function (P) {
'use strict';

const S3 = P.stage3d;
const D2R = Math.PI / 180;

/* 塁間 27.43m。本塁が原点、+Z が中堅、+X が一塁側。 */
const BASE = 27.43;
const MOUND = 18.44;

/* ===== 形を数字から導く ===== */
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

const shapeOf = P.parkGeometry.shapeOf;

/* ===== 境界（グラウンドの端） ===== */
function smooth(u) { return (1 - Math.cos(clamp(u, 0, 1) * Math.PI)) / 2; }
function lerp(a, b, u) { return a + (b - a) * u; }

/* θ（度・中堅0・左マイナス）での外野フェンスまでの距離。
 *
 * **区間ごとの `smooth` で繋いではいけない。**
 * `smooth`（cos の山）は区間の**両端で傾きが0**になるので、
 * 制御点（両翼・左中間・中堅・右中間・右翼）の5か所で必ず平らになり、
 * その間で膨らむ。結果、フェンスが5回うねる帆立貝の縁のようになる
 * （真上から見て分かる。「ぐにゃぐにゃ」の正体はこれ）。
 *
 * Catmull-Rom なら制御点をちょうど通りつつ**傾きが繋がる**ので、
 * 平らな所も膨らみも出ない。行き過ぎ（両端の値を超える膨らみ）だけは
 * その区間の範囲に収める（中堅より深い所ができると、球場として嘘になる）。
 */
const fenceDist = P.parkGeometry.fenceDist;

/* θでのグラウンドの端。ファウル地域とバックネットまで含めて一周ぶん。 */
function boundary(sh, th) {
  const a = Math.abs(th);
  if (a <= 45) return fenceDist(sh, th);
  /* ポールの外は観客席の壁。**45度の所で急に平らにしない。**
     フェンスの傾きを少し引き継いでから曲げると、繋ぎ目が見えない。 */
  const d45 = th < 0 ? sh.lf : sh.rf;
  const slope = (d45 - fenceDist(sh, th < 0 ? -42 : 42)) / 3;   // 1度あたりの伸び
  if (a <= 95) {
    const u = (a - 45) / 50;
    const tan = d45 + slope * (a - 45);                          // 接線のまま伸ばした線
    return lerp(tan, 33, smooth(u) * smooth(u));
  }
  return lerp(33, 20, smooth((a - 95) / 85));
}

/* θでの壁の高さ */
const wallH = P.parkGeometry.wallH;

/* 土の広がり。θ（度・絶対値）→ 本塁からの半径。
 *
 * **内野の土は「本塁を中心にした円」ではない。**そこが決定的に違う。
 * 実際は**投手板を中心にした半径29mの円**をフェアゾーンで切った形で、
 * 中堅方向へは本塁から47m、塁線方向へは39mまでしか伸びない。
 * 本塁中心の円にすると、一・三塁側が張り出しすぎて、内野が扇に見える（撮って見つけた）。
 *
 * 本塁からの距離 r は次を解けば出る（M は投手板、R は 29m）。
 *   |P(θ,r) - M| = R  →  r = M cosθ + √(R² - M² sin²θ)
 */
const INF_R = 29;
function dirtR(a) {
  const home = 4.2;                                    // 本塁の周りの丸
  if (a <= 45) {
    const t = a * Math.PI / 180;
    const st = MOUND * Math.sin(t);
    return Math.max(home, MOUND * Math.cos(t) + Math.sqrt(INF_R * INF_R - st * st));
  }
  if (a <= 60) {
    const t = 45 * Math.PI / 180;
    const st = MOUND * Math.sin(t);
    const at45 = MOUND * Math.cos(t) + Math.sqrt(INF_R * INF_R - st * st);
    return lerp(at45, home, smooth((a - 45) / 15));     // 塁線の外は土ではない
  }
  if (a <= 100) return home;
  return lerp(home, 18, smooth((a - 100) / 40));        // バックネット裏
}

function pt(th, r, y) {
  const a = th * D2R;
  return [Math.sin(a) * r, y || 0, Math.cos(a) * r];
}

/* ===== 組み立て ===== */
/* 段の形。内側の縁から外へ・上へ。**奥行きを付けないと紙に見える。** */
function deckOf(sh, kind) {
  if (kind === 'lower') return { i: 3.0, o: 22, y0: 1.2, y1: 13, rows: 8 };
  return { i: 25, o: 41, y0: 17.5, y1: 31, rows: 7 };
}

/* 客の色。**服の色を3色に絞らない。**遠目には粒の色数がそのまま人数に見える。
   暗い粒（影・空席）を必ず混ぜる。全部明るいと発泡スチロールの粒になる。 */
const CROWD = ['#d8dde6', '#b9c2d0', '#8b93a3', '#6b7382', '#4a505c', '#333a45',
  '#c2a58c', '#9d7f6b', '#7a8fa8', '#a8798a', '#8a9a7e', '#2b3038'];

/* 看板の色。**彩度は落とす。**背景の絵なので、派手だと看板だけが目に飛び込む。 */
const ADS = ['#2c4a63', '#5a3f3a', '#3d5240', '#4a4358', '#5c5330', '#334a4a', '#523845'];

function build(sh, pal, o) {
  const opt = o || {};
  const faces = [];
  const STEP = 2.5;                                    // θの刻み（度）
  /* **一周ぶん作る。**カメラはバックネット側のスタンドの上に居るので、
     手前を作らずに済ませると、視界の左右の端でスタンドが鉤爪の形に途切れる
     （撮って見つけた）。後ろ側は近平面で切られるので、作っても描く手間は増えない。 */
  const TH0 = -180, TH1 = 180;
  const nSeg = Math.round((TH1 - TH0) / STEP);
  const dome = sh.roof === 'dome';
  const night = (pal.lampOn || 0) > 0.5;

  /* 遠くを空の色へ寄せる。**霧ではなく奥行きの手掛かり。**
     掛けすぎると、外野の芝と警告路が空の色に染まって、球場の外周に水色の輪ができる
     （昼で撮って見つけた）。 */
  const haze = dome ? 0.08 : 0.16;
  function far(col, r) { return S3.mix(col, pal.sky[1], Math.min(haze, r / 430)); }

  function quad(a, b, c, d, col, bias, flat) {
    faces.push({ p: [a, b, c, d], c: col, bias: bias || 0, flat: !!flat });
  }

  /* 質感の貼り方。**世界の座標をそのまま模様の座標にする。**
     画面の座標で貼ると、遠くの芝と手前の芝が同じ粗さになって「砂嵐」になる。
     世界で貼れば、遠いほど細かくなる（＝奥行きが出る）。 */
  const PPM = 5;                                        // 模様1mあたりの画素
  function uvFlat(ps) {
    return ps.map(function (q) { return [q[0] * PPM, q[2] * PPM]; });
  }
  /* 壁は「横に何m進んだか」と「高さ」で貼る */
  function uvWall(ps) {
    return ps.map(function (q) {
      return [Math.atan2(q[0], q[2]) * Math.hypot(q[0], q[2]) * PPM, -q[1] * PPM];
    });
  }
  /* 質感は**遠いほど薄くする。**世界の座標で貼っているので、遠い面ほど
     1画素に模様が何度も入る。そのまま出すと外野が砂嵐になる（撮って見つけた）。 */
  function texAlpha(base, r) { return base * clamp(1.15 - r / 150, 0.12, 1); }
  function gquad(a, b, c, d, col, kind, alpha, r) {
    const ps = [a, b, c, d];
    faces.push({ p: ps, c: col, flat: true,
      tex: { kind: kind, alpha: texAlpha(alpha, r || 0) }, uv: uvFlat(ps) });
  }

  /* 夜は照明で**グラウンドだけ**が明るい。スタンドは暗いまま。
     ここを分けないと、夜が「全部が暗い絵」になって時間帯の違いが消える。 */
  const lit = 1 + 0.24 * (pal.lampOn || 0);
  function ground(col, r) { return S3.shade(far(col, r), lit); }

  const lower = deckOf(sh, 'lower'), upper = deckOf(sh, 'upper');
  const hasUpper = sh.decks >= 2;
  const OUT = hasUpper ? upper.o : lower.o;      // 外壁までの、フェンスからの距離

  /* --- 1 グラウンド ---
     θの扇に切って塗る。**刈り跡（縞）が扇と一致するので、面の分割がそのまま模様になる。** */
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = boundary(sh, t0), b1 = boundary(sh, t1);
    const tc = t0 + STEP / 2;
    const foul = Math.abs(tc) > 45;
    /* 刈り跡。**本塁から放射状に割ってはいけない。**
       扇は本塁で収束するので、外野に「風車」が出る（撮って見つけた）。
       実際の球場に多いのは市松で、角度と距離の両方で色を変えると出る。 */
    const aBand = Math.floor((s * STEP + 360) / 12);

    /* 土。**本塁を中心に円で塗ってはいけない。**
       円にすると、ファウル地域まで一様に茶色くなって、上から見たとき
       「茶色い蝶」が真ん中に居座る（撮って見つけた）。
       **半径は扇の左右の縁でそれぞれ出す。**真ん中の値で1枚を塗ると境が階段になる。 */
    const d0 = Math.min(dirtR(Math.abs(t0)), b0 - 3.4);
    const d1 = Math.min(dirtR(Math.abs(t1)), b1 - 3.4);
    /* 土は**色を振らない。**扇は本塁で収束するので、区画ごとに色を変えると
       内野に放射状の縞が出て、土が扇風機になる（撮って見つけた）。
       芝は扇の外側なので同じことをしても縞にならない。 */
    gquad(pt(t0, 0.2), pt(t1, 0.2), pt(t1, d1), pt(t0, d0),
      ground(pal.dirt[0], (d0 + d1) * 0.25), 'dirt', 0.55, (d0 + d1) * 0.25);

    /* 芝。**1枚で塗らない。**一様な緑は絨毯に見える。
       半径で3つに割って、区画ごとに僅かに色を振ると、刈った芝の斑になる。 */
    const w0 = Math.max(d0, b0 - 3.2), w1 = Math.max(d1, b1 - 3.2);
    const NB = 4;
    for (let k = 0; k < NB; k++) {
      const u0 = k / NB, u1 = (k + 1) / NB;
      const light = (aBand + k) % 2 === 0;
      let gcol = light ? S3.mix(pal.grass[1], pal.grass[0], 0.34) : pal.grass[1];
      if (foul) gcol = S3.mix(gcol, pal.grass[2], 0.35);
      const j = (S3.hash2(s * 17 + k, sh.id) - 0.5) * 0.07;
      gquad(pt(t0, lerp(d0, w0, u0)), pt(t1, lerp(d1, w1, u0)),
        pt(t1, lerp(d1, w1, u1)), pt(t0, lerp(d0, w0, u1)),
        S3.shade(ground(gcol, lerp(d0, w0, u0)), 1 + j), 'grass', 0.55, lerp(d0, w0, u0));
    }
    /* 警告路 */
    gquad(pt(t0, w0), pt(t1, w1), pt(t1, b1), pt(t0, b0),
      ground(pal.dirt[1], b0), 'dirt', 0.5, b0);

    /* **壁際の影。**壁の根元が芝と同じ明るさだと、壁が地面に刺さって見えず、
       球場全体が切り絵になる。内側へ9mだけ薄く落とす。 */
    faces.push({ p: [pt(t0, b0 - 9, 0.02), pt(t1, b1 - 9, 0.02), pt(t1, b1, 0.02), pt(t0, b0, 0.02)],
      c: '#05070b', alpha: night ? 0.16 : 0.26, bias: 0.4, flat: true, noSeam: true });

    /* --- 球場の外の地面 ---
       **外壁と同じ半径から始める。**決め打ちにすると、一階建ての球場で外壁との間に
       隙間ができて、球場の周りに空色の輪が出る（上から撮って見つけた）。 */
    quad(pt(t0, b0 + OUT), pt(t1, b1 + OUT), pt(t1, 420), pt(t0, 420),
      S3.mix(pal.stand, '#05070b', 0.30), 0, true);
  }

  /* --- 2 内野の飾り（土の上に重ねる） --- */
  const b1B = pt(45, BASE), b2B = pt(0, BASE * Math.SQRT2), b3B = pt(-45, BASE);
  const inset = 4.2;
  const ig = [
    pt(0, inset), [b1B[0] - inset * 0.7, 0, b1B[2] - inset * 0.7],
    [b2B[0], 0, b2B[2] - inset], [b3B[0] + inset * 0.7, 0, b3B[2] - inset * 0.7],
  ];
  faces.push({ p: ig, c: ground(S3.mix(pal.grass[1], pal.grass[0], 0.30), 26), bias: 1.2, flat: true,
    tex: { kind: 'grass', alpha: 0.5 }, uv: uvFlat(ig) });
  /* 投手板の丘。**縁を1段暗くする。**平らな円は地面の模様にしか見えない */
  const mound = [], moundIn = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    mound.push([Math.sin(a) * 2.8, 0.22, MOUND + Math.cos(a) * 2.8]);
    moundIn.push([Math.sin(a) * 2.1, 0.26, MOUND + Math.cos(a) * 2.1]);
  }
  faces.push({ p: mound, c: S3.shade(ground(pal.dirt[1], MOUND), 0.9), bias: 2.0, flat: true });
  faces.push({ p: moundIn, c: ground(pal.dirt[0], MOUND), bias: 2.2, flat: true });

  /* 白線と塁 */
  const LW = 0.5;
  function line(from, to, col, bias) {
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * LW / 2, nz = dx / l * LW / 2;
    faces.push({ p: [
      [from[0] + nx, 0, from[2] + nz], [to[0] + nx, 0, to[2] + nz],
      [to[0] - nx, 0, to[2] - nz], [from[0] - nx, 0, from[2] - nz],
    ], c: col, bias: bias === undefined ? 1.6 : bias, flat: true });
  }
  const lineCol = S3.mix('#e9eff7', pal.sky[1], 0.25);
  line([0, 0, 0], pt(-45, boundary(sh, -45)), lineCol, 1.6);
  line([0, 0, 0], pt(45, boundary(sh, 45)), lineCol, 1.6);
  line([0, 0, 0], b1B, lineCol, 2.2); line(b1B, b2B, lineCol, 2.2);
  line(b2B, b3B, lineCol, 2.2); line(b3B, [0, 0, 0], lineCol, 2.2);
  [b1B, b2B, b3B].forEach(function (b) {
    faces.push({ p: [
      [b[0] - 0.8, 0, b[2]], [b[0], 0, b[2] - 0.8], [b[0] + 0.8, 0, b[2]], [b[0], 0, b[2] + 0.8],
    ], c: '#f2f6fb', bias: 2.6, flat: true });
  });
  /* 打席。本塁の周りだけ、土の中に白い枠がある */
  [-1, 1].forEach(function (sg) {
    faces.push({ p: [
      [sg * 0.9, 0, -0.6], [sg * 2.7, 0, -0.6], [sg * 2.7, 0, 1.2], [sg * 0.9, 0, 1.2],
    ], c: S3.mix(lineCol, pal.dirt[0], 0.45), bias: 2.4, flat: true });
  });

  /* --- 3 ベンチ ---
     **屋根の下が黒く抜けている物が2つあるだけで、球場の縮尺が伝わる。** */
  [-62, 62].forEach(function (th) {
    const r = boundary(sh, th) + 0.6;
    const wid = 7.5 / r * 57.3;
    faces.push({ p: [pt(th - wid, r, 0), pt(th + wid, r, 0), pt(th + wid, r, 2.6), pt(th - wid, r, 2.6)],
      c: '#0a0d12', bias: 1.0, flat: true });
    faces.push({ p: [pt(th - wid, r, 2.6), pt(th + wid, r, 2.6),
      pt(th + wid, r - 2.6, 3.2), pt(th - wid, r - 2.6, 3.2)],
      c: S3.shade(pal.stand, 0.75), bias: 1.2 });
  });

  /* --- 4 フェンス・看板・ファウルポール --- */
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = boundary(sh, t0), b1 = boundary(sh, t1);
    const h0 = wallH(sh, t0), h1 = wallH(sh, t1);
    const outfield = Math.abs(t0 + STEP / 2) <= 45;

    /* 壁。**上から下へ暗くする。**均一な色の帯は板にしか見えない */
    const fw = [pt(t0, b0, 0), pt(t1, b1, 0), pt(t1, b1, h1), pt(t0, b0, h0)];
    faces.push({ p: fw, c: far(pal.fence, b0), uv: uvWall(fw),
      tex: { kind: 'wall', alpha: 0.34 },
      grad: [far(pal.fence, b0), S3.shade(far(pal.fence, b0), 0.55)] });

    /* 看板。外野の壁の上半分だけ。**読めない文字は描かない。**
       遠くから見て「何か貼ってある」と分かる色の帯で足りる */
    if (outfield && h0 > 2.2) {
      const ad = far(ADS[(S3.hash2(s, sh.id * 3 + 1) * ADS.length) | 0], b0);
      const y0 = h0 * 0.42, y1 = h0 * 0.92;
      faces.push({ p: [pt(t0, b0 - 0.06, y0), pt(t1, b1 - 0.06, y0),
        pt(t1, b1 - 0.06, y1), pt(t0, b0 - 0.06, y1)],
        c: S3.mix(ad, pal.fence, night ? 0.55 : 0.38), bias: 0.3,
        grad: [S3.mix(ad, pal.fence, night ? 0.42 : 0.24), S3.mix(ad, pal.fence, 0.72)] });
    }
    /* 壁の天端。ここだけ明るいと壁の厚みが出る */
    faces.push({ p: [pt(t0, b0, h0), pt(t1, b1, h1), pt(t1, b1 + 0.5, h1), pt(t0, b0 + 0.5, h0)],
      c: far(S3.mix(pal.fence, '#dfe7f2', 0.4), b0), bias: 0.2 });
  }
  /* ファウルポール。**黄色い縦棒が2本あるだけで、そこが境界だと分かる。** */
  [-45, 45].forEach(function (th) {
    const r = boundary(sh, th);
    const hh = wallH(sh, th);
    const wid = 0.55 / r * 57.3;
    faces.push({ p: [pt(th - wid, r, hh), pt(th + wid, r, hh),
      pt(th + wid, r, hh + 17), pt(th - wid, r, hh + 17)],
      c: night ? '#c9a63c' : '#e8c04a', bias: 1.5, flat: true });
  });

  /* --- 5 スタンド --- */
  const seatBase = pal.seat;
  /* 客。夜は暗いぶん沈める（明るい粒のままだと夜だけ客が光る） */
  /* **粒を明るくしすぎない。**色紙を撒いたようになって、客席が紙吹雪に見える
     （撮って見つけた）。席の色へ寄せると、席に人が座っている面になる。 */
  const crowdCols = CROWD.map(function (c) {
    return S3.mix(S3.mix(c, pal.seat[0], 0.38), pal.sky[0], night ? 0.30 : 0.10);
  });
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = boundary(sh, t0), b1 = boundary(sh, t1);
    const tc = t0 + STEP / 2;
    /* 席の埋まり方。**満員にしない。**バックネット裏が濃く、外野の隅ほど薄い */
    const fill = clamp(1.05 - Math.abs(tc) / 250 - (Math.abs(tc) > 120 ? 0.15 : 0), 0.35, 1);

    const decks = hasUpper ? [lower, upper] : [lower];
    for (let d = 0; d < decks.length; d++) {
      const dk = decks[d];
      for (let r = 0; r < dk.rows; r++) {
        const u0 = r / dk.rows, u1 = (r + 1) / dk.rows;
        const r00 = b0 + lerp(dk.i, dk.o, u0), r01 = b0 + lerp(dk.i, dk.o, u1);
        const r10 = b1 + lerp(dk.i, dk.o, u0), r11 = b1 + lerp(dk.i, dk.o, u1);
        const y0 = lerp(dk.y0, dk.y1, u0), y1 = lerp(dk.y0, dk.y1, u1);
        let col = seatBase[(r + d + (sh.id & 3)) % seatBase.length];
        col = S3.shade(col, 0.80 + 0.24 * u0 + d * 0.06);
        /* **二階の庇の下は暗い。**一階の後ろ半分を落とすと、段が重なって見える */
        if (hasUpper && d === 0 && u0 > 0.45) col = S3.shade(col, 1 - (u0 - 0.45) * 0.85);
        const n = Math.round(22 * fill * (0.55 + 0.45 * S3.hash2(s * 7 + r, d + sh.id)));
        faces.push({
          p: [pt(t0, r00, y0), pt(t1, r10, y0), pt(t1, r11, y1), pt(t0, r01, y1)],
          c: far(col, r00), key: s * 131 + r * 7 + d * 3 + sh.id,
          dots: n > 0 ? { cols: crowdCols, per: 30, size: 0.46, max: n } : null,
        });
      }
      /* 通路。**15度ごとに1本、席を縦に割る。**
         客席が一枚の斜面のままだと、大きさの手掛かりが何も無い */
      if (s % 6 === 0) {
        faces.push({ p: [pt(t0, b0 + dk.i, dk.y0), pt(t0 + 0.55, b0 + dk.i, dk.y0),
          pt(t0 + 0.55, b0 + dk.o, dk.y1), pt(t0, b0 + dk.o, dk.y1)],
          c: '#0a0e14', alpha: 0.5, bias: 0.5, flat: true, noSeam: true });
      }
      /* 手すり。段の前の細い明るい線 */
      faces.push({ p: [pt(t0, b0 + dk.i - 0.2, dk.y0 + 0.5), pt(t1, b1 + dk.i - 0.2, dk.y0 + 0.5),
        pt(t1, b1 + dk.i - 0.2, dk.y0 + 1.05), pt(t0, b0 + dk.i - 0.2, dk.y0 + 1.05)],
        c: S3.mix(pal.stand, '#c9d6e6', 0.55), bias: 0.8, flat: true, noSeam: true });
      /* 段の前面（見えている段差の壁）。上から下へ暗く */
      const df = [pt(t0, b0 + dk.i, 0), pt(t1, b1 + dk.i, 0),
        pt(t1, b1 + dk.i, dk.y0), pt(t0, b0 + dk.i, dk.y0)];
      faces.push({ p: df, c: far(S3.shade(pal.stand, 0.8), b0), uv: uvWall(df),
        tex: { kind: 'wall', alpha: 0.30 },
        grad: [far(S3.shade(pal.stand, 0.95), b0), far(S3.shade(pal.stand, 0.45), b0)] });
    }
    /* 外壁 */
    const oy = hasUpper ? upper.y1 : lower.y1;
    const ow = [pt(t0, b0 + OUT, 0), pt(t1, b1 + OUT, 0),
      pt(t1, b1 + OUT, oy), pt(t0, b0 + OUT, oy)];
    faces.push({ p: ow, c: far(pal.stand, b0 + OUT), uv: uvWall(ow),
      tex: { kind: 'wall', alpha: 0.30 },
      grad: [far(pal.stand, b0 + OUT), far(S3.shade(pal.stand, 0.5), b0 + OUT)] });

    /* 屋根 */
    if (dome) {
      /* ドームは天井で閉じる。**空が消える。**それがドームの見え方 */
      const rings = [[b0 + OUT, oy + 3], [b0 * 0.62, 40], [b0 * 0.28, 48], [0.001, 51]];
      const rings1 = [[b1 + OUT, oy + 3], [b1 * 0.62, 40], [b1 * 0.28, 48], [0.001, 51]];
      for (let i = 0; i < rings.length - 1; i++) {
        quad(pt(t0, rings[i][0], rings[i][1]), pt(t1, rings1[i][0], rings1[i][1]),
          pt(t1, rings1[i + 1][0], rings1[i + 1][1]), pt(t0, rings[i + 1][0], rings[i + 1][1]),
          S3.mix(pal.stand, '#0a0e14', 0.35 - i * 0.06));
      }
    } else if (hasUpper) {
      /* 屋根なしの球場でも、二階席の上には庇を掛ける */
      quad(pt(t0, b0 + upper.i + 2, upper.y1 + 9), pt(t1, b1 + upper.i + 2, upper.y1 + 9),
        pt(t1, b1 + OUT + 3, upper.y1 + 7), pt(t0, b0 + OUT + 3, upper.y1 + 7),
        far(S3.shade(pal.stand, 0.72), b0 + OUT));
    }
  }

  /* --- 6 スコアボード（中堅の奥） ---
     **升目をまばらに光らせない。**黒い板に緑の点が散っているだけの物は、
     遠くから見ると表示ではなく「壊れた電光掲示板」に見える（撮って見つけた）。
     左に映像面、右に回の点数、という置き方そのものが「スコアボード」の形。 */
  const bc = boundary(sh, 0);
  const sbR = bc + lower.i + 6, sbW = 9;
  /* **台を作る。**板だけを空中に置くと、スコアボードが空に浮く（撮って見つけた） */
  faces.push({ p: [pt(-sbW - 1, sbR + 0.6, 0), pt(sbW + 1, sbR + 0.6, 0),
    pt(sbW + 1, sbR + 0.6, 15), pt(-sbW - 1, sbR + 0.6, 15)],
    c: S3.shade(pal.stand, 0.6), bias: 0.9,
    grad: [S3.shade(pal.stand, 0.7), S3.shade(pal.stand, 0.35)] });
  faces.push({ p: [pt(-sbW - 1, sbR, 14), pt(sbW + 1, sbR, 14), pt(sbW + 1, sbR, 33), pt(-sbW - 1, sbR, 33)],
    c: '#0d151d', bias: 1.0, grad: ['#1b2635', '#080c11'] });
  /* 映像面（左の大きな面）。中身は描かない。**面が均一に明るいだけで映像に見える。** */
  faces.push({ p: [pt(-sbW + 0.6, sbR - 0.4, 20.5), pt(-0.5, sbR - 0.4, 20.5),
    pt(-0.5, sbR - 0.4, 31.5), pt(-sbW + 0.6, sbR - 0.4, 31.5)],
    c: S3.mix(pal.board, '#0d151d', 0.34), bias: 1.4, flat: true, noSeam: true,
    grad: [S3.mix(pal.board, '#0d151d', 0.18), S3.mix(pal.board, '#0d151d', 0.52)] });
  /* 回ごとの点数。**等間隔に並んだ小さい枠が横一列**というのが、この板の顔 */
  for (let c = 0; c < 12; c++) {
    const x0 = 0.6 + c * (sbW - 1.2) / 12, x1 = x0 + (sbW - 1.2) / 12 - 0.22;
    faces.push({ p: [pt(x0, sbR - 0.4, 24.5), pt(x1, sbR - 0.4, 24.5),
      pt(x1, sbR - 0.4, 27.2), pt(x0, sbR - 0.4, 27.2)],
      c: S3.mix(pal.board, '#0d151d', c < 6 ? 0.28 : 0.70), bias: 1.4, flat: true, noSeam: true });
    faces.push({ p: [pt(x0, sbR - 0.4, 28.0), pt(x1, sbR - 0.4, 28.0),
      pt(x1, sbR - 0.4, 30.7), pt(x0, sbR - 0.4, 30.7)],
      c: S3.mix(pal.board, '#0d151d', c < 6 ? 0.34 : 0.70), bias: 1.4, flat: true, noSeam: true });
  }
  /* 下の帯（打者の名前や球速が出る所） */
  faces.push({ p: [pt(0.6, sbR - 0.4, 15.5), pt(sbW - 0.6, sbR - 0.4, 15.5),
    pt(sbW - 0.6, sbR - 0.4, 22.5), pt(0.6, sbR - 0.4, 22.5)],
    c: '#121b25', bias: 1.4, flat: true, noSeam: true });
  for (let r = 0; r < 3; r++) {
    faces.push({ p: [pt(1.4, sbR - 0.5, 16.4 + r * 2.0), pt(sbW - 1.4 - r * 2.4, sbR - 0.5, 16.4 + r * 2.0),
      pt(sbW - 1.4 - r * 2.4, sbR - 0.5, 17.5 + r * 2.0), pt(1.4, sbR - 0.5, 17.5 + r * 2.0)],
      c: S3.mix(pal.board, '#121b25', 0.62), bias: 1.5, flat: true, noSeam: true });
  }

  /* --- 7 照明 --- */
  const lamps = [];
  if (!dome) {
    [-74, -36, 36, 74].forEach(function (th) {
      const r = boundary(sh, th) + OUT + 4;
      const top = 38, headW = 7.5;
      /* **柱は細く、空より少し明るく。**太い黒棒にすると空を横切る線になる（撮って見つけた） */
      const pw = 0.30 / r * 57.3;
      faces.push({ p: [pt(th - pw, r, 0), pt(th + pw, r, 0), pt(th + pw, r, top), pt(th - pw, r, top)],
        c: S3.mix(pal.stand, pal.sky[1], 0.35),
        grad: [S3.mix(pal.stand, pal.sky[1], 0.45), S3.shade(pal.stand, 0.6)] });
      /* 灯体は1枚の板でなく、玉が並んでいる */
      const hw = headW / r * 57.3;
      for (let row = 0; row < 3; row++) {
        for (let c = 0; c < 6; c++) {
          const a0 = th - hw + (2 * hw) * (c / 6) + 0.1;
          const a1 = th - hw + (2 * hw) * ((c + 1) / 6) - 0.1;
          const y0 = top + 0.6 + row * 2.7, y1 = y0 + 2.1;
          faces.push({ p: [pt(a0, r, y0), pt(a1, r, y0), pt(a1, r, y1), pt(a0, r, y1)],
            c: pal.lampOn > 0 ? '#e6f0ff' : '#57687e', flat: true, noSeam: true });
        }
      }
      lamps.push(pt(th, r - 1, top + 4.5));
    });
  }

  /* ===== 画面の座標で描く物 ===== */
  /* 空。**一様なグラデーションは書き割りに見える。**
     地平近くの白ずみと雲を足すだけで、球場の外に距離が生まれる。 */
  function before(g, proj, w, h) {
    if (dome) return;
    const horizon = h * 0.44;
    const hz = g.createLinearGradient(0, horizon - h * 0.34, 0, horizon);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(1, night ? 'rgba(120,150,190,.18)' : 'rgba(255,255,255,.34)');
    g.fillStyle = hz;
    g.fillRect(0, 0, w, horizon);
    if (night) return;
    for (let i = 0; i < 7; i++) {
      const x = (S3.hash2(i, sh.id) * 1.3 - 0.15) * w;
      const y = h * (0.04 + S3.hash2(i, sh.id + 91) * 0.24);
      const rw = w * (0.10 + S3.hash2(i, sh.id + 7) * 0.16);
      const gr = g.createRadialGradient(x, y, 0, x, y, rw);
      gr.addColorStop(0, 'rgba(255,255,255,' + (0.26 + S3.hash2(i, 5) * 0.20).toFixed(2) + ')');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.save();
      g.translate(x, y); g.scale(1, 0.26); g.translate(-x, -y);
      g.beginPath(); g.arc(x, y, rw, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  /* 人。**選手が一人も居ない球場は模型に見える。**
     面では作らない（どの向きから見ても正面を向いていてほしい）。
     足元を投影し、そこから身長ぶんの高さを画素で測って描く。 */
  /* **真っ白にしない。**芝の上で最大の明暗差になり、選手だけが切り抜きに見える。 */
  const HOME = [S3.mix('#cfd7e2', pal.grass[1], night ? 0.46 : 0.30),
                S3.mix('#232c3a', pal.grass[1], night ? 0.30 : 0.15)];
  const AWAY = [S3.mix('#aab3c0', pal.grass[1], night ? 0.46 : 0.30),
                S3.mix('#2b3444', pal.grass[1], night ? 0.30 : 0.15)];
  const FIELD = [
    [0, MOUND], [0, -1.4], [38, 33], [17, 43], [-38, 33], [-17, 43],
    [-30, 82], [0, 92], [30, 82],
  ];
  function drawPerson(g, proj, p, kit) {
    const s = proj(p);
    if (!s) return;
    const top = proj([p[0], p[1] + 1.82, p[2]]);
    if (!top) return;
    const ph = s[1] - top[1];
    if (ph < 3) return;
    /* **幅を取りすぎない。**身長の3割も横幅があると、人ではなく白い駒になる（撮って見つけた） */
    const pw = Math.max(1, ph * 0.21);
    const x = s[0], y = s[1];
    /* 足元の影。**これが無いと、地面に立たずに浮いて見える。** */
    g.fillStyle = 'rgba(6,10,14,' + (night ? 0.30 : 0.40) + ')';
    g.beginPath();
    g.ellipse(x, y, pw * 1.15, Math.max(0.7, ph * 0.055), 0, 0, Math.PI * 2);
    g.fill();
    /* 脚は2本。**1本の帯にすると、遠目に人でなく杭に見える。** */
    const lw = Math.max(0.8, pw * 0.38);
    g.fillStyle = kit[1];
    g.fillRect(x - pw / 2, y - ph * 0.45, lw, ph * 0.45);
    g.fillRect(x + pw / 2 - lw, y - ph * 0.45, lw, ph * 0.45);
    /* 胴。上を細く（肩から腰へ）。ここは1枚でいい */
    g.fillStyle = kit[0];
    g.fillRect(x - pw / 2, y - ph * 0.86, pw, ph * 0.43);
    /* 頭と帽子 */
    g.fillStyle = '#a8866c';
    g.fillRect(x - pw * 0.30, y - ph * 1.0, pw * 0.60, ph * 0.15);
    g.fillStyle = kit[1];
    g.fillRect(x - pw * 0.34, y - ph * 1.0, pw * 0.68, ph * 0.06);
  }

  function after(g, proj, w, h) {
    /* **照明が地面に落とす光の溜まり。**
       これが無いと、夜のグラウンドが「一様に緑の面」のままで、
       光源がどこにあるのか画から分からない。四方から重なって当たっている、
       という当たり方そのものがナイターの見え方。 */
    if (pal.lampOn > 0.2) {
      g.globalCompositeOperation = 'lighter';
      [-74, -36, 36, 74].forEach(function (th) {
        const s = proj(pt(th, 46));
        if (!s) return;
        const rad = w * 0.34;
        const gr = g.createRadialGradient(s[0], s[1], 0, s[0], s[1], rad);
        gr.addColorStop(0, 'rgba(150,175,205,' + (0.10 * pal.lampOn).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(150,175,205,0)');
        g.fillStyle = gr;
        g.fillRect(s[0] - rad, s[1] - rad, rad * 2, rad * 2);
      });
      g.globalCompositeOperation = 'source-over';
    }

    /* 照明の光。面では描けない */
    if (pal.lampOn > 0) {
      for (let i = 0; i < lamps.length; i++) {
        const s = proj(lamps[i]);
        if (!s) continue;
        const rad = h * 0.26;
        const gr = g.createRadialGradient(s[0], s[1], 0, s[0], s[1], rad);
        gr.addColorStop(0, 'rgba(232,242,255,' + (0.26 * pal.lampOn).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(232,242,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(s[0], s[1], rad, 0, Math.PI * 2); g.fill();
      }
    }
    if (opt.people !== false) {
      FIELD.forEach(function (q) { drawPerson(g, proj, pt(q[0], q[1]), HOME); });
      drawPerson(g, proj, pt(5, 1.7), AWAY);                      // 打者
      drawPerson(g, proj, pt(0, -3.4), ['#2a3340', '#141a24']);   // 球審
      drawPerson(g, proj, pt(-58, 32), AWAY);
      drawPerson(g, proj, pt(58, 32), AWAY);
    }
    /* 四隅を落とす。**均一な明るさの矩形は、写真より画面写しに見える。**
       SVG側の幕とは別に、ここで薄く掛けておくと立体の芯が締まる。 */
    const vg = g.createRadialGradient(w / 2, h * 0.48, h * 0.24, w / 2, h * 0.48, w * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(3,6,10,.34)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);

    if (opt.after) opt.after(g, proj, w, h);
  }

  return { faces: faces, before: before, after: after, sky: pal.sky };
}

/* ===== カメラ =====
   置き場所は1か所で決める。**塗る絵とWebGLで別々に持つと、必ず片方だけ直る。** */
function camParams(kind, sh) {
  const d = sh ? sh.cf : 122;
  if (kind === 'centerfield') return { eye: [0, 18, d * 0.9], target: [0, 1.2, 8], fov: 37 };
  if (kind === 'infield') return { eye: [-52, 42, -35], target: [0, 0, 30], fov: 48 };
  if (kind === 'wide') {
    return { eye: [0, 175, -1.15 * d - 30], target: [0, 0, d * 0.34], fov: 42 };
  }
  /* 守備配置用。**球場をまるごと入れて、内野を大きく見せる。**
     真上から見ると内野と外野の区別が付かず、低いと外野の札が重なる。
     斜め上から見下ろすと、9人の間隔が画面の上でいちばん均等になる。 */
  if (kind === 'lineup') {
    /* **本塁を切らない。**捕手と打者と走者が入らないと、守備の絵にならない。
       見る先を手前へ寄せ、そのぶん引く（外野の端はスタンドなので切れてよい）。 */
    return { eye: [0, 0.72 * d, -0.60 * d], target: [0, 0, d * 0.33], fov: 33 };
  }
  /* **目線を下げて、画角を少し広げる。**高い所から狭い画角で覗くと、
     遠近の差が縮んで「上から見た模型」に寄る。
     目線を下げると、手前の芝と奥のスタンドの大きさの差が開いて奥行きが出る。 */
  const back = boundary(sh, 180) + 30;
  return { eye: [0, 24, -back], target: [0, 4, d * 0.40], fov: 36 };
}

function camera(kind, sh) {
  const d = sh ? sh.cf : 122;
  if (kind === 'wide') {
    return S3.camera(camParams('wide', sh));
  }
  /* 既定はバックネット裏のスタンドの上。**必ずスタンドの内側に置く。**
     外へ出すと画面の下半分が場外の地面になり、手前のスタンドを省くと視界の端が破綻する。
     **画角を広く取らない。**広角にすると足元のファウル地域が画面の下半分を占め、
     外野が奥へ逃げて「魚眼で見た擂鉢」になる（撮って見つけた）。 */
  return S3.camera(camParams('title', sh));
}

/* 守備の定位置。[θ（度・左翼がマイナス）, 本塁からの距離(m)]
   位置の番号は sim/model.js と同じ（0=捕 1=一 2=二 3=三 4=遊 5=左 6=中 7=右、-2=投）。
   **札を置くのも印を置くのも、必ずここを見る。**2か所に持つと必ずずれる。 */
const POS_AT = {
  '0': [0, -1.6], '1': [38, 33], '2': [17, 43], '3': [-38, 33], '4': [-17, 43],
  '5': [-30, 82], '6': [0, 92], '7': [30, 82], '-2': [0, MOUND],
};
function posAt(pos) {
  const q = POS_AT[String(pos)];
  return q ? pt(q[0], q[1]) : null;
}
/* 塁の位置。走者を置くのに使う（0=本 1=一 2=二 3=三） */
function baseAt(n) {
  if (n === 1) return pt(45, BASE);
  if (n === 2) return pt(0, BASE * Math.SQRT2);
  if (n === 3) return pt(-45, BASE);
  return [0, 0, 0];
}

P.parkBuild = {
  shapeOf: shapeOf, build: build, camera: camera, camParams: camParams,
  posAt: posAt, baseAt: baseAt, POS_AT: POS_AT,
  boundary: boundary, fenceDist: fenceDist, wallH: wallH, dirtR: dirtR, pt: pt,
  BASE: BASE, MOUND: MOUND,
};
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
