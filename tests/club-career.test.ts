import {afterEach,expect,it,vi} from 'vitest';
const gate=vi.hoisted(()=>({enabled:true}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {loadSave} from './helpers';
import {setEra} from '../src/league/era';
import {clubStanding,industryOf,noteIndustry,industryTradeFactor,validStanding} from '../src/league/club-standing';
import {jobsBlocked,planWinterJobs,answerJobOffer,completeJobTransfer,validJobBook} from '../src/league/club-jobs';
import {takeOverExistingClub,validManagedClubs} from '../src/league/club-takeover';
import {managedCityId,independentClub,foundingCashPlan} from '../src/league/club-ownership';
import {syncCampus} from '../src/league/club-campus';
import {observeClubInsurance} from '../src/league/club-insurance';
import {stateProblem} from '../src/save/check';
import {clubState} from '../src/league/fans';
import {profileCashToNative,openProfileCashAccount} from '../src/league/profile-cash-book';
import {createProfileCashRuntime} from '../src/league/profile-cash-runtime';
import {parentSupport} from '../src/league/finance';
import {SCENARIOS} from '../src/league/scenarios';
const state=()=>{const s=loadSave('2.0.83');setEra(s);s.phase='offseason';s.user!.settings.scenario=null;s.user!.firstTeamYear=Math.min(s.user!.firstTeamYear,s.year-2);return s;};
const target=(s:ReturnType<typeof state>)=>s.teams.find(t=>t.id!==s.user!.teamId&&t.firstTeamFrom!==null&&t.firstTeamFrom<=s.year&&s.rosters[t.id])!.id;
afterEach(()=>{gate.enabled=true;setEra(null);});
it('keeps OFF state byte-identical and uses existing fans and owner trust',()=>{
 const s=state();gate.enabled=false;const before=JSON.stringify(s);noteIndustry(s,'trade',1);planWinterJobs(s);takeOverExistingClub(s,target(s));expect(JSON.stringify(s)).toBe(before);expect(industryTradeFactor(s)).toBe(1);
 gate.enabled=true;const standing=clubStanding(s);expect(standing.board).toBe(s.user!.trust??50);expect(standing.industry).toBe(50);s.user!.independent=s.year;expect(clubStanding(s).board).toBeNull();
});
it('counts completed activities once, clamps annual net at five, and resets by year',()=>{
 const s=state();for(let n=0;n<9;n++)noteIndustry(s,`trade:${n}`,1);expect(industryOf(s)).toBe(55);noteIndustry(s,'trade:0',1);expect(industryOf(s)).toBe(55);
 for(let n=0;n<9;n++)noteIndustry(s,`promise:${n}`,-2);expect(industryOf(s)).toBe(45);expect(s.user!.industryActivity!.delta).toBe(-5);s.year++;noteIndustry(s,'next',1);expect(industryOf(s)).toBe(46);
 s.user!.industry=100;expect(industryTradeFactor(s)).toBe(1.05);s.user!.industry=0;expect(industryTradeFactor(s)).toBe(.95);expect(validStanding(s.user!)).toBe(true);expect(validStanding({industry:NaN})).toBe(false);
});
it('creates deterministic optional offers only after a real season and never in locked scenarios',()=>{
 const s=state(),last=s.history.at(-1)!;s.year=last.year;s.user!.firstTeamYear=s.year-4;s.user!.industry=100;s.user!.managementSince=s.year-4;
 let found=false;for(let n=0;n<30&&!found;n++){delete s.user!.jobOffers;s.seed=`career-${n}`;const clone=structuredClone(s);planWinterJobs(s);planWinterJobs(clone);expect(s.user!.jobOffers).toEqual(clone.user!.jobOffers);expect(s.user!.jobOffers!.offers.length).toBeLessThanOrEqual(2);found=!!s.user!.jobOffers!.offers.length;}
 expect(found).toBe(true);s.user!.settings.scenario=SCENARIOS.find(d=>!d.free)!.id;expect(jobsBlocked(s)).toBe(true);delete s.user!.jobOffers;planWinterJobs(s);expect(s.user!.jobOffers).toBeUndefined();
});
it('accepts once without changing current winter and transfers only at next-season opening',()=>{
 const s=state(),from=s.user!.teamId,to=target(s),year=s.year;s.user!.jobOffers={year,from,offers:[{club:to,years:3,raise:1.2,why:'network'}]};
 answerJobOffer(s,to,'accept');expect(s.user!.teamId).toBe(from);expect(()=>answerJobOffer(s,to,'decline')).toThrow();completeJobTransfer(s);expect(s.user!.teamId).toBe(from);
 s.year++;completeJobTransfer(s);expect(s.user!.teamId).toBe(to);expect(s.user!.managementSince).toBe(year+1);expect(s.user!.jobOffers).toBeUndefined();expect(validManagedClubs(s.managedClubs,s.teams)).toBe(true);
});
it('keeps contracts, roster, stadium, fans, staff and club assets with their teams',()=>{
 const s=state(),from=s.user!.teamId,to=target(s),oldFund=s.user!.fund;syncCampus(s);s.user!.industry=63;s.user!.investments=[{id:'solarRoof',since:s.year,readyIn:s.year,boughtOn:`${s.year}-01-01`}];
 s.user!.city={goodwill:40,projects:[{id:'plaza',readyIn:s.year}]};s.user!.independent=s.year;const owned=JSON.stringify({campus:s.user!.campus,city:s.user!.city,investments:s.user!.investments});
 clubState(s,to);const existing=JSON.stringify({teams:s.teams,players:s.players,rosters:s.rosters,clubs:s.clubs});takeOverExistingClub(s,to,s.year+1);
 expect(JSON.stringify({teams:s.teams,players:s.players,rosters:s.rosters,clubs:s.clubs})).toBe(existing);expect(s.user!.industry).toBe(63);expect(s.user!.city).toBeUndefined();expect(s.user!.investments).toBeUndefined();
 expect(s.managedClubs![from]!.operations.fund).toBe(oldFund);expect(independentClub(s,from)).toBe(true);expect(parentSupport(s,from,100000,s.year)).toBe(0);
 const opening=s.user!.fund;takeOverExistingClub(s,from,s.year+2);expect(s.user!.fund).toBe(oldFund);expect(JSON.stringify({campus:s.user!.campus,city:s.user!.city,investments:s.user!.investments})).toBe(owned);
 takeOverExistingClub(s,to,s.year+3);expect(s.user!.fund).toBe(opening);expect(s.user!.ledger.filter(r=>r.label.includes('부임 초기값'))).toHaveLength(1);expect(stateProblem(s)).toBeNull();
});
it('inherits the actual cash account instead of issuing standard capital',()=>{
 const s=state(),to=target(s),date=`${s.year}-01-01`;s.profileCash=createProfileCashRuntime('career-cash',date,[s.user!.teamId,to].map(id=>({id:`opening:${id}`,clubId:id,openedOn:date,amountCents:43210000,source:{kind:'owner-operating-capital',plan:'standard',evidenceRef:'test'}})));
 takeOverExistingClub(s,to);expect(s.user!.fund).toBe(profileCashToNative(43210000));expect(s.user!.ledger.at(-2)?.amount??s.user!.ledger.at(-1)?.amount).toBe(0);
});
it('preserves the original expansion city, first season and budget plan after a job change',()=>{
 const s=state(),from=s.user!.teamId,to=target(s),city=s.user!.settings.cityId,first=s.user!.firstTeamYear;s.user!.settings.financePlan='investment';
 takeOverExistingClub(s,to,s.year+1);expect(managedCityId(s,from)).toBe(city);expect(foundingCashPlan(s,from)).toEqual({expansion:true,plan:'investment',first});expect(foundingCashPlan(s,to)?.expansion).toBe(false);
});
it('never invents injury absence or salary while the manager is away',()=>{
 const s=state(),from=s.user!.teamId,to=target(s),p=s.players[s.rosters[from]!.active[0]!]!,year=s.year;
 s.user!.investments=[{id:'injuryCover',since:year,readyIn:year,boughtOn:`${year}-01-01`}];s.injuries[p.id]={days:80,until:`${year}-07-20`,kind:'arm'} as any;
 observeClubInsurance(s,`${year}-05-20`);const before=structuredClone(s.user!.investmentInsurance!);expect(before.injuries).toHaveLength(1);
 takeOverExistingClub(s,to,year);takeOverExistingClub(s,from,year+1);s.year=year+1;observeClubInsurance(s,`${year+1}-05-20`);
 const after=s.user!.investmentInsurance!;expect(after.injuries).toHaveLength(1);expect(after.injuries[0]!.days).toBe(before.injuries[0]!.days);expect(after.injuries[0]!.salary).toEqual(before.injuries[0]!.salary);
});
it('rejects invalid archived clubs and conflicting accepted offers',()=>{
 const s=state();expect(validManagedClubs({missing:{leftIn:s.year,operations:s.user}},s.teams)).toBe(false);
 expect(validJobBook({year:s.year,from:s.user!.teamId,offers:[],accepted:target(s)},s.teams)).toBe(false);
});

import {foreignSigningDecision} from '../src/league/expansion';
import {isForeign} from '../src/league/players';
it('uses the new employer for foreign-player terms after takeover',()=>{
 const s=state(),to=target(s);takeOverExistingClub(s,to,s.year+1);
 for(const p of Object.values(s.players))if(p.teamId===to&&isForeign(p)){p.teamId=null;p.status='freeAgent';for(const group of ['active','futures','third'] as const)s.rosters[to]![group]=s.rosters[to]![group].filter(id=>id!==p.id);}
 const d=foreignSigningDecision(s,s.year+1);expect(d?.kind).toBe('foreign');
 if(d?.kind==='foreign'){expect(d.candidates.length).toBeGreaterThan(0);for(const id of d.candidates)expect(s.players[id]!.contract?.teamId).toBe(to);}
});
