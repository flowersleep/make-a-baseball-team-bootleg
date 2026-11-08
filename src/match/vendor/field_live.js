/* 観戦中の盤。**球場の絵の上に、いま起きていることを置く。**
 *
 * ■なぜ要るか
 *   観戦画面は表と文字だけだった。「右中間へ二塁打」と読むのと、
 *   **その位置に印が出る**のとでは、同じ出来事でも受け取り方が別物になる。
 *   走者がどこに居るかも、文字より盤のほうが速い。
 *
 * ■絵は作らない。1枚もらう
 *   球場は ui/stadium.js の parkImage が返す1枚（球場・時間帯・カメラで覚えている）。
 *   ここで球場を組み立てると、同じ球場を2か所で持つことになる。
 *
 * ■置き場所は投影で決める
 *   絵と**同じカメラ**で世界の座標を百分率に直す（ui/gl3d.js の projector）。
 *   塁の位置も打球の落ちた所も、世界の座標としては sim と同じ物を使う。
 *   図のために別の座標を持つと、球場を変えたときに片方だけずれる。
 *
 * ■無い物は描かない
 *   打球の方向を持たない記録（打球の層を切ったリーグ、四球や三振）では印を出さない。
 *   出せないときに「たぶんこの辺」を描くと、それは嘘になる。
 */
