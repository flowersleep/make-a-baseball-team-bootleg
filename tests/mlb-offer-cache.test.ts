import * as contentFlags from '../src/content/flags';
import { beforeAll, afterAll, afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ModuleKind, ScriptTarget, createSourceFile, isImportDeclaration, isExportDeclaration, transpileModule } from 'typescript';
import { rng } from '../src/draftroom';
import { k } from '../src/i18n';
import type { Player, PlayerId, TeamId } from '../src/model/types';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { currentValue, ageIn, futureValue, draftClass } from '../src/league/players';
import { emptyBat, emptyPit, firstTeamIds, type LeagueState } from '../src/league/state';
import * as strategy from '../src/league/strategy';
import * as trade from '../src/league/trade';
import { aiNotForSale, notForSale } from '../src/league/nfs';
import { addAlert } from '../src/league/alerts';
import { tradeBarred } from '../src/league/dynasty';
import { today } from '../src/league/entry';
import { iga } from '../src/league/josa';
import { TRADES } from '../src/league/tuning';
import { aiOffers, blockOffers } from '../src/league/offers';
let restore: () => void, template: Player;
beforeAll(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league:'mlb' }); template = draftClass('offer-cache-fixture',2025).find(p=>p.position)!; });
afterEach(() => { vi.restoreAllMocks(); setEra(null); });
afterAll(() => restore());

/** Execute the actual offers module with only batch reuse disabled. The old per-package
 * context, selection, pricing, guards, alerts and random draw order remain production code. */
function reference() {
  const text = readFileSync(new URL('../src/league/offers.ts',import.meta.url),'utf8');
  const parsed = createSourceFile('offers.ts',text,ScriptTarget.ES2022,true);
  let body = parsed.statements.filter(n=>!isImportDeclaration(n)&&!isExportDeclaration(n)).map(n=>n.getText(parsed)).join('\n').replace(/^export /gm,'');
  const batch = /  const context = batch \?\? \(\(s.league === 'mlb' \|\| clubContentEnabled\(\)\) \? createClubStrategyContext\(s\) : undefined\);/;
  const lazy = /  const contextFor = \(\) => \(s.league === 'mlb' \|\| clubContentEnabled\(\)\) \? \(context \?\?= createClubStrategyContext\(s\)\) : undefined;/;
  if (!batch.test(body) || !lazy.test(body)) throw new Error('Review offer cache oracle after source changes');
  body=body.replace(batch,'  const context = undefined;').replace(lazy,'  const contextFor = () => undefined;');
  const js=transpileModule(body,{compilerOptions:{target:ScriptTarget.ES2022,module:ModuleKind.None}}).outputText;
  const deps={clubContentEnabled:()=>false,__i18n_k:k,addAlert,tradeBarred,today,iga,currentValue,ageIn,futureValue,aiNotForSale,notForSale,firstTeamIds,
    ...strategy,...trade,TRADES};
  return new Function(...Object.keys(deps),js+'\nreturn {aiOffers,blockOffers};')(...Object.values(deps)) as {aiOffers:typeof aiOffers;blockOffers:typeof blockOffers};
}

function fixture(league: 'mlb' | 'kbo') {
  setEra(league === 'mlb' ? { league } : null);
  const s = createHistoryState(`trade-cache-${league}`);
  s.year = 2026; s.phase = 'regular';
  if (league === 'mlb') s.profileCalendar = { year: 2026, date: '2026-07-22', completed: [] };
  const clubs = firstTeamIds(s), buyers = clubs.slice(0, 2), seller = clubs[league === 'mlb' ? 14 : clubs.length - 1]!;
  const roles: { role: Player['role']; position: Player['position'] }[] = [
    ...Array.from({ length: 7 }, () => ({ role: 'SP' as const, position: null })),
    ...Array.from({ length: 4 }, () => ({ role: 'RP' as const, position: null })),
    ...Array.from({ length: 3 }, () => ({ role: 'C' as const, position: 'C' as const })),
    ...(['1B', '2B', '3B', 'SS'] as const).map(position => ({ role: 'IF' as const, position })),
    ...(['LF', 'RF'] as const).map(position => ({ role: 'OF' as const, position })),
  ];
  for (const teamId of clubs) {
    const roster: PlayerId[] = [];
    for (const [index, role] of roles.entries()) {
      const p = structuredClone(template), buyer = buyers.includes(teamId), selling = teamId === seller;
      p.id = `${teamId}:trade:${index}`; p.name = p.id; p.teamId = teamId; p.status = 'active';
      p.role = role.role; p.position = role.position; p.proSince = 2020; p.career = [];
      p.birthday = `${2026 - (selling ? index === 14 ? 34 : 30 : buyer && role.role === 'OF' ? 23 : 29)}-01-01`;
      p.service = { creditedSeasons: 0, carriedDays: 0, military: 'exempt' };
      p.contract = { teamId, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: league === 'mlb' ? 780 : 3000 }] };
      delete p.origin.pickVia;
      let grade = 50, future = 50;
      if (buyer) grade = role.role === 'SP' ? 80 : role.role === 'RP' ? 65 : role.role === 'C' ? 75 : role.role === 'IF' ? 20 : 48;
      if (selling) grade = index === 0 ? 80 : index === 14 ? 60 : index === 15 ? 59 : index === 16 ? 56 : 50;
      future = buyer && role.role === 'OF' ? 65 : grade;
      for (const key of Object.keys(p.scouting.tools)) (p.scouting.tools as Record<string, number>)[key] = grade;
      for (const key of Object.keys(p.scouting.futureTools)) (p.scouting.futureTools as Record<string, number>)[key] = future;
      p.scouting.current = grade; p.scouting.futureValue = future;
      s.players[p.id] = p; roster.push(p.id);
    }
    s.rosters[teamId] = { active: [...roster], futures: [], third: [] };
  }
  s.history = [{ year: 2025, table: clubs.map((teamId, i) => ({ teamId, rank: i + 1, w: 0, l: 0, t: 0, pct: 0, gb: 0, rs: 0, ra: 0 })),
    champion: null, series: [], totals: { bat: emptyBat(), pit: emptyPit(), games: 0 } }];
  return { s, buyers, seller, newlyProtected: `${seller}:trade:15`, firstSale: `${seller}:trade:14`, secondSale: `${seller}:trade:16` };
}

