import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import type { StoredBox } from '../src/league/boxscore';
import type { PitchFrame } from '../src/league/pitchfeed';
import type { ResolvedTrace } from '../src/league/engine/types';
import { pitchFeed } from '../src/league/pitchfeed';
import { leagueId, setEra, withEra } from '../src/league/era';
import { fenceAt } from '../src/league/layout';
import { profileOf } from '../src/rules/profile';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { relayFacts, relayFieldLayout, relayRendererContext, relayText } from '../src/match/relay-context';
import { relayFrameText, relayPitchLabels, relayTeamLabel } from '../src/match/relay-display';
import { PitchSequence } from '../src/match/PitchSequence';
import { parkFor } from '../src/match/view-model';
import { tracePresentation } from '../src/match/trace-adapter';
import labels from '../src/i18n/profiles/npb-relay.json';
import { installProfileBoard, profileBoardState } from '../src/league/profile-board-state';

/** Explicit observation fixture, not a simulated full game or a KBO save relabelled as NPB. */
function observed() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const home = s.teams[0]!.id, away = s.teams[1]!.id, id = 'npb-observed-relay';
  const b = s.rosters[home]!.active[0]!, p = s.rosters[away]!.active[0]!;
  const box: StoredBox = { id, date: '2026-09-01', home, away, innings: 12,
    line: [[2, ...Array<number>(11).fill(0)], [2, ...Array<number>(11).fill(0)]], rhe: [[2, 4, 0], [2, 4, 0]],
    bat: [[], [[b, 'P', 1, 0, 0, 0, 0, 0, 1, 0, 0, 0]]], pit: [[], [[b, 3, 0, 0, 0, 0, 1, 0, 12, '']]] };
  s.boxes = { [id]: box };
  s.scores = [{ id, date: box.date, home, away, hs: 2, as: 2 }];
  s.pbp = { [id]: [{ k: 'pa', i: 12, top: false, b, p, res: 'K', runs: 0, rbi: 0, outs: 3, bases: [false, false, false], score: [2, 2] }] };
  const frame: PitchFrame = { play: 0, half: '12', inning: 12, top: false, batter: s.players[b]!.name, pitcher: s.players[p]!.name,
    balls: 0, strikes: 3, outs: 3, bases: [false, false, false], score: [2, 2], text: 'observed fixture', kind: 'result' };
  return { s, id, box, frame, b, p };
}

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra(null); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

it.each(['ko', 'en', 'ja'] as const)('renders explicit pitch units and sequence numbers without treating the unit as a surname (%s)', (locale) => {
  const { frame } = observed(), copy = relayPitchLabels(locale);
  const pitches = [0, 1, 2].map(() => ({ ...frame, kind: 'pitch' as const, loc: { x: 0, y: 0, call: 'ball' as const } }));
  const expected = { ko: ['0구', '1구', '2구', '구'], en: ['0 pitches', '1 pitch', '2 pitches', 'No.'], ja: ['0球', '1球', '2球', '球目'] }[locale];
  for (const count of [0, 1, 2]) {
    // Only a pitch with saved coordinates counts; an up/result frame and an unlocated pitch do not.
    const frames = [...pitches.slice(0, count), frame, { ...frame, kind: 'pitch' as const }], before = JSON.stringify(frames);
    const node = PitchSequence({ frames, labels: copy });
    const title = node.props.children[0].props.children[1];
    const numberHeader = node.props.children[2].props.children[0].props.children[0].props.children.props.children[0];
    expect(title.props.children).toBe(expected[count]);
    expect(numberHeader.props.children).toBe(expected[3]);
    expect(JSON.stringify(frames)).toBe(before);
  }
});

it('preserves the original KBO pitch count children and header when no labels are passed', () => {
  const { frame } = observed(), frames = [{ ...frame, kind: 'pitch' as const, loc: { x: 0, y: 0, call: 'ball' as const } }];
  const node = PitchSequence({ frames });
  expect(node.props.children[0].props.children[1].props.children).toEqual([1, '구']);
  expect(node.props.children[2].props.children[0].props.children[0].props.children.props.children[0].props.children).toBe('구');
});