(function (P) {
'use strict';

/* 画面に出る言葉は TX() を通す。**既定（日本語）では素通し**なので、
   通しても画面は1文字も変わらない（入れ物は sim/i18n.js）。 */
function TX(s, ctx, vars) {
  if (P.i18n && P.i18n.T) return P.i18n.T(s, ctx, vars);
  /* **辞書を読んでいない場でも穴は埋める。**検定用のページは i18n を読まないので、
     ここで埋めないと「{p}が離脱」のような穴つきの文がそのまま出る。 */
  let out = (s === undefined || s === null) ? '' : String(s);
  if (vars) for (const k in vars) {
    out = out.split('{' + k + '}').join(vars[k] === undefined || vars[k] === null ? '' : String(vars[k]));
  }
  return out;
}

/* 絵の大きさ。**縦横の比は、この2つから作った物を枠にも書き込む。**
   CSS に別の比を書くと、画像が切られて印の位置だけずれる（切られた絵は正しく見えるので気付けない）。 */
const W = 1200, H = 747;

function esc(s) {
  /* **訳してから逃がす。**逃がし方はこの場のまま（" を逃がすかどうかが場所で違う）。 */
  const P0 = window.KaspenaPresentation;
  return String(P0 && P0.txJP ? P0.txJP(s) : s).replace(/[&<>"]/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
  });
}

/* 守備位置の1文字。**名前は書かない。**
   9人ぶんの名前を盤に載せると、盤が名簿になって球場が見えなくなる。
   誰がどこかは打順の一覧が持っているので、ここは「どこに人が居るか」だけでいい。 */
const POS_CH = {
  '-2': 'P', '0': 'C', '1': '1B', '2': '2B', '3': '3B',
  '4': 'SS', '5': 'LF', '6': 'CF', '7': 'RF',
};

/* 打球の結果ごとの色分け。**本塁打だけは別扱い**（越えたかどうかが一番大きい） */
const RES_CLS = {
  HR: 'hr', '3B': 'xb', '2B': 'xb', '1B': 'h',
  OUT: 'out', GDP: 'out', SF: 'out', ERR: 'err',
};

/* o: { park, parkId, timeOfDay, mask, ball:{spray,dist,res}, note, foot } */
function render(o) {
  const opt = o || {};
  if (!P.stadium || !P.stadium.parkImage || !P.parkBuild) return '';
  const url = P.stadium.parkImage({
    park: opt.park, parkId: opt.parkId | 0,
    timeOfDay: opt.timeOfDay || 'night', cam: opt.cam || 'lineup', w: opt.w || W, h: opt.h || H, quality: opt.quality, crowd: opt.crowd });

  const proj = P.stadium.projectorFor(opt.park, opt.parkId | 0, opt.cam || 'lineup', W / H);

  let marks = '';
  let track = '';
  if (proj) {
    /* 守備。**9人を置く。**誰が守っているかではなく、
       どこに人が立っているかが分かるだけで、盤が「守備の絵」になる。 */
    if (opt.defColor) {
      for (const k in POS_CH) {
        const w = P.parkBuild.posAt(k);
        const q = w && proj(w);
        if (!q) continue;
        const nm = opt.defNames ? (opt.defNames[k] || '') : '';
        marks += '<span class="flF" data-pos="' + k + '" data-player-id="' + esc((opt.defIds || {})[k] || '') + '" style="left:' + q[0].toFixed(2) +
          '%;top:' + q[1].toFixed(2) + '%;--fc:' + opt.defColor + '"><i>' + POS_CH[k] + '</i>' +
          (nm ? '<b>' + esc(nm) + '</b>' : '') + '</span>';
      }
    }

    /* 塁。1=一 2=二 4=三（sim と同じ並び） */
    const m = opt.mask | 0;
    [[1, 1, '1루'], [2, 2, '2루'], [3, 4, '3루']].forEach(function (b) {
      const q = proj(P.parkBuild.baseAt(b[0]));
      if (!q) return;
      marks += '<span class="flBase' + ((m & b[1]) ? ' on' : '') +
        '" style="left:' + q[0].toFixed(2) + '%;top:' + q[1].toFixed(2) + '%"' +
        ' title="' + b[2] + ((m & b[1]) ? ('　' + '주자 있음') : '') + '"></span>';
      /* 走者。**塁を光らせるだけにしない。**光る印は「その塁に何かある」であって、
         人が立っているようには見えない。塁の少し手前に置く（塁上の走者はリードを取る）。 */
      if ((m & b[1]) && opt.runColor) {
        const w2 = P.parkBuild.baseAt(b[0]);
        const q2 = proj([w2[0] * 0.90, 0, w2[2] * 0.90]);
        if (q2) {
          const rn = opt.runNames ? (opt.runNames[b[0]] || '') : '';
          marks += '<span class="flRun" data-player-id="' + esc((opt.runIds || {})[b[0]] || '') + '" data-base="' + b[0] + '" style="left:' + q2[0].toFixed(2) + '%;top:' +
            q2[1].toFixed(2) + '%;--rc:' + opt.runColor + '" title="' + b[2] + ' 주자' + '">' +
            (rn ? '<b>' + esc(rn) + '</b>' : '') + '</span>';
        }
      }
    });

    /* 打者。**居ないと、誰も打っていない球場に見える。**
       **右打者は三塁側（画面の左）に立つ。**逆に置くと、絵として一発で嘘になる。
       捕手と重ならないよう、本塁より少し前に出す。 */
    if (opt.runColor && !opt.over && opt.showBatter !== false) {
      const qb = proj([opt.leftBat ? 2.0 : -2.0, 0, 1.4]);
      if (qb) {
        marks += '<span class="flRun bat" data-player-id="' + esc(opt.batId || '') + '" style="left:' + qb[0].toFixed(2) + '%;top:' +
          qb[1].toFixed(2) + '%;--rc:' + opt.runColor + '" title="' + '타자' + '">' +
          (opt.batName ? '<b>' + esc(opt.batName) + '</b>' : '') + '</span>';
      }
    }
    /* 打球の落ちた所。**方向と距離が無ければ何も置かない。** */
    const ball = opt.ball;
    if (ball && ball.dist > 0) {
      const home = proj([0, 0, 0]);
      const land = proj(P.parkBuild.pt(ball.spray, ball.dist));
      if (land) {
        marks += '<span class="flBall ' + (RES_CLS[ball.res] || 'h') +
          '" style="left:' + land[0].toFixed(2) + '%;top:' + land[1].toFixed(2) + '%"></span>';
        if (home) {
          track = '<svg class="flTrack" viewBox="0 0 100 100" preserveAspectRatio="none"' +
            ' aria-hidden="true"><line x1="' + home[0].toFixed(2) + '" y1="' + home[1].toFixed(2) +
            '" x2="' + land[0].toFixed(2) + '" y2="' + land[1].toFixed(2) + '"/></svg>';
        }
      }
    }
  }

  /* **動かすほうから、この画の投影と守備の並びを使う。**
     盤は1つしか出ないので、最後に描いた物を控えておけばいい。
     ここを持たずに動かす側でもう一度作ると、絵と印で別のカメラを使う事故が起きる。 */
  LAST = { proj: proj, defColor: opt.defColor || '#c9d2dc', runColor: opt.runColor || '#f0c45c' };

  return '<div class="card flCard"><h3>' + '경기장' + '</h3>' +
    '<div class="fLive" style="aspect-ratio:' + W + ' / ' + H + '">' +
      '<svg class="flPlaceholder" viewBox="0 0 1200 747" aria-hidden="true"><rect width="1200" height="747" fill="#234e38"/><path d="M600 640L200 240Q600 80 1000 240Z" fill="#3b7850"/><path d="M600 610L460 470L600 330L740 470Z" fill="#a37c50"/></svg>' +
      '<img class="flBg" ' + (url ? 'src="' + url + '"' : 'hidden') + ' alt="" aria-hidden="true">' +
      track + marks +
    '</div>' +
    (opt.note ? '<div class="flNote">' + esc(opt.note) + '</div>' : '') +
    '</div>';
}

/* ===== 動かす =====
 *
 * ■静止画の上の点だけを動かす
 *   球場は1枚の絵。**毎こま3Dを描き直さない。**動くのは球と走者と、打球を追う1人だけ。
 *
 * ■動く印は別の層に作る
 *   盤そのものは**打席が終わったあとの姿**（走者はもう進んでいる）。
 *   その上に動く印を1枚重ねて、終わったら層を捨てる。
 *   盤を書き換えないので、動かす仕掛けを止めても盤は今までどおり出る。
 *
 * ■名前は打球がフェアに飛んだら消す
 *   9人＋走者が動くと名前どうしが重なって、盤が読めなくなる。
 *   消すのは打球が上がってからで、止まったらまた出す。
 */
let LAST = null;
let RAF = 0, LAYER = null, HIDDEN = [], CTL = null, END = 0;

function stopAnim() {
  if (RAF) { cancelAnimationFrame(RAF); RAF = 0; }
  if (END) { clearTimeout(END); END = 0; }
  CTL = null;
  if (LAYER && LAYER.parentNode) LAYER.parentNode.removeChild(LAYER);
  LAYER = null;
  HIDDEN.forEach(function (el) { el.style.visibility = ''; });
  HIDDEN = [];
}

function mkMark(cls, style) {
  const d = document.createElement('span');
  d.className = cls;
  if (style) d.setAttribute('style', style);
  return d;
}
function place(el, q) {
  /* club-content C7 (R1): a mark that has not moved keeps its style untouched (no style write, no layout work). */
  const x = q[0].toFixed(2), y = q[1].toFixed(2);
  if (el._flX === x && el._flY === y) return;
  el._flX = x; el._flY = y;
  el.style.left = x + '%';
  el.style.top = y + '%';
}

/* root の中の盤で、打席1つぶんを ms ミリ秒かけて動かす。
   play は P.fieldAnim.plan() が作った物。**無ければ何もしない**（盤はそのまま）。 */
function animate(root, play, ms) {
  stopAnim();
  if (!root || !play || !LAST || !LAST.proj || !P.fieldAnim) return null;
  const box = root.querySelector('.fLive');
  if (!box) return null;
  const proj = LAST.proj;

  /* 動かす物と同じ物が、盤に静止画として出ている。**重なるので隠す。**
     消すのではなく visibility にして、終わったら戻す。 */
  const hide = function (sel) {
    box.querySelectorAll(sel).forEach(function (el) {
      el.style.visibility = 'hidden';
      HIDDEN.push(el);
    });
  };
  hide('.flBall');
  hide('.flTrack');
  // Recorded source runner paths replace the post-play static runner markers during animation.
  if (play.runs.length || play.batId) hide('.flRun:not(.bat)');
  hide('.flRun.bat');
  if (play.fpos !== null && play.fpos !== undefined) {
    hide('.flF[data-pos="' + play.fpos + '"]');
  }

  LAYER = document.createElement('div');
  LAYER.className = 'faLayer';
  /* 打球の軌跡。**通ってきた線を残す。**点が1つ動くだけでは、
     どこから飛んだ球なのかが、見ていない一瞬で分からなくなる。 */
  const trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  trail.setAttribute('class', 'flTrack faTrail');
  trail.setAttribute('viewBox', '0 0 100 100');
  trail.setAttribute('preserveAspectRatio', 'none');
  const tline = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  trail.appendChild(tline);
  /* 球の影。**フライとゴロの見分けは、これが無いと付かない。**
     上がっている球は、絵の上では「奥へ動く点」と同じにしか見えない。 */
  const shadow = mkMark('faShadow');
  const ball = mkMark('faBall');
  function identity(mark, id, name, from, to) {
    if (id) mark.setAttribute('data-player-id', id);
    if (from !== undefined) mark.setAttribute('data-from', String(from));
    if (to !== undefined) mark.setAttribute('data-to', String(to));
    if (name) { const label = document.createElement('b'); label.textContent = name; mark.appendChild(label); }
    return mark;
  }
  const bat = play.showBatter === false ? null : identity(mkMark('flRun bat', '--rc:' + LAST.runColor),
    play.batId, play.batName, play.batSourceFrom, play.batSourceTo);
  const runs = play.runs.map(function (move) {
    return identity(mkMark('flRun', '--rc:' + LAST.runColor), move.id, move.name, move.sourceFrom, move.sourceTo);
  });
  let fld = null;
  if (play.fpos !== null && play.fpos !== undefined) {
    fld = mkMark('flF', '--fc:' + LAST.defColor);
    const i = document.createElement('i');
    i.textContent = POS_CH[play.fpos] || '';
    fld.appendChild(i);
    identity(fld, play.fielderId, play.fielderName);
  }
  LAYER.appendChild(trail);
  [shadow, ball, bat, fld].concat(runs).forEach(function (el) {
    if (el) LAYER.appendChild(el);
  });
  box.appendChild(LAYER);

  const dur = Math.max(160, ms | 0);
  const home = proj([0, 0, 0]);

  /* 1こまを描く。**時計から切り離してある。**
     headless の Chrome では requestAnimationFrame が1回も来ないので、
     時計に閉じ込めると「動いているか」を目で見る以外に確かめようが無くなる。
     `test/field_live_anim.html` はここを直接呼んで、位置の変化を数値で見ている。 */
  const draw = function (u0) {
    if (!LAYER) return;
    const u = Math.max(0, Math.min(1, u0));
    const st = P.fieldAnim.stateAt(play, u);
    if (st.ball) {
      const q = proj([st.ball[0], st.ballY, st.ball[2]]);
      if (q) { place(ball, q); ball.style.display = ''; } else ball.style.display = 'none';
      /* 高さのぶんだけ球を大きくする。**近づいて見えるので、上がったのが分かる。** */
      ball.style.transform = 'scale(' + (1 + Math.min(1.1, st.ballY * 0.045)).toFixed(3) + ')';
      /* 影は真下（高さ0）に置く。**高いほど大きく、うすく。** */
      const g = proj([st.ball[0], 0, st.ball[2]]);
      if (g && st.ballY > 0.3) {
        place(shadow, g);
        shadow.style.display = '';
        shadow.style.transform = 'scale(' + (1 + Math.min(1.4, st.ballY * 0.05)).toFixed(3) + ')';
        shadow.style.opacity = Math.max(0.12, 0.42 - st.ballY * 0.012).toFixed(2);
      } else { shadow.style.display = 'none'; }
      /* 軌跡は打球のあいだだけ。投球で線を引くと、毎球あそこに線が走る */
      if (st.fair && home) {
        const p = proj([st.ball[0], st.ballY, st.ball[2]]);
        if (p) {
          tline.setAttribute('x1', home[0].toFixed(2));
          tline.setAttribute('y1', home[1].toFixed(2));
          tline.setAttribute('x2', p[0].toFixed(2));
          tline.setAttribute('y2', p[1].toFixed(2));
          trail.style.display = '';
        }
      } else { trail.style.display = 'none'; }
    } else { ball.style.display = 'none'; shadow.style.display = 'none'; trail.style.display = 'none'; }
    if (bat && st.bat) { place(bat, proj(st.bat) || [0, 0]); bat.style.opacity = play.batOut && u > .8 ? String(Math.max(0, 1 - (u - .8) * 5)) : '1'; }
    st.runners.forEach(function (r, i) {
      if (runs[i]) { place(runs[i], proj(r.at) || [0, 0]); runs[i].style.opacity = String(r.opacity === undefined ? 1 : r.opacity); }
    });
    if (fld && st.fielders[play.fpos]) place(fld, proj(st.fielders[play.fpos]) || [0, 0]);
    /* 名前。**打球がフェアに飛んだら消す。** */
    box.classList.toggle('faFair', !!st.fair);
    /* 終わったら層を捨てて、盤の印を戻す */
    if (u >= 1) { box.classList.remove('faFair'); stopAnim(); }
  };
  CTL = { draw: draw, ms: dur };

  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const step = function (now) {
    /* club-content C7 (R5): a hidden page draws nothing; the deadline below still ends the play. */
    if (typeof document === 'undefined' || !document.hidden) draw((now - t0) / dur);
    if (LAYER) RAF = requestAnimationFrame(step);
  };
  draw(0);
  if (typeof requestAnimationFrame === 'function') RAF = requestAnimationFrame(step);
  /* 締め切り。**こまが来なくても、時間が過ぎたら必ず終わらせる。**
     requestAnimationFrame は裏のタブでは止まる。止まったまま層が残ると、
     盤の走者が隠れたままになり、**表に戻したとき走者が消えた盤**が出る。 */
  END = setTimeout(function () { draw(1); }, dur + 250);
  return CTL;
}

P.fieldLive = { render: render, animate: animate, stop: stopAnim, W: W, H: H, POS_CH: POS_CH };
})(window.KaspenaPresentation = window.KaspenaPresentation || {});
