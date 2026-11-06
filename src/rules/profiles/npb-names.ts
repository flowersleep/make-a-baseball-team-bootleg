import resource from '../../i18n/profiles/npb.json';
import nameWeights from './npb-name-weights.json';
import labels from '../../i18n/names/foreign-name-labels.json';
import { rng } from '../../draftroom';
import type { LeagueNames } from '../names';
import { getLocale, type Locale } from '../../i18n';
import type { Player } from '../../model/types';
import { NPB_CLUBS } from './npb-clubs';

// Family weights: 2013 Meiji Yasuda surname survey shares ×100. Unlisted entries use 0.20%.
// Given weights: game-model rank weights for readings in the survey's birth-year ranking.
// Readings/translations reuse our existing Japanese pool; no real full-name roster is imported.
export const NPB_FAMILY_WEIGHTS: Record<string, number> = nameWeights.family;
export const NPB_GIVEN_WEIGHTS: Record<string, number> = nameWeights.given;
/** Known famous/pro-player exact-name exclusions, extensible without changing the generator. */
export const NPB_BLOCKED_NAMES = new Set(nameWeights.blocked);
const family = labels.japan.family, given = labels.japan.given;
const draw = (pool: string[][], weights: Record<string, number>, fallback: number, value: number) => {
  let at = Math.min(1 - Number.EPSILON, Math.max(0, value)) * pool.reduce((sum, row) => sum + (weights[row[0]!] ?? fallback), 0);
  for (const row of pool) { at -= weights[row[0]!] ?? fallback; if (at < 0) return row[0]!; }
  return pool.at(-1)![0]!;
};
export const NPB_NAME_ATTEMPTS = 8;
export function npbName(r: () => number, used: Set<string>): { name: string } {
  let chosen = '';
  // Always consume the fixed 16 draws, even when the first candidate is valid.
  for (let i = 0; i < NPB_NAME_ATTEMPTS; i++) {
    const name = `${draw(family, NPB_FAMILY_WEIGHTS, 20, r())} ${draw(given, NPB_GIVEN_WEIGHTS, 3, r())}`;
    if (!chosen && !used.has(name) && !NPB_BLOCKED_NAMES.has(name)) chosen = name;
  }
  // A bounded deterministic scan handles duplicate-heavy classes without extra random draws.
  if (!chosen) outer: for (const f of family) for (const g of given) {
    const name = `${f[0]} ${g[0]}`;
    if (!used.has(name) && !NPB_BLOCKED_NAMES.has(name)) { chosen = name; break outer; }
  }
  if (!chosen) throw new Error('Japanese fictional name pool exhausted');
  used.add(chosen); return { name: chosen };
}
export function npbNameLabel(name: string, locale: Locale): string {
  const [f, g] = name.split(' '), column = locale === 'ko' ? 0 : locale === 'en' ? 1 : 2;
  const last = family.find((row) => row[0] === f), first = given.find((row) => row[0] === g);
  return last && first ? `${last[column]}${locale === 'ja' ? '・' : ' '}${first[column]}` : name;
}

export const NPB_BIO_LABELS = resource.biography;
function domesticBiography(p: Player, city: string): Player {
  const college = /대|college|university/i.test(p.origin.pathway);
  const high = /고졸|high/i.test(p.origin.pathway);
  const kind = high ? 'high' : college ? 'college' : 'corporate';
  const school = `${city} ${NPB_BIO_LABELS[kind].ko}`;
  return { ...p, birthplace: city, origin: { ...p.origin, nationality: resource.biography.nationality.ko, pathway: resource.biography.pathway[kind].ko, entryCategory: high ? 'high-school' : college ? 'college' : 'corporate' },
    education: { ...p.education, qualification: resource.biography.qualification[kind].ko, school, region: city, pathText: NPB_BIO_LABELS.note.ko,
      history: p.education.history.map((h, i) => ({ ...h, institutionId: `npb-fictional-${p.id}-${i}`, name: school, kind: high ? 'high-school' : college ? 'college' : 'corporate', region: city, status: '', note: NPB_BIO_LABELS.note.ko })) },
    amateur: { ...p.amateur, awards: [] }, service: { ...p.service, military: 'exempt' } };
}
export const NPB_NAMES: LeagueNames = {
  pool: 'ja', makeName: npbName,
  careerStage: (entry) => {
    if (!entry.institutionId.startsWith('npb-fictional-')) return undefined;
    const kind = entry.kind === 'college' ? 'college' : entry.kind === 'corporate' ? 'corporate' : 'highSchool';
    return { kind, label: NPB_BIO_LABELS.pathway[kind === 'highSchool' ? 'high' : kind][getLocale()] };
  },
  eraName: (_name, birthYear, key, used) => npbName(rng(`${key}|ja|${birthYear}`), used).name,
  draftClass: (players, key) => {
    const random = rng(`${key}|npb-names`), used = new Set(players.filter((p) => p.origin.kind === 'foreign').map((p) => p.name));
    return players.map((p, i) => p.origin.kind === 'foreign' ? p : { ...domesticBiography(p, NPB_CLUBS[i % NPB_CLUBS.length]!.city.ko), name: npbName(random, used).name });
  },
};
