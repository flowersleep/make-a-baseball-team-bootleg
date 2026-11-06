/* 球場の形と方向別の柵。描画と試合処理から共有する純粋な計算。
 * 座標は本塁原点、中堅0度、左翼が負。距離/高さはm。
 * 自動生成の形・明示shapeの優先順位は既存の描画と同じ。 */
(function (P) {
'use strict';
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function hash2(a, b) {
  let h = 2166136261 ^ ((a | 0) * 374761393) ^ ((b | 0) * 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(u) { return (1 - Math.cos(clamp(u, 0, 1) * Math.PI)) / 2; }

function lerp(a, b, u) { return a + (b - a) * u; }

function shapeOf(park, parkId) {
  const pk = park || {};
  if (pk.shape) return pk.shape;                       // 定義側にあればそれが正
  const hr = pk.hr === undefined ? 1 : +pk.hr;
  const cap = pk.capacity === undefined ? 30000 : +pk.capacity;
  const id = parkId | 0;

  /* 本塁打の出やすさ → 距離と壁の高さ。**距離だけで説明しない。**
     近いのに出ないのは壁が高いから、という球場が実際にある。 */
  const k = 1 - (hr - 1) * 0.34;                       // hr 1.18 → 0.939 / hr 0.85 → 1.051
  /* 左右のずれ。**左右対称の球場は現実にはほとんど無い。**ここが12球場の見分けになる */
  const sk = (hash2(id, 7) - 0.5) * 9;

  const lf = clamp(100 * k + sk, 88, 112);
  const rf = clamp(100 * k - sk, 88, 112);
  const cf = clamp(122 * k, 108, 132);
  const lc = clamp(116 * k + sk * 0.6, 104, 124);
  const rc = clamp(116 * k - sk * 0.6, 104, 124);

  const fhC = clamp(3.2 * (1 + (1 - hr) * 2.6), 1.8, 6.4);
  const fhL = clamp(fhC * (1 + (hash2(id, 11) - 0.5) * 0.5), 1.6, 7.6);
  const fhR = clamp(fhC * (1 + (hash2(id, 13) - 0.5) * 0.5), 1.6, 7.6);

  return {
    lf: lf, lc: lc, cf: cf, rc: rc, rf: rf,
    fh: [fhL, fhC, fhR],
    decks: cap >= 34000 ? 2 : 1,
    /* 屋根は park.roof が既に持っている。**新しい項目を足す前に、あるものを読む。** */
    roof: pk.roof ? 'dome' : 'open',
    cap: cap,
    id: id,
  };
}

function fenceDist(sh, th) {
  if (sh.sourceLayout) return sourceFence(sh.sourceLayout.dist, th);
  const t = clamp(th / 45, -1, 1);
  const pts = [sh.lf, sh.lc, sh.cf, sh.rc, sh.rf];     // t = -1, -.5, 0, .5, 1
  const f = (t + 1) * 2;                                // 0..4
  const i = clamp(Math.floor(f), 0, 3);
  const u = f - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i];
  const p2 = pts[i + 1], p3 = pts[Math.min(4, i + 2)];
  const v = 0.5 * ((2 * p1) + (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
  return clamp(v, Math.min(p1, p2), Math.max(p1, p2));
}

function wallH(sh, th) {
  if (sh.sourceLayout && Math.abs(th) <= 45) return sourceFence(sh.sourceLayout.wall, th);
  const a = Math.abs(th);
  if (a <= 45) {
    const t = clamp(th / 45, -1, 1);
    return t < 0 ? lerp(sh.fh[0], sh.fh[1], smooth(t + 1))
                 : lerp(sh.fh[1], sh.fh[2], smooth(t));
  }
  const h45 = th < 0 ? sh.fh[0] : sh.fh[2];
  if (a <= 62) return lerp(h45, 2.2, smooth((a - 45) / 17));
  return 2.2;
}
// Preserve the source game's 5/19-point linear fence geometry exactly.
function sourceFence(values, angle) {
  const x = ((clamp(angle, -45, 45) + 45) / 90) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(x));
  return values[i] + (values[i + 1] - values[i]) * (x - i);
}
P.parkGeometry = { shapeOf, fenceDist, wallH };
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
