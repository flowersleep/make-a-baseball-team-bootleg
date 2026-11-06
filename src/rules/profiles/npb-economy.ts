import type { LeagueEconomyPolicy } from '../economy';

/** Initial independent NPB economy, all monetary values in 10,000 JPY.
 * Game assumptions (sources still to confirm), not converted Korean costs or reported club accounts.
 * Fixed 2026 purchasing power; no assumed central broadcast-revenue sharing.
 * See docs/NPB-CONTRACT-FLOW-AUDIT.md for scope, rationale and validation limits. */
export const NPB_ECONOMY: LeagueEconomyPolicy = {
  ticket: { price: 0.32, baseYear: 2026, annualGrowth: 0, growthUntil: 2026 },
  marketing: { base: 10_000, maximum: 40_000, step: 1_000 },
  localBroadcast: { base: 60_000, perThousandFans: 1_000 },
  sponsor: { base: 45_000, perThousandFans: 2_500 },
  namingBase: 120_000,
  merchPerFan: 0.035,
  concessions: { operator: 0.025, tenant: 0.012 },
  frontOffice: { base: 80_000, perThousandFans: 1_000 },
  perHomeGame: 800,
  ballpark: { operator: 30_000, tenant: 20_000, dome: 30_000, perSeat: 0.8 },
  farm: 35_000,
  preparationShare: 0.5,
  emergencyPer: 10_000,
  budgetRound: 100,
  staff: { manager: 8_000, head: 1_800, department: 1_500, round: 100 },
  facilities: {
    premium: [{ cost: 45_000, upkeep: 1_000 }, { cost: 65_000, upkeep: 1_500 }],
    scoreboard: [{ cost: 50_000, upkeep: 1_200 }],
    turf: [{ cost: 25_000, upkeep: 1_000 }],
    concessions: [{ cost: 30_000, upkeep: 500 }, { cost: 45_000, upkeep: 800 }],
    remodel: [{ cost: 150_000, upkeep: 2_000 }, { cost: 320_000, upkeep: 4_000 }, { cost: 650_000, upkeep: 8_000 }],
    indoor: [{ cost: 90_000, upkeep: 2_000 }, { cost: 120_000, upkeep: 3_000 }],
    gym: [{ cost: 60_000, upkeep: 1_500 }, { cost: 85_000, upkeep: 2_000 }],
    rehab: [{ cost: 50_000, upkeep: 1_500 }, { cost: 75_000, upkeep: 2_000 }],
    analytics: [{ cost: 30_000, upkeep: 2_000 }, { cost: 55_000, upkeep: 3_000 }],
    futuresPark: [{ cost: 300_000, upkeep: 5_000 }, { cost: 180_000, upkeep: 7_000 }, { cost: 250_000, upkeep: 9_000 }],
    dorm: [{ cost: 65_000, upkeep: 1_000 }],
  },
  projects: { expand: 200_000, newPark: 1_000_000, dome: 3_000_000, mega: 1_200_000, layout: { base: 10_000, metre: 1_500, wall: 2_000 } },
  dispute: null,
  // Follow-up model assumptions: native yen prices, no conversion of Korean tables.
  training: {
    trips: { seattle: 1_000, arizona: 800, florida: 750, tokyo: 350 },
    development: { fall: 50, abl: 250 },
    camps: { home: 0, okinawa: 3_000, guam: 5_000, taiwan: 4_000, california: 8_000 },
  },
  spending: {
    bonusTiers: [5_000, 10_000, 30_000], charter: 60_000, fanDay: 20_000, giftPerPoint: 100_000,
    cityTiers: [500_000, 2_000_000, 5_000_000],
    independence: { conglomerate: 6_000_000, midsize: 4_000_000, namingRights: 3_000_000, citizen: 3_000_000 },
  },
  trade: { salaryValueUnit: 2_000, cashValueUnit: 1_000, cash: { maximum: 20_000, userMaximum: 100_000, step: 1_000, fullValue: 20_000 } },
  contractMood: { largeAnnual: 10_000, pressureFloor: 6_000 },
  sweep: {
    threshold: { conglomerate: 2_000_000, midsize: 1_600_000, namingRights: 1_300_000, citizen: 1_200_000 },
    keep: { conglomerate: 1_200_000, midsize: 1_000_000, namingRights: 800_000, citizen: 800_000 },
    chanceUnit: 100_000, round: 1_000,
  },
  allStarCampaign: 1_000,
  postseason: { qualifierHome: 1, earlyGames: 4, earlyClubShare: 0.24, lateClubShare: 0.315 },
};
