/* Where the club's fund can go (club-content foundation), beside today's spending.ts (the bonus, the charter) and
   the facilities. Each investment pays back in its own way, so a large fund becomes a choice:

   - asset: bought once, upkeep after, an effect for as long as it is kept (the club's own plane)
   - subscription: a yearly fee for as long as it runs (an overseas scouting service)
   - insurance: a yearly premium, money back only when the bad thing happens
   - stake: a share of a business, paying a dividend linked to the club's own numbers (attendance, wins)
   - commercial: a one-off project with an uncertain return (a limited jersey drop)
   - community: goodwill with the city and the fans; returns come slowly through prospects and attendance

   It must not contradict what the fund already buys (league/spending.ts, schools.ts, facilities.ts):
   - 구단 독립 stays the one way to own the club (a single payment by the owner's kind); there are no partial stakes here.
   - The club's jet replaces the season's charter (spending.ts charterShare) instead of stacking on it: with the jet the
     charter is not offered, and the road toll's cut never passes the charter's half (catalog.ts EFFECT_CAPS).
   - The fan day (spending.ts fanDay) and the high-school sponsorship (schools.ts) stay as they are; nothing here
     repeats them (no charity day, no prospect bonus from a donation).
   - A purchase is entered in the ledger as `capital`, as facilities and city investments are, so the owner's season
     verdict does not count it as running cost; premiums, fees and dividends are running items.
   - An independent club has no owner: anything that moves the owner's trust does nothing there.

   Amounts are 만 원 (KBO); another league scales them by its profile in C3. Returns marked `random` draw from the
   club's own stream at the winter's settlement (C3 names the stream; no draw in any existing stream moves). */

export type InvestmentKind = 'asset' | 'subscription' | 'insurance' | 'stake' | 'commercial' | 'community';

export interface Investment {
  id: string;
  kind: InvestmentKind;
  label: string;
  /** Paid at once. */
  cost: number;
  /** Paid each season after (premiums and fees too). */
  upkeep: number;
  /** What it returns; the simulation reads it in C3. */
  returns: {
    /** A fixed amount a season. */
    fixed?: number;
    /** A share of a revenue line. */
    revenue?: Partial<Record<'gate' | 'merch' | 'concessions' | 'sponsor' | 'broadcast', number>>;
    /** A dividend: base × (attendance this season ÷ last season). */
    dividend?: number;
    /** An effect on the team. */
    effects?: Partial<Record<'fatigue.road' | 'injury.length' | 'scouting.foreign' | 'scouting.amateur' | 'fanInterest' | 'goodwill', number>>;
    /** Pays out only on an event (insurance): share of the salary lost. */
    cover?: { event: 'longInjury' | 'rainout' | 'stadiumDamage'; share: number };
    random?: { low: number; high: number };
  };
  /** Seasons until it starts to return. */
  lead: number;
  /** Shown in the screen: rough payback in seasons (game estimate), or null when it is not about money. */
  payback: number | null;
  /** Only for an independent club; or what it takes the place of in spending.ts. */
  needs?: 'independent';
  replaces?: 'charter';
  repeatable?: boolean;
}

