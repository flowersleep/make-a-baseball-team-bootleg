import { afterEach, expect, it } from 'vitest';
import { getLocale, setLocale } from '../src/i18n';
import { MLB_CURRENCY } from '../src/rules/profiles/mlb-currency';

const originalLocale = getLocale();
afterEach(() => setLocale(originalLocale));

it('round-trips dollar-accurate official minima and million-dollar bids without KRW/JPY conversion', () => {
  for (const amount of [63.6, 127.1, 780, 1_140, 15_000, 2_200_000]) {
    expect(MLB_CURRENCY.offerInput.fromInput(MLB_CURRENCY.offerInput.toInput(amount))).toBe(amount);
    expect(MLB_CURRENCY.roundStored(amount)).toBe(amount);
  }
  expect(MLB_CURRENCY.roundStored(63_600 * MLB_CURRENCY.storagePerUSD)).toBe(63.6);
  expect(MLB_CURRENCY.offerInput.fromInput(0.780001)).toBe(780.001);
  expect(MLB_CURRENCY.offerInput.fromInput(Infinity)).toBe(0);
});

it('accepts the three locale million-unit labels while rejecting malformed or foreign-currency offers', () => {
  for (const label of ['$12.5m', '12.5 million', '12.5 백만 달러', '12.5 百万ドル', 'USD 12.5']) expect(MLB_CURRENCY.offerInput.parse(label)).toBe(12.5);
  for (const label of ['', '-1', 'Infinity', '1e3', '12..5', '¥12.5', '12.5억']) expect(MLB_CURRENCY.offerInput.parse(label)).toBeNull();
});

it('formats native dollars in Korean, English and Japanese independently of saved display preferences', () => {
  for (const locale of ['ko', 'en', 'ja'] as const) {
    setLocale(locale);
    const full = MLB_CURRENCY.format(63.6, false, 'krw');
    expect(full).toContain('63,600');
    expect(full).toContain('$');
    expect(full).not.toMatch(/원|円|¥|₩/);
    expect(MLB_CURRENCY.format(63.6, false, 'jpy')).toBe(full);
    expect(MLB_CURRENCY.format(-63.6, false, 'usd')).toContain('-');
    expect(MLB_CURRENCY.format(15_000, true, 'usd')).toContain('$');
  }
});
