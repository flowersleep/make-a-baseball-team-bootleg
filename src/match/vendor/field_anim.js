/* 打席1つぶんの動き。**位置の計算だけをここに置く。**
 *
 * ■なぜ分けるか
 *   絵を動かす部分と、位置を決める部分を混ぜると、**目で見る以外に確かめようが無くなる。**
 *   ここは「時刻 u（0〜1）での、球と9人と走者の座標」を返すだけの純粋な計算にしてある。
 *   だから `test/field_anim.html` が、1枚も絵を描かずに数値で検定できる。
 *
 * ■無い物は動かさない
 *   記録にあるのは、投球（球種と到達点）・打球（方向・距離・種類）・
 *   打球を処理した野手（凡退のときだけ）・打席の前後の走者。
 *   **送球の経路と中継は記録が無い**ので描かない。安打のときに誰が追ったかも無いので、
 *   落下点にいちばん近い人が寄る（これは事実ではなく見た目の都合。捕った人ではない）。
 *
 * ■走者は「前後の並び」から逆算する
 *   記録は打席の前の塁（m）と後の塁（m2）しか持っていない。誰がどこへ行ったかは無い。
 *   野球の決まりどおりに進めた形が m2 と一致するかを試して、合った形を使う。
 *   合わなければ**動かさない**（嘘の走路を描くより、その打席だけ静かなほうがいい）。
 */
