import { afterEach, describe, expect, it, vi } from 'vitest';
import { FICTIONAL_CATALOG, fictionalColor, fictionalLeagueView, fictionalNameSettings, fictionalTeamView, fictionalText, loadFictionalNames, saveFictionalNames } from '../src/presentation/fictional-labels';
import { existingTeams } from '../src/league/clubs';
import { STEAM_DISTRIBUTION } from '../src/core/distribution';

const memory = () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } });
};
afterEach(() => { memory(); loadFictionalNames(); vi.unstubAllGlobals(); });
describe('Steam display labels', () => {
  it('covers domestic fields, every overseas club used by the simulation, and six leagues', () => {
    expect(FICTIONAL_CATALOG.filter(row=>row.group!=='scenario')).toHaveLength(102);
    expect(FICTIONAL_CATALOG.filter(row=>row.group==='scenario')).toHaveLength(12);
    expect(FICTIONAL_CATALOG.filter(row => row.id.startsWith('overseas:'))).toHaveLength(44);
    expect(FICTIONAL_CATALOG.filter(row => row.group === 'league')).toHaveLength(6);
    expect(FICTIONAL_CATALOG.filter(row => row.group === 'tournament')).toHaveLength(12);
    expect(new Set(FICTIONAL_CATALOG.map(row => row.id)).size).toBe(114);
  });
  it('replaces actual club names in old reports without replacing ordinary words or player substrings', () => {
    expect(fictionalText('LG는 한화와 경기', 'ko', true)).toBe('제미니스는 팰컨스와 경기');
    expect(fictionalText('우리 구단의 한화준과 삼성민', 'ko', true)).toBe('우리 구단의 한화준과 삼성민');
    expect(fictionalText('현대 유니콘스 → 키움 히어로즈', 'ko', true)).toBe('서울 레전즈 → 서울 레전즈');
    expect(fictionalText('NPB식 클라이맥스 시리즈', 'ko', true)).toBe('일본 프로리그식 클라이맥스 시리즈');
    // Final-series titles are projected too (Steam naming rule).
    expect(fictionalText('2026 한국시리즈 우승!', 'ko', true)).toBe('2026 한국 챔피언시리즈 우승!');
    expect(fictionalText('Won the Korean Series', 'en', true)).toBe('Won the Korea Championship Series');
    expect(fictionalText('日本シリーズとワールドシリーズ', 'ja', true)).toBe('日本チャンピオンシリーズと北米チャンピオンシリーズ');
    expect(fictionalText('대구 라이온즈파크 / SSG랜더스필드', 'ko', true)).toBe('대구 볼파크 / 문학야구장');
  });
  it('rewrites all source locales for every overseas club', () => {
    for (const row of FICTIONAL_CATALOG.filter(entry => entry.id.startsWith('overseas:'))) {
      for (const source of row.aliases) {
        expect(fictionalText(source, 'ko', true), row.id).toBe(row.defaults.ko);
        expect(fictionalText(source, 'en', true), row.id).toBe(row.defaults.en);
      }
    }
  });
  it('keeps non-Steam text and colours unchanged', () => {
    expect(fictionalText('KBO · LG · 한화', 'ko', false)).toBe('KBO · LG · 한화');
    expect(fictionalColor('#821734', false)).toBe('#821734');
  });
  it('projects historic and future international event labels without changing dates or rules', () => {
    expect(fictionalText('2026 WBC / WBSC 프리미어12 / 도쿄 올림픽 / 도하 아시안게임', 'ko', true)).toBe('2026 세계야구대회 / 세계야구12강전 / 세계종합대회 / 아시아종합대회');
    expect(fictionalText('아시아 프로야구 챔피언십 · 아시아 시리즈 · 피닉스 리그', 'ko', true)).toBe('아시아 신예야구대회 · 아시아 구단대항전 · 가을 교육리그');
    expect(fictionalText('WBSC U-18 야구 월드컵 (U-18 대표팀)', 'ko', true)).toBe('세계청소년야구대회');
    expect(fictionalText('日本NPBでロッテと対戦', 'ja', true)).toBe('日本プロリーグでタイタンズと対戦');
  });
  it.runIf(STEAM_DISTRIBUTION)('projects teams without modifying stored state, IDs, stats, or player data', () => {
    const state = { teams: existingTeams(), players: { p: { name: '한화준', hits: 42 } }, results: [{ winner: 'kia', score: [2, 3] }] };
    const before = JSON.stringify(state);
    const view = fictionalLeagueView(state);
    expect(JSON.stringify(state)).toBe(before);
    expect(view.players).toBe(state.players);
    expect(view.results).toBe(state.results);
    expect(view.teams.map(team => team.id)).toEqual(state.teams.map(team => team.id));
    expect(view.teams[0]!.name).toBe('서울 레전즈');
    const custom = { ...state.teams[0]!, name: '플레이어가 만든 팀' };
    expect(fictionalTeamView(custom).name).toBe(custom.name);
    const revived = { ...state.teams[0]!, id: 'expansion-user', name: '현대 유니콘스', short: '현대', parent: { ...state.teams[0]!.parent, name: '현대그룹' } };
    const revivedBefore = JSON.stringify(revived);
    const revivedView = fictionalTeamView(revived);
    expect([revivedView.id, revivedView.name, revivedView.short, revivedView.parent.name]).toEqual(['expansion-user', '서울 레전즈', '레전즈', '레전즈증권 (명명권)']);
    expect(JSON.stringify(revived)).toBe(revivedBefore);
  });
  it.runIf(STEAM_DISTRIBUTION)('persists editable display names and distinguishes the shared home ballpark by club ID', () => {
    memory(); loadFictionalNames();
    saveFictionalNames({ 'club:lg:stadium': '제미니스 공원', 'club:doosan:stadium': '코디악스 공원', 'overseas:mlb:0': '원정 구단', 'league:mlb': '바다 리그' });
    loadFictionalNames();
    expect(fictionalNameSettings()['league:mlb']).toBe('바다 리그');
    for (const team of existingTeams().filter(row => ['lg', 'doosan'].includes(row.id)))
      expect(fictionalTeamView(team).stadium.name).toBe(team.id === 'lg' ? '제미니스 공원' : '코디악스 공원');
    expect(fictionalText('LA 다저스 / MLB')).toBe('원정 구단 / 바다 리그');
    expect(() => saveFictionalNames({ 'league:mlb': '' })).toThrow('1~80자');
  });
});