export const INVESTMENTS: readonly Investment[] = [
  // Assets
  { id: 'clubJet', kind: 'asset', label: '구단 전용기', cost: 1_600_000, upkeep: 60_000, lead: 1, payback: null, replaces: 'charter', returns: { effects: { 'fatigue.road': -0.5 } } },
  { id: 'clubBuses', kind: 'asset', label: '구단 버스 3대(1·2군)', cost: 120_000, upkeep: 10_000, lead: 0, payback: null, returns: { effects: { 'fatigue.road': -0.1 } } },
  { id: 'solarRoof', kind: 'asset', label: '구장 태양광·LED 조명 교체', cost: 180_000, upkeep: 2_000, lead: 1, payback: 9, returns: { fixed: 20_000, effects: { goodwill: 2 } } },
  { id: 'trainingSite', kind: 'asset', label: '전지훈련장 장기 임대(따뜻한 지역)', cost: 300_000, upkeep: 15_000, lead: 1, payback: null, returns: { effects: { 'injury.length': -0.03 } } },
  // Subscriptions
  { id: 'overseasReports', kind: 'subscription', label: '해외 리그 스카우팅 리포트', cost: 0, upkeep: 60_000, lead: 0, payback: null, returns: { effects: { 'scouting.foreign': 0.25 } } },
  { id: 'agencyNetwork', kind: 'subscription', label: '에이전시 네트워크 계약', cost: 20_000, upkeep: 30_000, lead: 0, payback: null, returns: { effects: { 'scouting.foreign': 0.1 } } },
  { id: 'medicalPartner', kind: 'subscription', label: '스포츠 의학 전문병원 제휴', cost: 0, upkeep: 40_000, lead: 0, payback: null, returns: { effects: { 'injury.length': -0.06 } } },
  { id: 'amateurLeague', kind: 'subscription', label: '아마추어 대회 영상 플랫폼', cost: 0, upkeep: 15_000, lead: 0, payback: null, returns: { effects: { 'scouting.amateur': 0.1 } } },
  // Insurance
  { id: 'injuryCover', kind: 'insurance', label: '장기계약 선수 부상 보험', cost: 0, upkeep: 90_000, lead: 0, payback: null, returns: { cover: { event: 'longInjury', share: 0.5 } } },
  { id: 'rainCover', kind: 'insurance', label: '우천 취소 흥행 보험', cost: 0, upkeep: 15_000, lead: 0, payback: null, returns: { cover: { event: 'rainout', share: 0.7 } } },
  { id: 'propertyCover', kind: 'insurance', label: '구장 시설물 종합 보험', cost: 0, upkeep: 10_000, lead: 0, payback: null, returns: { cover: { event: 'stadiumDamage', share: 0.9 } } },
  // Stakes
  { id: 'plazaStake', kind: 'stake', label: '구장 앞 상권 지분 20%', cost: 900_000, upkeep: 0, lead: 1, payback: 7, returns: { dividend: 130_000 } },
  { id: 'indieClub', kind: 'stake', label: '독립리그 구단 지분(육성 제휴)', cost: 250_000, upkeep: 40_000, lead: 1, payback: null, returns: { effects: { 'scouting.amateur': 0.05 }, dividend: 5_000 } },
  { id: 'sisterClub', kind: 'stake', label: '해외 자매 구단 지분', cost: 400_000, upkeep: 10_000, lead: 1, payback: null, returns: { effects: { 'scouting.foreign': 0.15 }, dividend: 15_000 } },
  { id: 'mediaStudio', kind: 'stake', label: '구단 콘텐츠 스튜디오(영상 채널)', cost: 150_000, upkeep: 25_000, lead: 1, payback: 6, returns: { revenue: { sponsor: 0.03, merch: 0.03 }, effects: { fanInterest: 1 } } },
  // Commercial
  { id: 'jerseyDrop', kind: 'commercial', label: '한정판 유니폼 발매', cost: 80_000, upkeep: 0, lead: 0, payback: 1, repeatable: true, returns: { random: { low: 30_000, high: 220_000 } } },
  { id: 'concert', kind: 'commercial', label: '비시즌 구장 콘서트 대관', cost: 20_000, upkeep: 0, lead: 0, payback: 1, repeatable: true, returns: { random: { low: 10_000, high: 70_000 }, effects: { goodwill: 1 } } },
  { id: 'seasonPackage', kind: 'commercial', label: '시즌권 할부·가족 패키지', cost: 15_000, upkeep: 5_000, lead: 0, payback: 2, returns: { revenue: { gate: 0.03 } } },
  { id: 'onlineStore', kind: 'commercial', label: '온라인 스토어·해외 배송', cost: 60_000, upkeep: 12_000, lead: 0, payback: 4, returns: { revenue: { merch: 0.08 } } },
  { id: 'esportsTeam', kind: 'commercial', label: '야구 게임 e스포츠 팀 운영', cost: 30_000, upkeep: 15_000, lead: 0, payback: 5, returns: { revenue: { sponsor: 0.02 }, effects: { fanInterest: 1 } } },
  { id: 'patchSponsor', kind: 'commercial', label: '유니폼 패치 스폰서 경매', cost: 5_000, upkeep: 0, lead: 0, payback: 1, returns: { revenue: { sponsor: 0.06 } } },
  // Community
  { id: 'youthField', kind: 'community', label: '유소년 야구장 기부(시 소유)', cost: 250_000, upkeep: 10_000, lead: 2, payback: null, returns: { effects: { goodwill: 6, fanInterest: 1 } } },
  { id: 'schoolProgram', kind: 'community', label: '초·중학교 야구 교실', cost: 0, upkeep: 8_000, lead: 0, payback: null, returns: { effects: { goodwill: 3 } } },
  { id: 'stadiumTour', kind: 'community', label: '구장 투어·견학 프로그램', cost: 5_000, upkeep: 2_000, lead: 0, payback: 3, returns: { fixed: 4_000, effects: { goodwill: 1 } } },
];

export const investmentDef = (id: string) => {
  const d = INVESTMENTS.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown investment: ${id}`);
  return d;
};

/** A dividend for a season: base × attendance ratio (clamped 0.5–1.5 so one bad year is not ruin). */
export const dividendFor = (base: number, attendance: number, lastAttendance: number) =>
  Math.round(base * Math.max(0.5, Math.min(1.5, lastAttendance > 0 ? attendance / lastAttendance : 1)));
