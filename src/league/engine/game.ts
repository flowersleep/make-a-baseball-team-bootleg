import { clubContentEnabled } from '../../content/flags';
import { MatchObserver } from '../../content/data/game-observer';
import { engineBaseRates } from './calibration';
/* One game, plate appearance by plate appearance.

   Each PA draws walk / hit-by-pitch / strikeout / home run from logit-linear rates (tuning.ts ENGINE),
   then resolves a ball in play: error, hit (single/double/triple) or out (ground ball with possible
   double play, fly ball with possible sacrifice fly). Runners carry the pitcher responsible for them,
   so runs and earned runs are charged the way official scoring does, and W/L/SV/HLD follow KBO rules
   in simplified form (see decide()).

   Determinism: every draw comes from the `r` passed in, in a fixed order. Changing the order of draws
   changes results and needs a SIM_VERSION bump. */
import { finishTrace, type TraceDraft } from './presentation-trace';
import type { ResolvedTrace, TraceFielder, TraceState } from './types';
import { countBall, distanceOf, drawBall, emptyBatted, groundShift, homeRunShift, type BattedBall, type BipResult } from '../battedball';
import { clearance, layoutEffects } from '../layout';
import { emptyField, FIELDER_DIR, fielderFor } from '../fielding';
import { ENGINE as E, Z, Zr } from '../tuning';
import { situationKeys, SPLIT_KEYS } from './situation';
import { emptySplit, type BattingLine, type BatterIn, type BenchIn, type BullpenRole, type FieldPos, type GameIn, type GameOut, type PitcherIn, type PitchingLine, type PlayEvent, type PlayResult, type RelieverIn, type Split, type TeamBox, type TeamIn } from './types';

type R = () => number;

const logit = (p: number) => Math.log(p / (1 - p));
const inv = (x: number) => 1 / (1 + Math.exp(-x));
const normal = (r: R) => (r() + r() + r() - 1.5) / 1.5;

interface Runner {
  bat: number; // index into the batting side's lineup
  resp: number; // index into the fielding side's appearances: the pitcher charged if he scores
  unearned: boolean;
}

interface Appearance {
  arm: PitcherIn;
  role: 'SP' | BullpenRole;
  line: PitchingLine;
  /** Lead of his team when he entered; runners on and outs then. */
  entryLead: number;
  entryRunners: number;
  minLead: number;
  exitLead: number;
}

interface Side {
  team: TeamIn;
  box: TeamBox;
  /** The nine in the game now, by batting-order slot (1.7.0: substitutes take their slot). */
  lineup: BatterIn[];
  /** The batting line of whoever is in each slot now. */
  bat: BattingLine[];
  /** Every batting line of the game, a substitute after the man he replaced. */
  lines: BattingLine[];
  bench: BenchIn[];
  subs: { ph: number; pr: number; def: number };
  /** 1.7.1: slots a substitute has taken (a late glove goes in only for a starter). */
  subbed: Set<number>;
  apps: Appearance[];
  pen: RelieverIn[];
  next: number; // lineup index of the next batter
  fieldZ: number; // team fielding z
  catcherZ: number;
  /** 2.0.3: the nine's sure hands, and the catcher's game-calling (z). */
  handsZ: number;
  leadZ: number;
  /** 2.0.17: the catcher's framing (z). */
  frameZ: number;
  pitcherReplaced?: boolean;
}

/** 2.0.3: how much a pitcher's ground-ball or fly-ball step weighs against a hitter's. */
const PITCHER_LIFT = 0.8;

// Position weights for team fielding: the middle of the diamond matters most.
const FIELD_WEIGHT: Record<string, number> = { C: 0.6, '1B': 0.5, '2B': 1.1, '3B': 0.9, SS: 1.3, LF: 0.7, CF: 1.1, RF: 0.8, DH: 0 };

function emptyBatting(b: BatterIn): BattingLine {
  return { id: b.id, pos: b.pos, split: { L: emptySplit(), R: emptySplit() }, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, k: 0, r: 0, rbi: 0, sb: 0, cs: 0, sf: 0, sh: 0, gdp: 0 };
}

function emptyPitching(id: string, starter: boolean): PitchingLine {
  return { id, split: { L: emptySplit(), R: emptySplit() }, gs: starter ? 1 : 0, outs: 0, bf: 0, h: 0, hr: 0, bb: 0, hbp: 0, k: 0, r: 0, er: 0, pitches: 0, w: 0, l: 0, sv: 0, hld: 0, qs: 0 };
}

/** Team fielding and the catcher's arm from the nine on the field now (2.0.3: range, hands and arm in parts). */
function fielding(side: Pick<Side, 'lineup' | 'team' | 'fieldZ' | 'catcherZ' | 'handsZ' | 'leadZ' | 'frameZ'>) {
  let w = 0,
    sum = 0,
    hands = 0;
  for (const b of side.lineup) {
    const fw = FIELD_WEIGHT[b.pos] ?? 0;
    w += fw;
    sum += fw * Z(b.range ?? b.defense);
    hands += fw * Z(b.hands ?? b.defense);
  }
  const catcher = side.lineup.find((b) => b.pos === 'C');
  side.fieldZ = (w ? sum / w : 0) + (side.team.fieldBonus ?? 0);
  side.handsZ = w ? hands / w : 0;
  side.catcherZ = catcher ? Z(catcher.arm ?? catcher.defense) : 0;
  side.leadZ = catcher?.lead !== undefined ? Z(catcher.lead) : 0;
  side.frameZ = catcher?.frame !== undefined ? Z(catcher.frame) : 0;
}

/** 2.0.3: a fielder's line in this game. */
const fieldLine = (side: Side, slot: number) => (side.bat[slot]!.fld ??= emptyField());

function makeSide(team: TeamIn): Side {
  if (team.pitcherBatters) {
    if (team.lineup.filter((b) => b.pos === 'P').length !== 1 || !team.lineup.some((b) => b.pos === 'P' && b.id === team.starter.id) || team.lineup.some((b) => b.pos === 'DH')) throw new Error('Invalid lineup without a designated hitter');
    for (const arm of [team.starter, ...team.bullpen]) if (!team.pitcherBatters[arm.id]) throw new Error(`Missing pitcher batting tools: ${arm.id}`);
  }
  const box: TeamBox = { teamId: team.teamId, runs: 0, hits: 0, errors: 0, lineScore: [], batting: [], pitching: [] };
  const bat = team.lineup.map(emptyBatting);
  const side: Side = {
    team,
    box,
    lineup: [...team.lineup],
    bat,
    lines: [...bat],
    bench: [...(team.bench ?? [])],
    subs: { ph: 0, pr: 0, def: 0 },
    subbed: new Set(),
    apps: [],
    pen: [...team.bullpen],
    next: 0,
    fieldZ: 0,
    catcherZ: 0,
    handsZ: 0,
    leadZ: 0,
    frameZ: 0,
  };
  fielding(side);
  side.apps.push({ arm: team.starter, role: 'SP', line: emptyPitching(team.starter.id, true), entryLead: 0, entryRunners: 0, minLead: 0, exitLead: 0 });
  return side;
}

