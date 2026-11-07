/* NPB and MLB board agendas (docs/LEAGUE-BOARD-PLAN.md): the table holds together, the eras and bargaining years
   gate the motions, and the CB and PPI picks are deterministic. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AGENDA, agendaFor, carries, cbEligible, cbSplit, defaultFor, descKey, isBargainingYear, itemOf, leanOf, MLB_AGENDA, nameKey, needed, NPB_AGENDA, ppiPicks, stepFrom, votersFor, type AgendaItem } from '../src/content/board/agenda';

const locale = (l: string) => JSON.parse(readFileSync(`src/i18n/locales/${l}.json`, 'utf8')) as Record<string, string>;
const item = (league: 'npb' | 'mlb', id: string) => itemOf(league, id)!;
const ids = (xs: AgendaItem[]) => xs.map((i) => i.id);

describe('league board agendas', () => {
  it('keeps one row per motion, ascending values, defaults inside the range, and texts in ko, en and ja', () => {
    const texts = ['ko', 'en', 'ja'].map(locale);
    for (const list of [NPB_AGENDA, MLB_AGENDA]) {
      expect(new Set(ids([...list])).size).toBe(list.length);
      for (const i of list) {
        for (let n = 1; n < i.values.length; n++) expect(i.values[n]! > i.values[n - 1]!, i.id).toBe(true);
        if (i.default !== 'profile') expect(i.values, i.id).toContain(i.default);
        for (const s of i.history ?? []) expect(i.values, i.id).toContain(s.value);
        for (const t of texts) for (const key of [nameKey(i), descKey(i)]) expect(t[key], key).toBeTruthy();
      }
    }
    // CB and PPI are board motions, off by default (the user's decision).
    expect(defaultFor(item('mlb', 'cbRounds'), 2026)).toBe(0);
    expect(defaultFor(item('mlb', 'ppi'), 2026)).toBe(0);
  });

  it('follows the real history for the start year', () => {
    const d = (league: 'npb' | 'mlb', id: string, y: number) => defaultFor(item(league, id), y);
    expect([d('mlb', 'reserveClause', 1957), d('mlb', 'bonusBaby', 1957), d('mlb', 'games', 1957), d('mlb', 'postseason', 1957), d('mlb', 'amateurDraft', 1957)]).toEqual([1, 1, 154, 2, 0]);
    expect([d('mlb', 'reserveClause', 2026), d('mlb', 'universalDH', 2026), d('mlb', 'lottery', 2026), d('mlb', 'postseason', 2026), d('mlb', 'rosterLimit', 2026)]).toEqual([0, 1, 6, 12, 26]);
    expect([d('mlb', 'postseason', 2002), d('mlb', 'alDH', 2002), d('mlb', 'universalDH', 2002)]).toEqual([8, 1, 0]);
    expect([d('npb', 'centralDH', 2026), d('npb', 'centralDH', 2027), d('npb', 'activeDraft', 1965), d('npb', 'reverseNomination', 2004), d('npb', 'interleague', 1965)]).toEqual([0, 1, 0, 2, 0]);
    expect(d('npb', 'foreignActive', 2026)).toBe('profile');
  });

  it('puts only the motions of the era on the agenda, and the bargaining ones only in a bargaining year', () => {
    const npb1965 = ids(agendaFor('npb', 1965, 1965));
    for (const id of ['centralDH', 'activeDraft', 'developmentRoster', 'postingSeasons', 'farmExpansion']) expect(npb1965, id).not.toContain(id);
    expect(npb1965).toContain('draftMethod');
    const mlb1957 = ids(agendaFor('mlb', 1957, 1957));
    for (const id of ['reserveClause', 'bonusBaby']) expect(mlb1957, id).toContain(id);
    for (const id of ['alDH', 'faSeasons', 'cbRounds', 'ppi', 'pitchClock', 'amateurDraft']) expect(mlb1957, id).not.toContain(id);
    expect(ids(agendaFor('mlb', 1962, 1957))).toContain('amateurDraft');
    expect(ids(agendaFor('mlb', 1977, 1957))).toContain('faSeasons');
    // Bargaining: the first winter, then every five years.
    expect([2026, 2027, 2030, 2031, 2036].map((y) => isBargainingYear(y, 2026))).toEqual([true, false, false, true, true]);
    expect(ids(agendaFor('mlb', 2026, 2026))).toContain('ppi');
    expect(ids(agendaFor('mlb', 2027, 2026))).not.toContain('ppi');
    expect(ids(agendaFor('mlb', 2027, 2026))).toContain('cbRounds');
  });

  it('lets one side vote on its own motion and carries three quarters, with the union on bargaining items', () => {
    const clubs = [...Array.from({ length: 16 }, (_, i) => ({ id: `a${i}`, side: 'AL' as const })), ...Array.from({ length: 16 }, (_, i) => ({ id: `n${i}`, side: 'NL' as const }))];
    expect(votersFor(item('mlb', 'alDH'), clubs).every((c) => c.side === 'AL')).toBe(true);
    expect(votersFor(item('mlb', 'alDH'), clubs)).toHaveLength(16);
    expect(votersFor(item('mlb', 'cbRounds'), clubs)).toHaveLength(32);
    expect([needed('mlb', 32), needed('mlb', 16), needed('npb', 6), needed('npb', 12), needed('npb', 7)]).toEqual([24, 12, 5, 9, 6]);
    expect(carries(item('mlb', 'cbRounds'), 24, 32)).toBe(true);
    expect(carries(item('mlb', 'cbRounds'), 23, 32)).toBe(false);
    expect(carries(item('mlb', 'ppi'), 30, 32)).toBe(false);
    expect(carries(item('mlb', 'ppi'), 30, 32, false)).toBe(false);
    expect(carries(item('mlb', 'ppi'), 30, 32, true)).toBe(true);
  });

  it('leans each club by its traits and steps through the values', () => {
    const cb = item('mlb', 'cbRounds');
    expect(leanOf(cb, new Set(['small', 'lowPayroll']), true)).toBe(2);
    expect(leanOf(cb, new Set(['rich']), true)).toBe(-1);
    expect(leanOf(cb, new Set(['rich']), false)).toBe(1);
    expect(stepFrom(item('mlb', 'draftRounds'), 20, true)).toBe(25);
    expect(stepFrom(item('mlb', 'draftRounds'), 5, false)).toBeNull();
    expect(stepFrom(item('mlb', 'lottery'), 0, true)).toBe(3);
    expect(stepFrom(item('npb', 'interleague'), 18, false)).toBe(0);
  });

  it('picks the CB clubs and splits them with the engine draw, and finds the PPI picks', () => {
    const clubs = Array.from({ length: 30 }, (_, i) => ({ id: `c${String(i).padStart(2, '0')}`, market: i, revenue: 29 - i }));
    const cb = cbEligible(clubs);
    expect(cb).toHaveLength(20);
    expect(cbEligible(clubs.map((c) => ({ ...c, revenue: c.market })))).toHaveLength(10);
    const first = cbSplit(cb, () => 0);
    expect(first.a).toHaveLength(10);
    expect([...first.a, ...first.b].sort()).toEqual(cb);
    expect(cbSplit(cb, () => 0)).toEqual(first);
    const base = { onOpeningRoster: true, fullService: true, rookieOfYearRank: null, mvpRank: null, cyYoungRank: null };
    const picks = ppiPicks([
      { ...base, playerId: 'p2', clubId: 'x', prospectRank: 1, rookieOfYearRank: 1 },
      { ...base, playerId: 'p1', clubId: 'y', prospectRank: 3, mvpRank: 3 },
      { ...base, playerId: 'p3', clubId: 'z', prospectRank: 4, rookieOfYearRank: 1 },
      { ...base, playerId: 'p4', clubId: 'w', prospectRank: 1, rookieOfYearRank: 1, fullService: false },
      { ...base, playerId: 'p5', clubId: 'v', prospectRank: 2, rookieOfYearRank: 2 },
    ]);
    expect(picks).toEqual([{ clubId: 'y', playerId: 'p1' }, { clubId: 'x', playerId: 'p2' }]);
  });

  it('names no real league, club or person in the shown texts', () => {
    const catalog = JSON.parse(readFileSync('src/presentation/fictional-catalog.json', 'utf8')) as { field: string; aliases: string[]; default?: unknown }[];
    const banned = [...catalog.filter((r) => r.field === 'name' || r.field === 'company').flatMap((r) => r.aliases).filter((a) => a.length >= 4), 'Central League', 'Pacific League', 'American League', 'National League', '센트럴', '퍼시픽', 'セ・リーグ', 'パ・リーグ', 'Cy Young', '사이영', 'サイ・ヤング', '다자와', 'Tazawa', '田沢'];
    const fictional = new Set(catalog.flatMap((r) => Object.values((r as { default?: Record<string, string> }).default ?? {})));
    for (const l of ['ko', 'en', 'ja']) {
      const t = locale(l);
      for (const [key, value] of Object.entries(t)) if (key.startsWith('port.content.lboard.')) for (const name of banned) if (!fictional.has(name)) expect(value.includes(name), `${key}: ${name}`).toBe(false);
    }
    expect(Object.keys(AGENDA)).toEqual(['npb', 'mlb']);
  });
});