it('selects the NPB fallback even when the ambient display is KBO and retains an explicit edited frame layout', () => {
  const { s } = observed(), context = relayRendererContext(s);
  expect(leagueId()).toBe('kbo');
  expect(context.leagueId).toBe('npb');
  expect(context.fallbackLayout).toBe(profileOf('npb').clubData.neutralLayout());
  expect(relayFieldLayout({}, context.fallbackLayout)).toBe(context.fallbackLayout);
  const edited = { dist: Array.from({ length: 19 }, (_, n) => 97 + n), wall: Array.from({ length: 19 }, (_, n) => 2 + n / 10) };
  expect(relayFieldLayout({ park: edited }, context.fallbackLayout)).toBe(edited);
  expect(relayRendererContext({ league: 'kbo' }).identity).not.toBe(context.identity);
  expect(leagueId()).toBe('kbo');
});

it('retains every NPB fence point through the vendor geometry, including the neutral fallback and editor layouts, without a roof', () => {
  const context = { window: {} as any };
  runInNewContext(readFileSync(new URL('../src/match/vendor/park_geometry.js', import.meta.url), 'utf8'), context);
  const geometry = context.window.KaspenaPresentation.parkGeometry, data = profileOf('npb').clubData;
  const layouts = [...Object.values(data.layouts()), data.neutralLayout(), { dist: Array.from({ length: 19 }, (_, n) => 97 + n), wall: Array.from({ length: 19 }, (_, n) => 2 + n / 10) }];
  for (const layout of layouts) {
    const before = JSON.stringify(layout), shape = parkFor(layout, 35000).shape;
    expect(shape).not.toHaveProperty('roof');
    for (let angle = -45; angle <= 45; angle += 0.5) {
      expect(geometry.fenceDist(shape, angle)).toBeCloseTo(fenceAt(layout, angle).dist, 10);
      expect(geometry.wallH(shape, angle)).toBeCloseTo(fenceAt(layout, angle).wall, 10);
    }
    expect(JSON.stringify(layout)).toBe(before);
  }
});

it('requires a matching saved final result for a draw and distinguishes pending suspension or incomplete logs', () => {
  const { s, id, box, frame } = observed();
  expect(relayFacts(s, id, frame, false).terminal).toBeUndefined();
  expect(relayFacts(s, id, frame, true).terminal).toBe('draw');
  expect(relayFacts(s, id, { ...frame, score: [1, 1] }, true).terminal).toBe('recordEnd');
  s.scores = [];
  expect(relayFacts(s, id, frame, true).terminal).toBe('recordEnd');
  s.suspendedGames = { [id]: { from: box.date, at: { inning: 5, top: false }, score: [2, 2], out: { gameId: id } as any } };
  expect(relayFacts(s, id, frame, true).terminal).toBe('suspended');
  delete s.boxes![id];
  expect(relayFacts(s, id, frame, true)).toEqual({ currentParkOnly: false });
});

it.each([1, 2])('shows only the stored %i-win series credit, not a rule-derived bonus or extra runs', (credit) => {
  const { s, id, box, frame } = observed();
  s.postseason = [{ round: 'po', high: box.home, low: box.away, highWins: credit, lowWins: 0, winner: box.home, games: [...s.scores] }];
  const before = JSON.stringify(s);
  expect(relayFacts(s, id, frame, true).advantage).toEqual({ teamId: box.home, wins: credit });
  expect(JSON.stringify(s)).toBe(before); expect(frame.score).toEqual([2, 2]);
  s.postseason[0]!.lowWins = 1;
  expect(relayFacts(s, id, frame, true).advantage).toBeUndefined();
  s.postseason = [];
  expect(relayFacts(s, id, frame, true).advantage).toBeUndefined();
});

it('labels no-DH pitcher plate appearances only with domestic date/home rules plus recorded P batting and pitching rows', () => {
  const { s, id, frame, box, b } = observed();
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBe(b);
  box.bat[1][0]![1] = 'DH';
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBeUndefined();
  box.bat[1][0]![1] = 'P'; box.date = '2027-09-01'; s.scores[0]!.date = box.date;
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBeUndefined();
  box.date = '2026-09-01'; s.scores[0]!.date = box.date; box.pit[1] = [];
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBeUndefined();
});

it('uses the recorded match year and its own board, independently of the ambient save', () => {
  const { s, id, frame, b, box } = observed();
  installProfileBoard(s, { on: true, since: 2025, changes: [{ from: 2027, item: 'centralDH', value: 0 }], log: [] });
  setEra({ league: 'npb', year: 2030, board: { changes: [{ from: 2025, item: 'centralDH', value: 1 }] } });
  const before = JSON.stringify(s);
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBe(b);
  expect(JSON.stringify(s)).toBe(before);
  box.date = '2027-09-01'; s.scores[0]!.date = box.date;
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBe(b);
  profileBoardState(s)!.changes = [{ from: 2027, item: 'centralDH', value: 1 }];
  expect(relayFacts(s, id, frame, false).pitcherAtBat).toBeUndefined();
  expect(profileOf('npb').game({ year: 2026, homeId: box.home, awayId: box.away, homeLeague: 'central', phase: 'regular' }).designatedHitter).toBe(true);
});

