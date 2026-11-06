/* Six light systems borrowed from other games (club-content foundation; the user chose these for adding without
   slowing the game): season policy cards, board event cards, the club museum, the trade-deadline window, the season
   highlight reel and the player relations graph. Each is a small data model and a pure rule here; C6 connects them.

   Cost to the game: none of them runs per pitch. Policies and museum checks run once a winter or once a game day over
   data the game already keeps; the deadline window is a few extra AI trade rounds on three days; the reel reads the
   play log the 3D relay already stores; the graph is built when its screen opens. */

// 1. Season policy cards (Civilization's policy slots) ---------------------------------------------------------------
export interface PolicyCard {
  id: string;
  label: string;
  plus: string[];
  minus: string[];
  /** Effects the simulation reads (C6). */
  effects: Partial<Record<'defense.positioning' | 'growth.young' | 'fanExpectation' | 'attendance' | 'localFondness' | 'foreignCandidates' | 'veteranMood' | 'boardPressure' | 'stealAttempts' | 'bullpenUse' | 'payrollFlex', number>>;
  /** A facility, equipment or nothing. */
  needs?: { building?: string; equipment?: string };
}

export const POLICY_SLOTS = 3;
/** Changing a card in season costs board trust (once a season at most). */
export const POLICY_SWAP_TRUST = 8;

export const POLICIES: readonly PolicyCard[] = [
  { id: 'dataBall', label: '데이터 야구', plus: ['수비 위치 +3%'], minus: ['베테랑 불만'], effects: { 'defense.positioning': 0.03, veteranMood: -3 }, needs: { equipment: 'parkRadar' } },
  { id: 'youthFirst', label: '유망주 우선', plus: ['24세 이하 성장 +5%'], minus: ['팬 기대 −10', '이사회 압박'], effects: { 'growth.young': 0.05, fanExpectation: -10, boardPressure: 5 } },
  { id: 'hometown', label: '지역 밀착', plus: ['연고 출신 인기 두 배', '관중 +3%'], minus: ['외국인 후보 −1'], effects: { localFondness: 1, attendance: 0.03, foreignCandidates: -1 }, needs: { building: 'academy' } },
  { id: 'smallBall', label: '스몰볼', plus: ['도루 시도 +30%'], minus: ['장타 가치 하락'], effects: { stealAttempts: 0.3 } },
  { id: 'bullpenGame', label: '불펜 야구', plus: ['불펜 기용 확대'], minus: ['불펜 피로 누적'], effects: { bullpenUse: 0.15 } },
  { id: 'winNow', label: '윈 나우', plus: ['연봉 상한 여유 +5%(이사회 승인)'], minus: ['유망주 성장 −3%'], effects: { payrollFlex: 0.05, 'growth.young': -0.03 } },
];

// 2. Board event cards (Reigns) --------------------------------------------------------------------------------------
export interface BoardEvent {
  id: string;
  /** When it can come: a phase and a condition the caller checks. */
  when: 'winter' | 'season' | 'any';
  condition?: 'losingStreak' | 'topOfTable' | 'bigFund' | 'stadiumFull' | 'starUnhappy';
  text: string;
  options: [BoardOption, BoardOption];
}
export interface BoardOption {
  label: string;
  effects: Partial<Record<'board' | 'fans' | 'industry' | 'fund' | 'gate' | 'goodwill', number>>;
}