// ── The bench (1.7.0) ────────────────────────────────────────────────────────────────────────────

/** A bench player takes a slot: he plays the position of the man he replaces, and bats in his place. */
type Sub = { kind: 'PH' | 'PR' | 'DEF'; in: string; out: string; pos: FieldPos | 'DH' };
function substitute(side: Side, slot: number, b: BenchIn, kind: Sub['kind']): Sub {
  const out = side.lineup[slot]!.id;
  const pos = side.lineup[slot]!.pos;
  if (pos === 'P' && side.team.pitcherBatters) side.pitcherReplaced = true;
  const defense = pos === 'DH' ? b.defense : (b.defenseAt[pos] ?? b.defense - 15);
  // 2.0.3: his fielding parts lose what his grade loses away from his own positions.
  const off = b.defense - defense;
  const part = (x: number | undefined) => (x === undefined ? undefined : x - off);
  const into: BatterIn = { id: b.id, bats: b.bats, contact: b.contact, power: b.power, eye: b.eye, speed: b.speed, defense, pos, pull: b.pull, lift: b.lift, edge: b.edge, range: part(b.range), hands: part(b.hands), arm: part(b.arm), ...(pos === 'C' && b.lead !== undefined ? { lead: b.lead } : {}), ...(pos === 'C' && b.frame !== undefined ? { frame: b.frame } : {}) };
  side.lineup[slot] = into;
  side.bench.splice(side.bench.indexOf(b), 1);
  const line = emptyBatting(into);
  line.sub = kind;
  side.lines.splice(side.lines.indexOf(side.bat[slot]!) + 1, 0, line);
  side.bat[slot] = line;
  side.subbed.add(slot);
  fielding(side);
  return { kind, in: b.id, out, pos };
}

/** A bat against this pitcher's hand: contact, power and eye, less the platoon edge he gives up. */
const batValue = (b: BatterIn, throws: 'L' | 'R') => (b.contact + b.power + b.eye) / 3 - (b.bats !== 'S' && b.bats === throws ? E.subs.platoon : 0);
/** Someone left on the bench who can catch (a team does not pinch-hit for its last catcher). */
const canCatch = (b: BenchIn) => (b.defenseAt.C ?? 0) >= 35;

/** Late in a close game: a better bat for the man due up. */
function pinchHit(side: Side, slot: number, throws: 'L' | 'R', inning: number, myLead: number): Sub | null {
  const S = E.subs;
  if (inning < S.fromInning || side.subs.ph >= S.phMax || Math.abs(myLead) > S.close || !side.bench.length) return null;
  const cur = side.lineup[slot]!;
  if (cur.pos === 'P' && !side.pen.length) return null;
  const pool = cur.pos === 'C' ? side.bench.filter(canCatch) : side.bench;
  let best: BenchIn | null = null;
  for (const b of pool) if (!best || batValue(b, throws) > batValue(best, throws)) best = b;
  if (!best || batValue(best, throws) < batValue(cur, throws) + S.phMargin) return null;
  side.subs.ph++;
  return substitute(side, slot, best, 'PH');
}

/** Late in a one-run game: a fast runner for a slow one on first or second. */
function pinchRun(side: Side, slots: number[], inning: number, myLead: number): Sub | null {
  const S = E.subs;
  if (inning < S.prInning || side.subs.pr >= 1 || Math.abs(myLead) > S.prClose || !side.bench.length) return null;
  for (const slot of slots) {
    const cur = side.lineup[slot]!;
    if (cur.speed >= S.prSlow || (cur.pos === 'P' && !side.pen.length)) continue;
    const pool = cur.pos === 'C' ? side.bench.filter(canCatch) : side.bench;
    let best: BenchIn | null = null;
    for (const b of pool) if (!best || b.speed > best.speed) best = b;
    if (!best || best.speed < cur.speed + S.prMargin) continue;
    side.subs.pr++;
    return substitute(side, slot, best, 'PR');
  }
  return null;
}

/** Protecting a late lead: the bench's best glove where it helps most. */
function defensiveSub(side: Side, inning: number, myLead: number): Sub | null {
  const S = E.subs;
  if (inning < S.defInning || side.subs.def >= S.defMax || myLead < 1 || myLead > S.defLead || !side.bench.length) return null;
  let pick: { slot: number; b: BenchIn; gain: number } | null = null;
  side.lineup.forEach((cur, slot) => {
    // Not again in a slot a substitute has taken (no glove-for-a-bat-for-a-glove in extra innings).
    if (cur.pos === 'DH' || cur.pos === 'P' || side.subbed.has(slot)) return;
    for (const b of side.bench) {
      const glove = b.defenseAt[cur.pos] ?? 0;
      const gain = (glove - cur.defense) * (FIELD_WEIGHT[cur.pos] ?? 0);
      if (glove - cur.defense >= S.defMargin && (!pick || gain > pick.gain)) pick = { slot, b, gain };
    }
  });
  if (!pick) return null;
  const { slot, b } = pick as { slot: number; b: BenchIn };
  side.subs.def++;
  return substitute(side, slot, b, 'DEF');
}

