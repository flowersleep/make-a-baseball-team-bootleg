/* 球場の絵。**タイトルとホームで同じ物を使う。**
 *
 * ■なぜコードで描くのか
 *   実在の球場の写真は権利の話が付いて回るし、「実名の球団を出さない」という
 *   決め事とも正面からぶつかる（本拠地が写れば、その球団の話になる）。
 *   SVGなら解像度も容量も気にせず、球団色で塗り替えられる。
 *
 * ■同じ絵を2か所に書かない
 *   タイトルに描いた球場をホームへ複製すると、片方だけ直る事故が必ず起きる。
 *   ここが唯一の出どころで、呼ぶ側は時間帯と暗さだけを渡す。
 *
 * ■層の順番（下から）
 *   1 空　2 スタンド　3 照明　4 フェンス　5 グラウンド　6 スコアボード
 *   7 球団色の薄い光　8 読みやすさ用の局所オーバーレイ　（9 UI は呼ぶ側）
 *
 * ■画面全体に黒幕を被せない
 *   全面を暗くすると球場が消えて、ただの暗い背景になる。
 *   暗くするのは**情報が載る帯の裏だけ**（mode:'home' のとき上下だけ落とす）。
 */
(function (P) {
'use strict';

/* 時間帯ごとの色。**明度を上げすぎない。**上に白い文字が載る前提の絵。 */
const TIME = {
  day: {
    sky: ['#3f6f9e', '#9fc3dd'],
    grass: ['#2d7042', '#215733', '#173d24'],
    dirt: ['#7a5636', '#553a24'],
    stand: '#26313f',
    seat: ['#4a5c76', '#5b4a58', '#485c56'],
    fence: '#1d2a36',
    lampOn: 0,          // 昼は照明を点けない
    board: '#8fd8ac',
    vig: 0.42,
  },
  dusk: {
    sky: ['#1d2340', '#8a5442'],
    grass: ['#28603a', '#1c482b', '#123320'],
    dirt: ['#6a4630', '#452e1e'],
    stand: '#221f2e',
    seat: ['#44435f', '#513f4d', '#40504c'],
    fence: '#1a1f2b',
    lampOn: 0.55,
    board: '#84d3a4',
    vig: 0.52,
  },
  night: {
    sky: ['#0b1420', '#16273c'],
    grass: ['#245c37', '#1a4529', '#10301e'],
    dirt: ['#5a4029', '#3d2b1c'],
    stand: '#1b232f',
    seat: ['#3b4a63', '#4a3b48', '#3a4b47'],
    fence: '#16202b',
    lampOn: 1,
    board: '#7fd8a8',
    vig: 0.62,
  },
};

/* 時間帯を日付から決める。**天候は作らない。**
   土日は昼、金曜は夕方、それ以外は夜。実際の日程の感じに近く、
   同じ日なら何度描いても同じになる（決定論を壊さない）。 */
function timeOf(league, day) {
  const CAL = P.calendar;
  if (!CAL || !league) return 'night';
  const dt = CAL.dateOf(league, Math.max(0, day | 0));
  const w = CAL.weekdayOf(dt);      // 0=日
  if (w === 0 || w === 6) return 'day';
  if (w === 5) return 'dusk';
  return 'night';
}

/* ===== 将来の差し替え口 =====
 * 正式な球場の絵ができたら、ここに**同梱したファイルの相対パス**を入れる。
 * URLから取ってくる用途には使わない（オフラインで起動できなくなる）。 */
let slotSrc = null;
function setImage(src) { slotSrc = src || null; }
function imageOf() { return slotSrc; }

/* ===== 観客席の質感（写真） =====
 *
 * **背景に球場の写真は敷かない**（README 86節の結論は変えていない）。
 * ここで使うのは**スタンドの帯の中だけ**で、しかも
 *   ・元の写真の観客席の部分だけを切り出し
 *   ・強くぼかして
 *   ・色を抜いて（球団色は上から乗せるので、元の色が残ると12球団のどれかで必ず濁る）
 * 加工したもの。**球場も看板も背番号も残っていない。**残っているのは
 * 「人が詰まっている面の粒」だけで、そこが点を390個打つよりは良くなる。
 *
 * 上に今までどおり 席の点 → フェンス → 球団色の帯 → 照明 を重ねるので、
 * 球団色でも時間帯でも塗り替わる（写真1枚を背景に敷くとここが死ぬ）。
 *
 * 出どころは art/CREDITS.md。同梱ファイルの相対パスしか受け付けない
 * （URLから取ってくる口は作らない。オフラインで起動できなくなる）。 */
let crowdSrc = null;
let crowdOpacity = 0.55;
function setCrowd(src, opacity) {
  crowdSrc = src || null;
  if (opacity !== undefined) crowdOpacity = Math.max(0, Math.min(1, +opacity));
}
function crowdOf() { return { src: crowdSrc, opacity: crowdOpacity }; }

/* **訳してから逃がす。**逃がし方はこの場のまま。 */
function esc(s) {
  const P0 = window.KaspenaPresentation;
  return String(P0 && P0.txJP ? P0.txJP(s) : s).replace(/[&<>"]/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; });
}

/* ===== 立体で描く =====
 *
 * ■何を差し替えるか
 *   空・スタンド・フェンス・グラウンドの4層だけを、立体で描いた1枚の絵に置き換える。
 *   **球団色の光と、文字を読ませるための幕は SVG のまま上に残す。**
 *   ここを全部 canvas に移すと、読みやすさのために実測で削り込んだ調整をやり直すことになる。
 *
 * ■観客の写真は canvas に入れない
 *   file:// で外の画像を canvas に描くと、その canvas は書き出せなくなる（例外が飛ぶ）。
 *   立体のときは席を面で描くので、写真の層は使わない。
 *
 * ■必ず使い回す
 *   ホームは画面を描き直すたびにここを通る。毎回組み直すと、表を1回めくるだけで
 *   球場を1つ建てることになる。球場・時間帯・大きさで覚えておく。
 */
let solidOn = true;
function setSolid(on) { solidOn = !!on; }
function solid() { return solidOn; }

const solidCache = new Map();
const solidBytes = new Map();
/* club-content C7: images kept (each 2560-wide JPEG data URL is several hundred KB). */
const SOLID_CACHE_MAX = 24;
function clearCache() { clearImages(); }
function cacheInfo() {
  let encodedChars = 0;
  solidCache.forEach(function (url) { encodedChars += url.length; });
  return { entries: solidCache.size, encodedChars: encodedChars, blobBytes: Array.from(solidBytes.values()).reduce((sum, size) => sum + size, 0) };
}
const SOLID_W = 1500, SOLID_H = 750;      // SVGの地の比（1320:660）と同じ 2:1

/* 何画素で焼くか。**窓の幅と画面の細かさから決める。**
 *
 * ずっと 1500x750 の決め打ちだった。実測すると、ホームの背景は 1885x943 で出ていて
 * **1.26倍に引き伸ばされていた**（街の canvas と同じ間違いで、あちらは2.28倍だった）。
 * 4Kの窓ならもっと開く。
 *
 * **比は 2:1 のまま動かさない。**`projectorFor` の既定の比がこれで、
 * ここを変えると盤の上に置いている守備位置と打球の点が全部ずれる。
 * だから縦横を同じ倍率でしか動かさない。
 *
 * **64の倍数に丸める。**窓を1画素ずつ動かすたびに焼き直すと、
 * 覚えている絵（solidCache）が窓の幅の数だけ増える。 */
function solidSize() {
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  /* **窓の幅そのものでは足りない。**背景の SVG は `preserveAspectRatio="slice"` で
     枠を覆いに行くので、絵は窓より広く引き伸ばされる。
     実測で 窓1352×1.25=1690 に対して 1885 で出ていた（1.12倍）。少し余らせる。 */
  const want = ((typeof window !== 'undefined' && window.innerWidth) || 1280) * dpr * 1.2;
  const w = Math.max(SOLID_W, Math.min(2560, Math.round(want / 64) * 64));
  return { w: w, h: Math.round(w / 2) };
}

/* 球場の絵を1枚返す（データURL）。**ここが唯一の出どころ。**
 *   park / parkId … どの球場か
 *   time          … 'day' / 'dusk' / 'night'
 *   cam           … 'title'（バックネット裏）/ 'lineup'（斜め上から）
 *   w, h          … 画素の大きさ
 * 同じ組み合わせは覚えておく。画面を描き直すたびに球場を建て直さない。 */
// C7: one bounded image cache and one serial bake queue. A cache miss never blocks render().
const pendingImages = new Map(), meshCache = new Map();
let bakeQueue = Promise.resolve(), workerBake = null, cacheGeneration = 0;
const bakeStats = { baked: 0, meshes: 0, hits: 0, pending: 0, worker: 0, fallback: 0 };
function imageSpec(o) {
  const opt = o || {}, park = opt.park || {}, parkId = opt.parkId | 0;
  const time = TIME[opt.timeOfDay] ? opt.timeOfDay : 'night', cam = opt.cam || 'title';
  const fit = solidSize(), w = opt.w || fit.w, h = opt.h || (opt.w ? SOLID_H : fit.h);
  const crowd = Number.isFinite(opt.crowd) ? Math.max(0, Math.min(4, Math.round(opt.crowd))) : null;
  const quality = opt.quality || 'high';
  return { park, parkId, time, cam, w, h, crowd, quality,
    key: JSON.stringify([parkId, time, cam, w, h, park.hr, park.capacity, park.roof, park.shape, crowd, quality]) };
}
function releaseCanvas(cv) {
  try { const gl = cv.getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}
  cv.width = 0; cv.height = 0;
}
function renderOptions(quality) {
  return { shadowSize: quality === 'high' ? 2048 : 1024, samples: quality === 'low' ? 2 : 4,
    bloom: quality === 'high', dof: quality === 'high' };
}
function meshFor(spec) {
  const shape = P.parkBuild.shapeOf(spec.park, spec.parkId), noRoof = spec.cam !== 'title';
  const key = JSON.stringify([shape, spec.time, noRoof, spec.crowd]);
  let scene = meshCache.get(key);
  if (scene) { meshCache.delete(key); meshCache.set(key, scene); }
  else {
    scene = P.parkMesh.build(shape, spec.time, { noRoof, crowd: spec.crowd });
    while (meshCache.size >= 4) meshCache.delete(meshCache.keys().next().value);
    meshCache.set(key, scene); bakeStats.meshes++;
  }
  // A camera is a view of the cached geometry; do not mutate another view's scene.
  return { ...scene, cam: P.parkBuild.camParams(spec.cam, shape) };
}
async function bakeMain(spec) {
  let cv = null;
  if (P.gl3d && P.parkMesh) {
    cv = document.createElement('canvas');
    try {
      if (!P.gl3d.render(meshFor(spec), spec.w, spec.h, { ...renderOptions(spec.quality), canvas: cv })) { releaseCanvas(cv); cv = null; }
    } catch (_) { releaseCanvas(cv); cv = null; }
  }
  if (!cv) {
    const B = P.parkBuild, sh = B.shapeOf(spec.park, spec.parkId);
    const built = B.build(sh, TIME[spec.time], { noRoof: spec.cam !== 'title' });
    cv = P.stage3d.render(built.faces, P.stage3d.camera(B.camParams(spec.cam, sh)), spec.w, spec.h,
      { sky: built.sky, before: built.before, after: built.after });
  }
  if (!cv) return null;
  try { return await new Promise(resolve => cv.toBlob(resolve, 'image/jpeg', 0.88)); }
  finally { releaseCanvas(cv); }
}
function cachedImage(spec) {
  const hit = solidCache.get(spec.key);
  if (hit) { solidCache.delete(spec.key); solidCache.set(spec.key, hit); bakeStats.hits++; }
  return hit || null;
}
function requestPark(o) {
  const spec = imageSpec(o), hit = cachedImage(spec);
  if (hit) return Promise.resolve(hit);
  if (pendingImages.has(spec.key)) return pendingImages.get(spec.key);
  const generation = cacheGeneration;
  const job = bakeQueue.catch(() => {}).then(async () => {
    if (generation !== cacheGeneration) return null;
    let blob = null;
    if (workerBake) { try { blob = await workerBake(spec); if (blob) bakeStats.worker++; } catch (_) { bakeStats.fallback++; } }
    if (generation !== cacheGeneration) return null;
    if (!blob) blob = await bakeMain(spec);
    if (!blob || generation !== cacheGeneration) return null;
    const url = URL.createObjectURL(blob);
    while (solidCache.size >= SOLID_CACHE_MAX) {
      const oldest = solidCache.keys().next().value;
      URL.revokeObjectURL(solidCache.get(oldest)); solidCache.delete(oldest); solidBytes.delete(oldest);
    }
    solidCache.set(spec.key, url); solidBytes.set(spec.key, blob.size); bakeStats.baked++;
    return url;
  }).catch(() => null).finally(() => { if (pendingImages.get(spec.key) === job) pendingImages.delete(spec.key); bakeStats.pending = pendingImages.size; });
  pendingImages.set(spec.key, job); bakeStats.pending = pendingImages.size; bakeQueue = job;
  return job;
}
function parkImage(o) {
  const hit = cachedImage(imageSpec(o));
  if (!hit) void requestPark(o);
  return hit;
}
function cancelPending() {
  cacheGeneration++;
  pendingImages.clear(); meshCache.clear(); bakeStats.pending = 0;
}
function clearImages() {
  cancelPending();
  for (const url of solidCache.values()) URL.revokeObjectURL(url);
  solidCache.clear();
  solidBytes.clear();
}

/* 世界の座標 → その絵の中の百分率。**絵と同じカメラから作る。** */
function projectorFor(park, parkId, camKind, aspect) {
  const B = P.parkBuild;
  if (!B || !P.gl3d || !P.gl3d.projector) return null;
  const sh = B.shapeOf(park || {}, parkId | 0);
  return P.gl3d.projector(B.camParams(camKind || 'title', sh), aspect || (SOLID_W / SOLID_H));
}

function solidUrl(park, parkId, time) {
  return parkImage({ park: park, parkId: parkId, timeOfDay: time, cam: 'title' });
}

/* 観客席。**点を数百打つだけで「人が入っている」に見える。**
   色は3つだけ（球団色を全面に敷くと、12球団のどれかで必ず破綻する）。 */
function seatsOf(pal, parkId) {
  const out = [];
  const off = Math.abs(parkId | 0) % 3;      // 球場ごとに柄をずらす
  for (let i = 0; i < 78; i++) {
    const x = -60 + i * 17;
    const base = 286 + Math.pow((x - 600) / 600, 2) * 205;
    for (let r = 0; r < 5; r++) {
      const y = base + r * 13 + (i % 2) * 4;
      out.push('<rect x="' + x.toFixed(0) + '" y="' + y.toFixed(0) + '" width="11" height="4" rx="2" fill="' +
        pal.seat[(i + r + off) % 3] + '"/>');
    }
  }
  return out.join('');
}

function lamp(x, y, r, h, on) {
  return (on > 0 ? '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#lampG)" opacity="' +
      on.toFixed(2) + '"/>' : '') +
    '<g fill="#2a3646"><rect x="' + (x - 2) + '" y="' + y + '" width="4" height="' + h + '"/></g>' +
    '<g fill="#4d5f74"><rect x="' + (x - 26) + '" y="' + (y - 22) + '" width="52" height="22" rx="3"/></g>' +
    '<g fill="#cfe2f5" opacity="' + (on > 0 ? '.5' : '.2') + '">' +
      '<rect x="' + (x - 22) + '" y="' + (y - 18) + '" width="9" height="6" rx="1"/>' +
      '<rect x="' + (x - 10) + '" y="' + (y - 18) + '" width="9" height="6" rx="1"/>' +
      '<rect x="' + (x + 2) + '" y="' + (y - 18) + '" width="9" height="6" rx="1"/>' +
      '<rect x="' + (x - 22) + '" y="' + (y - 9) + '" width="9" height="6" rx="1"/>' +
      '<rect x="' + (x - 10) + '" y="' + (y - 9) + '" width="9" height="6" rx="1"/>' +
      '<rect x="' + (x + 2) + '" y="' + (y - 9) + '" width="9" height="6" rx="1"/></g>';
}

/* 球場1枚。
 *   teamId    … いまは色にだけ効く（色は CSS 変数 --team を通す）
 *   parkId    … 席の柄とフェンスの高さをわずかに変える。**能力や成績には一切効かない**
 *   timeOfDay … 'day' / 'dusk' / 'night'
 *   dim       … 全面を落とす（球団選択のように、上に札しか載らない画面用）
 *   mode      … 'title'（四隅を強く落とす）/ 'home'（上下の帯の裏だけ落とす） */
function art(o) {
  const opt = o || {};
  const time = TIME[opt.timeOfDay] ? opt.timeOfDay : 'night';
  const pal = TIME[time];
  const home = opt.mode === 'home';
  const pk = opt.parkId | 0;

  /* 立体。**駄目なら黙って今までの絵に落ちる。**
     背景の絵1枚のために起動できなくなるのは割に合わない。 */
  if (solidOn && P.parkBuild && P.stage3d) {
    try {
      const url = solidUrl(opt.park, pk, time);
      if (url) return artSolid(url, opt, pal, home);
    } catch (e) { solidOn = false; }
  }
  const fenceY = 470 + (Math.abs(pk) % 3) * 6;      // 球場ごとの外野の深さ
  return '<svg class="art" viewBox="0 0 1200 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
    '<defs>' +
    '<radialGradient id="lampG" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0" stop-color="#e8f2ff" stop-opacity=".34"/>' +
      '<stop offset="1" stop-color="#e8f2ff" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + pal.sky[0] + '"/>' +
      '<stop offset="1" stop-color="' + pal.sky[1] + '"/></linearGradient>' +
    '<linearGradient id="grassG" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + pal.grass[0] + '"/>' +
      '<stop offset=".55" stop-color="' + pal.grass[1] + '"/>' +
      '<stop offset="1" stop-color="' + pal.grass[2] + '"/></linearGradient>' +
    '<linearGradient id="dirtG" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + pal.dirt[0] + '"/>' +
      '<stop offset="1" stop-color="' + pal.dirt[1] + '"/></linearGradient>' +
    '<radialGradient id="vig" cx="50%" cy="46%" r="72%">' +
      '<stop offset="0" stop-color="#000" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#000" stop-opacity="' + pal.vig + '"/></radialGradient>' +
    /* ホームでは上下の帯の裏だけを落とす。**全面に黒幕を被せない。** */
    '<linearGradient id="hsTop" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#05080d" stop-opacity=".62"/>' +
      '<stop offset="1" stop-color="#05080d" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="hsBot" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#05080d" stop-opacity="0"/>' +
      '<stop offset=".55" stop-color="#05080d" stop-opacity=".62"/>' +
      '<stop offset="1" stop-color="#05080d" stop-opacity=".80"/></linearGradient>' +
    '<radialGradient id="teamG" cx="50%" cy="86%" r="60%">' +
      '<stop offset="0" stop-color="var(--team)" stop-opacity=".18"/>' +
      '<stop offset="1" stop-color="var(--team)" stop-opacity="0"/></radialGradient>' +
    /* スタンドの帯。観客の粒（写真）をここへ切り抜く */
    '<clipPath id="standClip">' +
      '<path d="M-60 286 Q600 66 1260 286 L1260 480 Q600 262 -60 480 Z"/></clipPath>' +
    '</defs>' +
    /* 1 空 */
    '<rect x="-60" y="0" width="1320" height="360" fill="url(#skyG)"/>' +
    /* 差し替え口。**同梱した絵があればここに敷く**（無ければ何も出ない） */
    (slotSrc ? '<image href="' + esc(slotSrc) + '" x="-60" y="0" width="1320" height="660" ' +
      'preserveAspectRatio="xMidYMid slice"/>' : '') +
    /* 2 スタンド */
    '<path d="M-60 286 Q600 66 1260 286 L1260 480 Q600 262 -60 480 Z" fill="' + pal.stand + '"/>' +
    /* 観客の粒（写真）。**スタンドの帯の中だけ**に切り抜いて敷く。
       昼は人がはっきり見えるので濃く、夜は暗いので薄くする。 */
    (crowdSrc ? '<g clip-path="url(#standClip)" opacity="' +
      (crowdOpacity * (time === 'day' ? 1 : time === 'dusk' ? 0.8 : 0.62)).toFixed(2) + '">' +
      '<image href="' + esc(crowdSrc) + '" x="-60" y="270" width="1320" height="215" ' +
      'preserveAspectRatio="none"/></g>' : '') +
    /* 席の点。**写真を敷いたときは薄くする。**両方を同じ濃さで出すと、
       規則正しい点の格子と、ぼけた粒の2つの観客が重なって見える。 */
    '<g opacity="' + (crowdSrc ? '.34' : '.9') + '">' + seatsOf(pal, pk) + '</g>' +
    /* 4 フェンス。球団色の帯を1本だけ入れる */
    '<path d="M-60 ' + fenceY + ' Q600 ' + (fenceY - 220) + ' 1260 ' + fenceY +
      ' L1260 ' + (fenceY + 26) + ' Q600 ' + (fenceY - 194) + ' -60 ' + (fenceY + 26) + ' Z" fill="' + pal.fence + '"/>' +
    '<path d="M-60 ' + fenceY + ' Q600 ' + (fenceY - 220) + ' 1260 ' + fenceY +
      '" stroke="var(--team)" stroke-width="3" fill="none" opacity=".55"/>' +
    /* 5 グラウンド。**刈り跡の縞を入れると、面が一気に球場になる。** */
    '<path d="M-60 486 Q600 268 1260 486 L1260 660 L-60 660 Z" fill="url(#grassG)"/>' +
    /* 刈り跡。表の罫線に見えるので、ホームでは半分の濃さにする */
    '<g fill="#ffffff" opacity="' + (home ? '.025' : '.05') + '">' +
      '<path d="M-60 500 Q600 286 1260 500 L1260 528 Q600 314 -60 528 Z"/>' +
      '<path d="M-60 556 Q600 344 1260 556 L1260 584 Q600 372 -60 584 Z"/>' +
      '<path d="M-60 612 Q600 402 1260 612 L1260 640 Q600 430 -60 640 Z"/>' +
    '</g>' +
    /* 内野。**ホームでは出さない。**
       ホームで地が見えるのは札と札の間の55pxの帯だけで、
       そこにダイヤを置くと上下が切れて「茶色い何か」にしか見えない（撮って分かった）。
       残すのは芝と刈り跡とフェンス。球場だと分かるにはそれで足りる。 */
    (home ? '' :
    '<g transform="translate(600 512) scale(.72)">' +
      '<path d="M0 96 L-300 -164 M0 96 L300 -164" stroke="#e8eef6" stroke-width="2" opacity=".22" fill="none"/>' +
      '<path d="M0 -110 L112 0 L0 110 L-112 0 Z" fill="url(#dirtG)"/>' +
      '<path d="M0 -110 L112 0 L0 110 L-112 0 Z" fill="none" stroke="#e8eef6" stroke-width="1.4" opacity=".3"/>' +
      '<circle cx="0" cy="-8" r="20" fill="#4e3826"/>' +
      '<circle cx="0" cy="-8" r="20" fill="none" stroke="#e8eef6" stroke-width="1" opacity=".22"/>' +
      '<g fill="#eef4fb" opacity=".85">' +
        '<rect x="-6" y="-116" width="12" height="12" transform="rotate(45 0 -110)"/>' +
        '<rect x="106" y="-6" width="12" height="12" transform="rotate(45 112 0)"/>' +
        '<rect x="-118" y="-6" width="12" height="12" transform="rotate(45 -112 0)"/>' +
        '<path d="M-9 104 L9 104 L9 116 L0 124 L-9 116 Z"/></g>' +
    '</g>') +
    /* 3 照明 */
    lamp(300, 92, 128, 300, pal.lampOn) + lamp(900, 80, 140, 320, pal.lampOn) +
    lamp(620, 52, 96, 250, pal.lampOn) +
    /* 6 スコアボード。**ホームでは出さない。**
       置き場所（右上）がちょうど順位表の裏で、並んだ小さな四角が
       表の列と行に見えていた（撮って見つけた）。タイトルでは邪魔にならないので残す。 */
    (home ? '' :
    '<g transform="translate(846 210)" opacity="' + (pal.lampOn > 0 ? '.62' : '.45') + '">' +
      '<rect x="-6" y="-6" width="312" height="108" rx="7" fill="#0d151d" stroke="#31445a"/>' +
      '<g fill="#4a5c72">' +
        '<rect x="14" y="16" width="52" height="10" rx="2"/><rect x="14" y="56" width="52" height="10" rx="2"/></g>' +
      '<g fill="' + pal.board + '" opacity=".8">' +
        '<rect x="84" y="14" width="14" height="14" rx="2"/><rect x="108" y="14" width="14" height="14" rx="2"/>' +
        '<rect x="132" y="14" width="14" height="14" rx="2"/><rect x="156" y="14" width="14" height="14" rx="2"/>' +
        '<rect x="180" y="14" width="14" height="14" rx="2"/><rect x="204" y="14" width="14" height="14" rx="2"/>' +
        '<rect x="84" y="54" width="14" height="14" rx="2"/><rect x="108" y="54" width="14" height="14" rx="2"/>' +
        '<rect x="132" y="54" width="14" height="14" rx="2"/><rect x="156" y="54" width="14" height="14" rx="2"/>' +
        '<rect x="180" y="54" width="14" height="14" rx="2"/><rect x="204" y="54" width="14" height="14" rx="2"/></g>' +
      '<g fill="#f0c45c"><rect x="246" y="12" width="40" height="18" rx="2"/>' +
        '<rect x="246" y="52" width="40" height="18" rx="2"/></g>' +
    '</g>') +
    /* 7 球団色の薄い光。**ホームだけ。**タイトルに掛けると芝が青く濁る（撮って見つけた） */
    (home ? '<rect x="-60" y="0" width="1320" height="660" fill="url(#teamG)"/>' : '') +
    /* 8 読みやすさ用の局所オーバーレイ */
    (home
      /* **暗くするのは端だけ。**中央の帯（スタンドと外野）はそのまま見せる。
         ここを広く落とすと、昼・夕方・夜の違いが画面から消える（撮って見つけた）。 */
      /* **地は一様に落とす。**画面の一部だけに幕を掛けると、
         幕の端に縦の継ぎ目が出る（2560x1440 で見つけた）。
         全面を薄く落としてから、下半分をもう一段落とす。 */
      ? '<rect x="-60" y="0" width="1320" height="660" fill="#05080d" opacity=".26"/>' +
        '<rect x="-60" y="0" width="1320" height="112" fill="url(#hsTop)"/>' +
        '<rect x="-60" y="330" width="1320" height="330" fill="url(#hsBot)"/>'
      : '<rect x="-60" y="0" width="1320" height="660" fill="url(#vig)"/>') +
    (opt.dim ? '<rect x="-60" y="0" width="1320" height="660" fill="#090c11" opacity=".55"/>' : '') +
    '</svg>';
}

/* 立体の絵に、球団色と読みやすさの層だけを重ねる。
   **幕の掛け方は平面のときと1つも変えない。**ここは撮って決めた値がそのまま残っている。 */
function artSolid(url, opt, pal, home) {
  return '<svg class="art" viewBox="0 0 1200 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
    '<defs>' +
    '<linearGradient id="hsTop" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#05080d" stop-opacity=".62"/>' +
      '<stop offset="1" stop-color="#05080d" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="hsBot" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#05080d" stop-opacity="0"/>' +
      '<stop offset=".55" stop-color="#05080d" stop-opacity=".62"/>' +
      '<stop offset="1" stop-color="#05080d" stop-opacity=".80"/></linearGradient>' +
    '<radialGradient id="teamG" cx="50%" cy="86%" r="60%">' +
      '<stop offset="0" stop-color="var(--team)" stop-opacity=".18"/>' +
      '<stop offset="1" stop-color="var(--team)" stop-opacity="0"/></radialGradient>' +
    /* **立体の絵には四隅の幕を強く掛けない。**
       平面の絵は自分で奥行きを作れないので幕で締めていたが、
       3Dは光と霧で既に締まっている。同じ値を掛けると、ただ暗い画になる（撮って見つけた）。 */
    '<radialGradient id="vig" cx="50%" cy="46%" r="78%">' +
      '<stop offset="0" stop-color="#000" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#000" stop-opacity="' + (pal.vig * 0.5).toFixed(2) + '"/></radialGradient>' +
    '</defs>' +
    '<image href="' + url + '" x="-60" y="0" width="1320" height="660" preserveAspectRatio="none"/>' +
    (home ? '<rect x="-60" y="0" width="1320" height="660" fill="url(#teamG)"/>' : '') +
    (home
      ? '<rect x="-60" y="0" width="1320" height="660" fill="#05080d" opacity=".26"/>' +
        '<rect x="-60" y="0" width="1320" height="112" fill="url(#hsTop)"/>' +
        '<rect x="-60" y="330" width="1320" height="330" fill="url(#hsBot)"/>'
      : '<rect x="-60" y="0" width="1320" height="660" fill="url(#vig)"/>') +
    (opt.dim ? '<rect x="-60" y="0" width="1320" height="660" fill="#090c11" opacity=".55"/>' : '') +
    '</svg>';
}

P.stadium = { art, timeOf, setImage, imageOf, setCrowd, crowdOf, TIME, setSolid, solid,
  parkImage, requestPark, projectorFor, clearImages, cancelPending, clearCache, cacheInfo,
  setWorkerBake: fn => { workerBake = fn; }, bakeStats, meshFor, renderOptions };
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
