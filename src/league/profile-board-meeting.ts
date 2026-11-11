import { rng } from '../draftroom';
import { k } from '../i18n';
import { inWindow, isBargainingYear, leanOf, nameKey, needed, stepFrom, votersFor, type AgendaItem, type BoardLeague } from '../content/board/agenda';
import { profileBoardCatalogue, profileBoardDefault, profileBoardValues, savedProfileBoardValue } from '../rules/profile-board';
import { baseProfileOf, profileOf } from '../rules/profile';
import { setEra } from './era';
import { addAlert } from './alerts';
import { addNews } from './news';
import { firstTeamIds, type LeagueState } from './state';
import type { BoardVote } from './board';
import { profileBoardFacts, type ProfileBoardFacts } from './profile-board-facts';
import { installProfileBoard, profileBoardState, type ProfileBoardDecision, type ProfileBoardMotion, type ProfileBoardRecord } from './profile-board-state';

export function hasProfileBoard(s: Pick<LeagueState, 'league'>): boolean {
  return (s.league === 'npb' || s.league === 'mlb') && profileOf(s.league).board?.agenda === s.league;
}
export function profileBoardMeets(s: LeagueState, year: number): boolean {
  const board = profileBoardState(s);
  return hasProfileBoard(s) && !!board?.on && year >= board.since && firstTeamIds(s, year).length >= 3;
}
export function profileBoardItems(s: LeagueState, season: number, meeting = false): AgendaItem[] {
  if (!hasProfileBoard(s)) return [];
  const winter = season - 1, board = profileBoardState(s), since = board?.since ?? winter;
  return profileBoardCatalogue(s.league as BoardLeague).filter(item => inWindow(item, season) &&
    (!meeting || (!item.cba || isBargainingYear(winter, since)) && !board?.log.some(row => row.item === item.id && row.year >= winter - 1)))
    .map(item => ({ ...item, values: profileBoardValues(baseProfileOf(s.league!), item, season, !!s.historical) }));
}
export function profileCurrentBoardValue(s: LeagueState, item: AgendaItem, season: number): number {
  return savedProfileBoardValue(profileBoardState(s)?.changes ?? [], item.id, season) ??
    profileBoardDefault(baseProfileOf(s.league!), item, season, !!s.historical);
}
export function profileMotionText(league: BoardLeague, motion: Pick<ProfileBoardMotion, 'item' | 'now' | 'value'>): string {
  const item = profileBoardCatalogue(league).find(i => i.id === motion.item);
  if (!item) throw new Error('Unknown profile board motion');
  return `${profileBoardName(item)}: ${motion.now} → ${motion.value}`;
}
export function profileBoardName(item: AgendaItem): string {
  return k(nameKey(item), item.side ? { league: k('port.board.sideName', { number: item.side === 'NL' || item.side === 'pacific' ? 2 : 1 }) } : {});
}
export function profileBoardLine(s: LeagueState, record: ProfileBoardRecord): string {
  const item = profileBoardCatalogue(s.league as BoardLeague).find(i => i.id === record.item);
  if (!item) return record.item;
  const args = { item: profileBoardName(item), year: record.year + 1, value: record.value, yes: record.yes, voters: Object.keys(record.votes).length };
  return k(record.withdrawn ? 'port.content.lboard.ui.unionRefused' : record.passed ? 'port.content.lboard.ui.passed' : 'port.content.lboard.ui.failed', args);
}
const vote = (score: number): BoardVote => score > .1 ? 'yes' : score < -.1 ? 'no' : 'abstain';
function expected(s: LeagueState, year: number, motion: ProfileBoardMotion, facts: ProfileBoardFacts): Record<string, BoardVote> {
  const item = profileBoardItems(s, year + 1, true).find(i => i.id === motion.item);
  if (!item) throw new Error('Unavailable profile board motion');
  return Object.fromEntries(votersFor(item, facts.clubs).map(club => [club.id,
    club.id === motion.by ? 'yes' : vote(leanOf(item, club.traits, motion.value > motion.now) * .3 + motion.push)]));
}
function motions(s: LeagueState, year: number, facts: ProfileBoardFacts): ProfileBoardMotion[] {
  const descending = new Set(['postingSeasons', 'faDomestic', 'faOverseas', 'faSeasons', 'salaryReduction', 'draftRounds', 'reserveClause']);
  return profileBoardItems(s, year + 1, true).flatMap(item => {
    const cause = facts.causes[item.cause] ?? 0;
    if (cause <= 0) return [];
    const now = profileCurrentBoardValue(s, item, year + 1), value = stepFrom(item, now, !descending.has(item.id));
    // Zero disables FA; it is not a further reduction of the required service.
    if (value === null || ['faDomestic', 'faOverseas'].includes(item.id) && value === 0) return [];
    return [{ item: item.id, now, value, by: null, push: .13 + cause * .13,
      ...(['unionMotion', 'bargaining'].includes(item.cause) ? { union: true as const } : {}) }];
  }).sort((a, b) => b.push - a.push || a.item.localeCompare(b.item)).slice(0, 2);
}
function options(s: LeagueState, year: number, committee: ProfileBoardMotion[], facts: ProfileBoardFacts): ProfileBoardMotion[] {
  return profileBoardItems(s, year + 1, true).filter(item => !committee.some(m => m.item === item.id) &&
    votersFor(item, facts.clubs).some(club => club.id === s.user!.teamId)).flatMap(item => {
    const now = profileCurrentBoardValue(s, item, year + 1);
    return [false, true].flatMap(up => {
      const value = stepFrom(item, now, up);
      return value === null ? [] : [{ item: item.id, now, value, by: s.user!.teamId, push: 0 }];
    });
  });
}
export function profileBoardDecision(s: LeagueState, year: number): ProfileBoardDecision | null {
  if (!s.user || !profileBoardMeets(s, year) || !firstTeamIds(s, year).includes(s.user.teamId)) return null;
  const facts = profileBoardFacts(s, year), committee = motions(s, year, facts), own = options(s, year, committee, facts);
  const expectedVotes = committee.map(m => expected(s, year, m, facts));
  const items = profileBoardItems(s, year + 1, true);
  return { kind: 'profileBoard', league: s.league as BoardLeague, year, motions: committee, expected: expectedVotes, options: own,
    optionYes: own.map(m => Object.values(expected(s, year, m, facts)).filter(v => v === 'yes').length),
    needs: expectedVotes.map(v => needed(s.league as BoardLeague, Object.keys(v).length)),
    sides: committee.map(m => items.find(i => i.id === m.item)?.side ?? null) };
}
function playersView(motion: ProfileBoardMotion): number {
  if (['faDomestic', 'faOverseas'].includes(motion.item) && (!motion.value || !motion.now)) return motion.value ? 1 : -1;
  const up = motion.value > motion.now ? 1 : -1;
  if (['faSeasons', 'faDomestic', 'faOverseas', 'postingSeasons', 'salaryReduction', 'reserveClause', 'draftRounds'].includes(motion.item)) return -up;
  if (['ppi', 'universalDH', 'alDH', 'centralDH', 'rosterLimit', 'activeDraft', 'developmentRoster', 'cap'].includes(motion.item)) return up;
  return 0;
}

