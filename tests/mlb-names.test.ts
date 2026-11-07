import { afterEach, expect, it, vi } from 'vitest';
import { setLocale } from '../src/i18n';
import { generateDraftPool, rng } from '../src/draftroom';
import { fromDraftProspect } from '../src/model/player';
import { shiftProspect } from '../src/league/players';
import { MLB_NAMES, MLB_NAME_DRAWS, mlbLocalizedName, mlbNameBlocked, mlbNameLabel, mlbPlayerNameLabel,
  mlbIdentity, mlbHistoricalFirstSigningDate, mlbEntryEligibility, mlbBiographyLabel } from '../src/rules/profiles/mlb-names';
import { createUSIdentity } from '../src/leagues/us/identity';
import { generateUSResidency, q1AcademicQualification } from '../src/leagues/us/entry-eligibility';
import labels from '../src/i18n/names/foreign-name-labels.json';
import resources from '../src/i18n/profiles/mlb-names.json';
import weights from '../src/rules/profiles/mlb-name-weights.json';
import { loadSave } from './helpers';

afterEach(() => { setLocale('ko'); vi.restoreAllMocks(); });

it('omits discarded school histories without changing the adapted class or source prospects', () => {
  const pool = generateDraftPool('mlb-biography-conversion').players;
  const before = JSON.stringify(pool);
  const expected = pool.map(p => fromDraftProspect(shiftProspect(p, 1), 2027, 'mlb-biography-conversion'));
  const direct = pool.map(p => fromDraftProspect(p, 2027, 'mlb-biography-conversion', {
    birthday: shiftProspect(p, 1).birthday, history: [],
  }));
  expect(MLB_NAMES.draftClass(direct, 'mlb-biography-conversion')).toEqual(MLB_NAMES.draftClass(expected, 'mlb-biography-conversion'));
  expect(JSON.stringify(pool)).toBe(before);
});

it('uses source frequencies for known Western components and explicit weights for missing components', () => {
  expect(weights.family.Miller).toBe(1161437); expect(weights.family.Johnson).toBe(1932812);
  expect(weights.given.Michael).toBe(250715); expect(weights.given.Jake).toBe(39844);
  expect(Object.keys(weights.family)).toHaveLength(195); expect(Object.keys(weights.given)).toHaveLength(77);
  expect(weights.familyDefault).toBeGreaterThan(0); expect(weights.givenDefault).toBeGreaterThan(0);
});

it('generates a unique deterministic cohort, blocks configured real names and always consumes forty draws', () => {
  vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('ambient RNG'); });
  const generate = () => {
    const random = rng('mlb-name-cohort'), used = new Set<string>(); let draws = 0;
    const names = Array.from({ length: 1000 }, () => mlbLocalizedName(() => { draws++; return random(); }, used));
    expect(draws).toBe(1000 * MLB_NAME_DRAWS); return names;
  };
  const names = generate(); expect(generate()).toEqual(names);
  expect(new Set(names.map((name) => name.ko)).size).toBe(1000);
  expect(names.some(mlbNameBlocked)).toBe(false);
  for (const name of names) { expect(name.en).not.toMatch(/[가-힣]/); expect(name.ja).not.toMatch(/[가-힣]/); }
  for (const en of ['Derek Jeter', 'Aaron Judge', 'Michael Jordan', 'Yamamoto Yoshinobu']) expect(mlbNameBlocked({ ko: '', en, ja: '' })).toBe(true);
  let calls = 0; const used = new Set<string>(), constant = () => { calls++; return 0; };
  const first = mlbLocalizedName(constant, used), second = mlbLocalizedName(constant, used);
  expect(first.ko).not.toBe(second.ko); expect(calls).toBe(2 * MLB_NAME_DRAWS);
});

it('uses the same bounded draw count for every language pool and fails an exhausted pool explicitly', () => {
  for (const pool of ['west', 'latin', 'dutch', 'brazil', 'japan', 'taiwan', 'korean'] as const) {
    let calls = 0; const names = mlbLocalizedName(() => { calls++; return 1; }, new Set(), pool);
    expect(calls).toBe(MLB_NAME_DRAWS); expect(Object.values(names).every(Boolean)).toBe(true);
    expect(mlbNameLabel(names.ko, 'en')).toBe(names.en); expect(mlbNameLabel(names.ko, 'ja')).toBe(names.ja);
  }
  const used = new Set(labels.taiwan.family.flatMap((family) => labels.taiwan.given.map((given) => family[0]! + given[0]!)));
  let calls = 0;
  expect(() => mlbLocalizedName(() => { calls++; return 0; }, used, 'taiwan')).toThrow(/exhausted/);
  expect(calls).toBe(MLB_NAME_DRAWS);
  expect(mlbNameLabel('Edited unique identity', 'ja')).toBe('Edited unique identity');
});

