import type { Feature } from '../../league/features';

export const KBO_FEATURE_FROM: Record<Feature, number> = {
  // Private training centres abroad (Driveline and the like): KBO players from the mid-2010s.
  trip: 2014,
  // Non-FA multi-year deals: the first ones were signed in the winter before 2022.
  extension: 2022,
  // Draft picks in trades.
  pickTrade: 2019,
  // The draft combine and private workouts.
  combine: 2023,
  // A naming-rights club (히어로즈, 2008).
  namingRights: 2008,
  // Ballpark: premium seats and sky boxes, an HD video board, a data room, a second-team park.
  premium: 2008,
  scoreboard: 2009,
  analytics: 2012,
  futuresPark: 1990,
  // 2.0.50 (the user's request: check again what the legacy start must keep shut): the injury replacement foreign
  // player (tempforeign.ts, 2024), the foreign players' salary cap (foreigncap.ts, 2023), the free agents' grades
  // (A·B·C, 2021; before, every free agent cost the same — as an A does), the Asia Series (asiaseries.ts, from 2005).
  tempForeign: 2024,
  foreignCap: 2023,
  faGrades: 2021,
  asiaSeries: 2005,
  // The autumn and winter of development.ts (the user's request, the same check): the fall instructional league in
  // Miyazaki (NPB's Phoenix League, from 2004), a winter in Australia (today's ABL, from its 2010–11 season), and a
  // wrap-up camp abroad (from 1989, when going abroad was made free; game assumption). The California lab is a
  // private training centre abroad: `trip`'s year.
  fallLeague: 2004,
  abl: 2010,
  campAbroad: 1989,
};
