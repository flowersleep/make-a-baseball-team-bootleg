import { afterEach, expect, it } from 'vitest';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { applyProfileBoardRules } from '../src/rules/profile-board-effects';
import { registerProfileForTest } from '../src/rules/profile';
import { setEra } from '../src/league/era';
import { openProfileDraft, profileDraftSlots, nominationPending } from '../src/league/profile-draft';
import { drawProfilePostseason, advanceProfilePostseason } from '../src/league/profile-postseason';
import { competitionTables } from '../src/league/profile-competition-view';
import { profileBracketView } from '../src/league/profile-bracket-view';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { DraftState, LeagueState } from '../src/league/state';

afterEach(() => setEra(null));
it('uses the supplied complete reverse-standing order in R1 and retains later-round alternation', () => {
  const restore = registerProfileForTest(NPB_PROFILE);
  try {
    const ids = NPB_PROFILE.clubs().map(t => t.id).reverse();
    setEra({ league: 'npb', year: 2028 });
    const previous = profileDraftSlots(null, 2028, ids);
    setEra({ league: 'npb', year: 2028, board: { changes: [{ from: 2028, item: 'draftMethod', value: 1 }] } });
    const voted = profileDraftSlots(null, 2028, ids);
    expect(voted.filter(s => s.round === 1).map(s => s.teamId)).toEqual(ids);
    expect(voted.filter(s => s.round !== 1)).toEqual(previous.filter(s => s.round !== 1));
    const profile = openProfileDraft(voted);
    expect(profile.phase).toBe('regular');
    expect(nominationPending({ profile, slots: voted, next: 0 } as DraftState)).toBe(false);
    expect(profile.first.draws).toEqual([]);
  } finally { restore(); }
});

it('sends only the two league leaders to the final and shows exactly those paths and qualification cutoffs', () => {
  const restore = registerProfileForTest(NPB_PROFILE);
  try {
    const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
    s.year = 2028; s.phase = 'postseason';
    const profile = applyProfileBoardRules(NPB_PROFILE, [{ from: 2028, item: 'climax', value: 0 }], 2028);
    expect(profile.postseason.style).toBe('climax');
    if (profile.postseason.style === 'legacy') throw new Error('Expected profile postseason');
    const ids = s.teams.map(t => t.id), schedule = profile.schedules.plan({ teamIds: ids, year: 2028, seed: s.seed });
    const table = ids.map((teamId, i) => ({ teamId, rank: i + 1, w: 90 - i, l: 53 + i, t: 0, pct: (90 - i) / 143, gb: i, rs: 600, ra: 500 }));
    const b = drawProfilePostseason(2028, '2028-10-01', table, schedule, profile.postseason);
    expect(b.live).toHaveLength(1); expect(b.live[0]!.round).toBe('ks'); expect(b.seeds).toHaveLength(2);
    expect(advanceProfilePostseason(b, [], table, profile.postseason)).toBeNull();
    expect(competitionTables(table, schedule, profile.postseason).map(t => t.cut)).toEqual([1, 1]);
    setEra({ league: 'npb', year: 2028, board: { changes: [{ from: 2028, item: 'climax', value: 0 }] } });
    const view = profileBracketView(s, b);
    expect(view.rounds.map(r => r.round)).toEqual(['ks']);
    expect(view.rounds[0]!.series[0]!.high.teamId).toBe(b.live[0]!.high);
    expect(view.rounds[0]!.series[0]!.low.teamId).toBe(b.live[0]!.low);
  } finally { restore(); }
});
