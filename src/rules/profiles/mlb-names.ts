import { nameLocale } from '../../i18n';
import { rng } from '../../draftroom';
import type { Locale } from '../../i18n';
import foreignLabels from '../../i18n/names/foreign-name-labels.json';
import koreanLabels from '../../i18n/names/korean-name-labels.json';
import bio from '../../i18n/profiles/mlb-names.json';
import countries from '../../leagues/us/data/birth-countries-2026.json';
import suffixes from '../../leagues/us/data/name-suffixes.json';
import { createUSEntryEligibility } from '../../leagues/us/entry-eligibility';
import { historicalFirstSigningDate } from '../../leagues/us/entry-record';
import type { Player, ProfilePlayerIdentity } from '../../model/types';
import type { LeagueNames } from '../names';
import weights from './mlb-name-weights.json';

type Row = readonly [string, string, string];
type Localized = ProfilePlayerIdentity['names'];
type Pool = keyof typeof foreignLabels | 'korean';
type CountryRow = readonly [string, number, Pool, string, string, string];
const asRow = (row: string[]): Row => {
  if (row.length !== 3 || row.some((value) => !value.trim())) throw new Error('A fictional name requires three localized labels');
  return [row[0]!, row[1]!, row[2]!];
};
const POOLS = Object.fromEntries(Object.entries({ ...foreignLabels, korean: { given: koreanLabels.givenNames, family: koreanLabels.surnames } })
  .map(([key, value]) => [key, { given: value.given.map(asRow), family: value.family.map(asRow) }])) as Record<Pool, { given: Row[]; family: Row[] }>;
const SUFFIXES = suffixes.map(asRow);
const COUNTRY_ROWS: CountryRow[] = countries.rows.map((row) => {
  if (row.length !== 6 || typeof row[0] !== 'string' || typeof row[1] !== 'number' || row[1] <= 0
    || typeof row[2] !== 'string' || !(row[2] in POOLS) || row.slice(3).some((value) => typeof value !== 'string' || !value)) throw new Error('Invalid N1 country row');
  return [row[0], row[1], row[2] as Pool, row[3] as string, row[4] as string, row[5] as string];
});
const TOTAL_COUNTRY_WEIGHT = COUNTRY_ROWS.reduce((sum, row) => sum + row[1], 0);
const FAMILY_WEIGHTS: Readonly<Record<string, number>> = weights.family;
const GIVEN_WEIGHTS: Readonly<Record<string, number>> = weights.given;
const normalize = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const BLOCKED = new Set(weights.blockedEnglish.map(normalize));
export const MLB_NAME_ATTEMPTS = 8;
export const MLB_NAME_DRAWS = MLB_NAME_ATTEMPTS * 5;
export const MLB_BIO_LABELS = bio;

const localize = (row: Row): Localized => ({ ko: row[0], en: row[1], ja: row[2] });
const unit = (value: number): number => {
  if (!Number.isFinite(value)) throw new Error('Name RNG must return a finite value');
  return Math.min(1 - Number.EPSILON, Math.max(0, value));
};
function pick(pool: readonly Row[], table: Readonly<Record<string, number>> | undefined, fallback: number, value: number): Row {
  let at = unit(value) * pool.reduce((total, row) => total + (table?.[row[1]] ?? fallback), 0);
  for (const row of pool) { at -= table?.[row[1]] ?? fallback; if (at < 0) return row; }
  return pool.at(-1)!;
}
function assembled(pool: Pool, first: Row, family: Row, second?: Row, suffix?: Row): Localized {
  const east = pool === 'japan' || pool === 'taiwan' || pool === 'korean';
  const parts = east ? [family, first] : [first, ...(second ? [second] : []), family, ...(suffix ? [suffix] : [])];
  return { ko: parts.map((row) => row[0]).join(pool === 'korean' || pool === 'taiwan' ? '' : ' '),
    en: parts.map((row) => row[1]).join(' '), ja: parts.map((row) => row[2]).join('・') };
}
export function mlbNameBlocked(names: Localized): boolean {
  if (BLOCKED.has(normalize(names.en))) return true;
  // The Eastern pools display family-first; official player records generally use given-first.
  const parts = names.en.split(' ');
  return parts.length === 2 && BLOCKED.has(normalize(`${parts[1]} ${parts[0]}`));
}
/** All language pools consume exactly40 draws. Rejections never perturb the ability stream. */
export function mlbLocalizedName(r: () => number, used: Set<string>, pool: Pool = 'west'): Localized {
  const rows = POOLS[pool], western = pool === 'west';
  let chosen: Localized | undefined;
  const valid = (names: Localized) => !used.has(names.ko) && !mlbNameBlocked(names);
  for (let i = 0; i < MLB_NAME_ATTEMPTS; i++) {
    const values = Array.from({ length: 5 }, () => unit(r()));
    // The remaining draws still count, even after the selected name is fixed.
    if (chosen) continue;
    const first = pick(rows.given, western ? GIVEN_WEIGHTS : undefined, western ? weights.givenDefault : 1, values[0]!);
    const family = pick(rows.family, western ? FAMILY_WEIGHTS : undefined, western ? weights.familyDefault : 1, values[1]!);
    const second = pool === 'latin' && values[2]! < 0.15 ? pick(rows.given, undefined, 1, values[3]!) : undefined;
    const suffix = ['west', 'latin', 'dutch'].includes(pool) && values[4]! < 0.04 ? SUFFIXES[0] : undefined;
    const names = assembled(pool, first, family, second, suffix);
    if (family[0] !== first[0] && family[0] !== second?.[0] && valid(names)) chosen = names;
  }
  // A bounded deterministic scan makes dense pools reliable without unbounded retries or new draws.
  if (!chosen) outer: for (const first of rows.given) for (const family of rows.family) {
    const names = assembled(pool, first, family);
    if (family[0] !== first[0] && valid(names)) { chosen = names; break outer; }
  }
  if (!chosen) throw new Error(`Fictional ${pool} name pool exhausted`);
  used.add(chosen.ko); return chosen;
}
export const mlbName = (r: () => number, used: Set<string>): { name: string } => ({ name: mlbLocalizedName(r, used).ko });

