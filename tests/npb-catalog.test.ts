import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import { rng } from '../src/draftroom';
import { npbClubs, NPB_CLUBS, npbClubName, npbParkName, npbOwnerName } from '../src/rules/profiles/npb-clubs';
import { NPB_CLUB_DATA } from '../src/rules/profiles/npb-club-data';
import { NPB_CURRENCY } from '../src/rules/profiles/npb-currency';
import { NPB_NAMES, NPB_BLOCKED_NAMES, NPB_NAME_ATTEMPTS, npbNameLabel } from '../src/rules/profiles/npb-names';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { loadSave } from './helpers';
import npbResources from '../src/i18n/profiles/npb.json';

afterEach(() => setLocale('ko'));

it('keeps every catalog resource translated in three languages with matching placeholders', () => {
  let translated = 0;
  const check = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    if ('ko' in row || 'en' in row || 'ja' in row) {
      translated++;
      for (const language of ['ko', 'en', 'ja']) expect(typeof row[language] === 'string' && (row[language] as string).trim().length > 0).toBe(true);
      for (const language of ['en', 'ja']) {
        expect(row[language]).not.toMatch(/[가-힣]/);
        expect((row[language] as string).match(/\{\w+\}/g) ?? []).toEqual((row.ko as string).match(/\{\w+\}/g) ?? []);
      }
      return;
    }
    for (const nested of Object.values(row)) check(nested);
  };
  check(npbResources);
  expect(translated).toBeGreaterThan(40);
});

it('defines twelve fictional clubs in two stable six-club leagues without real nickname/color identities', () => {
  expect(NPB_CLUBS).toHaveLength(12);
  expect(new Set(NPB_CLUBS.map((c) => c.id)).size).toBe(12);
  expect(NPB_CLUBS.filter((c) => c.league === 'central')).toHaveLength(6);
  expect(NPB_CLUBS.filter((c) => c.league === 'pacific')).toHaveLength(6);
  const realNicknames = ['Giants', 'Tigers', 'Dragons', 'Carp', 'Swallows', 'BayStars', 'Hawks', 'Buffaloes', 'Lions', 'Golden Eagles', 'Marines', 'Fighters'];
  for (const c of NPB_CLUBS) {
    expect(realNicknames).not.toContain(c.nickname.en);
    expect(c.color).toMatch(/^#[a-f0-9]{6}$/);
    for (const language of ['ko', 'en', 'ja'] as const) {
      expect(npbClubName(c, language)).toContain(c.city[language]);
      expect(npbParkName(c, language)).toContain(c.city[language]);
      expect(npbOwnerName(c, language)).toContain(c.nickname[language]);
    }
  }
  const saved = JSON.stringify(npbClubs());
  for (const language of ['en', 'ja'] as const) { setLocale(language); expect(JSON.stringify(npbClubs())).toBe(saved); }
  const changed = npbClubs(); changed[0]!.parent.name = 'edited';
  expect(npbClubs()[0]!.parent.name).not.toBe('edited');
});

it('provides each club with a climate, neutral field, popularity and editable fictional label', () => {
  expect(NPB_CLUB_DATA.allStarFirstSide).toHaveLength(6);
  for (const c of npbClubs()) {
    expect(NPB_CLUB_DATA.fictionalLabels()[c.id]?.name).toBe(c.name);
    expect(NPB_CLUB_DATA.lineage().some((row) => row.id === c.id)).toBe(true);
    expect(NPB_CLUB_DATA.weather.zones[NPB_CLUB_DATA.weather.clubZones[c.id]!]).toBeTruthy();
    expect(NPB_CLUB_DATA.layouts()[c.id]?.dist).toHaveLength(5);
    expect(NPB_CLUB_DATA.attendance.popularity[c.id]).toBeGreaterThan(0);
  }
  expect(NPB_CLUB_DATA.layouts()).toBe(NPB_CLUB_DATA.layouts());
  expect(NPB_CITIES.every((c) => c.stadium.real === false && c.stadium.seats > 0)).toBe(true);
});

it('formats stored ten-thousand-yen amounts without exchanging them when display settings change', () => {
  expect(NPB_CURRENCY.storageUnit).toBe(10_000);
  expect(NPB_CURRENCY.offerInput.fromInput(2.125)).toBe(21_250);
  expect(NPB_CURRENCY.offerInput.toInput(21_250)).toBe(2.125);
  expect(NPB_CURRENCY.offerInput.parse('2.125억 엔')).toBe(2.125);
  expect(NPB_CURRENCY.offerInput.parse('2.125億円')).toBe(2.125);
  expect(NPB_CURRENCY.offerInput.parse('abc')).toBeNull();
  expect(NPB_CURRENCY.format(21_250, false, 'krw')).toBe('2억 1,250만 엔');
  expect(NPB_CURRENCY.format(-21_250, false, 'usd')).toBe('-2억 1,250만 엔');
  setLocale('en'); expect(NPB_CURRENCY.format(21_250, false, 'jpy')).toBe('¥212,500,000');
  setLocale('ja'); expect(NPB_CURRENCY.format(21_250, false, 'jpy')).toBe('2億1,250万円');
});

it('generates deterministic unique Japanese names, excludes configured real players and consumes fixed draws', () => {
  const generate = () => { const used = new Set<string>(), r = rng('npb-catalog-names'); return Array.from({ length: 1000 }, () => NPB_NAMES.makeName(r, used).name); };
  const names = generate(); expect(generate()).toEqual(names);
  expect(new Set(names).size).toBe(names.length);
  expect(names.some((name) => NPB_BLOCKED_NAMES.has(name))).toBe(false);
  expect(names.every((name) => npbNameLabel(name, 'en') !== name && npbNameLabel(name, 'ja') !== name)).toBe(true);
  const used = new Set<string>(); let calls = 0;
  const constant = () => { calls++; return 0; };
  const first = NPB_NAMES.makeName(constant, used).name;
  const second = NPB_NAMES.makeName(constant, used).name;
  expect(first).not.toBe(second); expect(calls).toBe(NPB_NAME_ATTEMPTS * 4);
});

it('changes domestic identities and fictional biography labels without changing abilities or foreign players', () => {
  const state = loadSave('2.0.76');
  const domestic = Object.values(state.players).find((p) => p.origin.kind === 'draftClass')!;
  const foreign = Object.values(state.players).find((p) => p.origin.kind === 'foreign')!;
  const original = JSON.stringify(domestic);
  const converted = NPB_NAMES.draftClass([domestic, foreign], 'npb-class');
  expect(JSON.stringify(domestic)).toBe(original);
  expect(converted[0]!.hidden).toBe(domestic.hidden);
  expect(converted[0]!.scouting).toBe(domestic.scouting);
  expect(converted[0]!.origin.nationality).toBe('일본');
  expect(converted[0]!.education.history.every((row) => row.institutionId.startsWith('npb-fictional-'))).toBe(true);
  expect(converted[0]!.service.military).toBe('exempt');
  expect(converted[1]).toBe(foreign);
  expect(NPB_NAMES.draftClass([domestic, foreign], 'npb-class')).toEqual(converted);
});