export const BOARD_EVENTS: readonly BoardEvent[] = [
  { id: 'groupEvent', when: 'season', text: '그룹 행사로 다음 홈경기 좌석 300석을 비워 달라는 요청', options: [{ label: '받아들인다', effects: { board: 8, gate: -12_000, fans: -3 } }, { label: '정중히 거절한다', effects: { board: -6, fans: 2 } }] },
  { id: 'managerHeat', when: 'season', condition: 'losingStreak', text: '연패가 길어지자 감독 경질을 검토하라는 지시', options: [{ label: '감독을 믿는다', effects: { board: -8, industry: 3 } }, { label: '코치진 일부를 바꾼다', effects: { board: 4, industry: -2 } }] },
  { id: 'dividend', when: 'winter', condition: 'bigFund', text: '쌓인 구단 자금 일부를 모기업 배당으로 돌리자는 제안', options: [{ label: '배당한다(자금 −10%)', effects: { board: 10, fund: -0.1 } }, { label: '재투자를 설득한다', effects: { board: -5, fans: 2 } }] },
  { id: 'ticketPrice', when: 'winter', condition: 'stadiumFull', text: '매진이 이어지니 입장권 가격을 올리자는 의견', options: [{ label: '10% 인상', effects: { gate: 0.06, fans: -5 } }, { label: '동결', effects: { fans: 4, board: -3 } }] },
  { id: 'cityAsk', when: 'any', text: '시청이 지역 축제에 선수단 참석을 요청', options: [{ label: '참석한다', effects: { goodwill: 5, fans: 2 } }, { label: '훈련 일정상 사양', effects: { goodwill: -3 } }] },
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
  { id: 'firstTitle', label: '첫 우승 유니폼', trigger: { kind: 'title' }, rarity: 3 },
  { id: 'noHitBall', label: '노히터 마지막 공', trigger: { kind: 'feat', feat: 'noHitter' }, rarity: 3 },
  { id: 'perfectGlove', label: '퍼펙트게임 글러브', trigger: { kind: 'feat', feat: 'perfect' }, rarity: 3 },
  { id: 'cycleBat', label: '사이클링 히트 배트', trigger: { kind: 'feat', feat: 'cycle' }, rarity: 2 },
  { id: 'walkOffHelmet', label: '끝내기 헬멧', trigger: { kind: 'feat', feat: 'walkOff' }, rarity: 1 },
  { id: 'hr300', label: '통산 300홈런 공', trigger: { kind: 'milestone', stat: 'hr', at: 300 }, rarity: 2 },
  { id: 'hits2000', label: '통산 2,000안타 배트', trigger: { kind: 'milestone', stat: 'hits', at: 2000 }, rarity: 2 },
  { id: 'wins100', label: '통산 100승 모자', trigger: { kind: 'milestone', stat: 'wins', at: 100 }, rarity: 1 },
  { id: 'mvpTrophy', label: 'MVP 트로피 복제품', trigger: { kind: 'award', award: 'mvp' }, rarity: 2 },
  { id: 'retired', label: '영구결번 액자', trigger: { kind: 'retiredNumber' }, rarity: 3 },
];

/** Display slots by museum level (campus building `museum`), and what a full room adds. */
export const MUSEUM_SLOTS = [0, 8, 20] as const;
export const exhibitValue = (rarities: number[]) => rarities.reduce((t, r) => t + r, 0) * 0.002; // attendance share

// 4. The trade deadline window (Football Manager's deadline day) ----------------------------------------------------
export interface DeadlineWindow {
  /** Days before the deadline it opens (inclusive), and offers per day the AI may make. */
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
  wpa: number;
  kind: 'walkOff' | 'homeRun' | 'strikeout' | 'catch' | 'doublePlay' | 'other';
  postseason: boolean;
  mine: boolean;
}
/** The five biggest moments of ours: postseason plays count half again, walk-offs and catches a little more. */
export function reelOf(moments: PlayMoment[], n = 5): PlayMoment[] {
  const score = (m: PlayMoment) => Math.abs(m.wpa) * (m.postseason ? 1.5 : 1) * (m.kind === 'walkOff' ? 1.3 : m.kind === 'catch' ? 1.15 : 1);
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
/** How a trade lands in the clubhouse: the ties it cuts (negative) — the screen warns before the user confirms. */
export const tradeShock = (edges: Edge[], leaving: string, staying: Set<string>) =>
  edges.filter((e) => (e.a === leaving && staying.has(e.b)) || (e.b === leaving && staying.has(e.a))).reduce((t, e) => t - e.strength * (e.tie === 'rival' ? -0.3 : 1), 0);
