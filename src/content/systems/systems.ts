/* Six light systems borrowed from other games (club-content foundation; the user chose these for adding without
   slowing the game): season policy cards, board event cards, the club museum, the trade-deadline window, the season
   highlight reel and the player relations graph. Each is a small data model and a pure rule here; C6 connects them.

   Cost to the game: none of them runs per pitch. Policies and museum checks run once a winter or once a game day over
   data the game already keeps; the deadline window is a few extra AI trade rounds on three days; the reel reads the
   play log the 3D relay already stores; the graph is built when its screen opens.

   None of them may contradict what the game already does (the user's rule):
   - Tactics belong to the manager (staff.ts ManagerStyle) and the lineup card; policy cards are the front office's
     choices only (spending, development, the market, the fans), never how the team plays a game.
   - Owner events come through ownerask.ts, which an independent club does not get; those clubs see only the city's
     and the fans' events. Taking money out of the fund for the owner already exists (sweep.ts, spending.ts gift), so
     no card repeats it.
   - The trade deadline is the league's own date (rules().trade.deadline) and the AI's trade rounds are trade.ts's
     (TRADES.ai); the window only shows the last three days in parts and asks the same AI more often. The date and the
     rules do not move.
   - The clubhouse mood is views.ts `clubhouse` (display only). The relations graph shows what a trade cuts and warns;
     it adds no new mood to the simulation.
   - The museum reads the records the game keeps (feats.ts, milestones.ts, awards.ts, legacy.ts); what it adds is the
     museum building's own effect (campus). */
import { k } from '../../i18n/index';

// 1. Season policy cards (Civilization's policy slots) ---------------------------------------------------------------
export interface PolicyCard {
  id: string;
  label: string;
  plus: string[];
  minus: string[];
  /** Effects the simulation reads (C6). */
  effects: Partial<Record<'defense.positioning' | 'growth.young' | 'fanExpectation' | 'attendance' | 'localFondness' | 'foreignCandidates' | 'veteranMood' | 'boardPressure' | 'upkeep' | 'ticketPrice' | 'prospectTradeValue', number>>;
  /** A facility, equipment or nothing. */
  needs?: { building?: string; equipment?: string };
}

export const POLICY_SLOTS = 3;
/** Changing a card in season costs board trust (once a season at most). */
export const POLICY_SWAP_TRUST = 8;

export const POLICIES: readonly PolicyCard[] = [
  { id: 'dataBall', label: k('port.content.policy.dataBall'), plus: [k('port.content.policy.dataBall.plus1')], minus: [k('port.content.policy.veteranMood')], effects: { 'defense.positioning': 0.03, veteranMood: -3 }, needs: { equipment: 'parkRadar' } },
  { id: 'youthFirst', label: k('port.content.policy.youthFirst'), plus: [k('port.content.policy.youthFirst.plus1')], minus: [k('port.content.policy.fanExpect10'), k('port.content.policy.boardPressure')], effects: { 'growth.young': 0.05, fanExpectation: -10, boardPressure: 5 } },
  { id: 'hometown', label: k('port.content.policy.hometown'), plus: [k('port.content.policy.hometown.plus1'), k('port.content.policy.attendance3')], minus: [k('port.content.policy.hometown.minus1')], effects: { localFondness: 1, attendance: 0.03, foreignCandidates: -1 }, needs: { building: 'academy' } },
  { id: 'winNow', label: k('port.content.policy.winNow'), plus: [k('port.content.policy.winNow.plus1')], minus: [k('port.content.policy.winNow.minus1')], effects: { prospectTradeValue: 0.05, 'growth.young': -0.03 } },
  { id: 'austerity', label: k('port.content.policy.austerity'), plus: [k('port.content.policy.austerity.plus1')], minus: [k('port.content.policy.fanExpect5'), k('port.content.policy.veteranMood')], effects: { upkeep: -0.1, fanExpectation: -5, veteranMood: -2 } },
  { id: 'fanFirst', label: k('port.content.policy.fanFirst'), plus: [k('port.content.policy.fanFirst.plus1')], minus: [k('port.content.policy.fanFirst.minus1')], effects: { attendance: 0.03, ticketPrice: -0.04 } },
];

// 2. Board event cards (Reigns) --------------------------------------------------------------------------------------
export interface BoardEvent {
  id: string;
  /** When it can come: a phase and a condition the caller checks. */
  when: 'winter' | 'season' | 'any';
  /** From the owner (ownerask.ts): never for an independent club. */
  owner: boolean;
  condition?: 'losingStreak' | 'topOfTable' | 'bigFund' | 'stadiumFull' | 'starUnhappy';
  text: string;
  options: [BoardOption, BoardOption];
}
export interface BoardOption {
  label: string;
  effects: Partial<Record<'board' | 'fans' | 'industry' | 'fund' | 'gate' | 'goodwill', number>>;
}

