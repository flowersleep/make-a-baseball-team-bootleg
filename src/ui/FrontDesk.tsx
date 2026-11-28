/* The front office desk (front-office.ts): the owner's goals and the deadline course on the club home; the secretary,
   the club's rules and the manager's meeting in the office. */
import { useState } from 'preact/hooks';
import { displayText, t } from '../i18n';
import { MANAGER_STYLES } from '../league/staff';
import type { Action } from '../league/actions';
import type { LeagueState } from '../league/state';
import { canTalkGoals, deadlineWindow, DELEGATE_ORDER, expiringVeterans, lowerChance, MEETING_TOPICS, meetingAnswer,
  RECOMMENDED_RULES, RULE_KEYS, ruleStrictness, rulesOpen, type ClubRules, type DeadlinePlan, type MeetingTopic, type RuleLevel } from '../league/front-office';
import { clubState } from '../league/fans';
import { MonoGlyph } from './MonoGlyph';
import { money } from './format';
import './FrontDesk.css';

type Key = Parameters<typeof t>[0];
const text = (key: string, vars?: Record<string, string | number>) => t(`port.content.desk.${key}` as Key, vars as never);

/** The owner's letter: this season's goals, and once before the first game, a talk about them. */
export function OwnerGoalsCard({ league, act }: { league: LeagueState; act: (a: Action) => void }) {
  const u = league.user, g = u?.goals;
  if (!u || !g || g.year !== league.year) return null;
  const open = canTalkGoals(league), talk = u.goalTalk?.year === league.year ? u.goalTalk : null;
  if (!open && !talk) return null;
  return <section class="desk-card" aria-labelledby="desk-goals">
    <header><MonoGlyph name="office" /><div><p class="muted small">{text('goals.from')}</p><h3 id="desk-goals">{text('goals.title', { year: g.year })}</h3></div></header>
    <ol class="desk-goals">
      <li>{text('goals.rank', { rank: g.rank })}</li>
      <li>{text('goals.fans', { fans: g.fans.toLocaleString() })}</li>
      <li>{text('goals.result')}</li>
    </ol>
    {open ? <>
      <div class="desk-choices">
        <button type="button" class="primary" onClick={() => act({ kind: 'goalTalk', choice: 'accept' })}><strong>{text('goals.accept')}</strong><small>{text('goals.acceptNote')}</small></button>
        <button type="button" disabled={g.rank <= 1} onClick={() => act({ kind: 'goalTalk', choice: 'raise' })}><strong>{text('goals.raise')}</strong><small>{text('goals.raiseNote', { rank: Math.max(1, g.rank - 1) })}</small></button>
        <button type="button" onClick={() => act({ kind: 'goalTalk', choice: 'lower' })}><strong>{text('goals.lower')}</strong><small>{text('goals.lowerNote', { rank: g.rank + 1, pct: Math.round(lowerChance(league) * 100) })}</small></button>
      </div>
      <p class="muted small">{text('goals.once')}</p>
    </> : talk && <p role="status" class={talk.ok ? 'desk-ok' : 'desk-bad'}>{text(`goals.done.${talk.choice}${talk.ok ? '' : 'No'}`, { rank: g.rank })}</p>}
  </section>;
}

/** Two weeks before the trade deadline: buy, hold or sell. */
export function DeadlineCard({ league, act }: { league: LeagueState; act: (a: Action) => void }) {
  const left = deadlineWindow(league);
  if (left === null) return null;
  const veterans = expiringVeterans(league).length;
  const plans: DeadlinePlan[] = ['buy', 'hold', 'sell'];
  return <section class="desk-card" aria-labelledby="desk-deadline">
    <header><MonoGlyph name="handshake" /><div><p class="muted small">{text('deadline.from')}</p><h3 id="desk-deadline">{text('deadline.title')}</h3></div>
      <span class="desk-tag bad">{text('deadline.left', { days: left })}</span></header>
    <div class="desk-choices">
      {plans.map(plan => <button type="button" class={plan === 'hold' ? 'primary' : ''} onClick={() => act({ kind: 'deadlinePlan', plan })}>
        <strong>{text(`deadline.${plan}`)}</strong><small>{text(`deadline.${plan}Note`, { count: veterans })}</small>
      </button>)}
    </div>
    <p class="muted small">{text('deadline.default')}</p>
  </section>;
}