it.each([1, 2, 3] as const)('uses actual placed-runner identities at base %i without making a running path', (base) => {
  const { s, id, frame, b } = observed();
  const trace: ResolvedTrace = { kind: 'placedRunner', inning: 12, top: false, defense: [],
    before: { outs: 0, bases: [null, null, null], score: [2, 2] }, after: { outs: 0, bases: [null, null, null], score: [2, 2] }, moves: [] };
  trace.after.bases[base - 1] = b;
  frame.trace = trace; frame.tracePhase = 'after';
  const before = JSON.stringify(trace), shown = tracePresentation(trace, 'after', (id) => s.players[id]!.name);
  expect(relayFacts(s, id, frame, false).placed).toEqual([{ id: b, base }]);
  expect(shown.runIds[base]).toBe(b); expect(shown.runs).toEqual([]); expect(shown.canAnimate).toBe(false);
  expect(JSON.stringify(trace)).toBe(before);
  frame.tracePhase = 'before';
  expect(relayFacts(s, id, frame, false).placed).toBeUndefined();
  delete frame.trace;
  expect(relayFacts(s, id, frame, false).placed).toBeUndefined();
});

it.each([1, 2, 3] as const)('projects real pitchFeed event captions and log text at base %i in every language without changing the source frames', (base) => {
  const { s, id, b, p } = observed(), ev = s.pbp![id]![0]!;
  if (ev.k !== 'pa') throw new Error('Expected the observation fixture plate appearance');
  const trace: ResolvedTrace = { kind: 'placedRunner', inning: 12, top: false, defense: [{ id: p, pos: 'P' }],
    before: { outs: 0, bases: [null, null, null], score: [2, 2] }, after: { outs: 0, bases: [null, null, null], score: [2, 2] }, moves: [] };
  trace.after.bases[base - 1] = b;
  ev.trace = { version: 1, before: [trace] };
  const before = JSON.stringify(s), frames = withEra(s, () => pitchFeed(s, id))!, preserved = JSON.stringify(frames);
  const event = frames.find((frame) => frame.kind === 'event' && frame.trace?.kind === 'placedRunner')!;
  expect(event).toBeDefined();
  // Deliberately capture the unchanged legacy second-base formatter, including its missing name for bases 1/3.
  expect(event.text).toContain('2루');
  if (base !== 2) expect(event.text).toContain('?');
  for (const locale of ['ko', 'en', 'ja'] as const) {
    const name = { ko: '기록 선수', en: 'Saved Runner', ja: '記録走者' }[locale];
    const projected = frames.map((frame) => relayFrameText(s, id, frame, locale, () => name));
    const caption = projected[frames.indexOf(event)], log = [...projected].reverse();
    const expected = { ko: `기록상 배치 · ${name} ${base}루`, en: `Recorded placement · ${name} on base ${base}`, ja: `記録上の配置・${name}を${base}塁へ` }[locale];
    expect(caption).toBe(expected); expect(log).toContain(expected);
    expect(relayFacts(s, id, event, false).placed).toEqual([{ id: b, base }]);
    expect(projected.filter((_, n) => frames[n] !== event)).toEqual(frames.filter((frame) => frame !== event).map((frame) => frame.text));
    expect(relayFrameText(s, id, { ...event, trace: undefined }, locale, () => name)).toBe(event.text);
    expect(relayFrameText(s, id, { ...event, tracePhase: 'before' }, locale, () => name)).toBe(event.text);
    expect(relayFrameText(s, 'unrecorded-box', event, locale, () => name)).toBe(event.text);
    expect(relayFrameText({ ...s, league: 'kbo' }, id, event, locale, () => name)).toBe(event.text);
  }
  expect(JSON.stringify(frames)).toBe(preserved); expect(JSON.stringify(s)).toBe(before);
  expect(JSON.stringify(withEra(s, () => pitchFeed(s, id)))).toBe(preserved);
});