it('preserves the approved N1 birth-country distribution and separate R95 residency stream', () => {
  const used = new Set<string>(), found = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const id = `test-person-${i}`, identity = mlbIdentity('mlb-n1-test', id, used), old = createUSIdentity('mlb-n1-test', id);
    expect(identity.birthCountry).toBe(old.birthCountry); expect(identity.countryNames).toEqual(old.countryNames);
    found.add(identity.birthCountry);
    const residency = generateUSResidency('mlb-n1-test', id, identity.birthCountry);
    expect(mlbHistoricalFirstSigningDate('mlb-n1-test', id, identity.birthCountry, 2026)).toBe(`2026-${residency === 'draftRegion' ? '07-15' : '01-15'}`);
    expect(identity.source).toBe('fictional'); expect(identity.amateurBiographyAvailable).toBe(false);
  }
  expect(found.has('US')).toBe(true); expect(found.has('DO')).toBe(true); expect(found.has('JP')).toBe(true);
});

it('persists fictional identity/eligibility without changing source abilities, service, dates or ownership', () => {
  const state = loadSave('2.0.76');
  const source = Object.values(state.players).find((p) => p.origin.kind === 'draftClass' && p.origin.entryCategory === 'college-graduate')!;
  const foreign = Object.values(state.players).find((p) => p.origin.kind === 'foreign')!;
  expect(source).toBeTruthy(); const before = JSON.stringify(source);
  const result = MLB_NAMES.draftClass([source, foreign], 'mlb-biography'); const player = result[0]!;
  expect(JSON.stringify(source)).toBe(before); expect(result[1]).toBe(foreign);
  for (const key of ['hidden', 'scouting', 'service', 'contract', 'birthday', 'proSince', 'career', 'teamId', 'status', 'velocity', 'twoWay'] as const) expect(player[key]).toBe(source[key]);
  expect(player.origin.draftYear).toBe(source.origin.draftYear); expect(player.origin.entryCategory).toBe(source.origin.entryCategory);
  expect(player.origin.sourceAmateurIntent).toBe(source.amateur.intent);
  expect(player.education.school).toBe(''); expect(player.education.region).toBe(''); expect(player.education.history).toEqual([]);
  expect(player.amateur.record).toEqual({ kind: source.amateur.record.kind, games: 0 }); expect(player.amateur.intent).toBeNull();
  const identity = player.origin.identity!;
  expect(player.name).toBe(identity.names.ko); expect(player.birthplace).toBe(identity.countryNames.ko);
  expect(player.origin.entryEligibility).toEqual(mlbEntryEligibility('mlb-biography', source, identity, mlbHistoricalFirstSigningDate('mlb-biography', source.id, identity.birthCountry, source.origin.draftYear!)));
  expect(q1AcademicQualification(source.origin.entryCategory, 22)).toBe('fourYearJuniorCompleted');
  for (const locale of ['ko', 'en', 'ja'] as const) {
    setLocale(locale); expect(MLB_NAMES.draftClass([source, foreign], 'mlb-biography')).toEqual(result);
    expect(mlbPlayerNameLabel(player, locale)).toBe(identity.names[locale]);
    expect(mlbBiographyLabel(player.education.pathText, locale)).toBe(resources.note[locale]);
  }
  const restored = JSON.parse(JSON.stringify(player));
  expect(MLB_NAMES.draftClass([restored], 'different-seed')[0]).toBe(restored);
  expect(MLB_NAMES.eraName(player.name, 1960, 'other', new Set())).toBe(player.name);
  restored.name = 'My custom name'; expect(mlbPlayerNameLabel(restored, 'ja')).toBe('My custom name');
});

it('keeps every new eligibility label in ko/en/ja with no missing placeholders or Korean leakage', () => {
  const rows = [resources.note, ...Object.values(resources.qualification), ...Object.values(resources.residency)];
  for (const row of rows) for (const locale of ['ko', 'en', 'ja'] as const) {
    expect(row[locale].trim()).not.toBe(''); if (locale !== 'ko') expect(row[locale]).not.toMatch(/[가-힣]/);
    expect(mlbBiographyLabel(row.ko, locale)).toBe(row[locale]);
  }
});
