import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { k } from '../src/i18n';
import { loadLocale } from '../src/i18n/runtime';
import type { Alert } from '../src/league/alerts';
import type { NewsItem } from '../src/league/news';
import { npbClubs } from '../src/rules/profiles/npb-clubs';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { registerProfileForTest } from '../src/rules/profile';
import { profileFoundingAlertView, profileFoundingNewsView, profileFoundingTimelineView, type FoundingEventState } from '../src/ui/profile-founding-events';

beforeAll(async()=>{await Promise.all([loadLocale('en'),loadLocale('ja')]);});
beforeEach(()=>vi.stubEnv('VITE_LEAGUES','npb'));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});

function fixture(firstTeam=2028) {
  const city=NPB_CITIES[0]!, team={...npbClubs()[0]!,id:'rival',name:'Custom rival',region:city.name,kind:'expansion' as const,
    founded:2026,firstTeamFrom:firstTeam,parent:{type:'midsize' as const,name:'Custom owner'},stadium:{...npbClubs()[0]!.stadium,name:city.stadium.name}};
  const state:FoundingEventState={league:'npb',teams:[...npbClubs(),team],twelve:{teamId:'rival',cityId:city.id,founded:2026,firstTeam,format:'two',gm:'balanced',manager:'balanced'},
    profileAssignments:{leagues:{rival:'pacific'},farms:{rival:'central'}}};
  const alert:Alert={id:'rival-founded-2026',date:'2026-07-01',kind:'season',
    title:k('league.rival.foundRival.title.5d640ae1',{name:team.name}),
    lines:[k('league.rival.foundRival.lines.ce66483c',{value:2027,protected:28,eok:'0'})],seen:false};
  const news:NewsItem={id:'2026-07-01-season-2',date:alert.date,kind:'season',mine:true,
    title:k('league.rival.foundRival.title.ef34c9f3',{name:team.name}),body:alert.lines.join('\n'),
    facts:{club:team.name,city:city.name,firstTeam,format:k('league.rival.foundRival.format.6374c518')},quotes:[],players:[]};
  return {state,alert,news,event:{year:2026,key:'rivalFounded',text:k('league.rival.foundRival.8b44c495',{name:team.name,name2:city.name})}};
}

it('renders the actual NPB preparation, assignment and distribution in all three languages without changing saved events',()=>{
  const {state,alert,news,event}=fixture(),before=JSON.stringify({state,alert,news,event});
  vi.spyOn(Math,'random').mockImplementation(()=>{throw new Error('UI must not draw random values');});
  for(const locale of ['ko','en','ja'] as const) {
    const view=profileFoundingAlertView(state,alert,locale),article=profileFoundingNewsView(state,news,locale),timeline=profileFoundingTimelineView(state,event,locale);
    expect(view.id).toBe(alert.id);expect(view.date).toBe(alert.date);expect(view.seen).toBe(false);
    expect(article.title).toBe(view.title);expect(article.body).toBe(view.lines.join('\n'));
    expect(article.facts).toBe(news.facts);expect(timeline.key).toBe(event.key);
    expect(view.title).toContain('Custom rival');expect(timeline.text).toContain('Custom rival');
    expect(view.lines.join(' ')).toContain('2026-12-02');
    expect(view.lines.join(' ')).toContain('2027');expect(view.lines.join(' ')).toContain('2028');
    expect(view.lines[3]).toContain('12');expect(view.lines[3]).toContain('2');expect(view.lines[4]).toContain('28');
    expect(view.lines.join(' ')).not.toMatch(/드림|매직|퓨처스|0억|우선지명 2명|매 라운드/);
    if(locale==='en') { expect(view.lines.join(' ')).not.toMatch(/[가-힣]/);expect(view.lines[2]).toContain('Pacific League'); }
    if(locale==='ja') expect(view.lines.join(' ')).not.toMatch(/[가-힣]/);
  }
  expect(JSON.stringify({state,alert,news,event})).toBe(before);
});

it('does not invent a preparation year for immediate entry and reads distribution values from the profile',()=>{
  const {state,alert}=fixture(2027);
  expect(profileFoundingAlertView(state,alert,'en').lines[1]).toBe('The club enters the top league in 2027 without a separate farm preparation season.');
  const remove=registerProfileForTest({...NPB_PROFILE,founding:{...NPB_PROFILE.founding!,distribution:{...NPB_PROFILE.founding!.distribution,rounds:3}},expansion:{...NPB_PROFILE.expansion,specialDraft:{...NPB_PROFILE.expansion.specialDraft,protected:17}}});
  try {
    const lines=profileFoundingAlertView(state,alert,'en').lines;
    expect(lines[3]).toContain('3 rounds');expect(lines[4]).toContain('17 players');
  } finally {remove();}
});

it('preserves KBO records and unrelated or insufficiently identified NPB events by reference',()=>{
  const {state,alert,news,event}=fixture();
  const kbo={...state,league:'kbo' as const};
  expect(profileFoundingAlertView(kbo,alert)).toBe(alert);
  expect(profileFoundingNewsView(kbo,news)).toBe(news);
  expect(profileFoundingTimelineView(kbo,event)).toBe(event);
  for(const changed of [{...alert,id:'rival-founded-2027'},{...alert,date:'2026-07-02'},{...alert,kind:'move' as const}]) expect(profileFoundingAlertView(state,changed)).toBe(changed);
  for(const changed of [{...news,title:'User-written article'},{...news,date:'2026-07-02'},{...news,facts:{...news.facts,firstTeam:2027}}]) expect(profileFoundingNewsView(state,changed)).toBe(changed);
  const other={...event,key:'unrelated'};expect(profileFoundingTimelineView(state,other)).toBe(other);
  expect(profileFoundingAlertView({...state,profileAssignments:undefined},alert)).toBe(alert);
});