it('localizes actual default NPB nicknames for saved series credit and preserves edited labels in every language', () => {
  const { s, id, box, frame } = observed(), before = JSON.stringify(s);
  for (const club of NPB_CLUBS) {
    const team = s.teams.find((item) => item.id === club.id)!;
    expect(team.short).toBe(club.nickname.ko);
    for (const locale of ['ko', 'en', 'ja'] as const) {
      const label = relayTeamLabel(s, team.id, locale);
      expect(label).toBe(club.nickname[locale]);
      if (locale !== 'ko') expect(label).not.toMatch(/[가-힣]/);
      const message = relayText('advantage', locale, { team: label, wins: 1 });
      expect(message).toContain(club.nickname[locale]);
      if (locale !== 'ko') expect(message).not.toMatch(/[가-힣]/);
      const custom = { ...s, teams: s.teams.map((item) => item.id === team.id ? { ...item, short: '내 구단 Custom' } : item) };
      expect(relayTeamLabel(custom, team.id, locale)).toBe('내 구단 Custom');
      expect(relayTeamLabel({ ...s, league: 'kbo' }, team.id, locale)).toBe(team.short);
    }
  }
  expect(relayTeamLabel(s, 'unknown-team', 'ja')).toBe('unknown-team');
  expect(JSON.stringify(s)).toBe(before);
  s.postseason = [{ round: 'po', high: box.home, low: box.away, highWins: 1, lowWins: 0, winner: box.home, games: [...s.scores] }];
  const credit = relayFacts(s, id, frame, true).advantage!;
  expect(credit.teamId).toBe(box.home);
  for (const locale of ['ko', 'en', 'ja'] as const) {
    expect(relayText('advantage', locale, { team: relayTeamLabel(s, credit.teamId, locale), wins: credit.wins })).toContain(NPB_CLUBS.find((club) => club.id === box.home)!.nickname[locale]);
  }
});

it('adds relay context without changing reconstructed pitch text, coordinates, pitch choices, frames or league state', () => {
  const { s, id } = observed(), before = JSON.stringify(s);
  const frames = withEra(s, () => pitchFeed(s, id))!, preserved = JSON.stringify(frames);
  for (const [at, frame] of frames.entries()) {
    const facts = relayFacts(s, id, frame, at === frames.length - 1);
    expect(facts.currentParkOnly).toBe(true);
    parkFor(relayFieldLayout(frame, relayRendererContext(s).fallbackLayout), 35000);
  }
  expect(JSON.stringify(frames)).toBe(preserved);
  expect(JSON.stringify(withEra(s, () => pitchFeed(s, id)))).toBe(preserved);
  expect(JSON.stringify(s)).toBe(before);
  expect(leagueId()).toBe('kbo');
});

it('preserves NPB observed fielding IDs and runner endpoints without adding a geometric chase or a guessed tag location', () => {
  const { s, id, frame, b, p } = observed(), runner = s.rosters[s.teams[0]!.id]!.futures[0]!;
  const trace: ResolvedTrace = { kind: 'pa', inning: 12, top: false, defense: [{ id: p, pos: 'P' }],
    before: { outs: 1, bases: [runner, null, null], score: [2, 2] },
    after: { outs: 2, bases: [null, null, runner], score: [2, 2] },
    moves: [{ id: runner, from: 1, to: 3 }, { id: b, from: 'batter', to: 'out' }] };
  frame.trace = trace; frame.tracePhase = 'after';
  const before = JSON.stringify({ s, frame }), shown = tracePresentation(trace, 'after', (id) => s.players[id]?.name ?? id);
  relayFacts(s, id, frame, false);
  expect(shown.defIds).toEqual({ '-2': p });
  expect(shown.runIds).toEqual({ 3: runner });
  expect(shown.runs.map((run) => [run.id, run.sourceFrom, run.sourceTo, run.from, run.to])).toEqual([[runner, 1, 3, 1, 3]]);
  expect(shown.batter).toMatchObject({ id: b, sourceFrom: 'batter', sourceTo: 'out', from: 0, to: 0 });
  expect(shown.fielder).toBeNull();
  expect(JSON.stringify({ s, frame })).toBe(before);
});

it('keeps new facts off the legacy KBO path and supplies matching placeholders in all three languages', () => {
  const { s, id, frame } = observed(); s.league = 'kbo';
  expect(relayFacts(s, id, frame, true)).toEqual({ currentParkOnly: false });
  for (const [key, row] of Object.entries(labels)) for (const locale of ['ko', 'en', 'ja'] as const) {
    expect(row[locale].trim()).not.toBe('');
    expect([...(row[locale].match(/\{\w+\}/g) ?? [])].sort()).toEqual([...(row.ko.match(/\{\w+\}/g) ?? [])].sort());
    expect(relayText(key as keyof typeof labels, locale, { name: 'Player', team: 'Team', wins: 1, base: 2, count: 1 })).not.toMatch(/\{\w+\}/);
  }
});
