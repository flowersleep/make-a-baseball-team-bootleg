import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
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

describe('pending Spanish display language', () => {
  it('decodes every existing English and Japanese message exactly from the offline bundles', async () => {
    for (const locale of ['en', 'ja'] as const) {
      const source = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${locale}.json`, import.meta.url), 'utf8'));
      expect(await loadCatalog(locale)).toEqual(source);
    }
  });
  it('loads English fallback while leaving canonical messages and three-column identities intact', async () => {
    const key = 'league.fa.tell.bd73c0e4', canonical = k(key, { name: '김민준', n: 2 });
    await loadLocale('en');
    const expected = messageFor('en', key, { name: '김민준', n: 2 });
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

  it('reads English club and competition labels without adding Spanish fields to saved identities', () => {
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
    expect(npbText('disclaimer', {}, 'es')).toBe(npbText('disclaimer', {}, 'en'));
    expect(competitionText('central', {}, 'es')).toBe(competitionText('central', {}, 'en'));
  });
});

describe('optional Spanish TSV column', () => {
  const header = 'key\tko\ten\tja\tes\n';
  it('accepts existing four-column rows and preserves a supplied fifth column', () => {
    expect(parsePortMessageRows([header + 'one\t하나\tOne\t一\none.more\t하나 더\tOne more\tもう一つ\tUno más']))
      .toEqual([['one', '하나', 'One', '一'], ['one.more', '하나 더', 'One more', 'もう一つ', 'Uno más']]);
  });
  it('rejects missing required languages and conflicting Spanish translations of the same source', () => {
    expect(() => parsePortMessageRows([header + 'one\t하나\t\t一\tUno'])).toThrow('Incomplete');
    expect(() => parsePortMessageRows([header + 'one\t하나\tOne\t一\tUno\ntwo\t하나\tOne\t一\tDos'])).toThrow('Conflicting');
    expect(parsePortMessageRows([header + 'one\t하나\tOne\t一\t  \ntwo\t둘\tTwo\t二'])[0]?.[4]).toBe('');
  });
});

it('audits an explicitly selected Spanish catalog even with the npm pending default', () => {
  const result = spawnSync(process.execPath, ['scripts/i18n-check.mjs', '--pending', 'es', '--only', 'es', '--list', '0'], { encoding: 'utf8' });
  expect(result.status).toBe(1); // ES0 intentionally has no translations yet.
  expect(result.stdout).toMatch(/keys × ko\/es/);
  expect(result.stdout).toMatch(/critical [1-9]\d*/);
}, 60_000);