/** Everything that happens in one game. */
export function simulateGame(game: GameIn, r: R, log?: PlayEvent[]): GameOut {
  const baseRates = engineBaseRates();
  const maxInnings = game.rules ? game.rules.maxInnings : game.maxInnings;
  const ghostFrom = game.rules ? game.rules.ghostFrom : game.ghostFrom;
  const ghostBase = game.rules ? game.rules.ghostBase : game.ghostBase;
  if (game.rules?.designatedHitter === false && (!game.home.pitcherBatters || !game.away.pitcherBatters)) throw new Error('Pitcher batting inputs required without a DH');
  const regulation = game.regulationInnings ?? 9;
  if (regulation !== 7 && regulation !== 9) throw new RangeError('Invalid regulation innings');
  const home = makeSide(game.home),
    away = makeSide(game.away);
  const capture = game.observe ?? clubContentEnabled();
  const observations = capture ? {home:new MatchObserver(game.gameId),away:new MatchObserver(game.gameId)} : undefined;
  const observer = (side:Side) => side===home ? observations?.home : observations?.away;
  const shape = game.layout ? layoutEffects(game.layout) : null;
  // 2.0.70: the official ball's liveliness rides on the park's (ball.ts).
  const parkHr = (shape ? shape.hr : Math.log(game.park) * 1.4) + (game.ball?.hr ?? 0),
    parkBabip = (shape ? shape.babip : Math.log(game.park) * 0.6) + (game.ball?.babip ?? 0);
  // The last lead change: pitcher of record for the team that went ahead, and the pitcher charged with the go-ahead run.
  const state: { goAhead: { winnerApp: number; loserApp: number } | null } = { goAhead: null };
  let inning = 0;
  let over = false;
  const pendingTraces: ResolvedTrace[] = [];
  // Existing event order and indices must remain unchanged: replay RNG is keyed by that index.
  const emit = (event: PlayEvent) => {
    if (!log) return;
    if (pendingTraces.length) event.trace = { ...event.trace, version: 1, before: pendingTraces.splice(0) };
    log.push(event);
  };

  const lead = (s: Side) => (s === home ? home.box.runs - away.box.runs : away.box.runs - home.box.runs);

  function halfInning(bat: Side, field: Side, isHome: boolean) {
    let outs = 0;
    // Official scoring rebuilds the inning as if errors were outs: runs after that third "out" are unearned.
    let errorOuts = 0;
    const bases: [Runner | null, Runner | null, Runner | null] = [null, null, null];
    let runsThisHalf = 0;
    const runnersOn = () => (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);
    const current = () => field.apps[field.apps.length - 1]!;
    const snapshot = (): TraceState => ({ outs, bases: bases.map((x) => x ? bat.bat[x.bat]!.id : null) as TraceState['bases'], score: [away.box.runs, home.box.runs] });
    const defense = (): TraceFielder[] => [
      { id: current().arm.id, pos: 'P' },
      ...field.lineup.filter((x) => x.pos !== 'DH' && x.pos !== 'P').map((x) => ({ id: x.id, pos: x.pos as Exclude<FieldPos, 'DH'> })),
    ];
    const beginTrace = (kind: ResolvedTrace['kind'], batter?: string): TraceDraft | undefined => log ?
      { kind, inning, top: !isHome, defense: defense(), before: snapshot(), batter, scored: [], retired: new Set() } : undefined;
    let activeTrace: TraceDraft | undefined;
    const queueTrace = (draft: TraceDraft | undefined) => {
      if (draft) pendingTraces.push(finishTrace(draft, snapshot()));
      activeTrace = undefined;
    };

    // The plate appearance in progress, credited to both players' platoon splits once it is over.
    type OpenPa = { bl: BattingLine; pl: PitchingLine; vsPitcher: 'L' | 'R'; vsBatter: 'L' | 'R'; before: Split; runs: number; err: number; gdp: number; rbi: number; ball?: BattedBall; risp?: boolean; sit: string[]; trace?: TraceDraft; observation?: {b:BatterIn;p:PitcherIn;outs:number;runners:{id:string;from:number;runs:number;line:BattingLine}[]} };
    let open: OpenPa | null = null;
    const scoreNow = (): [number, number] => [away.box.runs, home.box.runs];
    const record = (o: OpenPa, res: PlayResult) => {
      if (!log) return;
      emit({ k: 'pa', i: inning, top: !isHome, b: o.bl.id, p: o.pl.id, res, runs: bat.box.runs - o.runs, rbi: o.bl.rbi - o.rbi, outs, bases: [!!bases[0], !!bases[1], !!bases[2]], score: scoreNow(), ...(o.ball ? { ball: o.ball } : {}),
        ...(o.trace ? { trace: { version: 1, play: finishTrace(o.trace, snapshot()) } } : {}) });
      activeTrace = undefined;
    };
    const counts = (l: BattingLine): Split => ({ pa: l.pa, ab: l.ab, h: l.h, tb: l.h + l.d + 2 * l.t + 3 * l.hr, hr: l.hr, bb: l.bb, hbp: l.hbp, k: l.k, sf: l.sf });
    const closePA = () => {
      if (!open) return;
      const delta = counts(open.bl);
      const batting = open.bl.split!, pitching = open.pl.split!;
      const batSide = batting[open.vsPitcher], pitchSide = pitching[open.vsBatter];
      // 2.0.28: and with runners in scoring position.
      const batRisp = open.risp ? (batting.S ??= emptySplit()) : undefined;
      const pitchRisp = open.risp ? (pitching.S ??= emptySplit()) : undefined;
      for (const key of SPLIT_KEYS) {
        const value = delta[key] - open.before[key];
        delta[key] = value;
        batSide[key] += value;
        pitchSide[key] += value;
        if (batRisp) batRisp[key] += value;
        if (pitchRisp) pitchRisp[key] += value;
      }
      // 2.0.30: and by leverage, score margin and runners (situation.ts).
      for (const key of open.sit) {
        const bat = ((batting.X ??= {})[key] ??= SPLIT_KEYS.map(() => 0));
        const pitch = ((pitching.X ??= {})[key] ??= SPLIT_KEYS.map(() => 0));
        for (let i = 0; i < SPLIT_KEYS.length; i++) {
          const value = delta[SPLIT_KEYS[i]!];
          bat[i]! += value;
          pitch[i]! += value;
        }
      }
      // 2.0.4: the batter against this pitcher.
      if (game.balls) {
        const o = open;
        const key = `${o.bl.id}|${o.pl.id}`;
        const v = ((bat.box.vs ??= {})[key] ??= [0, 0, 0, 0, 0, 0, 0]);
        const add = [delta.pa, delta.ab, delta.h, delta.tb, delta.hr, delta.bb + delta.hbp, delta.k];
        for (let i = 0; i < 7; i++) v[i]! += add[i]!;
        // 2.0.7: each at-bat, a home run or not (consecutive home runs, feats.ts).
        if (delta.ab > 0) (o.bl.hrSeq ??= []).push(delta.hr > 0 ? 1 : 0);
      }
      if (open.observation) {
        const o=open.observation;
        observer(bat)!.appearance(o.b,o.p,open.bl.pa,delta,open.pl.outs-o.outs,bat.box.runs-open.runs,open.ball,open.bl.gdp>open.gdp,field.box.errors>open.err);
        if (delta.h && (delta.tb===1 || delta.tb===2)) for(const runner of o.runners) {
          if(runner.from===1 || runner.from===2&&delta.tb===1){
            const to=runner.line.r>runner.runs?4:1+bases.findIndex(x=>x&&bat.bat[x.bat]!.id===runner.id);
            observer(bat)!.run(runner.id,to>runner.from+delta.tb);
          }
        }
      }
      if (log) {
        const d = (k: keyof Split) => delta[k];
        const tb = d('tb'),
          h = d('h');
        const res: PlayResult = d('hr')
          ? 'HR'
          : h && tb === 3
            ? '3B'
            : h && tb === 2
              ? '2B'
              : h
                ? '1B'
                : d('bb')
                  ? 'BB'
                  : d('hbp')
                    ? 'HBP'
                    : d('k')
                      ? 'K'
                      : open.bl.gdp > open.gdp
                        ? 'DP'
                        : d('sf')
                          ? 'SF'
                          : field.box.errors > open.err
                            ? 'E'
                            : 'OUT';
        record(open, res);
      }
      open = null;
    };

    const score = (runner: Runner, rbiTo: BattingLine | null) => {
      activeTrace?.scored.push(bat.bat[runner.bat]!.id);
      const before = lead(bat);
      bat.box.runs++;
      runsThisHalf++;
      bat.bat[runner.bat]!.r++;
      if (rbiTo) rbiTo.rbi++;
      const charged = field.apps[runner.resp]!.line;
      charged.r++;
      if (!runner.unearned && outs + errorOuts < 3) charged.er++;
      const after = lead(bat);
      const pitching = current();
      pitching.minLead = Math.min(pitching.minLead, -after);
      if (before <= 0 && after > 0) state.goAhead = { winnerApp: bat.apps.length - 1, loserApp: runner.resp };
      if (isHome && inning >= regulation && (after > 0 || (game.homeTieClinches && maxInnings !== null && inning >= maxInnings && after === 0))) over = true; // walk-off
    };

    const pitchChange = () => {
      const app = current();
      const line = app.line;
      const myLead = lead(field);
      let pull = false;
      const upNext = bat.lineup[bat.next]!;
      // A left-handed hitter up late in a close game: the lefty specialist comes in for him.
      const lefty =
        inning >= 6 && Math.abs(myLead) <= 2 && upNext.bats === 'L' && app.arm.throws === 'R' && app.role !== 'CL' && app.role !== 'LO' && field.pen.some((p) => p.role === 'LO');
      const usage = field.team.usage;
      if (app.role === 'SP') {
        const limit = app.arm.pitchLimit;
        // 1.9.8: a no-hitter in progress stays with its starter (up to a ceiling), whatever the count says.
        const noHit = line.h === 0 && line.outs >= E.starter.noHitAfterOuts;
        if (noHit) pull = line.pitches >= E.starter.noHitPitches;
        else if (line.pitches >= limit) pull = true;
        else if (line.r >= (usage?.runsBeforeHook ?? E.starter.runsBeforeHook)) pull = true;
        else if (inning <= E.starter.earlyHookInning && line.r >= E.starter.earlyHookRuns && line.pitches > 50 && runnersOn() > 0) pull = true;
        else if (inning >= regulation && outs === 0 && runnersOn() === 0 && r() > (usage?.completeGame ?? E.starter.completeGameChance)) pull = true;
        else if (lefty && line.pitches >= E.reliever.lefty.starterPitches && runnersOn() > 0) pull = true;
      } else {
        const long = app.role === 'LR';
        const mopUp = app.role === 'MU';
        // 1.9.8: the closer of an era that rode him for innings (중무리).
        const longCloser = app.role === 'CL' && !!usage && usage.closerFrom < regulation;
        const maxOuts = longCloser ? usage!.closerOuts : long ? E.reliever.maxOutsLong : mopUp ? E.reliever.maxOutsMopUp : E.reliever.maxOutsShort;
        const pitchLimit = longCloser ? usage!.closerPitches : long ? E.reliever.pitchLimitLong : mopUp ? E.reliever.pitchLimitMopUp : E.reliever.pitchLimitShort;
        const fresh = outs === 0 && runnersOn() === 0;
        if (line.pitches >= pitchLimit || line.outs >= maxOuts) pull = true;
        // The specialist's job ends when the lefties do.
        else if (app.role === 'LO' && line.bf >= 1 && upNext.bats !== 'L') pull = true;
        else if (lefty && line.bf >= 1) pull = true;
        else if (fresh && line.outs >= 3 && !(app.role === 'CL' && myLead > 0 && (inning >= regulation || longCloser))) pull = true;
        // Trouble late in a close game: two on and already a run in → the next arm.
        else if (inning >= 6 && !long && !mopUp && runnersOn() >= 2 && line.r >= 1 && Math.abs(myLead) <= 3 && line.bf >= 3) pull = true;
      }
      // 1.9.9: three batters or the end of an inning before a reliever may go (not at a new inning's start).
      if (pull && game.threeBatter && app.role !== 'SP' && line.bf < 3 && half0 !== null) pull = false;
      if (field.pitcherReplaced) pull = true;
      if (!pull || field.pen.length === 0) return;
      const want: BullpenRole[] = [];
      const close = myLead >= 0 && myLead <= 3;
      if (lefty) want.push('LO');
      if (usage && usage.closerFrom < regulation && inning >= usage.closerFrom && myLead > 0 && myLead <= 3) want.push('CL', 'SU', 'HL');
      else if (inning >= regulation && myLead > 0 && myLead <= 3) want.push('CL', 'SU', 'HL');
      else if (inning >= regulation && myLead === 0) want.push('CL', 'SU', 'HL');
      else if (inning === 8 && close) want.push('SU', 'HL');
      else if (inning >= 6 && close) want.push('HL', 'SU');
      else if (inning <= 5) want.push('LR', 'MU');
      else if (myLead < 0 && myLead >= -3) want.push('MU', 'HL');
      else want.push('MU', 'LR');
      want.push('MU', 'LR', 'HL', 'SU', 'LO', 'CL');
      let pick = -1;
      for (const role of want) {
        pick = field.pen.findIndex((p) => p.role === role);
        if (pick >= 0) break;
      }
      if (pick < 0) return;
      const pitchTrace = beginTrace('substitution');
      const arm = field.pen.splice(pick, 1)[0]!;
      if (field.team.pitcherBatters) {
        const slot = field.lineup.findIndex((b) => b.pos === 'P');
        const batter = field.team.pitcherBatters[arm.id]!;
        const line = emptyBatting(batter);
        line.sub = 'DEF';
        field.lines.splice(field.lines.indexOf(field.bat[slot]!) + 1, 0, line);
        field.lineup[slot] = batter;
        field.bat[slot] = line;
        field.pitcherReplaced = false;
      }
      app.exitLead = myLead;
      field.apps.push({ arm, role: arm.role, line: emptyPitching(arm.id, false), entryLead: myLead, entryRunners: runnersOn(), minLead: myLead, exitLead: myLead });
      if (log) {
        const trace = pitchTrace ? finishTrace(pitchTrace, snapshot()) : undefined;
        if (trace) trace.defenseAfter = defense();
        emit({ k: 'pitch', i: inning, top: !isHome, p: arm.id, out: app.arm.id,
          ...(trace ? { trace: { version: 1, play: trace } } : {}) });
      }
    };

    // 1.9.9, 승부치기: an extra inning starts with the batter before the leadoff man on second (no pitcher charged).
    if (ghostFrom && inning >= ghostFrom) {
      const placement = beginTrace('placedRunner');
      bases[(ghostBase ?? 2) - 1] = { bat: (bat.next + bat.lineup.length - 1) % bat.lineup.length, resp: field.apps.length - 1, unearned: true };
      queueTrace(placement);
    }
    // 1.7.0: protecting a late lead, the fielding side's best bench glove comes in.
    const logSub = (x: Sub | null, draft: TraceDraft | undefined) => {
      if (!x || !log) return;
      const trace = draft ? finishTrace(draft, snapshot()) : undefined;
      if (trace) trace.defenseAfter = defense();
      emit({ k: 'sub', i: inning, top: !isHome, sub: x.kind, in: x.in, out: x.out, pos: x.pos,
        ...(trace ? { trace: { version: 1, play: trace } } : {}) });
    };
    const defenseSubTrace = beginTrace('substitution');
    logSub(defensiveSub(field, inning, lead(field)), defenseSubTrace);
    // 1.9.8: the pitcher of the half and his line when it began, for an immaculate inning.
    let half0: { app: number; pitches: number; k: number; bf: number } | null = null;
    while (outs < 3 && !over) {
      closePA();
      pitchChange();
      const app = current();
      half0 ??= { app: field.apps.length - 1, pitches: app.line.pitches, k: app.line.k, bf: app.line.bf };
      const p = app.arm,
        pl = app.line;
      // 1.7.0: the batting side's bench, late in a close game: a runner for a slow one, a bat for the man up.
      const runSubTrace = beginTrace('substitution');
      logSub(pinchRun(bat, [bases[1]?.bat, bases[0]?.bat].filter((x): x is number => x !== undefined), inning, lead(bat)), runSubTrace);
      const hitSubTrace = beginTrace('substitution');
      logSub(pinchHit(bat, bat.next, p.throws, inning, lead(bat)), hitSubTrace);
      const batter = bat.lineup[bat.next]!;
      const bl = bat.bat[bat.next]!;
      const fatigue = Math.max(0, pl.pitches - p.pitchLimit) * 0.18;
      // 2.0.28: 클러치, with a runner on second or third (traits.ts).
      const pc = bases[1] || bases[2] ? (p.clutch ?? 0) : 0;
      const stuff = Zr(p.stuff - fatigue + pc),
        command = Zr(p.command - fatigue + pc),
        breaking = Zr(p.breaking - fatigue * 0.5);

      // Stolen base attempt before the pitch: runner on first, second base open.
      const runner1 = bases[0];
      if (runner1 && !bases[1] && outs < 3) {
        const rs = bat.lineup[runner1.bat]!;
        if (rs.speed >= E.steal.minSpeed && r() < inv(logit(E.steal.attempt.base) + E.steal.attempt.speed * Z(rs.speed) + (bat.team.smallBall ? E.smallBall.steal : 0))) {
          const steal = logit(E.steal.success.base) + E.steal.success.speed * Z(rs.speed);
          const ok = r() < inv(steal + E.steal.success.catcher * field.catcherZ);
          const stealTrace = beginTrace('steal');
          activeTrace = stealTrace;
          // 2.0.3: the catcher's line: attempts, runners thrown out, and thrown out above an average arm.
          const cslot = game.balls ? field.lineup.findIndex((x) => x.pos === 'C') : -1;
          if (cslot >= 0) {
            const f = fieldLine(field, cslot);
            f.sba++;
            if (!ok) f.cs++;
            f.csaa += Math.round(((ok ? 0 : 1) - (1 - inv(steal + E.steal.success.catcher * E.fielding.ref.arm))) * 1000);
          }
          bases[0] = null;
          if (ok) {
            bases[1] = runner1;
            bat.bat[runner1.bat]!.sb++;
          } else {
            bat.bat[runner1.bat]!.cs++;
            outs++;
            pl.outs++;
            stealTrace?.retired.add(rs.id);
            if (stealTrace) (stealTrace.attempted ??= new Map()).set(rs.id, 2);
            queueTrace(stealTrace);
            continue;
          }
          queueTrace(stealTrace);
        }
      }
      // Wild pitch: every runner moves up.
      if (runnersOn() > 0 && r() < inv(logit(E.wildPitch.base) + E.wildPitch.command * command)) {
        const wildTrace = beginTrace('wildPitch');
        activeTrace = wildTrace;
        if (bases[2]) {
          score(bases[2], null);
          bases[2] = null;
          if (over) { queueTrace(wildTrace); break; }
        }
        bases[2] = bases[1];
        bases[1] = bases[0];
        bases[0] = null;
        queueTrace(wildTrace);
      }

      // Sacrifice bunt: weak hitter, nobody out, runner on first or second, close game.
      const weak = (batter.contact + batter.power) / 2 < E.sacBunt.maxBatterGrade;
      if (outs === 0 && (bases[0] || bases[1]) && !bases[2] && weak && Math.abs(lead(bat)) <= 2 && r() < E.sacBunt.rate * (bat.team.smallBall ? E.smallBall.bunt : 1)) {
        const buntTrace = beginTrace('pa', bl.id);
        activeTrace = buntTrace;
        buntTrace?.retired.add(bl.id);
        bl.pa++;
        bl.sh++;
        observer(bat)?.appearance(batter,p,bl.pa,{...emptySplit(),pa:1},1,0);
        pl.bf++;
        // 2.0.4: a plate appearance against him too (not an at-bat).
        if (game.balls) ((bat.box.vs ??= {})[`${bl.id}|${pl.id}`] ??= [0, 0, 0, 0, 0, 0, 0])[0]!++;
        pl.pitches += 2;
        pl.outs++;
        outs++;
        if (bases[1]) bases[2] = bases[1];
        bases[1] = bases[0];
        bases[0] = null;
        bat.next = (bat.next + 1) % 9;
        if (log) record({ bl, pl, vsPitcher: p.throws, vsBatter: 'R', before: counts(bl), runs: bat.box.runs, err: field.box.errors, gdp: bl.gdp, rbi: bl.rbi, sit: [], trace: buntTrace }, 'SH');
        continue;
      }

      // 2.0.83: an arm-side pitcher's edge on opposite-side hitters (pitches.ts oppositeFactor).
      const same = batter.bats === 'S' ? 0 : batter.bats === p.throws ? (p.platoon ?? 1) : (p.oppo ?? 0);
      const hb = isHome ? 1 : 0;
      const b = E.batter,
        q = E.pitcher;
      const bc = bases[1] || bases[2] ? (batter.clutch ?? 0) : 0;
      const zc = Zr(batter.contact + bc),
        zp = Zr(batter.power + bc),
        ze = Zr(batter.eye + bc),
        zs = Zr(batter.speed);
      // 2.0.3: the catcher's game-calling, a little on the strikeouts and walks.
      const callZ = game.balls ? field.leadZ : 0;
      // 2.0.17: with the umpires calling the pitches (no ABS, or challenges), the catcher's framing too.
      const frameZ = (game.framing ?? 0) * field.frameZ;
      const pBB = inv(logit(baseRates.bb) + b.bb.eye * ze + b.bb.contact * zc + q.bb.command * command + q.bb.stuff * stuff + E.platoon.bb * same - E.catcher.lead * callZ - E.catcher.frame * frameZ);
      const pHBP = inv(logit(baseRates.hbp) + q.hbp.command * command);
      const pK = inv(logit(baseRates.k) + b.k.contact * zc + b.k.power * zp + b.k.eye * ze + q.k.stuff * stuff + q.k.breaking * breaking + q.k.command * command + E.platoon.k * same + E.catcher.lead * callZ + E.catcher.frame * frameZ);
      const pHR = inv(
        logit(baseRates.hr) + b.hr.power * zp + b.hr.contact * zc + q.hr.stuff * stuff + q.hr.command * command + q.hr.breaking * breaking + E.platoon.hr * same + E.home.hr * hb + parkHr +
          homeRunShift(batter.edge ?? 0) +
          homeRunShift(p.lift ?? 0) * PITCHER_LIFT,
      );

      const hitsFrom = batter.bats === 'S' ? (p.throws === 'L' ? 'R' : 'L') : batter.bats;
      const pa: OpenPa = { bl, pl, vsPitcher: p.throws, vsBatter: hitsFrom, before: counts(bl), runs: bat.box.runs, err: field.box.errors, gdp: bl.gdp, rbi: bl.rbi, ...(bases[1] || bases[2] ? { risp: true } : {}), sit: situationKeys(inning, outs, [!!bases[0], !!bases[1], !!bases[2]], lead(bat)) };
      if(capture) pa.observation={b:batter,p,outs:pl.outs,runners:[]};
      pa.trace = beginTrace('pa', bl.id);
      activeTrace = pa.trace;
      open = pa;
      // 2.0.3: the catcher's plate appearances and the runs his game-calling is worth over them (z × 0.001 a PA).
      if (game.balls) {
        const cslot = field.lineup.findIndex((x) => x.pos === 'C');
        if (cslot >= 0) {
          const f = fieldLine(field, cslot);
          f.cpa++;
          f.lead += Math.round(field.leadZ * 50);
          // 2.0.17: framing, about 0.0032 of a run a plate appearance per z with the umpires calling.
          if (frameZ) f.frame = (f.frame ?? 0) + Math.round(frameZ * 320);
        }
      }
      // 2.0.1: the ball's flight, drawn to fit the play from a stream of its own (battedball.ts).
      const flight = (res: BipResult, aim?: number) => {
        if (!game.balls) return;
        const lefty = hitsFrom === 'L';
        const x = drawBall(res, zp, { pull: batter.pull ?? 0, lift: (batter.lift ?? 0) + (p.lift ?? 0) * PITCHER_LIFT, edge: batter.edge ?? 0 }, lefty, game.balls, aim);
        // 2.0.2: over the fence where it went (a little past it at the least).
        if (x.dist !== undefined && game.layout) {
          const need = clearance(game.layout, x.dir);
          if (x.dist < need + 1) x.dist = Math.round(need + 1 + game.balls() * 6);
        }
        countBall((bl.bip ??= emptyBatted()), x, lefty);
        countBall((pl.bip ??= emptyBatted()), x, lefty);
        pa.ball = x;
        // 2.0.4: where a hit came down, for his spray chart.
        const hit = res === '1B' ? 0 : res === '2B' ? 1 : res === '3B' ? 2 : res === 'HR' ? 3 : -1;
        if (hit >= 0) {
          const carry = x.dist ?? (x.la >= 10 ? Math.min(distanceOf(x.ev, x.la), game.layout ? clearance(game.layout, x.dir) - 2 : 105) : 30 + Math.max(0, x.ev - 110) * 0.45);
          (bl.spray ??= []).push(x.dir, Math.round(carry), hit);
        }
      };
      bl.pa++;
      pl.bf++;
      const u = r();
      let pitches = E.pitches.perPa + normal(r) * E.pitches.noise;
      bat.next = (bat.next + 1) % 9;
      const me: Runner = { bat: (bat.next + 8) % 9, resp: field.apps.length - 1, unearned: false };

      if (u < pBB + pHBP) {
        const hbp = u >= pBB;
        if (hbp) {
          bl.hbp++;
          pl.hbp++;
        } else {
          bl.bb++;
          pl.bb++;
          pitches += E.pitches.bb;
        }
        // Force advance.
        if (bases[0]) {
          if (bases[1]) {
            if (bases[2]) score(bases[2], bl);
            bases[2] = bases[1];
          }
          bases[1] = bases[0];
        }
        bases[0] = me;
      } else if (u < pBB + pHBP + pK) {
        pa.trace?.retired.add(bl.id);
        bl.ab++;
        bl.k++;
        pl.k++;
        pl.outs++;
        outs++;
        pitches += E.pitches.k;
      } else if (u < pBB + pHBP + pK + pHR) {
        bl.ab++;
        bl.h++;
        bl.hr++;
        pl.h++;
        pl.hr++;
        bat.box.hits++;
        flight('HR');
        for (let i = 2; i >= 0; i--) {
          const x = bases[i];
          if (x) score(x, bl);
          bases[i] = null;
        }
        score(me, bl);
      } else {
        // Ball in play.
        bl.ab++;
        const O = E.outs;
        // 2.0.3: the pitcher's tendency too (a sinkerballer's balls on the ground, a riding fastball's in the air).
        const groundShare = O.groundShare + groundShift(batter.edge ?? 0) + groundShift(p.lift ?? 0) * PITCHER_LIFT;
        // 2.0.3 (fielding.ts): whose ball it is — his range and hands bear on it, and he is credited with what he makes
        // of it against a fielder of average range (OAA). Without a batted-ball stream: the nine together, as before.
        const fpos = game.balls ? fielderFor(game.balls, groundShare, batter.pull ?? 0, hitsFrom === 'L') : null;
        // Nobody at that position today (a lineup short of a fielder): the nearest one who is out there.
        const IN = ['3B', 'SS', '2B', '1B'],
          OUT = ['LF', 'CF', 'RF'];
        const near = (pos: string) => (IN.includes(pos) ? IN : OUT);
        let fslot = fpos ? field.lineup.findIndex((x) => x.pos === fpos) : -1;
        if (fpos && fslot < 0) fslot = field.lineup.findIndex((x) => near(fpos).includes(x.pos));
        if (fpos && fslot < 0) fslot = field.lineup.findIndex((x) => x.pos !== 'DH');
        const fielder = fslot >= 0 ? field.lineup[fslot]! : null;
        if (pa.trace && fielder && fielder.pos !== 'DH') pa.trace.fielder = { id: fielder.id, pos: fielder.pos };
        const aim = fpos ? FIELDER_DIR[fpos] : undefined;
        const outfielder = fpos === 'LF' || fpos === 'CF' || fpos === 'RF';
        const errBase = logit(E.errorPerBip);
        const pErr = inv(errBase + E.fielding.error * (fielder ? 0.7 * Z(fielder.hands ?? fielder.defense) + 0.3 * field.handsZ : field.handsZ));
        const R = E.fielding.ref;
        const pErr0 = inv(errBase + E.fielding.error * (fielder ? 0.7 * R.hands + 0.3 * field.handsZ : field.handsZ));
        const hitBase =
          logit(baseRates.babip) + b.babip.contact * zc + b.babip.speed * zs + q.babip.stuff * stuff + q.babip.breaking * breaking + E.platoon.babip * same + E.home.babip * hb + parkBabip;
        // Range runs higher than the old 수비 grade (speed goes into it): counted from the regulars' average of each.
        const shift = R.range - E.fielding.defense;
        const pHit = inv(hitBase + E.fielding.babip * ((fielder ? 0.5 * Z(fielder.range ?? fielder.defense) + 0.5 * field.fieldZ : field.fieldZ) - shift));
        const pHit0 = inv(hitBase + E.fielding.babip * ((fielder ? 0.5 * R.range + 0.5 * field.fieldZ : field.fieldZ) - shift));
        const credit = (made: boolean, error = false) => {
          if (!fielder) return;
          observer(field)?.defense(fielder,(1-pErr)*(1-pHit),made,error);
          const f = fieldLine(field, fslot);
          f.ch++;
          if (error) f.e++;
          if (made) f.po++;
          f.oaa += Math.round(((made ? 1 : 0) - (1 - pErr0) * (1 - pHit0)) * 1000);
        };
        // An outfielder's arm on the runners' extra base, and the runs it saved against an average arm.
        const armZ = fielder && outfielder ? Z(fielder.arm ?? fielder.defense) : 0;
        const held = (base: number) => {
          if (baseRates.advance !== 1) base += Math.log(baseRates.advance);
          const p = inv(base + E.fielding.arm * armZ);
          if (fielder && outfielder) fieldLine(field, fslot).arm += Math.round((inv(base + E.fielding.arm * R.arm) - p) * 250);
          return p;
        };
        if (r() < pErr) {
          credit(false, true);
          field.box.errors++;
          errorOuts++;
          me.unearned = true;
          flight('E', aim);
          // Runs that score because of the error are unearned.
          if (bases[2]) score({ ...bases[2], unearned: true }, null);
          bases[2] = bases[1];
          bases[1] = bases[0];
          bases[0] = me;
        } else {
          if (r() < pHit) {
            if(pa.observation)pa.observation.runners=bases.flatMap((x,i)=>x&&i<2?[{id:bat.bat[x.bat]!.id,from:i+1,runs:bat.bat[x.bat]!.r,line:bat.bat[x.bat]!}]:[]);
            credit(false);
            bl.h++;
            pl.h++;
            bat.box.hits++;
            const T = E.hitTypes;
            const pTriple = inv(logit(T.triple.base) + T.triple.speed * zs + T.triple.power * zp);
            const pDouble = inv(logit(T.double.base) + T.double.power * zp + T.double.speed * zs);
            const v = r();
            const A = E.advance;
            flight(v < pTriple ? '3B' : v < pTriple + pDouble ? '2B' : '1B', aim);
            if (v < pTriple) {
              bl.t++;
              for (let i = 2; i >= 0; i--) {
                const x = bases[i];
                if (x) score(x, bl);
                bases[i] = null;
              }
              bases[2] = me;
            } else if (v < pTriple + pDouble) {
              bl.d++;
              if (bases[2]) score(bases[2], bl);
              if (bases[1]) score(bases[1], bl);
              bases[2] = null;
              bases[1] = null;
              const first = bases[0];
              bases[0] = null;
              if (first) {
                const rsp = bat.lineup[first.bat]!.speed;
                if (r() < held(logit(A.firstScoresOnDouble.base) + A.firstScoresOnDouble.speed * Z(rsp))) score(first, bl);
                else bases[2] = first;
              }
              bases[1] = me;
            } else {
              if (bases[2]) score(bases[2], bl);
              bases[2] = null;
              const second = bases[1],
                first = bases[0];
              bases[1] = null;
              bases[0] = null;
              if (second) {
                const rsp = bat.lineup[second.bat]!.speed;
                if (r() < held(logit(A.secondScoresOnSingle.base) + A.secondScoresOnSingle.speed * Z(rsp) - (outs === 2 ? -0.8 : 0))) score(second, bl);
                else bases[2] = second;
              }
              if (first) {
                const rsp = bat.lineup[first.bat]!.speed;
                if (!bases[2] && r() < held(logit(A.firstToThirdOnSingle.base) + A.firstToThirdOnSingle.speed * Z(rsp))) bases[2] = first;
                else bases[1] = first;
              }
              bases[0] = me;
            }
          } else {
            // Out in play: on the ground when an infielder made it (2.0.3), else drawn as before.
            pa.trace?.retired.add(bl.id);
            credit(true);
            pitches -= 0.4;
            const ground = fpos ? !outfielder : r() < groundShare;
            flight(ground ? 'GO' : 'FO', aim);
            if (ground) {
              if (bases[0] && outs < 2 && r() < inv(logit(O.doublePlay.base) + O.doublePlay.speed * zs)) {
                bl.gdp++;
                pl.outs += 2;
                outs += 2;
                pa.trace?.retired.add(bat.bat[bases[0].bat]!.id);
                bases[0] = null;
                if (outs < 3) {
                  // Lead runners move up on the double play; a run from third scores with fewer than 3 outs.
                  if (bases[2]) {
                    score(bases[2], null);
                    bases[2] = null;
                  }
                  if (bases[1]) {
                    bases[2] = bases[1];
                    bases[1] = null;
                  }
                }
              } else {
                pl.outs++;
                outs++;
                if (outs < 3) {
                  if (bases[2] && (bases[1] && bases[0] ? true : r() < O.groundScoreFromThird)) {
                    score(bases[2], bl);
                    bases[2] = null;
                  }
                  if (bases[1] && !bases[2]) {
                    bases[2] = bases[1];
                    bases[1] = null;
                  }
                  if (bases[0] && !bases[1]) {
                    bases[1] = bases[0];
                    bases[0] = null;
                  }
                }
              }
            } else {
              pl.outs++;
              outs++;
              if (outs < 3 && bases[2] && r() < inv(logit(O.sacFly.base) + O.sacFly.speed * Z(bat.lineup[bases[2].bat]!.speed))) {
                bl.ab--;
                bl.sf++;
                score(bases[2], bl);
                bases[2] = null;
              }
              if (outs < 3 && bases[1] && !bases[2] && r() < O.flyAdvanceSecond) {
                bases[2] = bases[1];
                bases[1] = null;
              }
            }
          }
        }
      }
      pl.pitches += Math.max(1, Math.round(pitches));
    }
    closePA();
    if (half0 && outs === 3 && field.apps.length - 1 === half0.app) {
      const l = current().line;
      if (l.k - half0.k === 3 && l.bf - half0.bf === 3 && l.pitches - half0.pitches === 9) (field.box.immaculate ??= []).push({ pitcher: l.id, inning });
    }
    return runsThisHalf;
  }

  while (!over) {
    inning++;
    away.box.lineScore.push(halfInning(away, home, false));
    // 2.0.59: rain calls it after the top half.
    if (game.stopAfter?.top && inning >= game.stopAfter.inning) break;
    if (inning >= regulation && (home.box.runs > away.box.runs || (game.homeTieClinches && maxInnings !== null && inning >= maxInnings && home.box.runs === away.box.runs))) {
      break; // home team does not bat in the bottom half
    }
    home.box.lineScore.push(halfInning(home, away, true));
    if (over) break;
    if (game.stopAfter && inning >= game.stopAfter.inning) break;
    if (inning >= regulation && home.box.runs !== away.box.runs) break;
    if (maxInnings !== null && inning >= maxInnings) break;
  }

  if (log && pendingTraces.length && log.length) {
    const last = log[log.length - 1]!;
    last.trace = { ...last.trace, version: 1, after: pendingTraces.splice(0) };
  }
  const result: GameOut['result'] = home.box.runs > away.box.runs ? 'home' : away.box.runs > home.box.runs ? 'away' : 'tie';
  for (const s of [home, away]) {
    const last = s.apps[s.apps.length - 1]!;
    last.exitLead = lead(s);
  }
  // A game called after five innings or less: four innings make a starter's win (official scoring).
  if (result !== 'tie' && state.goAhead) decide(result === 'home' ? home : away, result === 'home' ? away : home, state.goAhead, game.stopAfter && inning <= 5 ? 12 : 15);
  for (const s of [home, away]) {
    const sp = s.apps[0]!.line;
    if (sp.outs >= 18 && sp.er <= 3) sp.qs = 1;
    if (s.apps.length === 1) sp.cg = 1;
    s.box.batting = s.lines;
    s.box.pitching = s.apps.map((a) => a.line);
  }
  return { gameId: game.gameId, innings: inning, home: home.box, away: away.box, result,
    ...(observations?{observed:{v:1 as const,home:observations.home.finish(home.box,away.box),away:observations.away.finish(away.box,home.box)}}:{}) };
}

