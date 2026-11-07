import type { LeagueEconomyPolicy } from '../economy';
import { US_ECONOMY } from '../../leagues/us/economy';

/** F1 remains the approved dollar model. Auxiliary management prices below are explicit game
 * assumptions for the shared UI, not conversions of KBO prices or claimed real club expenditure. */
export const MLB_ECONOMY: LeagueEconomyPolicy = {
  major: { model: 'F1', baselineAttendance: US_ECONOMY.baselineAttendance,
    annualMerchandise: US_ECONOMY.merchandise / 1_000, annualStaff: US_ECONOMY.staff / 1_000,
    annualMaintenance: US_ECONOMY.maintenance / 1_000, cashBenefits: US_ECONOMY.commonBenefits / 1_000,
    minorBudgetIncludesPayroll: true, fixedOwnerSupport: true, neutralInterest: true,
    postseasonLeagueShare: 0.15, visitorTravelPerGame: 100 },
  ticket: { price: US_ECONOMY.ticketPrice / 1_000, baseYear: 2026, annualGrowth: 0, growthUntil: 2026 },
  marketing: { base: 1_000, maximum: 10_000, step: 100 },
  localBroadcast: { base: US_ECONOMY.broadcast / 1_000, perThousandFans: 0 },
  sponsor: { base: US_ECONOMY.sponsors / 1_000, perThousandFans: 0 },
  namingBase: 0, merchPerFan: 0,
  concessions: { operator: US_ECONOMY.concessionsPerFan / 1_000, tenant: US_ECONOMY.concessionsPerFan / 1_000 },
  frontOffice: { base: US_ECONOMY.commonBenefits / 1_000, perThousandFans: 0 },
  perHomeGame: US_ECONOMY.gameOperations / 1_000,
  ballpark: { operator: US_ECONOMY.maintenance / 1_000, tenant: US_ECONOMY.maintenance / 1_000, dome: 0, perSeat: 0 },
  farm: US_ECONOMY.minors / 1_000, preparationShare: 0,
  emergencyPer: 1_000, budgetRound: 1,
  staff: { manager: 2_000, head: 500, department: 800, round: 1 },
  facilities: {
    premium: [{ cost: 8_000, upkeep: 200 }, { cost: 12_000, upkeep: 300 }],
    scoreboard: [{ cost: 10_000, upkeep: 200 }], turf: [{ cost: 2_000, upkeep: 100 }],
    concessions: [{ cost: 3_000, upkeep: 100 }, { cost: 5_000, upkeep: 150 }],
    remodel: [{ cost: 50_000, upkeep: 500 }, { cost: 100_000, upkeep: 1_000 }, { cost: 200_000, upkeep: 2_000 }],
    indoor: [{ cost: 15_000, upkeep: 300 }, { cost: 25_000, upkeep: 500 }],
    gym: [{ cost: 5_000, upkeep: 150 }, { cost: 10_000, upkeep: 250 }],
    rehab: [{ cost: 5_000, upkeep: 150 }, { cost: 10_000, upkeep: 250 }],
    analytics: [{ cost: 2_000, upkeep: 500 }, { cost: 5_000, upkeep: 1_000 }],
    futuresPark: [{ cost: 40_000, upkeep: 1_000 }, { cost: 60_000, upkeep: 1_500 }, { cost: 80_000, upkeep: 2_000 }],
    dorm: [{ cost: 5_000, upkeep: 200 }],
  },
  projects: { expand: 100_000, newPark: 800_000, dome: 1_500_000, mega: 1_000_000, layout: { base: 1_000, metre: 150, wall: 200 } },
  dispute: null,
  training: { trips: { seattle: 100, arizona: 100, florida: 100, tokyo: 150 }, development: { fall: 0, abl: 0 },
    camps: { home: 0, okinawa: 1_500, guam: 2_000, taiwan: 1_500, california: 1_000 } },
  spending: { bonusTiers: [100, 500, 1_000], charter: 5_000, fanDay: 500, giftPerPoint: 1_000,
    cityTiers: [10_000, 50_000, 100_000], independence: { conglomerate: 2_200_000, midsize: 2_200_000, namingRights: 2_200_000, citizen: 2_200_000 } },
  trade: { salaryValueUnit: 1_000, cashValueUnit: 1_000, cash: { maximum: 10_000, userMaximum: 50_000, step: 100, fullValue: 10_000 } },
  contractMood: { largeAnnual: 15_000, pressureFloor: 8_000 },
  sweep: { threshold: { conglomerate: 300_000, midsize: 300_000, namingRights: 300_000, citizen: 300_000 },
    keep: { conglomerate: 150_000, midsize: 150_000, namingRights: 150_000, citizen: 150_000 }, chanceUnit: 10_000, round: 100 },
  allStarCampaign: 100,
  // F1 uses its explicit P15+T100 settlement, never these NPB-shaped compatibility fields.
  postseason: { qualifierHome: 0, earlyGames: 0, earlyClubShare: 0, lateClubShare: 0 },
};