export const BOARD_EVENTS: readonly BoardEvent[] = [
  { id: 'groupEvent', when: 'season', owner: true, text: k('port.content.board.groupEvent'), options: [{ label: k('port.content.board.groupEvent.a'), effects: { board: 8, gate: -12_000, fans: -3 } }, { label: k('port.content.board.groupEvent.b'), effects: { board: -6, fans: 2 } }] },
  { id: 'managerHeat', when: 'season', owner: true, condition: 'losingStreak', text: k('port.content.board.managerHeat'), options: [{ label: k('port.content.board.managerHeat.a'), effects: { board: -8, industry: 3 } }, { label: k('port.content.board.managerHeat.b'), effects: { board: 4, industry: -2 } }] },
  { id: 'sponsorNight', when: 'season', owner: true, text: k('port.content.board.sponsorNight'), options: [{ label: k('port.content.board.sponsorNight.a'), effects: { board: 5, fans: -1 } }, { label: k('port.content.board.sponsorNight.b'), effects: { board: -3 } }] },
  { id: 'fanPetition', when: 'winter', owner: false, condition: 'starUnhappy', text: k('port.content.board.fanPetition'), options: [{ label: k('port.content.board.fanPetition.a'), effects: { fans: 4, industry: -1 } }, { label: k('port.content.board.fanPetition.b'), effects: { fans: -4, industry: 2 } }] },
  { id: 'ticketPrice', when: 'winter', owner: true, condition: 'stadiumFull', text: k('port.content.board.ticketPrice'), options: [{ label: k('port.content.board.ticketPrice.a'), effects: { gate: 0.06, fans: -5 } }, { label: k('port.content.board.ticketPrice.b'), effects: { fans: 4, board: -3 } }] },
  { id: 'cityAsk', when: 'any', owner: false, text: k('port.content.board.cityAsk'), options: [{ label: k('port.content.board.cityAsk.a'), effects: { goodwill: 5, fans: 2 } }, { label: k('port.content.board.cityAsk.b'), effects: { goodwill: -3 } }] },
];

// 3. Club museum (a collection) --------------------------------------------------------------------------------------
export interface Exhibit {
  id: string;
  label: string;
  /** What earns it, checked against records the game keeps (feats.ts, milestones.ts, awards.ts, legacy.ts). */
  trigger: { kind: 'feat'; feat: 'noHitter' | 'cycle' | 'perfect' | 'fourHomers' | 'walkOff' } | { kind: 'milestone'; stat: 'hr' | 'hits' | 'wins' | 'saves' | 'k'; at: number } | { kind: 'title' } | { kind: 'retiredNumber' } | { kind: 'award'; award: 'mvp' | 'rookie' | 'cyYoung' };
  rarity: 1 | 2 | 3;
}

export const EXHIBITS: readonly Exhibit[] = [
  { id: 'firstTitle', label: k('port.content.exhibit.firstTitle'), trigger: { kind: 'title' }, rarity: 3 },
  { id: 'noHitBall', label: k('port.content.exhibit.noHitBall'), trigger: { kind: 'feat', feat: 'noHitter' }, rarity: 3 },
  { id: 'perfectGlove', label: k('port.content.exhibit.perfectGlove'), trigger: { kind: 'feat', feat: 'perfect' }, rarity: 3 },
  { id: 'cycleBat', label: k('port.content.exhibit.cycleBat'), trigger: { kind: 'feat', feat: 'cycle' }, rarity: 2 },
  { id: 'walkOffHelmet', label: k('port.content.exhibit.walkOffHelmet'), trigger: { kind: 'feat', feat: 'walkOff' }, rarity: 1 },
  { id: 'hr300', label: k('port.content.exhibit.hr300'), trigger: { kind: 'milestone', stat: 'hr', at: 300 }, rarity: 2 },
  { id: 'hits2000', label: k('port.content.exhibit.hits2000'), trigger: { kind: 'milestone', stat: 'hits', at: 2000 }, rarity: 2 },
  { id: 'wins100', label: k('port.content.exhibit.wins100'), trigger: { kind: 'milestone', stat: 'wins', at: 100 }, rarity: 1 },
  { id: 'mvpTrophy', label: k('port.content.exhibit.mvpTrophy'), trigger: { kind: 'award', award: 'mvp' }, rarity: 2 },
  { id: 'retired', label: k('port.content.exhibit.retired'), trigger: { kind: 'retiredNumber' }, rarity: 3 },
];