/** A rejected labour motion is withdrawn through the existing protest/talks
 * outcome. It never installs a rejected rule or fabricates cancelled fixtures. */
export function holdProfileBoardMeeting(s: LeagueState, year: number, proposed?: ProfileBoardMotion[], ours: readonly BoardVote[] = []): void {
  if (!profileBoardMeets(s, year)) return;
  const board = profileBoardState(s)!;
  if (s.offseason?.year === year && s.offseason.boardHeld) return;
  if (board.log.some(record => record.year === year)) return;
  const facts = profileBoardFacts(s, year), list = proposed ?? motions(s, year, facts);
  const available = profileBoardItems(s, year + 1, true), seen = new Set<string>();
  // Validate the whole decision before drawing or writing anything.
  for (const m of list) {
    const item = available.find(i => i.id === m.item), now = item && profileCurrentBoardValue(s, item, year + 1);
    if (!item || seen.has(m.item) || m.now !== now || ![stepFrom(item, m.now, false), stepFrom(item, m.now, true)].includes(m.value) ||
      !Number.isFinite(m.push) || m.push < 0 || m.push > 1 || m.by !== null &&
      (m.by !== s.user?.teamId || !votersFor(item, facts.clubs).some(club => club.id === m.by))) throw new Error('Invalid profile board decision');
    seen.add(m.item);
  }
  if (ours.some(v => !['yes', 'no', 'abstain'].includes(v))) throw new Error('Invalid board vote');
  const random = rng(`${s.seed}|${s.league}:board:${year}`);
  const records: ProfileBoardRecord[] = list.map((m, index) => {
    const item = available.find(i => i.id === m.item)!, voters = votersFor(item, facts.clubs);
    const votes: Record<string, BoardVote> = {};
    for (const club of voters) {
      const chance = (random() - .5) * .5;
      votes[club.id] = club.id === s.user?.teamId ? (m.by === club.id ? 'yes' : ours[index] ?? 'abstain') :
        vote(leanOf(item, club.traits, m.value > m.now) * .3 + m.push + chance);
    }
    const yes = Object.values(votes).filter(v => v === 'yes').length, need = needed(s.league as BoardLeague, voters.length);
    const ownerPass = yes >= need;
    const view = playersView(m);
    const refused = ownerPass && (item.cba || view < 0) && random() >= (view > 0 ? .95 : view < 0 ? .2 : .8);
    return { ...m, year, votes, yes, need, passed: ownerPass && !refused, ...(refused ? { withdrawn: true as const } : {}) };
  });
  for (const record of records) {
    if (record.passed) board.changes.push({ from: year + 1, item: record.item, value: record.value });
    board.log.push(record);
  }
  if (s.offseason?.year === year) s.offseason.boardHeld = true;
  setEra(s);
  if (!records.length) return;
  const lines = records.map(record => profileBoardLine(s, record));
  const title = k(records.some(record => record.passed) ? 'league.board.text.24c660da' : 'league.board.text.51346f04');
  addNews(s, { id: `profile-board-${year}`, date: `${year}-11-01`, kind: 'season', title, body: lines.join(' '), quotes: [], facts: { motions: records.length }, players: [], mine: false });
  if (s.user) addAlert(s, { id: `profile-board-${year}`, date: `${year}-11-01`, kind: 'season', title, lines });
}
export function resolveProfileBoard(s: LeagueState, decision: ProfileBoardDecision, votes: BoardVote[], own: number | null): void {
  if (decision.league !== s.league || decision.year !== s.offseason?.year || votes.length !== decision.motions.length ||
    own !== null && (!Number.isInteger(own) || !decision.options[own])) throw new Error('Stale profile board decision');
  holdProfileBoardMeeting(s, decision.year, [...decision.motions, ...(own === null ? [] : [decision.options[own]!])], votes);
}
export function setProfileBoardOn(s: LeagueState, on: boolean): void {
  if (!hasProfileBoard(s)) return;
  const board = profileBoardState(s);
  if (board) board.on = on;
  else if (on) installProfileBoard(s, { on: true, since: s.offseason?.year ?? s.year, changes: [], log: [] });
}
export function setProfileRule(s: LeagueState, id: string, value: number): void {
  const season = (s.offseason?.year ?? s.year) + 1;
  const item = profileBoardItems(s, season).find(i => i.id === id);
  if (!item || profileBoardState(s)?.on || !item.values.includes(value)) throw new Error('Unavailable manual profile rule');
  let board = profileBoardState(s);
  if (!board) { board = { on: false, since: season - 1, changes: [], log: [] }; installProfileBoard(s, board); }
  board.changes = board.changes.filter(change => change.from !== season || change.item !== id);
  board.changes.push({ from: season, item: id, value, manual: true });
  setEra(s);
}
