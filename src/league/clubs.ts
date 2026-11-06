import { leagueProfile } from '../rules/profile';
import { k as __i18n_k } from '../i18n/index';
/* The ten existing clubs as league teams. Names, colours and regions come from Draft Room; stadium
   names and seat counts are real (docs/RULES.md §10). Park factors are the game's own estimates. */
import { eulreul } from './josa';
import type { Team } from '../model/types';

/** Fresh team objects from the selected league, in its original order. */
export const existingTeams = (): Team[] => leagueProfile().clubs();
export const parkFactor = (teamId: string) => leagueProfile().clubData.parkFactor(teamId);
export const fictionalLabels = () => leagueProfile().clubData.fictionalLabels();
/** Compatibility export for KBO fixtures. Runtime screens use fictionalLabels(). */
export { KBO_FICTIONAL_LABELS as FICTIONAL_LABELS } from '../rules/profiles/kbo-clubs';

// ── Club names (V0.13) ──────────────────────────────────────────────────────────────────────────
// The game keeps the real club names (a free fan game, no logos; docs/PLAN-1.0.md §3). The player can
// rename the clubs in the settings (2.0.9: every club, ours and the new ones too), or switch to a ready-made fictional set. Only the labels
// change: ids, cities, ballparks' seats and park factors, owners' types and founding years stay.

/** What the player can rename: the club's name and short name, its colour, the owner's name, the ballpark. */
export interface ClubLabel {
  name: string;
  short: string;
  color: string;
  company: string;
  stadium: string;
}

export const labelOf = (t: Team): ClubLabel => ({ name: t.name, short: t.short, color: t.color, company: t.parent.name, stadium: t.stadium.name });

/** The real names, as a new league has them. */
export const realLabels = (): Record<string, ClubLabel> => Object.fromEntries(existingTeams().map((t) => [t.id, labelOf(t)]));

/** A fictional set, for players who prefer it (and the fallback if a rights holder ever asks). */
export const CLUB_NAME = { min: 2, max: 14 };
export const CLUB_SHORT = { min: 1, max: 4 };
export const COMPANY_NAME = { min: 2, max: 20 };
export const BALLPARK_NAME = { min: 2, max: 20 };

/** What is wrong with a set of labels, one line per problem (empty: fine). Names and short names must
    differ from every other club's, ours and the rival's included; two clubs may share a ballpark. */
export function labelProblems(teams: Team[], labels: Record<string, ClubLabel>): string[] {
  const out: string[] = [];
  const final = teams.map((t) => (labels[t.id] ? { ...labelOf(t), ...trimmed(labels[t.id]!), id: t.id } : { ...labelOf(t), id: t.id }));
  for (const t of final) {
    if (!labels[t.id]) continue;
    const who = labelOf(teams.find((x) => x.id === t.id)!).short;
    const len = (v: string, r: { min: number; max: number }, what: string) => {
      if (v.length < r.min || v.length > r.max) out.push(__i18n_k("league.clubs.labelProblems.len.48b83f17", { who: who, what: what, min: r.min, max: r.max }));
    };
    len(t.name, CLUB_NAME, __i18n_k("league.clubs.labelProblems.3417788b"));
    len(t.short, CLUB_SHORT, __i18n_k("league.clubs.labelProblems.7d2842b0"));
    len(t.company, COMPANY_NAME, __i18n_k("league.clubs.labelProblems.cf76b767"));
    len(t.stadium, BALLPARK_NAME, __i18n_k("league.clubs.labelProblems.f61c862b"));
    if (!/^#[0-9a-f]{6}$/i.test(t.color)) out.push(__i18n_k("league.clubs.labelProblems.991eb0c5", { who: who }));
    for (const o of final) {
      if (o.id === t.id) continue;
      if (o.name === t.name) out.push(__i18n_k("league.clubs.labelProblems.07562d3d", { who: who, quoted: quoted(t.name) }));
      if (o.short === t.short) out.push(__i18n_k("league.clubs.labelProblems.add5a10f", { who: who, quoted: quoted(t.short) }));
    }
  }
  return [...new Set(out)];
}

/** "두산"을, "LG"를: the particle follows the word, not the quote mark. */
const quoted = (w: string) => `"${w}"${eulreul(w).slice(w.length)}`;
const trimmed = (l: ClubLabel): ClubLabel => ({ name: l.name.trim(), short: l.short.trim(), color: l.color.trim(), company: l.company.trim(), stadium: l.stadium.trim() });

/** Renames clubs (2.0.9: every club, new ones included). Articles already written keep the old names. */
export function renameClubs(teams: Team[], labels: Record<string, ClubLabel>) {
  const problems = labelProblems(teams, labels);
  if (problems.length) throw new Error(problems[0]);
  for (const t of teams) {
    const l = labels[t.id];
    if (!l) continue;
    const x = trimmed(l);
    t.name = x.name;
    t.short = x.short;
    t.color = x.color;
    t.parent = { ...t.parent, name: x.company };
    t.stadium = { ...t.stadium, name: x.stadium };
  }
}