function owned(league:'mlb'|'kbo') {
  const {s,buyers}=fixture(league),me=buyers[0]!;
  s.user={teamId:me,fund:1_000_000,payrollBudget:125_000,firstTeamYear:2026,
    settings:{difficulty:'normal'},ledger:[]} as unknown as NonNullable<LeagueState['user']>;
  s.schedule=[{id:'offer-day',date:'2026-06-05',home:me,away:buyers[1]!}];s.next=0;delete s.exhibition;
  if(league==='mlb')s.majorRoster={reserve:Object.fromEntries(Object.entries(s.rosters).map(([id,r])=>[id,[...r.active,...r.futures,...r.third]]))};
  // The second club needs infielders and has stronger relief pitchers to offer.
  // Only our infielders are available. The lower trade-block threshold produces real
  // offers; the ordinary premium rejects them. Both acceptance branches are exercised.
  s.user!.notForSale=[];
  for(const id of s.rosters[me]!.active){
    const p=s.players[id]!;
    if(p.role!=='IF'){s.user!.notForSale.push(id);continue;}
    p.birthday='2000-01-01';p.scouting.current=p.scouting.futureValue=60;
    for(const key of Object.keys(p.scouting.tools))(p.scouting.tools as Record<string,number>)[key]=60;
    for(const key of Object.keys(p.scouting.futureTools))(p.scouting.futureTools as Record<string,number>)[key]=60;
  }
  return s;
}
function execute(fn:typeof aiOffers, initial:LeagueState, blocked=false, reject=false) {
 const s=structuredClone(initial);setEra(s);
 if(blocked)s.user!.tradeBlock=[s.rosters[s.user!.teamId]!.active.find(id=>s.players[id]!.role==='IF')!];
 const random=rng('offer-cache-draws'),draws:number[]=[];
 fn(s,'2026-06-05',()=>{const v=random(),n=reject?1:v*0.4;draws.push(n);return n;});
 return {s,draws,next:random()};
}
for(const league of ['mlb','kbo'] as const)it(`preserves ${league} rejected approaches, alerts and random stream`,()=>{
 if(league==='kbo')vi.spyOn(contentFlags,'clubContentEnabled').mockReturnValue(false);
 const initial=owned(league), expected=execute(reference().aiOffers,initial), calls=vi.spyOn(strategy,'createClubStrategyContext');
 const actual=execute(aiOffers,initial);
 expect(actual).toEqual(expected);
 expect(actual.s.user!.tradeOffers ?? []).toEqual([]);
 expect(actual.draws.length).toBeGreaterThan(firstTeamIds(actual.s).length);
 expect(calls).toHaveBeenCalledTimes(league==='mlb'?1:0);
});
it('shares a batch with trade-block offers without changing their terms',()=>{
 const initial=owned('mlb'), expected=execute(reference().aiOffers,initial,true);
 const actual=execute(aiOffers,initial,true);expect(actual).toEqual(expected);
 expect(actual.s.user!.tradeOffers!.some(o=>o.block)).toBe(true);
});
it('discards the snapshot between calls after public roster and standings facts change',()=>{
 const first=execute(aiOffers,owned('mlb')).s;
 first.scores.push({id:'new-score',date:'2026-06-04',home:first.teams[0]!.id,away:first.teams[1]!.id,hs:7,as:0});
 first.user!.tradeOffers=[];first.players[first.rosters[first.user!.teamId]!.active[0]!]!.scouting.current=20;
 expect(execute(aiOffers,first)).toEqual(execute(reference().aiOffers,first));
});
it('does not build the batch when every random approach is declined',()=>{
 const initial=owned('mlb'),calls=vi.spyOn(strategy,'createClubStrategyContext');
 const actual=execute(aiOffers,initial,false,true);
 expect(actual).toEqual(execute(reference().aiOffers,initial,false,true));
 expect(calls).not.toHaveBeenCalled();
});
