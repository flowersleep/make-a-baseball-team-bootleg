import { expect, it } from 'vitest';
import { AGENDA, inWindow } from '../src/content/board/agenda';
import { MLB_PROFILE, mlbGameRules } from '../src/rules/profiles/mlb';
import { NPB_PROFILE, npbGameRules } from '../src/rules/profiles/npb';
import { applyProfileBoardGame, profileBoardCatalogue, profileBoardDefault, profileHistoricalBoardChanges, savedProfileBoardValue } from '../src/rules/profile-board';
import type { GameRuleContext } from '../src/rules/game';
import { applyProfileBoardRules } from '../src/rules/profile-board-effects';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';

it('builds an independent rule view without altering a base profile or applying future votes', () => {
  const changes = [{ from: 2028, item: 'foreignActive', value: 6 }, { from: 2028, item: 'faDomestic', value: 7 }];
  expect(applyProfileBoardRules(NPB_PROFILE, changes, 2027)).toBe(NPB_PROFILE);
  expect(applyProfileBoardRules(KBO_PROFILE, changes)).toBe(KBO_PROFILE);
  const npb = applyProfileBoardRules(NPB_PROFILE, changes, 2028);
  expect(npb.registration!.foreign).toMatchObject({ registered: 6, expansionRegistered: 7, game: 4 });
  expect(npb.rules.freeAgency.seasonsHighSchool).toBe(7);
  expect(npb.rules.freeAgency.seasonsCollege).toBe(6);
  expect(NPB_PROFILE.registration!.foreign.registered).toBe(5);
  const mlb = applyProfileBoardRules(MLB_PROFILE, [{ from: 2028, item: 'cap', value: 110 }, { from: 2028, item: 'abs', value: 2 }]);
  expect(mlb.competitiveBalanceTax!.threshold).toBe(268_400);
  expect(mlb.umpiring!.absLevel).toBe(2);
  expect(MLB_PROFILE.competitiveBalanceTax!.threshold).toBe(244_000);
  expect(applyProfileBoardRules(MLB_PROFILE, [])).toBe(MLB_PROFILE);
});

it('retains deferred motions in the catalogue with a closed voting window', () => {
  for (const league of ['npb', 'mlb'] as const) expect(profileBoardCatalogue(league)).toHaveLength(AGENDA[league].length);
  for (const item of profileBoardCatalogue('mlb').filter(item => ['qualifyingOffer', 'expansion', 'shiftBan'].includes(item.id)))
    for (const year of [1957, 2026, 2100]) expect(inWindow(item, year)).toBe(false);
  expect(inWindow(profileBoardCatalogue('mlb').find(item => item.id === 'cbRounds')!, 2026)).toBe(true);
});

it('reads current profile values and independent historical defaults', () => {
  const value = (league: 'npb' | 'mlb', id: string, year: number, history = false) =>
    profileBoardDefault(league === 'npb' ? NPB_PROFILE : MLB_PROFILE, AGENDA[league].find(item => item.id === id)!, year, history);
  expect(value('npb', 'foreignActive', 2026)).toBe(5);
  expect(value('mlb', 'qualifyingOffer', 2026)).toBe(0);
  expect(value('mlb', 'cbRounds', 2026)).toBe(0);
  expect(value('mlb', 'ppi', 2026)).toBe(0);
  expect(value('mlb', 'games', 1957, true)).toBe(154);
  expect(value('mlb', 'reserveClause', 1957, true)).toBe(1);
  expect(value('mlb', 'amateurDraft', 1957, true)).toBe(0);
  expect(value('mlb', 'alDH', 1957, true)).toBe(0);
  expect(value('npb', 'developmentRoster', 1965, true)).toBe(0);
});

it('freezes historical starting values without enabling later-era ballots or rewriting them as the calendar advances', () => {
  const changes = profileHistoricalBoardChanges(MLB_PROFILE, 1957);
  for (const [item, value] of [['reserveClause', 1], ['bonusBaby', 1], ['games', 154], ['postseason', 2], ['amateurDraft', 0], ['alDH', 0]] as const)
    expect(savedProfileBoardValue(JSON.parse(JSON.stringify(changes)), item, 1976)).toBe(value);
  const open = profileBoardCatalogue('mlb').filter(item => inWindow(item, 1957)).map(item => item.id);
  for (const id of ['cbRounds', 'ppi', 'lottery', 'universalDH']) expect(open).not.toContain(id);
  const npb = profileHistoricalBoardChanges(NPB_PROFILE, 1965);
  expect(savedProfileBoardValue(npb, 'developmentRoster', 2027)).toBe(0);
  for (const id of ['centralDH', 'developmentRoster', 'activeDraft'])
    expect(inWindow(profileBoardCatalogue('npb').find(item => item.id === id)!, 1965)).toBe(false);
  expect(profileHistoricalBoardChanges(KBO_PROFILE, 1982)).toEqual([]);
});

it('applies only effective changes and keeps untouched game rules by identity', () => {
  const context: GameRuleContext = { year: 2027, phase: 'regular', homeId: 'mlb-nyy', awayId: 'mlb-bos', homeLeague: 'al' };
  const original = mlbGameRules(context);
  expect(applyProfileBoardGame(MLB_PROFILE, context, [], original)).toBe(original);
  const changes = [{ from: 2028, item: 'ghostRunner', value: 0 }];
  expect(applyProfileBoardGame(MLB_PROFILE, context, changes, original)).toBe(original);
  expect(applyProfileBoardGame(MLB_PROFILE, { ...context, year: 2028 }, changes, original).ghostRunner).toBeUndefined();
  expect(original.ghostRunner).toBeDefined();
  expect(savedProfileBoardValue([...changes, { from: 2029, item: 'ghostRunner', value: 1 }], 'ghostRunner', 2028)).toBe(0);
});

it('keeps American-side DH and limits Japanese DH changes to their voting league', () => {
  const us: GameRuleContext = { year: 2028, phase: 'regular', homeId: 'mlb-nyy', awayId: 'mlb-bos', homeLeague: 'al' };
  const changes = [{ from: 2028, item: 'universalDH', value: 0 }];
  expect(applyProfileBoardGame(MLB_PROFILE, us, changes, mlbGameRules(us)).designatedHitter).toBe(true);
  expect(applyProfileBoardGame(MLB_PROFILE, { ...us, homeLeague: 'nl' }, changes, mlbGameRules(us)).designatedHitter).toBe(false);
  const jp: GameRuleContext = { year: 2028, phase: 'regular', homeId: 'npb-c01', awayId: 'npb-p01', homeLeague: 'central' };
  const central = [{ from: 2028, item: 'centralDH', value: 0 }];
  expect(applyProfileBoardGame(NPB_PROFILE, jp, central, npbGameRules(jp)).designatedHitter).toBe(false);
  const pacific = { ...jp, homeId: 'npb-p01', homeLeague: 'pacific' };
  expect(applyProfileBoardGame(NPB_PROFILE, pacific, central, npbGameRules(pacific)).designatedHitter).toBe(true);
});
