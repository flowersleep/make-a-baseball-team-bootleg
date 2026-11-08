import { STEAM_DISTRIBUTION } from '../core/distribution';
import { getLocale, nameLocale, type NameLocale, type Locale } from '../i18n/index';
import type { Team } from '../model/types';
import catalog from './fictional-catalog.json';

export interface FictionalLabel {
  id: string; group: string; field: string; clubId?: string;
  defaults: Record<NameLocale, string>; aliases: string[];
  originalColor?: string; color?: string;
}
export const FICTIONAL_CATALOG = catalog as FictionalLabel[];
export const DOMESTIC_CLUB_IDS = new Set(FICTIONAL_CATALOG.flatMap(row => row.clubId ? [row.clubId] : []));
export const FICTIONAL_NAMES_KEY = 'baseball.display.fictional-names.v1';
type Overrides = Record<string, string>;
let overrides: Overrides = {};
const listeners = new Set<() => void>();
const cache = new Map<Locale, { pattern: RegExp; map: Map<string, string> }>();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const AMBIGUOUS_WORDS = new Set(['우리', 'Woori', 'ウリ', '현대', '現代', '태평양', 'Pacific', '太平洋']);

export function fictionalLabel(row: FictionalLabel, locale: Locale = 'ko'): string {
  return overrides[row.id] ?? row.defaults[nameLocale(locale)];
}
export function fictionalNameSettings(): Overrides { return { ...overrides }; }
export function onFictionalNames(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function validate(input: unknown): Overrides {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('표시 명칭 설정을 읽을 수 없습니다.');
  const clean: Overrides = {};
  for (const row of FICTIONAL_CATALOG) {
    const value = (input as Overrides)[row.id];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value))
      throw new Error('표시 명칭은 1~80자의 한 줄로 입력해 주세요.');
    if (value.trim() !== row.defaults.ko) clean[row.id] = value.trim();
  }
  return clean;
}
export function loadFictionalNames() {
  try {
    const text = localStorage.getItem(FICTIONAL_NAMES_KEY);
    overrides = text ? validate(JSON.parse(text)) : {};
  } catch { overrides = {}; }
  cache.clear();
}
export function saveFictionalNames(input: Overrides) {
  const next = validate(input);
  localStorage.setItem(FICTIONAL_NAMES_KEY, JSON.stringify(next));
  overrides = next;
  cache.clear();
  for (const listener of listeners) listener();
}
function replacements(locale: Locale) {
  let cached = cache.get(locale);
  if (cached) return cached;
  const map = new Map<string, string>();
  // Full names come first in the regexp. A stadium shared by two clubs keeps its first common alias.
  for (const row of FICTIONAL_CATALOG) {
    for (const source of [...row.aliases, ...Object.values(row.defaults)]) {
      if (source && !AMBIGUOUS_WORDS.has(source) && !map.has(source)) map.set(source, fictionalLabel(row, locale));
    }
  }
  const sources = [...map.keys()].sort((a, b) => b.length - a.length);
  cached = { map, pattern: new RegExp(`(?<![A-Za-z0-9가-힣])(${sources.map(escape).join('|')})(으로|은|는|이|가|을|를|와|과|로)?(?![A-Za-z0-9])`, 'gu') };
  cache.set(locale, cached);
  return cached;
}

const KOREAN_SUFFIX = /^(으로|에서|에게|까지|부터|보다|와의|과의|식(?:은|는)?|은|는|이|가|을|를|와|과|의|에|도|만|로|전)(?=$|[^가-힣A-Za-z0-9])/;
/** UI-only text projection. Never call this from a generator, a worker, or save serialization. */
export function fictionalText(text: string, locale: Locale = 'ko', enabled = STEAM_DISTRIBUTION): string {
  if (!enabled || !text) return text;
  if (['현대', '現代', '태평양', 'Pacific', '太平洋'].includes(text)) {
    const exact = FICTIONAL_CATALOG.find(row => row.aliases.includes(text));
    if (exact) return fictionalLabel(exact, locale);
  }
  const { map, pattern } = replacements(locale);
  return text.replace(pattern, (whole: string, source: string, particle: string | undefined, offset: number) => {
    const after = text.slice(offset + whole.length);
    // Do not turn a generated player's name such as '한화준' into a club label.
    if (/^[가-힣]/.test(after) && !KOREAN_SUFFIX.test(after)) return whole;
    const target = Object.values(overrides).includes(source) ? source : map.get(source) ?? source;
    if (!particle) return target;
    const final = target.charCodeAt(target.length - 1) - 0xac00;
    if (final < 0 || final > 11171) return target + particle;
    const tail = final % 28;
    const pairs: Record<string, string> = { 은: tail ? '은' : '는', 는: tail ? '은' : '는', 이: tail ? '이' : '가', 가: tail ? '이' : '가', 을: tail ? '을' : '를', 를: tail ? '을' : '를', 와: tail ? '과' : '와', 과: tail ? '과' : '와', 으로: tail && tail !== 8 ? '으로' : '로', 로: tail && tail !== 8 ? '으로' : '로' };
    return target + (pairs[particle] ?? particle);
  });
}

/** Typed team fields resolve shared ballpark names and ambiguous historic abbreviations by identity. */
export function fictionalTeamView(team: Team, locale: Locale = getLocale()): Team {
  if (!STEAM_DISTRIBUTION) return team;
  const field = (name: string, value: string) => {
    const row = FICTIONAL_CATALOG.find(entry => entry.id === `club:${team.id}:${name}`);
    // Preset expansion scenarios can revive a historic club under a new simulation ID.
    // Only project its labels; leave that ID and the canonical save untouched.
    if (!row) return fictionalText(value, locale);
    return [...row.aliases, ...Object.values(row.defaults)].includes(value) ? fictionalLabel(row, locale) : value;
  };
  return { ...team, name: field('name', team.name), short: field('short', team.short), color: fictionalColor(team.color), parent: { ...team.parent, name: field('company', team.parent.name) }, stadium: { ...team.stadium, name: field('stadium', team.stadium.name) } };
}
export function fictionalLeagueView<T extends { teams: Team[] }>(state: T): T {
  return STEAM_DISTRIBUTION ? { ...state, teams: state.teams.map(team => fictionalTeamView(team)) } : state;
}

/** Colour projection of the supplied fictional domestic palette; stored club colours are not changed. */
export function fictionalColor(color: string, enabled = STEAM_DISTRIBUTION): string {
  if (!enabled) return color;
  return FICTIONAL_CATALOG.find(row => row.originalColor?.toLowerCase() === color.toLowerCase())?.color ?? color;
}
export function fictionalStyle(style: unknown): unknown {
  if (!STEAM_DISTRIBUTION || !style) return style;
  if (typeof style === 'string') return style.replace(/#[0-9a-f]{6}\b/gi, value => fictionalColor(value));
  if (typeof style !== 'object' || Array.isArray(style)) return style;
  return Object.fromEntries(Object.entries(style).map(([key, value]) => [key, typeof value === 'string' ? value.replace(/#[0-9a-f]{6}\b/gi, color => fictionalColor(color)) : value]));
}
