import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { displayText, getDisplayLocale, getLocale, k, t } from '../src/i18n';
import { applyLocale, compactAmount, loadLocale, messageFor, translateFor } from '../src/i18n/runtime';
import { parsePortMessageRows } from '../scripts/port-message-rows.mjs';
import { createOverseasClubs, overseasClubName } from '../src/league/overseas-clubs';
import { NPB_CLUBS, npbClubName } from '../src/rules/profiles/npb-clubs';
import { MLB_CLUBS, mlbClubName, mlbParkName, mlbOwnerName } from '../src/rules/profiles/mlb-clubs';
import { npbText } from '../src/ui/profile-copy';
import { competitionText } from '../src/league/profile-competition-view';
import { loadCatalog } from '../src/i18n/locale-loader';

afterEach(async () => { await applyLocale('ko', false); });

describe('Spanish beta display language', () => {
  it('decodes every published language message exactly from the offline bundles', async () => {
    for (const locale of ['en', 'ja', 'es'] as const) {
      const source = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${locale}.json`, import.meta.url), 'utf8'));
      expect(await loadCatalog(locale)).toEqual(source);
    }
  });
  it('loads Spanish while leaving canonical messages and three-column identities intact', async () => {
    const key = 'league.fa.tell.bd73c0e4', canonical = k(key, { name: '김민준', n: 2 });
    await loadLocale('es');
    const expected = messageFor('es', key, { name: '김민준', n: 2 });
    await applyLocale('es', false);
    expect(getDisplayLocale()).toBe('es'); expect(getLocale()).toBe('en');
    expect(t(key, { name: '김민준', n: 2 })).toBe(expected);
    expect(k(key, { name: '김민준', n: 2 })).toBe(canonical);
    expect(displayText('김민준')).toBe(translateFor('en', '김민준'));
    expect(compactAmount(350_000_000, '₩', 'es')).toBe('₩350 M');
    expect(compactAmount(1_500, '$', 'es')).toBe('$1.5 mil');
    expect(translateFor('es', '40만 달러')).toBe('$400 mil');
  });

  it('keeps the latest choice when language downloads finish in a different order', async () => {
    await Promise.all([applyLocale('ja', false), applyLocale('es', false), applyLocale('ko', false)]);
    expect(getDisplayLocale()).toBe('ko');
  });

  it('keeps saved club identities separate from localized competition labels without adding Spanish fields to saved identities', () => {
    const clubs = createOverseasClubs('es-display-only'), before = JSON.stringify(clubs);
    for (const club of clubs) expect(overseasClubName(club, 'es')).toBe(overseasClubName(club, 'en'));
    expect(JSON.stringify(clubs)).toBe(before);
    for (const club of NPB_CLUBS) expect(npbClubName(club, 'es')).toBe(npbClubName(club, 'en'));
    const mlbBefore = JSON.stringify(MLB_CLUBS);
    for (const club of MLB_CLUBS) {
      for (const label of [mlbClubName, mlbParkName, mlbOwnerName]) {
        expect(label(club, 'es')).toBe(label(club, 'en'));
        expect(label(club, 'es')).not.toMatch(/undefined/);
      }
    }
    expect(JSON.stringify(MLB_CLUBS)).toBe(mlbBefore);
    expect(npbText('disclaimer', {}, 'es')).not.toBe(npbText('disclaimer', {}, 'en'));
    expect(competitionText('central', {}, 'es')).toBe('Liga Central');
  });
});

describe('required Spanish TSV column', () => {
  const header = 'key\tko\ten\tja\tes\n';
  it('preserves all four translations and rejects absent or conflicting Spanish', () => {
    expect(parsePortMessageRows([header + 'one\t하나\tOne\t一\tUno']))
      .toEqual([['one', '하나', 'One', '一', 'Uno']]);
    expect(() => parsePortMessageRows([header + 'one\t하나\tOne\t一'])).toThrow('Incomplete');
    expect(() => parsePortMessageRows([header + 'one\t하나\tOne\t一\t  '])).toThrow('Incomplete');
    expect(() => parsePortMessageRows([header + 'one\t하나\tOne\t一\tUno\ntwo\t하나\tOne\t一\tDos'])).toThrow('Conflicting');
  });
});

it('publishes a complete Spanish resource while keeping native review status explicit', () => {
  const ko = JSON.parse(readFileSync(new URL('../src/i18n/locales/ko.json', import.meta.url), 'utf8'));
  const es = JSON.parse(readFileSync(new URL('../src/i18n/locales/es.json', import.meta.url), 'utf8'));
  expect(Object.keys(es).sort()).toEqual(Object.keys(ko).sort());
  expect(es['port.content.locale.esBeta']).toContain('sin revisión');
});
