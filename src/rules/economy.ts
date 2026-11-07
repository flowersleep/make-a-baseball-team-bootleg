import type { ParentCompanyType } from '../club/types';
/** Monetary policies use the profile's storage unit. Ratios and game AI remain shared. */
export interface LeagueEconomyPolicy {
  major?: { model: 'F1'; baselineAttendance: number; annualMerchandise: number; annualStaff: number; annualMaintenance: number; cashBenefits: number; minorBudgetIncludesPayroll: true; fixedOwnerSupport: true; neutralInterest: true; postseasonLeagueShare: number; visitorTravelPerGame: number };
  ticket: { price: number; baseYear: number; annualGrowth: number; growthUntil: number };
  marketing: { base: number; maximum: number; step: number };
  /** Club-owned rights, never presented as an equally distributed league pool. */
  localBroadcast: { base: number; perThousandFans: number };
  sponsor: { base: number; perThousandFans: number };
  namingBase: number;
  merchPerFan: number;
  concessions: { operator: number; tenant: number };
  frontOffice: { base: number; perThousandFans: number };
  perHomeGame: number;
  ballpark: { operator: number; tenant: number; dome: number; perSeat: number };
  farm: number;
  preparationShare: number;
  emergencyPer: number;
  budgetRound: number;
  staff: { manager: number; head: number; department: number; round: number };
  facilities: Readonly<Record<string, readonly { cost: number; upkeep: number }[]>>;
  projects: { expand: number; newPark: number; dome: number; mega: number; layout: { base: number; metre: number; wall: number } };
  /** null disables a league-specific investor dispute without inventing a local reenactment. */
  dispute: null | { settle: number; legal: number; loss: number };
  training: {
    trips: Readonly<Record<'seattle' | 'arizona' | 'florida' | 'tokyo', number>>;
    development: { fall: number; abl: number };
    camps: Readonly<Record<'home' | 'okinawa' | 'guam' | 'taiwan' | 'california', number>>;
  };
  spending: { bonusTiers: readonly number[]; charter: number; fanDay: number; giftPerPoint: number; cityTiers: readonly number[]; independence: Readonly<Record<ParentCompanyType, number>> };
  trade: { salaryValueUnit: number; cashValueUnit: number; cash: { maximum: number; userMaximum: number; step: number; fullValue: number } };
  contractMood: { largeAnnual: number; pressureFloor: number };
  sweep: { threshold: Readonly<Record<ParentCompanyType, number>>; keep: Readonly<Record<ParentCompanyType, number>>; chanceUnit: number; round: number };
  allStarCampaign: number;
  postseason: { qualifierHome: number; earlyGames: number; earlyClubShare: number; lateClubShare: number };
}