/** Wins, losses, saves and holds (simplified official scoring). */
function decide(winner: Side, loser: Side, goAhead: { winnerApp: number; loserApp: number }, starterOuts = 15) {
  let w = goAhead.winnerApp;
  // A starter needs five innings for the win; otherwise it goes to the reliever who got the most outs.
  if (w === 0 && winner.apps[0]!.line.outs < starterOuts && winner.apps.length > 1) {
    w = 1;
    for (let i = 2; i < winner.apps.length; i++) if (winner.apps[i]!.line.outs > winner.apps[w]!.line.outs) w = i;
  }
  winner.apps[w]!.line.w = 1;
  loser.apps[goAhead.loserApp]!.line.l = 1;

  // Save: finished the win without being the winner, never gave up the lead, and entered with a lead of
  // three or less and got three outs, or with the tying run on base/at bat/on deck, or pitched three innings.
  const finisher = winner.apps.length - 1;
  const tyingRunClose = (a: Appearance) => a.entryLead <= a.entryRunners + 2;
  const saveSituation = (a: Appearance) => a.entryLead > 0 && (a.entryLead <= 3 || tyingRunClose(a));
  const fin = winner.apps[finisher]!;
  if (finisher !== w && finisher > 0 && fin.entryLead > 0 && fin.minLead > 0 && ((fin.entryLead <= 3 && fin.line.outs >= 3) || tyingRunClose(fin) || fin.line.outs >= 9))
    fin.line.sv = 1;
  for (const s of [winner, loser]) {
    s.apps.forEach((a, i) => {
      if (i === 0 || a.line.w || a.line.l || a.line.sv) return;
      if (s === winner && i === finisher) return;
      if (saveSituation(a) && a.line.outs >= 1 && a.minLead > 0 && a.exitLead > 0) a.line.hld = 1;
    });
  }
}
