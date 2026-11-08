import type { ScenarioId } from '../league/scenarios';

/** Only scenarios whose original mechanics do not depend on Korean clubs or history. */
export const COMMON_SCENARIOS: readonly ScenarioId[] = ['comeback', 'fantasy', 'rescue', 'recession', 'unpopular', 'ward'];
export const KBO_SCENARIOS: readonly ScenarioId[] = ['seoul', 'comeback', 'ulleung', 'raiders', 'fantasy', 'past', 'rescue', 'recession', 'unpopular', 'steel', 'ward', 'prodigal', 'unified', 'unifiedFree', 'legacy'];

/** 2025 published salary observations, in each profile's native unit, not exchange rates.
 * Cohort definitions differ; these are a fixed game scale, not comparable labor statistics.
 * Sources and the scope of the assumption are recorded in RULES.md. */
export const SCENARIO_SALARY_REFERENCE = { kbo: 16_071, npb: 4_905, mlb: 5_160.245 } as const;