/** Events this club can get: an independent club has no owner. */
export const eventsFor = (independent: boolean) => BOARD_EVENTS.filter((e) => !independent || !e.owner);

/** Display slots by museum level (campus building `museum`), and what a full room adds. */
export const MUSEUM_SLOTS = [0, 8, 20] as const;
export const exhibitValue = (rarities: number[]) => rarities.reduce((t, r) => t + r, 0) * 0.002; // attendance share

// 4. The trade deadline window (Football Manager's deadline day) ----------------------------------------------------
export interface DeadlineWindow {
  /** Days before the league's deadline (rules().trade.deadline) it opens, and how many of trade.ts's AI rounds a day. */
  days: number;
  roundsPerDay: number;
  /** An offer lasts this many rounds unanswered, then it lapses. */
  ttl: number;
}
export const DEADLINE: DeadlineWindow = { days: 3, roundsPerDay: 4, ttl: 2 };

export interface DeadlineOffer { id: string; from: string; round: number; give: string[]; want: string[] }
/** Offers still open at `round` (the screen's clock). */
export const openOffers = (offers: DeadlineOffer[], round: number, answered: Set<string>) =>
  offers.filter((o) => !answered.has(o.id) && round >= o.round && round < o.round + DEADLINE.ttl);

// 5. The season highlight reel ------------------------------------------------------------------------------------
export interface PlayMoment {
  gameId: string;
  date: string;
  /** Win probability added (0–1) by the play, from the game log; the relay trace replays it. */
  wpa?: number;
  /** Recorded-run fallback only when the source has no win-probability model. Never displayed as WPA. */
  impact?: number;
  kind: 'walkOff' | 'homeRun' | 'strikeout' | 'catch' | 'doublePlay' | 'other';
  postseason: boolean;
  mine: boolean;
}
/** The five biggest moments of ours: postseason plays count half again, walk-offs and catches a little more. */
export function reelOf(moments: PlayMoment[], n = 5): PlayMoment[] {
  const score = (m: PlayMoment) => Math.abs(m.wpa??m.impact??0) * (m.postseason ? 1.5 : 1) * (m.kind === 'walkOff' ? 1.3 : m.kind === 'catch' ? 1.15 : 1);
  return moments.filter((m) => m.mine).sort((a, b) => score(b) - score(a) || a.date.localeCompare(b.date) || a.gameId.localeCompare(b.gameId)).slice(0, n);
}

// 6. The player relations graph (Crusader Kings) -----------------------------------------------------------------
export type Tie = 'father' | 'brother' | 'twin' | 'rival' | 'mentor' | 'teammate' | 'friend';
export interface Edge { a: string; b: string; tie: Tie; strength: number }
/** Built from data the game keeps: family.ts ties, rivals.ts, captains and mentors (life.ts senior's advice), years together. */
export interface GraphSources {
  family: { a: string; b: string; tie: 'father' | 'brother' | 'twin' }[];
  rivals: { a: string; b: string }[];
  mentors: { senior: string; junior: string }[];
  together: { a: string; b: string; seasons: number }[];
}
export function relationGraph(src: GraphSources): Edge[] {
  const out: Edge[] = [];
  for (const f of src.family) out.push({ a: f.a, b: f.b, tie: f.tie, strength: 1 });
  for (const r of src.rivals) out.push({ a: r.a, b: r.b, tie: 'rival', strength: 0.8 });
  for (const m of src.mentors) out.push({ a: m.senior, b: m.junior, tie: 'mentor', strength: 0.7 });
  for (const t of src.together) if (t.seasons >= 4) out.push({ a: t.a, b: t.b, tie: t.seasons >= 7 ? 'friend' : 'teammate', strength: Math.min(1, t.seasons / 10) });
  return out;
}
/** How a trade lands in the clubhouse: the ties it cuts (negative). Display only: the screen warns before the user
    confirms and the news may mention it; the simulation's clubhouse is views.ts `clubhouse`, unchanged. */
export const tradeShock = (edges: Edge[], leaving: string, staying: Set<string>) =>
  edges.filter((e) => (e.a === leaving && staying.has(e.b)) || (e.b === leaving && staying.has(e.a))).reduce((t, e) => t - e.strength * (e.tie === 'rival' ? -0.3 : 1), 0);