/** The secretary: each kind of decision handed over or kept, and what it answered lately. */
export function Delegation({ league, act }: { league: LeagueState; act: (a: Action) => void }) {
  const on = new Set(league.user?.delegate ?? []);
  const log = [...(league.user?.delegateLog ?? [])].reverse().slice(0, 6);
  return <section class="desk-panel" aria-labelledby="desk-secretary">
    <header class="desk-panel-head"><h3 id="desk-secretary">{text('secretary.title')}</h3><span class="mono">{text('secretary.count', { n: on.size, total: DELEGATE_ORDER.length })}</span></header>
    <p class="muted small">{text('secretary.note')}</p>
    <ul class="desk-rows">
      {DELEGATE_ORDER.map(area => <li>
        <div><strong>{text(`secretary.area.${area}`)}</strong><small class="muted">{text(`secretary.area.${area}.note`)}</small></div>
        <div class="segmented" role="group" aria-label={text(`secretary.area.${area}`)}>
          <button type="button" aria-pressed={!on.has(area)} onClick={() => act({ kind: 'delegate', area, on: false })}>{text('secretary.self')}</button>
          <button type="button" aria-pressed={on.has(area)} onClick={() => act({ kind: 'delegate', area, on: true })}>{text('secretary.hand')}</button>
        </div>
      </li>)}
      <li class="desk-fixed"><div><strong>{text('secretary.kept')}</strong><small class="muted">{text('secretary.keptNote')}</small></div></li>
    </ul>
    {log.length > 0 && <>
      <h4>{text('secretary.log')}</h4>
      <ul class="desk-log">{log.map(x => <li><span class="mono">{x.date.slice(5).replace('-', '/')}</span> {text(`secretary.area.${x.area}`)}</li>)}</ul>
    </>}
  </section>;
}

/** The club's rules (fines): three rules, each none, light or strict. */
export function ClubRulesPanel({ league, act }: { league: LeagueState; act: (a: Action) => void }) {
  const saved = league.user?.clubRules;
  const [draft, setDraft] = useState<ClubRules>(saved ? { slide: saved.slide, conduct: saved.conduct, offField: saved.offField } : RECOMMENDED_RULES);
  const open = rulesOpen(league);
  const strict = draft.slide + draft.conduct + draft.offField;
  const fines: Record<(typeof RULE_KEYS)[number], string[]> = { slide: ['0', '100', '1000'], conduct: ['0', '100', '1000'], offField: ['0', '500', '1000'] };
  return <section class="desk-panel" aria-labelledby="desk-rules">
    <header class="desk-panel-head"><h3 id="desk-rules">{text('rules.title')}</h3>{saved && <span class="desk-tag">{text('rules.saved', { year: saved.year })}</span>}</header>
    <p class="muted small">{text(open ? 'rules.note' : 'rules.locked')}</p>
    <ul class="desk-rows">
      {RULE_KEYS.map(key => <li>
        <div><strong>{text(`rules.${key}`)}</strong><small class="muted">{text(`rules.${key}.note`)}</small></div>
        <div class="segmented" role="group" aria-label={text(`rules.${key}`)}>
          {([0, 1, 2] as RuleLevel[]).map(level => <button type="button" disabled={!open} aria-pressed={draft[key] === level}
            onClick={() => setDraft({ ...draft, [key]: level })}>{level === 0 ? text('rules.none') : money(Number(fines[key][level]!))}</button>)}
        </div>
      </li>)}
    </ul>
    <p class={strict >= 4 ? 'desk-bad small' : 'muted small'}>{text(strict >= 4 ? 'rules.strict' : 'rules.mild')}</p>
    {open && <div class="desk-actions">
      <button type="button" onClick={() => setDraft(RECOMMENDED_RULES)}>{text('rules.recommended')}</button>
      <button type="button" class="primary" onClick={() => act({ kind: 'clubRules', rules: draft })}>{text('rules.save')}</button>
    </div>}
    {saved && ruleStrictness(league) >= 4 && <p class="muted small">{text('rules.veterans')}</p>}
  </section>;
}

/** The manager's meeting: questions picked from a list, answered from the club's numbers. */
export function ManagerMeeting({ league }: { league: LeagueState }) {
  const [asked, setAsked] = useState<MeetingTopic[]>([]);
  const manager = league.user ? clubState(league, league.user.teamId).staff?.manager : undefined;
  if (!manager) return null;
  const style = manager.style ?? 'balanced';
  return <section class="desk-panel" aria-labelledby="desk-meeting">
    <header class="desk-panel-head"><h3 id="desk-meeting">{text('meeting.title', { name: manager.name })}</h3><span class="desk-tag">{displayText(MANAGER_STYLES[style].label)}</span></header>
    <div class="desk-chat" aria-live="polite">
      {asked.length === 0 && <p class="muted small">{text('meeting.empty')}</p>}
      {asked.map(topic => { const a = meetingAnswer(league, topic); return <>
        <p class="desk-q">{text(`meeting.q.${topic}`)}</p>
        <p class="desk-a">{text(`meeting.answer.${a.key}`, a.vars)}</p>
      </>; })}
    </div>
    <div class="desk-topics">
      {MEETING_TOPICS.map(topic => <button type="button" disabled={asked.includes(topic)} onClick={() => setAsked([...asked, topic])}>{text(`meeting.q.${topic}`)}</button>)}
    </div>
  </section>;
}

export function FrontDesk({ league, act }: { league: LeagueState; act: (a: Action) => void }) {
  return <div class="front-desk">
    <Delegation league={league} act={act} />
    <ClubRulesPanel league={league} act={act} />
    <ManagerMeeting league={league} />
  </div>;
}