(function (P) {
'use strict';

const BASE = 27.43;                       // 塁間（m）。park_build と同じ値
const HOME = [0, 0, 0];

/* 段取り。**合計が1になるように持つ。**
 * 速さの設定（ゆっくり/標準/速い）で全体の秒数だけが変わり、割り振りは変えない。
 *   投球 … マウンドから本塁まで
 *   打球 … 本塁から落下点まで（この間だけ名前を消す）
 *   走塁 … 打った瞬間から走り出して、打球より少し遅れて終わる
 */
const T = {
  pitch0: 0.00, pitch1: 0.26,
  fly0: 0.26, fly1: 0.68,
  run0: 0.28, run1: 0.94,
};

/* 打球の高さ（m）。**投影に本当の高さを渡す。**
   平面で動かすと、フライもゴロも同じ「点が滑る」絵になる。 */
const ARC = { 0: 0.4, 1: 3.0, 2: 22.0, 3: 12.0 };
function arcOf(type, dist) {
  const h = ARC[type] === undefined ? (dist > 60 ? 18 : 2.5) : ARC[type];
  /* 短い当たりで高さだけ残ると、目の前でふわっと浮いて見える */
  return Math.min(h, Math.max(0.4, dist * 0.45));
}

/* 打者が取る塁。**結果から決まる。**（4=生還） */
const ADV = { H1: 1, BB: 1, IBB: 1, HBP: 1, ERR: 1, H2: 2, H3: 3, HR: 4 };
function advOf(res) { return ADV[res] === undefined ? 0 : ADV[res]; }

function bit(b) { return b === 1 ? 1 : b === 2 ? 2 : b === 3 ? 4 : 0; }
function maskOf(list) {
  let m = 0;
  for (let i = 0; i < list.length; i++) if (list[i].to >= 1 && list[i].to <= 3) m |= bit(list[i].to);
  return m;
}

/* 走者の進み方を、前後の塁から逆算する。
 * **試すのは3通りだけ。**それ以上の場合分けを足すと、当たっているのか
 * たまたま形が合っただけなのかが分からなくなる。合わなければ動かさない。
 *   1 打者と同じ数だけ全員が進む（安打の大半）
 *   2 走者だけ1つ多く進む（二塁打で一塁走者が生還、など）
 *   3 塁上の走者は動かず、打者だけ動く（凡退・三振・四球の押し出し無し）
 * 返すのは [{ from, to }]。from=0 は打者、to=4 は生還。
 */
function advancePlan(m, m2, res) {
  const adv = advOf(res);
  const on = [3, 2, 1].filter(function (b) { return m & bit(b); });
  const tries = [];
  if (adv > 0) {
    tries.push(on.map(function (b) { return { from: b, to: Math.min(4, b + adv) }; })
      .concat([{ from: 0, to: adv }]));
    tries.push(on.map(function (b) { return { from: b, to: Math.min(4, b + adv + 1) }; })
      .concat([{ from: 0, to: adv }]));
    /* 塁上は止まって、打者だけ出る。**四球で二塁走者が動かない形がこれ。**
       単打でも、前の走者が詰まっていれば止まる。 */
    tries.push(on.map(function (b) { return { from: b, to: b }; })
      .concat([{ from: 0, to: adv }]));
  }
  /* 打者が塁に出ない結果（凡退・三振・犠打）。**塁上は動かない形を先に試す。** */
  tries.push(on.map(function (b) { return { from: b, to: b }; }));
  /* 進塁打。**外野フライや内野ゴロで1つずつ進む。** */
  tries.push(on.map(function (b) { return { from: b, to: Math.min(4, b + 1) }; }));
  for (let i = 0; i < tries.length; i++) {
    /* **止まっている走者も返す。**動く人だけ返すと、
       動かす側が「その塁に誰も居ない」と勘違いして、走者が1人消える。 */
    if (maskOf(tries[i]) === (m2 & 7)) return tries[i];
  }
  return null;                               // 合う形が無い＝動かさない
}

/* 塁の座標（0=本 1=一 2=二 3=三 4=本＝生還） */
function baseXZ(n) {
  const b = (n | 0) % 4;
  if (b === 1) return [BASE * Math.SQRT1_2, 0, BASE * Math.SQRT1_2];
  if (b === 2) return [0, 0, BASE * Math.SQRT2];
  if (b === 3) return [-BASE * Math.SQRT1_2, 0, BASE * Math.SQRT1_2];
  return HOME.slice();
}
/* 塁上の立ち位置。**塁の少し手前**（走者はリードを取る）。
   盤の走者もここに置いてあるので、**同じ値を使わないと止まった瞬間に飛ぶ。**
   動く印を消して盤の印に戻る瞬間だから、ずれていると「かくっ」と見える。 */
const LEAD = 0.90;
function standAt(b) {
  const p = baseXZ(b);
  return (b >= 1 && b <= 3) ? [p[0] * LEAD, 0, p[2] * LEAD] : p;
}
/* 塁から塁へは**直線をつないだ道**を通る。塁を無視して斜めに横切らせると、
   二塁打の走者がマウンドを踏んでいく絵になる。
   **通り道の塁は踏む。**端（出発と到着）だけリードの位置に寄せる。 */
function runPath(from, to) {
  const pts = [];
  for (let b = from; b <= to; b++) pts.push(baseXZ(b));
  if (pts.length) {
    pts[0] = standAt(from);
    pts[pts.length - 1] = standAt(to);
  }
  return pts;
}
function along(pts, t) {
  if (pts.length === 1) return pts[0].slice();
  const n = pts.length - 1;
  const u = Math.max(0, Math.min(1, t)) * n;
  const i = Math.min(n - 1, Math.floor(u));
  const f = u - i;
  const a = pts[i], b = pts[i + 1];
  return [a[0] + (b[0] - a[0]) * f, 0, a[2] + (b[2] - a[2]) * f];
}

/* 打球の落下点。方向（度・左翼がマイナス）と距離から出す。**simと同じ座標。** */
function landOf(spray, dist) {
  const a = (spray || 0) * Math.PI / 180;
  return [Math.sin(a) * dist, 0, Math.cos(a) * dist];
}

/* 打球にいちばん近い野手。**捕った人ではない。**記録が無いときの見た目の都合。 */
function nearestPos(land, posAt) {
  let best = null, bd = 1e9;
  ['0', '1', '2', '3', '4', '5', '6', '7', '-2'].forEach(function (k) {
    const w = posAt(k);
    if (!w) return;
    const d = (w[0] - land[0]) * (w[0] - land[0]) + (w[2] - land[2]) * (w[2] - land[2]);
    if (d < bd) { bd = d; best = k; }
  });
  return best;
}

/* 記録1件 → 動き。posAt は park_build のもの（試験では差し替えられる）。
   o.leftBat は打者の左右（打席の位置。**右打者は三塁側に立つ**）。 */
/* 再生用の軌道。bdは打球候補の予測値なので、記録と成績は変えず確定結果に合わせる。
   接触位置や跳ね返りは演出上の近似であり、実測の打球軌道ではない。 */
function flightOf(e, shape) {
  if (!(e.bd > 0) || e.bs === undefined) return null;
  let dist = e.bd, type = e.bt === undefined ? -1 : e.bt, wall = null;
  if (e.res === 'GDP') { type = 0; dist = Math.min(dist, 55); }
  if (e.res === 'SF') type = 2;
  let arc = arcOf(type, dist);
  if (shape && P.parkGeometry) {
    const fence = P.parkGeometry.fenceDist(shape, e.bs);
    const height = P.parkGeometry.wallH(shape, e.bs);
    if (e.res === 'HR') {
      dist = Math.max(dist, fence + 12);
      const q = fence / dist;
      arc = Math.max(arc, (height + 2) / (4 * q * (1 - q)));
    } else if (dist >= fence - .2) {
      if (['H1','H2','H3','ERR'].includes(e.res)) {
        wall = { dist: fence - .2, height: Math.min(height * .65, Math.max(.3, arc * .25)) };
        dist = Math.max(1, fence - 6);
      } else dist = Math.max(1, fence - 1.5);
    }
  }
  return { spray: e.bs, dist, type, arc, wall };
}

function plan(e, posAt, o) {
  if (!e || e.k !== 'pa') return null;
  const get = posAt || (P.parkBuild && P.parkBuild.posAt);
  if (!get) return null;
  const hit = flightOf(e, o && o.shape);
  const land = hit ? landOf(hit.spray, hit.dist) : null;
  /* 打球を処理した野手。**凡退のときだけ記録がある。**無ければ近い人。 */
  let fpos = null;
  if (land && e.res !== 'HR') {
    fpos = (e.bf !== undefined && e.bf >= 0) ? String(e.bf) : nearestPos(land, get);
  }
  /* 走者。**合う形が無ければ、打席の前の塁に立たせたまま動かさない。**
     嘘の走路を描くより、その打席だけ走者が静かなほうがいい。 */
  const all = advancePlan(e.m | 0, e.m2 | 0, e.res) ||
    [3, 2, 1].filter(function (b) { return (e.m | 0) & bit(b); })
      .map(function (b) { return { from: b, to: b }; });
  /* 打者。**塁に出ない結果でも一塁へは走る**（三振と四球は別）。 */
  let batTo = advOf(e.res);
  if (!batTo && hit) batTo = 1;                 // 凡退でも一塁までは走る
  if (e.res === 'K') batTo = 0;
  return {
    hit: hit, land: land, fpos: fpos,
    arc: hit ? hit.arc : 0,
    runs: all.filter(function (r) { return r.from > 0; }),
    batTo: batTo,
    batBox: [(o && o.leftBat) ? 2.0 : -2.0, 0, 1.4],
    fair: !!hit,
    pitches: (e.px && e.px.length) || 1,
  };
}

/* 時刻 u（0〜1）での位置。**ここが本体。** */
function stateAt(play, u, posAt) {
  const get = posAt || (P.parkBuild && P.parkBuild.posAt);
  const t = Math.max(0, Math.min(1, u));
  const out = { ball: null, ballY: 0, fielders: {}, runners: [], bat: null, fair: false };
  if (!play || !get) return out;

  /* 投球。マウンド → 本塁のすぐ手前 */
  if (t <= T.pitch1) {
    const f = (t - T.pitch0) / (T.pitch1 - T.pitch0);
    const m = get('-2') || [0, 0, 18.44];
    out.ball = [m[0] * (1 - f), 0, 1.2 + (m[2] - 1.2) * (1 - f)];
    out.ballY = 1.8 - 0.6 * f;
  } else if (play.land) {
    /* 打球。本塁 → 落下点。**高さは山なりに。** */
    const f = Math.max(0, Math.min(1, (t - T.fly0) / (T.fly1 - T.fly0)));
    out.ball = [play.land[0] * f, 0, play.land[2] * f];
    out.ballY = play.arc * 4 * f * (1 - f);
    if (play.hit && play.hit.wall) {
      const wall = play.hit.wall, contact = landOf(play.hit.spray, wall.dist);
      if (f <= .72) {
        const q = f / .72;
        out.ball = [contact[0] * q, 0, contact[2] * q];
        out.ballY = play.arc * 4 * q * (1 - q) + wall.height * q;
      } else {
        const q = (f - .72) / .28;
        out.ball = [contact[0] + (play.land[0] - contact[0]) * q, 0,
          contact[2] + (play.land[2] - contact[2]) * q];
        out.ballY = wall.height * (1 - q) + .5 * 4 * q * (1 - q);
      }
    }
    out.fair = t >= T.fly0;
  } else {
    out.ball = [0, 0, 1.2];                    // 捕手のところで止まる
    out.ballY = 1.0;
  }

  if (play.noBall) { out.ball = null; out.ballY = 0; out.fair = false; }

  /* 守備。**打球を追う1人だけが動く。**残りは立っている。 */
  if (play.fpos && play.land) {
    const w = get(play.fpos);
    if (w) {
      /* 球より少し遅れて着く（同時に着くと、待ち構えていたように見える） */
      const f = Math.max(0, Math.min(1, (t - T.fly0) / (T.fly1 + 0.06 - T.fly0)));
      const s = f * f * (3 - 2 * f);           // 出だしと止まりをなめらかに
      out.fielders[play.fpos] = [w[0] + (play.land[0] - w[0]) * s, 0,
        w[2] + (play.land[2] - w[2]) * s];
    }
  }

  /* 走者。**打った瞬間に走り出す。** */
  const rf = play.noBall ? t : Math.max(0, Math.min(1, (t - T.run0) / (T.run1 - T.run0)));
  const rs = rf * rf * (3 - 2 * rf);
  play.runs.forEach(function (r) {
    out.runners.push({ id: r.id, from: r.from, to: r.to, at: along(runPath(r.from, r.to), rs), opacity: r.out && t > .8 ? Math.max(0, 1 - (t - .8) * 5) : 1 });
  });
  /* 打者。**走らない結果（三振・見逃し）でも打席には立たせておく。**
     消すと、動いている間だけ打者が居ない球場になる。
     走るときも、打席から走り出すまでの一歩ぶんは打席の位置から始める。 */
  if (play.batTo > 0) {
    const box = play.batBox || [-2.0, 0, 1.4];
    const p = along(runPath(0, play.batTo), rs);
    const lead = Math.max(0, 1 - rs * 6);      // 走り出しだけ打席寄り
    out.bat = [p[0] + (box[0] - p[0]) * lead, 0, p[2] + (box[2] - p[2]) * lead];
  } else {
    out.bat = (play.batBox || [-2.0, 0, 1.4]).slice();
  }
  return out;
}

P.fieldAnim = {
  flightOf: flightOf, plan: plan, stateAt: stateAt, advancePlan: advancePlan,
  baseXZ: baseXZ, standAt: standAt, LEAD: LEAD, runPath: runPath, along: along, landOf: landOf,
  nearestPos: nearestPos, arcOf: arcOf, advOf: advOf, T: T,
};
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
