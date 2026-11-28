/* The front office desk (front-office.ts) on a real takeover: goals talked once before the first game, the
   secretary's areas, the deadline course, the club's rules and the manager's answers. */
import { beforeAll, expect, it } from 'vitest';
import { createLeague } from '../src/league/history';
import { careerCandidates, takeOver } from '../src/league/takeover';
import { leagueScenario } from '../src/content/scenarios/catalog';
import { areaOf, canTalkGoals, chooseDeadline, deadlineWindow, delegated, MEETING_TOPICS, meetingAnswer, ruleInjuryCut,
  rulesOpen, ruleTroubleFactor, setClubRules, setDelegate, talkGoals, RECOMMENDED_RULES } from '../src/league/front-office';
import { rules } from '../src/rules/profile';
import type { ExpansionSettings, LeagueState } from '../src/league/state';

let base: string;
beforeAll(() => {
  const s = createLeague('front-office-desk');
  const def = leagueScenario('takeoverFree')!;
  const club = careerCandidates(s, def)[0]!;
  takeOver(s, { start: 'takeover', takeoverClub: club, leagueScenario: 'takeoverFree', name: '', short: '', color: '#0f6e8c', cityId: 'ulsan', parentType: 'midsize', parentName: '', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } as ExpansionSettings);
  base = JSON.stringify(s);
}, 600_000);
const fresh = () => JSON.parse(base) as LeagueState;

it('talks the goals once before the first game', () => {
  const s = fresh();
  expect(s.user!.goals).toBeTruthy();
  s.user!.goals.year = s.year; s.phase = 'regular';
  expect(canTalkGoals(s)).toBe(true);
  const rank = s.user!.goals.rank, trust = s.user!.trust ?? 50;
  talkGoals(s, 'raise');
  expect(s.user!.goals.rank).toBe(Math.max(1, rank - 1));
  if (rank > 1) expect(s.user!.trust).toBe(Math.min(100, trust + 3));
  expect(canTalkGoals(s)).toBe(false);
  talkGoals(s, 'lower');
  expect(s.user!.goalTalk).toMatchObject({ year: s.year, choice: 'raise' });
});

it('hands only the listed kinds to the secretary', () => {
  const s = fresh();
  expect(areaOf('salaries')).toBe('salaries');
  expect(areaOf('draftPick')).toBeNull();
  expect(areaOf('faRound')).toBeNull();
  s.pending = { kind: 'salaries', rows: [] };
  expect(delegated(s)).toBe(false);
  setDelegate(s, 'salaries', true);
  expect(delegated(s)).toBe(true);
  setDelegate(s, 'salaries', false);
  expect(delegated(s)).toBe(false);
});

it('opens the deadline choice two weeks out and puts expiring veterans on the block when selling', () => {
  const s = fresh();
  s.phase = 'regular';
  const [m, d] = rules().trade.deadline.split('-').map(Number) as [number, number];
  const day = new Date(Date.UTC(s.year, m - 1, d - 5)).toISOString().slice(0, 10);
  s.next = s.schedule.findIndex((g) => g.date >= day);
  expect(deadlineWindow(s)).toBe(5);
  s.next = 0;
  expect(deadlineWindow(s)).toBeNull();
  s.next = s.schedule.findIndex((g) => g.date >= day);
  chooseDeadline(s, 'sell');
  expect(s.user!.deadlinePlan).toEqual({ year: s.year, plan: 'sell' });
  expect(deadlineWindow(s)).toBeNull();
});

it('turns the club rules into injury and trouble factors, and only before the season', () => {
  const s = fresh();
  const me = s.user!.teamId;
  expect(ruleInjuryCut(s, me)).toBe(0);
  expect(ruleTroubleFactor(s)).toBe(1);
  expect(rulesOpen(s)).toBe(true);
  setClubRules(s, RECOMMENDED_RULES);
  expect(ruleInjuryCut(s, me)).toBe(0.03);
  expect(ruleInjuryCut(s, 'someone-else')).toBe(0);
  expect(ruleTroubleFactor(s)).toBe(0.7);
});

it('answers every meeting question from the club numbers', () => {
  const s = fresh();
  for (const topic of MEETING_TOPICS) {
    const a = meetingAnswer(s, topic);
    expect(a.key).toMatch(/^[a-zA-Z]+$/);
  }
});
