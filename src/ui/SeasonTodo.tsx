/* This winter's to-do list on the club home (the user's request, from the home mockup): the offseason in the game's own
   order (offseason.ts OFFSEASON_STEPS, or the league profile's order for NPB and MLB), each step done, under way or
   still ahead. The market's internal segments read as one free-agency item. */
import { t } from '../i18n';
import { offseasonSteps, type OffseasonStep } from '../league/offseason';
import type { LeagueState } from '../league/state';

const GROUP: Partial<Record<OffseasonStep, string>> = {
  freeAgency: 'freeAgency', faAfterDraft: 'freeAgency', faBeforeRegistration: 'freeAgency', faBeforeActiveDraft: 'freeAgency',
  faFinish: 'freeAgency', retentionPlan: 'freeAgency', retention: 'freeAgency', rookieContracts: 'renew',
};
const group = (step: OffseasonStep) => GROUP[step] ?? step;

export interface TodoItem { id: string; state: 'done' | 'now' | 'next' }

/** The steps as the list shows them, in order, with consecutive segments of one item merged. */
export function seasonTodo(s: LeagueState): TodoItem[] {
  // Right after the season, before the winter's first step, every step is still ahead.
  if (!s.offseason && s.phase !== 'offseason') return [];
  const at = s.offseason?.step ?? -1;
  const steps = offseasonSteps(s), out: (TodoItem & { from: number; to: number })[] = [];
  steps.forEach((step, i) => {
    const id = group(step), last = out.at(-1);
    if (last && last.id === id) last.to = i;
    else out.push({ id, state: 'next', from: i, to: i });
  });
  return out.map(({ id, from, to }) => ({ id, state: at > to ? 'done' : at >= from ? 'now' : 'next' }));
}

export function SeasonTodo({ league }: { league: LeagueState }) {
  const items = seasonTodo(league);
  if (!items.length) return null;
  const done = items.filter(x => x.state === 'done').length;
  return <section class="season-todo" aria-labelledby="season-todo-title">
    <header><h3 id="season-todo-title">{t('port.content.todo.heading' as Parameters<typeof t>[0])}</h3>
      <span class="season-todo-count">{done} / {items.length}</span></header>
    <p class="muted small">{t('port.content.todo.note' as Parameters<typeof t>[0])}</p>
    <ol>
      {items.map(x => <li class={x.state} aria-current={x.state === 'now' ? 'step' : undefined}>
        <span class="mark" aria-hidden="true">{x.state === 'done' && <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5l2.5 2.5 4.5-5" /></svg>}</span>
        <span>{t(`port.content.todo.step.${x.id}` as Parameters<typeof t>[0])}</span>
        {x.state === 'now' && <small>{t('port.content.todo.now' as Parameters<typeof t>[0])}</small>}
      </li>)}
    </ol>
  </section>;
}
