/* 球場を三角形にする。**形の出どころは ui/park_build.js のまま。**
 *
 * ■何が変わったか
 *   面を並べて塗る（ui/stage3d.js）のをやめ、頂点をまとめて WebGL に渡す。
 *   奥行きの判定・画素ごとの光・落ちる影・模様の縮小処理が、全部そちらで効く。
 *
 * ■色は「昼の色」だけを持つ
 *   時間帯ごとに色を用意しない。**物の色は昼も夜も変わらない。**変わるのは光のほう。
 *   芝は昼も夜も同じ緑で、夜が暗いのは照明が弱いから。そう作ると、
 *   夕方の斜めの光も、ナイターの4基の照明も、同じ材質のまま出る。
 *
 * ■材質は5つだけ
 *   芝・土・コンクリート・客席・無地。材質ごとに1回ずつ描くので、
 *   面がいくら増えても描画の呼び出しは5回で終わる。
 */
(function (P) {
'use strict';

const B = P.parkBuild;
const G = P.gl3d;
const D2R = Math.PI / 180;

function rgb(hex) {
  const s = String(hex).replace('#', '');
  const v = parseInt(s, 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function scale(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
function hash2(a, b) { return P.gl3d ? gl3dHash(a, b) : 0; }
function gl3dHash(a, b) {
  let h = 2166136261 ^ ((a | 0) * 374761393) ^ ((b | 0) * 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ===== 物の色（昼の色。時間帯では変えない） ===== */
const C = {
  grassA: rgb('#4a7c48'),      // 刈り跡の明るいほう
  grassB: rgb('#417243'),
  grassFoul: rgb('#37653a'),
  dirt: rgb('#9c6b43'),
  track: rgb('#8a5c39'),
  mound: rgb('#a2704a'),
  line: rgb('#eef2f6'),
  wall: rgb('#2c4038'),        // 外野の壁（濃い緑）
  wallTop: rgb('#c9d2d8'),
  concrete: rgb('#6b7079'),
  concreteDark: rgb('#4e545c'),
  seatFront: rgb('#3a4658'),
  roof: rgb('#5d646c'),
  board: rgb('#14181e'),
  boardLit: rgb('#7fbf93'),
  pole: rgb('#e8c33a'),
  steel: rgb('#8d949c'),
  lampOff: rgb('#c9d2dc'),
  homeShirt: rgb('#eff2f6'), homePants: rgb('#28313f'),
  awayShirt: rgb('#b7bec9'), awayPants: rgb('#2e3644'),
  skin: rgb('#b98d6d'),
  ads: ['#2f5a7a', '#7a3f3a', '#3f6a44', '#54486e', '#6e6132', '#2f5c5c', '#6a3f52'].map(rgb),
  /* 席の色は区画で変える。**一色の客席は現実に無い。** */
  sect: ['#39445a', '#3d4a52', '#454355', '#36414e'].map(rgb),
  hrLine: rgb('#e8c33a'),
  screen: rgb('#1c2a24'),      // バックスクリーン（打者が球を見る背景）
  screenTop: rgb('#39443c'),
  seam: rgb('#1b2620'),
  marker: rgb('#e6ecf2'),
  net: rgb('#aab4bd'),
};

/* ===== 光（時間帯で変えるのはここだけ） ===== */
const LIGHT = {
  day: {
    sun: { dir: [-0.42, 0.80, -0.28], col: [1.25, 1.20, 1.10] },
    amb: { sky: [0.34, 0.40, 0.50], gnd: [0.16, 0.16, 0.13] },
    sky: { top: rgb('#2f6ba6'), bot: rgb('#a8cbe2'), cloud: 0.55 },
    fog: { col: rgb('#a8cbe2'), den: 0.00034 },
    lampPow: 0, shadowSoft: 1.1,
  },
  dusk: {
    sun: { dir: [-0.86, 0.24, -0.20], col: [1.45, 0.78, 0.44] },
    amb: { sky: [0.20, 0.21, 0.30], gnd: [0.09, 0.08, 0.09] },
    sky: { top: rgb('#1b2444'), bot: rgb('#a5613f'), cloud: 0.45 },
    fog: { col: rgb('#6d4a44'), den: 0.00050 },
    lampPow: 0.35, shadowSoft: 2.0,
  },
  night: {
    /* 夜も弱い上からの光を残す。**影が一つも無い夜は、物が地面から浮く。** */
    /* **ナイターは「暗い絵」ではない。**グラウンドは昼より明るいくらいに照らされていて、
       スタンドと空だけが暗い。その差がナイターの見え方そのもの。 */
    sun: { dir: [-0.20, 0.94, -0.16], col: [0.30, 0.33, 0.40] },
    amb: { sky: [0.13, 0.15, 0.20], gnd: [0.05, 0.05, 0.06] },
    sky: { top: rgb('#05080f'), bot: rgb('#101d2e'), cloud: 0 },
    fog: { col: rgb('#0e1826'), den: 0.00060 },
    lampPow: 1.7, shadowSoft: 2.6,
  },
};

function build(sh, timeKey, o) {
  const opt = o || {};
  const L = LIGHT[timeKey] || LIGHT.night;
  const groups = {
    grass: new G.Mesh(), dirt: new G.Mesh(), concrete: new G.Mesh(),
    crowd: new G.Mesh(), plain: new G.Mesh(),
  };
  const gr = groups.grass, dt = groups.dirt, cc = groups.concrete,
    cr = groups.crowd, pl = groups.plain;

  const STEP = 2.5;
  const TH0 = -180;
  const nSeg = Math.round(360 / STEP);
  /* **見下ろす画では屋根を外す。**
     守備配置図のカメラは球場の上（地上90m前後）に立つので、ドーム球場だと
     屋根の上から見下ろすことになり、グラウンドが1画素も見えない
     （実画面で撮って見つけた。灰色の板しか写っていなかった）。
     図面で天井を切り落とすのと同じ扱いにする。 */
  const dome = sh.roof === 'dome' && !opt.noRoof;
  const hasUpper = sh.decks >= 2;
  const lower = { i: 3.0, o: 22, y0: 1.2, y1: 13, rows: 22 };
  const SCREEN_DEG = 12;        // バックスクリーンの広がり（中堅から左右へ）
  const SCREEN_H = 14.5;        // 高さ。**投手の後ろを覆いきる高さが要る**
  const upper = { i: 25, o: 41, y0: 17.5, y1: 31, rows: 18 };
  const OUT = hasUpper ? upper.o : lower.o;
  const pt = B.pt;

  /* 地面は世界の座標で模様を貼る（遠いほど細かくなる＝奥行きの手掛かり） */
  function uvw(p) { return [p[0], p[2]]; }
  function flat(mesh, a, b, c, d, col) {
    mesh.quad(a, b, c, d, [uvw(a), uvw(b), uvw(c), uvw(d)], col, [0, 1, 0]);
  }

  /* --- 1 グラウンド --- */
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = B.boundary(sh, t0), b1 = B.boundary(sh, t1);
    const tc = t0 + STEP / 2;
    const foul = Math.abs(tc) > 45;

    const d0 = Math.min(B.dirtR(Math.abs(t0)), b0 - 3.4);
    const d1 = Math.min(B.dirtR(Math.abs(t1)), b1 - 3.4);
    flat(dt, pt(t0, 0.2), pt(t1, 0.2), pt(t1, d1), pt(t0, d0), C.dirt);

    const w0 = Math.max(d0, b0 - 3.2), w1 = Math.max(d1, b1 - 3.2);
    /* **芝は1色で置く。**刈り跡は描画側が世界の座標から正方形に切る。
       ここで扇ごとに色を変えると、升目が扇なりに曲がる。 */
    const NB = 5;
    for (let k = 0; k < NB; k++) {
      const u0 = k / NB, u1 = (k + 1) / NB;
      const col = foul ? mix(C.grassA, C.grassFoul, 0.6) : C.grassA;
      flat(gr, pt(t0, d0 + (w0 - d0) * u0), pt(t1, d1 + (w1 - d1) * u0),
        pt(t1, d1 + (w1 - d1) * u1), pt(t0, d0 + (w0 - d0) * u1), col);
    }
    flat(dt, pt(t0, w0), pt(t1, w1), pt(t1, b1), pt(t0, b0), C.track);

    /* 球場の外の地面 */
    flat(cc, pt(t0, b0 + OUT), pt(t1, b1 + OUT), pt(t1, 420), pt(t0, 420),
      scale(C.concreteDark, 0.5));
  }

  /* --- 2 内野の飾り --- */
  const BASE = B.BASE, MOUND = B.MOUND;
  const b1B = pt(45, BASE), b2B = pt(0, BASE * Math.SQRT2), b3B = pt(-45, BASE);
  /* 内野の芝。**塁線から内側へ3.5m。**塁線は土の上を通る（走路が土だから） */
  const inset = 3.5;
  const ig = [pt(0, inset * 1.9, 0.01),
    [b1B[0] - inset * 0.72, 0.01, b1B[2] - inset * 0.72],
    [b2B[0], 0.01, b2B[2] - inset * 1.35],
    [b3B[0] + inset * 0.72, 0.01, b3B[2] - inset * 0.72]];
  flat(gr, ig[0], ig[1], ig[2], ig[3], C.grassB);

  /* 投手の丘。**盛り上がっている。**影が落ちて丸みが出る */
  const MR = 2.8;
  for (let i = 0; i < 20; i++) {
    const a0 = i / 20 * Math.PI * 2, a1 = (i + 1) / 20 * Math.PI * 2;
    const p0 = [Math.sin(a0) * MR, 0, MOUND + Math.cos(a0) * MR];
    const p1 = [Math.sin(a1) * MR, 0, MOUND + Math.cos(a1) * MR];
    const c = [0, 0.26, MOUND];
    dt.tri(p0, p1, c, uvw(p0), uvw(p1), uvw(c), C.mound);
  }

  function line(from, to, wdt, col, y) {
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * wdt / 2, nz = dx / l * wdt / 2;
    const yy = y === undefined ? 0.03 : y;
    pl.quad([from[0] + nx, yy, from[2] + nz], [to[0] + nx, yy, to[2] + nz],
      [to[0] - nx, yy, to[2] - nz], [from[0] - nx, yy, from[2] - nz],
      null, col, [0, 1, 0]);
  }
  line([0, 0, 0], pt(-45, B.boundary(sh, -45)), 0.20, C.line);
  line([0, 0, 0], pt(45, B.boundary(sh, 45)), 0.20, C.line);
  line([0, 0, 0], b1B, 0.18, C.line); line(b1B, b2B, 0.18, C.line);
  line(b2B, b3B, 0.18, C.line); line(b3B, [0, 0, 0], 0.18, C.line);
  [b1B, b2B, b3B].forEach(function (b) {
    pl.box(b[0], 0.02, b[2], 0.42, 0.06, 0.42, C.line);
  });
  pl.box(0, 0.02, 0.2, 0.44, 0.05, 0.44, C.line);          // 本塁
  [-1, 1].forEach(function (sg) {
    line([sg * 1.0, 0, -0.6], [sg * 1.0, 0, 1.2], 0.12, C.line, 0.03);
    line([sg * 2.8, 0, -0.6], [sg * 2.8, 0, 1.2], 0.12, C.line, 0.03);
    line([sg * 1.0, 0, -0.6], [sg * 2.8, 0, -0.6], 0.12, C.line, 0.03);
    line([sg * 1.0, 0, 1.2], [sg * 2.8, 0, 1.2], 0.12, C.line, 0.03);
  });

  /* 打者の待機場所。**土の丸が2つあるだけで、そこが本塁前だと分かる** */
  [[-9, 13], [9, 13]].forEach(function (q) {
    const c0 = [q[0], 0.012, q[1]];
    for (let i = 0; i < 16; i++) {
      const a0 = i / 16 * Math.PI * 2, a1 = (i + 1) / 16 * Math.PI * 2;
      const p0 = [c0[0] + Math.sin(a0) * 1.5, 0.012, c0[2] + Math.cos(a0) * 1.5];
      const p1 = [c0[0] + Math.sin(a1) * 1.5, 0.012, c0[2] + Math.cos(a1) * 1.5];
      dt.tri(p0, p1, c0, uvw(p0), uvw(p1), uvw(c0), C.mound);
    }
  });
  /* 走者コーチの枠 */
  [-1, 1].forEach(function (sg) {
    const bx = pt(sg * 45, 32), by = pt(sg * 45, 41);
    const off = [Math.cos(sg * 45 * D2R) * sg * 3.5, 0, -Math.sin(sg * 45 * D2R) * sg * 3.5];
    const a = [bx[0] + off[0], 0, bx[2] + off[2]], b = [by[0] + off[0], 0, by[2] + off[2]];
    line(a, b, 0.16, C.line, 0.02);
    line(bx, a, 0.16, C.line, 0.02);
    line(by, b, 0.16, C.line, 0.02);
  });
  /* ブルペン。**ファウル地域の外れに、土の帯と小さな丘が2つ。** */
  [-1, 1].forEach(function (sg) {
    const th0 = sg * 58, th1 = sg * 72;
    const r0 = B.boundary(sh, th0) - 11, r1 = B.boundary(sh, th1) - 11;
    flat(dt, pt(th0, r0), pt(th1, r1), pt(th1, r1 + 8), pt(th0, r0 + 8), mix(C.track, C.grassFoul, 0.30));
    [0.3, 0.7].forEach(function (u) {
      const th = th0 + (th1 - th0) * u;
      const c0 = pt(th, r0 + 4.5, 0.18);
      for (let i = 0; i < 12; i++) {
        const a0 = i / 12 * Math.PI * 2, a1 = (i + 1) / 12 * Math.PI * 2;
        const p0 = [c0[0] + Math.sin(a0) * 1.6, 0, c0[2] + Math.cos(a0) * 1.6];
        const p1 = [c0[0] + Math.sin(a1) * 1.6, 0, c0[2] + Math.cos(a1) * 1.6];
        dt.tri(p0, p1, c0, uvw(p0), uvw(p1), uvw(c0), C.mound);
      }
    });
  });

  /* --- 3 外野の壁・看板・ファウルポール --- */
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = B.boundary(sh, t0), b1 = B.boundary(sh, t1);
    const h0 = B.wallH(sh, t0), h1 = B.wallH(sh, t1);
    const outfield = Math.abs(t0 + STEP / 2) <= 45;
    const arc0 = t0 * D2R * b0, arc1 = t1 * D2R * b1;

    /* 壁の下半分。パッドの色 */
    const mid0 = outfield ? h0 * 0.42 : h0, mid1 = outfield ? h1 * 0.42 : h1;
    cc.quad(pt(t0, b0, 0), pt(t1, b1, 0), pt(t1, b1, mid1), pt(t0, b0, mid0),
      [[arc0, 0], [arc1, 0], [arc1, mid1], [arc0, mid0]], C.wall);
    if (outfield) {
      /* 看板 */
      const ad = C.ads[(gl3dHash(s, sh.id * 3 + 1) * C.ads.length) | 0];
      cc.quad(pt(t0, b0 - 0.04, mid0), pt(t1, b1 - 0.04, mid1),
        pt(t1, b1 - 0.04, h1 * 0.94), pt(t0, b0 - 0.04, h0 * 0.94),
        [[arc0, 0], [arc1, 0], [arc1, 1], [arc0, 1]], mix(ad, C.wall, 0.52));
      /* パッドの継ぎ目。**壁は1枚板ではなく、2.5mごとに割れている。**
         縦線が並ぶだけで、壁の高さと球場の大きさが目で測れるようになる */
      pl.quad(pt(t0, b0 - 0.07, 0.05), pt(t0 + 0.12, b0 - 0.07, 0.05),
        pt(t0 + 0.12, b0 - 0.07, mid0), pt(t0, b0 - 0.07, mid0), null, C.seam);
      /* 天端の黄色い線（越えたかどうかの境目） */
      pl.quad(pt(t0, b0 - 0.06, h0 * 0.95), pt(t1, b1 - 0.06, h1 * 0.95),
        pt(t1, b1 - 0.06, h1), pt(t0, b0 - 0.06, h0), null, C.hrLine);
    }
    /* 壁の天端 */
    cc.quad(pt(t0, b0, h0), pt(t1, b1, h1), pt(t1, b1 + 0.4, h1), pt(t0, b0 + 0.4, h0),
      [[arc0, 0], [arc1, 0], [arc1, 0.4], [arc0, 0.4]], C.wallTop, [0, 1, 0]);
  }
  [-45, 45].forEach(function (th) {
    const r = B.boundary(sh, th), hh = B.wallH(sh, th);
    const p = pt(th, r);
    /* ファウルポール。**支柱だけでなく網も付いている。** */
    pl.box(p[0], hh, p[2], 0.34, 17, 0.34, C.pole);
    const dirv = [Math.cos(th * D2R), 0, -Math.sin(th * D2R)];
    pl.box(p[0] + dirv[0] * 0.9, hh, p[2] + dirv[2] * 0.9, 1.8, 15, 0.12, C.net);
  });
  /* 距離表示。**数字は描かない。**白い札が壁に並ぶだけで「そこに数字がある」に見える */
  [-45, -22, 0, 22, 45].forEach(function (th) {
    const r = B.boundary(sh, th), hh = B.wallH(sh, th);
    const wid = 1.6 / r * 57.3;
    pl.quad(pt(th - wid, r - 0.08, hh * 0.34), pt(th + wid, r - 0.08, hh * 0.34),
      pt(th + wid, r - 0.08, hh * 0.34 + 1.1), pt(th - wid, r - 0.08, hh * 0.34 + 1.1),
      null, C.marker);
  });

  /* --- 4 スタンド ---
     **段を1枚の斜面にしない。**踏み面と蹴上げを実際に作ると、
     光が段ごとに変わり、上の段が下の段へ影を落とす。 */
  for (let s = 0; s < nSeg; s++) {
    const t0 = TH0 + s * STEP, t1 = t0 + STEP;
    const b0 = B.boundary(sh, t0), b1 = B.boundary(sh, t1);
    const tc = t0 + STEP / 2;
    const aisle = s % 6 === 0;
    const fill = Math.max(0.3, Math.min(1, 1.05 - Math.abs(tc) / 250));
    const decks = hasUpper ? [lower, upper] : [lower];

    /* --- バックスクリーン ---
       **中堅の真ん中に客席は無い。**
       打者は投手の後ろの背景で球を見るので、そこには無地の暗い面を立てる決まりになっている。
       客が座っていると白い服が球に重なって見えない。
       ここを客席のまま描いていたので、中堅がただの「客の壁」になっていた。 */
    if (Math.abs(tc) <= SCREEN_DEG) {
      const rr = b0 + lower.i;
      const rr1 = b1 + lower.i;
      const arcS0 = t0 * D2R * rr, arcS1 = t1 * D2R * rr1;
      /* 面。**継ぎ目だけ入れて、あとは無地。**模様を入れると背景の役に立たない */
      cc.quad(pt(t0, rr, 0), pt(t1, rr1, 0), pt(t1, rr1, SCREEN_H), pt(t0, rr, SCREEN_H),
        [[arcS0, 0], [arcS1, 0], [arcS1, SCREEN_H], [arcS0, SCREEN_H]], C.screen);
      /* 天端の通路（人が歩ける幅）。ここが明るいと、面の高さが分かる */
      cc.quad(pt(t0, rr, SCREEN_H), pt(t1, rr1, SCREEN_H),
        pt(t1, rr1 + 3.5, SCREEN_H), pt(t0, rr + 3.5, SCREEN_H),
        [[arcS0, 0], [arcS1, 0], [arcS1, 3.5], [arcS0, 3.5]], C.screenTop, [0, 1, 0]);
      /* 手すり */
      pl.box(pt(tc, rr + 0.2)[0], SCREEN_H, pt(tc, rr + 0.2)[2], 0.9, 1.1, 0.12, C.steel);
      continue;
    }

    for (let d = 0; d < decks.length; d++) {
      const dk = decks[d];
      const run = (dk.o - dk.i) / dk.rows;
      const rise = (dk.y1 - dk.y0) / dk.rows;
      for (let r = 0; r < dk.rows; r++) {
        const ri0 = dk.i + run * r, ri1 = ri0 + run;
        const y0 = dk.y0 + rise * r, y1 = y0 + rise;
        const arc0 = t0 * D2R * (b0 + ri0), arc1 = t1 * D2R * (b1 + ri0);
        /* 蹴上げ（客が見える面）。ここに人を貼る */
        const v0 = 0, v1 = 1;
        const useCrowd = !aisle && gl3dHash(s * 7 + r, d + sh.id) < fill * (opt.crowd == null ? 1 : opt.crowd / 4);
        /* 区画で席の色を変える。**一色の客席は現実に無い。**
           人の色は模様が持っているので、ここは下地の色として効く */
        const sect = C.sect[(Math.floor(s / 9) + d) % C.sect.length];
        const mesh = useCrowd ? cr : cc;
        /* **人は段の高さより上に出る。**蹴上げ（0.5m）にだけ人を貼ると、
           上から見たとき踏み面のコンクリートばかりが見えて、客席が空になる
           （高い位置から撮って見つけた）。座った人の背丈ぶん上へ伸ばすと、
           後ろの列の人が前の列の踏み面を隠して、客席が埋まる。 */
        const yTop = useCrowd ? y0 + 1.15 : y1;
        mesh.quad(pt(t0, b0 + ri0, y0), pt(t1, b1 + ri0, y0),
          pt(t1, b1 + ri0, yTop), pt(t0, b0 + ri0, yTop),
          useCrowd ? [[arc0 / 8, v1], [arc1 / 8, v1], [arc1 / 8, v0], [arc0 / 8, v0]]
                   : [[arc0, y0], [arc1, y0], [arc1, y1], [arc0, y1]],
          useCrowd ? mix([1, 1, 1], sect, 0.12) : (aisle ? C.concrete : sect));
        /* 踏み面 */
        cc.quad(pt(t0, b0 + ri0, y1), pt(t1, b1 + ri0, y1),
          pt(t1, b1 + ri1, y1), pt(t0, b0 + ri1, y1),
          [[arc0, ri0], [arc1, ri0], [arc1, ri1], [arc0, ri1]],
          aisle ? C.concrete : C.concreteDark, [0, 1, 0]);
      }
      /* 通路の入口。**客席の壁に黒い穴が開いている。**
         人が出入りする所が見えると、客席が「面」から「建物」になる */
      /* **黒い穴は開けない。**客席の斜面に暗い四角を置くと、
         遠目には入口ではなく「抜けた穴」に見える（撮って見つけた）。
         通路は明るい階段として見せるほうが、球場らしくなる。 */
      /* 通路の手すり。段の上まで通っている */
      if (aisle) {
        for (let r2 = 0; r2 < dk.rows; r2 += 3) {
          const rr = dk.i + run * r2, yy = dk.y0 + rise * r2;
          const q = pt(t0, b0 + rr);
          pl.box(q[0], yy, q[2], 0.09, 1.0, 0.09, C.steel);
        }
      }
      /* 段の前の壁と手すり */
      const arcA = t0 * D2R * (b0 + dk.i), arcB = t1 * D2R * (b1 + dk.i);
      cc.quad(pt(t0, b0 + dk.i, 0), pt(t1, b1 + dk.i, 0),
        pt(t1, b1 + dk.i, dk.y0), pt(t0, b0 + dk.i, dk.y0),
        [[arcA, 0], [arcB, 0], [arcB, dk.y0], [arcA, dk.y0]], C.concrete);
      pl.quad(pt(t0, b0 + dk.i - 0.15, dk.y0 + 0.02), pt(t1, b1 + dk.i - 0.15, dk.y0 + 0.02),
        pt(t1, b1 + dk.i - 0.15, dk.y0 + 0.12), pt(t0, b0 + dk.i - 0.15, dk.y0 + 0.12),
        null, C.steel);
    }

    /* 外壁。**全高1枚の板にしない。**
       街の画（`ui/town_build.js`）で球場を見下ろすようにしたら、
       この面が画のいちばん大きい平面になり、のっぺりした灰色の帯に見えた。
       水平に3段（腰・中間・軒）へ割って明度を変え、数区画おきに柱を立てる。
       **形は変えていない。**割り方と明度だけなので、球場の寸法はそのまま。 */
    const oy = hasUpper ? upper.y1 : lower.y1;
    const arcO0 = t0 * D2R * (b0 + OUT), arcO1 = t1 * D2R * (b1 + OUT);
    const BANDS = [[0, 0.30, 0.82], [0.30, 0.74, 1.00], [0.74, 0.96, 0.90], [0.96, 1, 1.14]];
    for (const bd of BANDS) {
      const ya = oy * bd[0], yb = oy * bd[1];
      cc.quad(pt(t0, b0 + OUT, ya), pt(t1, b1 + OUT, ya),
        pt(t1, b1 + OUT, yb), pt(t0, b0 + OUT, yb),
        [[arcO0, ya], [arcO1, ya], [arcO1, yb], [arcO0, yb]], scale(C.concrete, bd[2]));
    }
    /* 柱。**10区画（25度）ごと。**毎区画に立てると縞になって、かえって平らに見える */
    if (s % 10 === 0) {
      const t2 = t0 + STEP * 0.5;
      const bm = (b0 + b1) / 2;
      cc.quad(pt(t0, b0 + OUT + 0.7, 0), pt(t2, bm + OUT + 0.7, 0),
        pt(t2, bm + OUT + 0.7, oy * 0.96), pt(t0, b0 + OUT + 0.7, oy * 0.96),
        null, scale(C.concrete, 1.10));
    }

    /* 屋根 */
    if (dome) {
      const rings = [[b0 + OUT, oy + 3], [b0 * 0.62, 40], [b0 * 0.28, 48], [0.001, 51]];
      const rings1 = [[b1 + OUT, oy + 3], [b1 * 0.62, 40], [b1 * 0.28, 48], [0.001, 51]];
      for (let i = 0; i < rings.length - 1; i++) {
        cc.quad(pt(t0, rings[i][0], rings[i][1]), pt(t1, rings1[i][0], rings1[i][1]),
          pt(t1, rings1[i + 1][0], rings1[i + 1][1]), pt(t0, rings[i + 1][0], rings[i + 1][1]),
          [[arcO0, rings[i][0]], [arcO1, rings1[i][0]],
            [arcO1, rings1[i + 1][0]], [arcO0, rings[i + 1][0]]],
          scale(C.roof, 0.5 + i * 0.08));
      }
    } else if (hasUpper && !opt.noRoof) {
      cc.quad(pt(t0, b0 + upper.i + 2, upper.y1 + 9), pt(t1, b1 + upper.i + 2, upper.y1 + 9),
        pt(t1, b1 + OUT + 3, upper.y1 + 7), pt(t0, b0 + OUT + 3, upper.y1 + 7),
        [[arcO0, 0], [arcO1, 0], [arcO1, 20], [arcO0, 20]], C.roof);
    }
  }

  /* --- 5 ベンチ --- */
  [-62, 62].forEach(function (th) {
    const r = B.boundary(sh, th) + 0.6;
    const wid = 7.5 / r * 57.3;
    cc.quad(pt(th - wid, r, 0), pt(th + wid, r, 0), pt(th + wid, r, 2.5), pt(th - wid, r, 2.5),
      null, scale(C.concreteDark, 0.35));
    cc.quad(pt(th - wid, r, 2.5), pt(th + wid, r, 2.5),
      pt(th + wid, r - 2.8, 3.1), pt(th - wid, r - 2.8, 3.1), null, C.concrete);
  });

  /* --- 6 スコアボード ---
     **バックスクリーンの上に載っている。**空中に浮いた板ではない。
     下が無地の面、上が表示、という積み方がNPBの中堅の顔になる。

     ■置き方は割合で決める
       ここは角度（度）と長さ（m）が混ざりやすい。実際、板の幅をmで持ったまま
       中身を度で並べて、升目が縦棒に潰れた（拡大して見つけた）。
       **板の左下を(0,0)、右上を(1,1)とする割合で置いて、最後に一度だけ角度と高さへ直す。** */
  const bc = B.boundary(sh, 0);
  const sbR = bc + lower.i;
  const sbHalf = 16;                                   // 板の半幅（m）
  const sbA = sbHalf / sbR * 57.2958;                  // 角度に直す
  const sbY0 = SCREEN_H + 0.5, sbY1 = sbY0 + 14;
  function panel(u0, v0, u1, v1, col, depth) {
    const a0 = -sbA + (sbA * 2) * u0, a1 = -sbA + (sbA * 2) * u1;
    const y0 = sbY0 + (sbY1 - sbY0) * v0, y1 = sbY0 + (sbY1 - sbY0) * v1;
    const r = sbR - (depth || 0);
    pl.quad(pt(a0, r, y0), pt(a1, r, y0), pt(a1, r, y1), pt(a0, r, y1), null, col);
  }

  panel(0, 0, 1, 1, C.board);                          // 枠
  panel(0.025, 0.06, 0.54, 0.94, C.boardLit, 0.35);    // 映像面
  /* 回ごとの点数。**横に長い枠が2段**。数字は描かない */
  panel(0.57, 0.52, 0.985, 0.94, scale(C.board, 1.5), 0.35);
  for (let c = 0; c < 12; c++) {
    const w = (0.985 - 0.60) / 12;
    const u0 = 0.60 + c * w;
    panel(u0 + w * 0.10, 0.74, u0 + w * 0.90, 0.90,
      c < 6 ? scale(C.boardLit, 0.95) : scale(C.boardLit, 0.30), 0.45);
    panel(u0 + w * 0.10, 0.55, u0 + w * 0.90, 0.71,
      c < 6 ? scale(C.boardLit, 0.85) : scale(C.boardLit, 0.30), 0.45);
  }
  /* 下の帯（打者の名前・球速）。行が3本あるだけで「文字が出ている」に見える */
  panel(0.57, 0.06, 0.985, 0.48, scale(C.board, 1.5), 0.35);
  for (let r = 0; r < 3; r++) {
    panel(0.60, 0.12 + r * 0.11, 0.95 - r * 0.10, 0.19 + r * 0.11,
      scale(C.boardLit, 0.5), 0.45);
  }
  /* 庇。上に何か乗っていると板が建物になる */
  cc.quad(pt(-sbA - 0.5, sbR - 1.4, sbY1 + 0.3), pt(sbA + 0.5, sbR - 1.4, sbY1 + 0.3),
    pt(sbA + 0.5, sbR + 1.4, sbY1 + 0.9), pt(-sbA - 0.5, sbR + 1.4, sbY1 + 0.9),
    null, C.concreteDark, [0, 1, 0]);
  /* 板の裏の柱（バックスクリーンから立ち上がる） */
  [-0.8, 0, 0.8].forEach(function (u) {
    const q = pt(sbA * u, sbR + 1.0);
    cc.box(q[0], SCREEN_H - 1, q[2], 1.1, sbY1 - SCREEN_H + 1, 1.1, C.steel);
  });

  /* --- 7 照明塔 --- */
  const lamps = [];
  if (!dome) {
    [-74, -36, 36, 74].forEach(function (th) {
      const r = B.boundary(sh, th) + OUT + 4;
      const p = pt(th, r);
      const top = 40;
      /* **1本の柱でなく骨組み。**遠くの空に立つ物は、輪郭より隙間で分かる */
      const dirv = [Math.cos(th * D2R), 0, -Math.sin(th * D2R)];
      const stl = scale(C.steel, 0.62);
      [-1, 1].forEach(function (sg2) {
        cc.box(p[0] + dirv[0] * sg2 * 1.5, 0, p[2] + dirv[2] * sg2 * 1.5, 0.55, top, 0.55, stl);
      });
      for (let yy = 7; yy < top; yy += 9) {
        cc.box(p[0], yy, p[2], 3.2, 0.22, 0.32, stl);
      }
      /* 灯体は箱を並べる。**光っている面そのものが見えないと、光源に見えない。** */
      for (let row = 0; row < 3; row++) {
        for (let c = 0; c < 6; c++) {
          const off = (c - 2.5) * 1.5;
          const dirv = [Math.cos(th * D2R), 0, -Math.sin(th * D2R)];
          pl.box(p[0] + dirv[0] * off, top + 1 + row * 2.4, p[2] + dirv[2] * off,
            1.3, 1.8, 0.5, L.lampPow > 0 ? [1.6, 1.65, 1.75] : C.lampOff);
        }
      }
      lamps.push([p[0] * 0.72, top + 4, p[2] * 0.72]);
    });
  }

  /* --- 8 人は置かない ---
     **箱で作った人はどうしても浮く。**足元の接地が甘く、影も体の形になっていないので、
     遠目には「地面に刺さった白い棒」に見える。ちゃんと見せるには骨の入ったモデルが要る
     （そこはコードでは埋まらない）。無人の球場のほうが嘘が無い。 */

  const cp = B.camParams('title', sh);
  return {
    groups: groups,
    cam: cp,
    sun: L.sun, amb: L.amb, fog: L.fog,
    sky: { top: L.sky.top, bot: L.sky.bot, cloud: L.sky.cloud, seed: (sh.id | 0) * 7.3 },
    lamps: lamps, lampPow: L.lampPow, shadowSoft: L.shadowSoft,
    radius: sh.cf + 70,
  };
}

P.parkMesh = { build: build, LIGHT: LIGHT, C: C };
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
