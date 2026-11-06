import { generateDraftPool } from '../../src/draftroom';
import { SIM_VERSION } from '../../src/core/version';
import { fromDraftProspect } from '../../src/model/player';
import type { LeagueState } from '../../src/league/state';
import { NPB_PROFILE } from '../../src/rules/profiles/npb';
import { NPB_POLICY } from '../../src/rules/profiles/npb-rules';
import { makeSave, type SaveFile } from '../../src/save/format';

export const NPB_FIXTURE_SEED = 'npb-profile-catalog-2026-v1';
export const NPB_FIXTURE_DATE = '2026-11-06T00:00:00.000Z';

/** Stage 4 migration source: native NPB data, deliberately NOT a completed game.
 * Three sample players per club exercise every roster key and yen contract storage.
 * No matches, historical service, user decisions or complete organizations are claimed.
 * Pure catalog generation does not invoke createLeague or clone a KBO save. */
export function buildNpbProfileFixture(): SaveFile {
  const teams = NPB_PROFILE.clubs();
  const year = 2026;
  const pool = generateDraftPool(NPB_FIXTURE_SEED).players.slice(0, teams.length * 3);
  const players = NPB_PROFILE.names.draftClass(pool.map((p) => fromDraftProspect(p, year, NPB_FIXTURE_SEED)), NPB_FIXTURE_SEED);
  const rosters: LeagueState['rosters'] = Object.fromEntries(teams.map((team) => [team.id, { active: [], futures: [], third: [] }]));
  players.forEach((player, index) => {
    const teamId = teams[Math.floor(index / 3)]!.id;
    const squad = (['active', 'futures', 'third'] as const)[index % 3]!;
    player.status = 'active';
    player.teamId = teamId;
    player.proSince = year + 1;
    player.contract = {
      teamId, kind: squad === 'third' ? 'development' : 'rookie', signedIn: year, signingBonus: 0,
      salaries: [{ season: year + 1, amount: squad === 'third' ? NPB_POLICY.salary.developmentMinimum : NPB_POLICY.salary.regularMinimum }],
    };
    rosters[teamId]![squad].push(player.id);
  });
  const state: LeagueState = {
    sim: SIM_VERSION, seed: NPB_FIXTURE_SEED, league: NPB_PROFILE.id, leagueVersion: NPB_PROFILE.version,
    year, phase: 'offseason', teams, players: Object.fromEntries(players.map((p) => [p.id, p])), rosters,
    schedule: [], next: 0, scores: [], lines: {}, arms: {}, rotation: {}, injuries: {}, away: {},
    countedThrough: null, postseason: [], history: [], international: [], user: null, pending: null,
    offseason: null, futures: null,
  };
  return makeSave(state.seed, [], { at: { year, phase: 'founding' }, state }, new Date(NPB_FIXTURE_DATE));
}
