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
import { k } from '../../i18n/index';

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
  { id: 'clubJet', kind: 'asset', label: k('port.content.investment.clubJet'), cost: 1_600_000, upkeep: 60_000, lead: 1, payback: null, replaces: 'charter', returns: { effects: { 'fatigue.road': -0.5 } } },
  { id: 'clubBuses', kind: 'asset', label: k('port.content.investment.clubBuses'), cost: 120_000, upkeep: 10_000, lead: 0, payback: null, returns: { effects: { 'fatigue.road': -0.1 } } },
  { id: 'solarRoof', kind: 'asset', label: k('port.content.investment.solarRoof'), cost: 180_000, upkeep: 2_000, lead: 1, payback: 9, returns: { fixed: 20_000, effects: { goodwill: 2 } } },
  { id: 'trainingSite', kind: 'asset', label: k('port.content.investment.trainingSite'), cost: 300_000, upkeep: 15_000, lead: 1, payback: null, returns: { effects: { 'injury.length': -0.03 } } },
  // Subscriptions
  { id: 'overseasReports', kind: 'subscription', label: k('port.content.investment.overseasReports'), cost: 0, upkeep: 60_000, lead: 0, payback: null, returns: { effects: { 'scouting.foreign': 0.25 } } },
  { id: 'agencyNetwork', kind: 'subscription', label: k('port.content.investment.agencyNetwork'), cost: 20_000, upkeep: 30_000, lead: 0, payback: null, returns: { effects: { 'scouting.foreign': 0.1 } } },
  { id: 'medicalPartner', kind: 'subscription', label: k('port.content.investment.medicalPartner'), cost: 0, upkeep: 40_000, lead: 0, payback: null, returns: { effects: { 'injury.length': -0.06 } } },
  { id: 'amateurLeague', kind: 'subscription', label: k('port.content.investment.amateurLeague'), cost: 0, upkeep: 15_000, lead: 0, payback: null, returns: { effects: { 'scouting.amateur': 0.1 } } },
  // Insurance
  { id: 'injuryCover', kind: 'insurance', label: k('port.content.investment.injuryCover'), cost: 0, upkeep: 90_000, lead: 0, payback: null, returns: { cover: { event: 'longInjury', share: 0.5 } } },
  { id: 'rainCover', kind: 'insurance', label: k('port.content.investment.rainCover'), cost: 0, upkeep: 15_000, lead: 0, payback: null, returns: { cover: { event: 'rainout', share: 0.7 } } },
  { id: 'propertyCover', kind: 'insurance', label: k('port.content.investment.propertyCover'), cost: 0, upkeep: 10_000, lead: 0, payback: null, returns: { cover: { event: 'stadiumDamage', share: 0.9 } } },
  // Stakes
  { id: 'plazaStake', kind: 'stake', label: k('port.content.investment.plazaStake'), cost: 900_000, upkeep: 0, lead: 1, payback: 7, returns: { dividend: 130_000 } },
  { id: 'indieClub', kind: 'stake', label: k('port.content.investment.indieClub'), cost: 250_000, upkeep: 40_000, lead: 1, payback: null, returns: { effects: { 'scouting.amateur': 0.05 }, dividend: 5_000 } },
  { id: 'sisterClub', kind: 'stake', label: k('port.content.investment.sisterClub'), cost: 400_000, upkeep: 10_000, lead: 1, payback: null, returns: { effects: { 'scouting.foreign': 0.15 }, dividend: 15_000 } },
  { id: 'mediaStudio', kind: 'stake', label: k('port.content.investment.mediaStudio'), cost: 150_000, upkeep: 25_000, lead: 1, payback: 6, returns: { revenue: { sponsor: 0.03, merch: 0.03 }, effects: { fanInterest: 1 } } },
  // Commercial
  { id: 'jerseyDrop', kind: 'commercial', label: k('port.content.investment.jerseyDrop'), cost: 80_000, upkeep: 0, lead: 0, payback: 1, repeatable: true, returns: { random: { low: 30_000, high: 220_000 } } },
  { id: 'concert', kind: 'commercial', label: k('port.content.investment.concert'), cost: 20_000, upkeep: 0, lead: 0, payback: 1, repeatable: true, returns: { random: { low: 10_000, high: 70_000 }, effects: { goodwill: 1 } } },
  { id: 'seasonPackage', kind: 'commercial', label: k('port.content.investment.seasonPackage'), cost: 15_000, upkeep: 5_000, lead: 0, payback: 2, returns: { revenue: { gate: 0.03 } } },
  { id: 'onlineStore', kind: 'commercial', label: k('port.content.investment.onlineStore'), cost: 60_000, upkeep: 12_000, lead: 0, payback: 4, returns: { revenue: { merch: 0.08 } } },
  { id: 'esportsTeam', kind: 'commercial', label: k('port.content.investment.esportsTeam'), cost: 30_000, upkeep: 15_000, lead: 0, payback: 5, returns: { revenue: { sponsor: 0.02 }, effects: { fanInterest: 1 } } },
  { id: 'patchSponsor', kind: 'commercial', label: k('port.content.investment.patchSponsor'), cost: 5_000, upkeep: 0, lead: 0, payback: 1, returns: { revenue: { sponsor: 0.06 } } },
  // Community
  { id: 'youthField', kind: 'community', label: k('port.content.investment.youthField'), cost: 250_000, upkeep: 10_000, lead: 2, payback: null, returns: { effects: { goodwill: 6, fanInterest: 1 } } },
  { id: 'schoolProgram', kind: 'community', label: k('port.content.investment.schoolProgram'), cost: 0, upkeep: 8_000, lead: 0, payback: null, returns: { effects: { goodwill: 3 } } },
  { id: 'stadiumTour', kind: 'community', label: k('port.content.investment.stadiumTour'), cost: 5_000, upkeep: 2_000, lead: 0, payback: 3, returns: { fixed: 4_000, effects: { goodwill: 1 } } },
];

export const investmentDef = (id: string) => {
  const d = INVESTMENTS.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown investment: ${id}`);
  return d;
};

/** A dividend for a season: base × attendance ratio (clamped 0.5–1.5 so one bad year is not ruin). */
export const dividendFor = (base: number, attendance: number, lastAttendance: number) =>
  Math.round(base * Math.max(0.5, Math.min(1.5, lastAttendance > 0 ? attendance / lastAttendance : 1)));