/** Pure known-pool transliteration. There is no global name-to-player registry. Unknown edits pass through. */
export function mlbNameLabel(name: string, locale: Locale): string {
  if (locale === 'ko') return name;
  for (const [key, rows] of Object.entries(POOLS) as [Pool, typeof POOLS[Pool]][]) {
    if (key === 'korean' || key === 'taiwan') {
      const family = [...rows.family].sort((a, b) => b[0].length - a[0].length).find((row) => name.startsWith(row[0]));
      const given = family && rows.given.find((row) => name === family[0] + row[0]);
      if (family && given) return assembled(key, given, family)[nameLocale(locale)];
      continue;
    }
    const parts = name.split(' '), suffix = SUFFIXES.find((row) => row[0] === parts.at(-1));
    if (suffix) parts.pop();
    if (key === 'japan') {
      const family = rows.family.find((row) => row[0] === parts[0]), first = rows.given.find((row) => row[0] === parts[1]);
      if (!suffix && parts.length === 2 && family && first) return assembled(key, first, family)[nameLocale(locale)];
      continue;
    }
    if (parts.length !== 2 && !(key === 'latin' && parts.length === 3)) continue;
    const first = rows.given.find((row) => row[0] === parts[0]), family = rows.family.find((row) => row[0] === parts.at(-1));
    const second = parts.length === 3 ? rows.given.find((row) => row[0] === parts[1]) : undefined;
    if (first && family && (parts.length === 2 || second)) return assembled(key, first, family, second, suffix)[nameLocale(locale)];
  }
  return name;
}
/** Player-aware display preserves edits even when they resemble another known pool name. */
export function mlbPlayerNameLabel(player: Pick<Player, 'name' | 'origin'>, locale: Locale): string {
  const identity = player.origin.identity;
  return identity && player.name === identity.names.ko ? identity.names[nameLocale(locale)] : player.name;
}

export function mlbIdentity(seed: string, id: string, used: Set<string> = new Set()): ProfilePlayerIdentity {
  if (!seed || !id || TOTAL_COUNTRY_WEIGHT !== 948) throw new Error('Invalid MLB identity seed or country table');
  const draw = rng(`${seed}|us-birth-country-v1|${id}`)() * TOTAL_COUNTRY_WEIGHT;
  let accumulated = 0;
  const country = COUNTRY_ROWS.find((row) => (accumulated += row[1]) > draw)!;
  return { version: 'mlb-n1-v1', names: mlbLocalizedName(rng(`${seed}|mlb-person-name-v1|${id}`), used, country[2]),
    birthCountry: country[0], countryNames: localize([country[3], country[4], country[5]]), source: 'fictional', amateurBiographyAvailable: false };
}

/** The caller may use S15 for unrecorded historical entry only. This helper never signs or dates a player. */
export const mlbHistoricalFirstSigningDate = historicalFirstSigningDate;
export const mlbEntryEligibility = createUSEntryEligibility;
export function mlbBiographyLabel(text: string, locale: Locale): string {
  const match = [bio.note, ...Object.values(bio.qualification), ...Object.values(bio.residency),
    ...COUNTRY_ROWS.map((row) => localize([row[3], row[4], row[5]]))].find((row) => row.ko === text);
  return match ? (locale === 'es' && 'es' in match ? String(match.es) : match[nameLocale(locale)]) : text;
}

export const MLB_NAMES: LeagueNames = {
  pool: 'en-us', makeName: mlbName,
  nameLabel: mlbNameLabel, playerLabel: mlbPlayerNameLabel, biographyLabel: mlbBiographyLabel,
  // The class already has its saved N1 identity. A historical label pass must not redraw its country/name.
  eraName: (name) => name,
  draftClass: (players, key, assessedOn) => {
    const used = new Set(players.filter((p) => p.origin.kind === 'foreign' || p.origin.identity).map((p) => p.name));
    return players.map((p) => {
      if (p.origin.kind === 'foreign' || p.origin.identity) return p;
      const year = p.origin.draftYear;
      if (!Number.isSafeInteger(year) || year! < 1 || year! > 9999) throw new Error('MLB fictional entry requires the source draft year');
      const identity = mlbIdentity(key, p.id, used);
      const assessment = assessedOn ?? mlbHistoricalFirstSigningDate(key, p.id, identity.birthCountry, year!);
      const eligibility = mlbEntryEligibility(key, p, identity, assessment);
      // No ability, contract, professional start, birthday, career or service fields are changed.
      return { ...p, name: identity.names.ko, birthplace: identity.countryNames.ko,
        origin: { ...p.origin, identity, entryEligibility: eligibility, sourceAmateurIntent: p.amateur.intent,
          pathway: bio.residency[eligibility.residency].ko },
        education: { qualification: bio.qualification[eligibility.academic].ko, school: '', schoolTier: '', region: '', pathText: bio.note.ko, history: [] },
        amateur: { ...p.amateur, awards: [], intent: null, record: { kind: p.amateur.record.kind, games: 0 } } };
    });
  },
};
