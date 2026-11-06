import {it,expect,describe} from 'vitest';
import {activeLimits,checkMajorRoster,fullProfessionalSeason,optionEligibility,optionSeasonResult,recallEligible,type OptionFacts,type USRosterPlayer} from '../src/leagues/us/roster';
import {superTwoClass,contractStatus,serviceDays,arbitrationAward,competitiveBalanceTax} from '../src/leagues/us/contracts';
import {wildCardSeries,divisionSeries,series} from '../src/leagues/us/postseason';

describe('2026 roster rules',()=>{
 const roster:USRosterPlayer[]=Array.from({length:40},(_,i)=>({id:`p${i}`,role:i<13?'pitcher':'position',on40:true,active:i<26,majorIL:null}));
 const facts:OptionFacts={role:'pitcher',on40:true,active:true,injured:false,majorServiceDays:172,consents:false,optionYearsUsed:0,optionYearChargedThisSeason:false,fullProfessionalSeasons:5,assignmentsThisSeason:0};
 it('distinguishes September, postseason, two-way status and the 40-man list',()=>{
  expect(activeLimits(true,false)).toEqual({minimum:28,maximum:28,pitchers:14});
  expect(activeLimits(true,true).maximum).toBe(26);
  expect(checkMajorRoster(roster,false,false)).toBe(true);
  expect(checkMajorRoster(roster.map((p,i)=>i===13?{...p,role:'pitcher'}:p),false,false)).toBe(false);
  expect(checkMajorRoster(roster.map((p,i)=>i===13?{...p,role:'twoWay'}:p),false,false)).toBe(true);
  expect(checkMajorRoster(roster.map((p,i)=>i===0?{...p,on40:false}:p),false,false)).toBe(false);
  expect(checkMajorRoster([...roster,{id:'il',role:'pitcher',on40:false,active:false,majorIL:{days:60}}],false,false)).toBe(true);
  expect(checkMajorRoster([...roster,{id:'extra',role:'position',on40:true,active:false,majorIL:null}],false,false)).toBe(false);
 });
 it('applies consent, five assignments and the fourth option-year exception separately',()=>{
  expect(optionEligibility(facts)).toBe('allowed');
  expect(optionEligibility({...facts,majorServiceDays:860})).toBe('consent');
  expect(optionEligibility({...facts,assignmentsThisSeason:5})).toBe('waivers');
  expect(optionEligibility({...facts,optionYearsUsed:3})).toBe('waivers');
  expect(optionEligibility({...facts,optionYearsUsed:3,fullProfessionalSeasons:4})).toBe('allowed');
  expect(optionEligibility({...facts,optionYearsUsed:3,optionYearChargedThisSeason:true})).toBe('allowed');
 });
 it('distinguishes assignment frequency, option-year charge and recall waiting days',()=>{
  expect(optionSeasonResult(19)).toEqual({optionYearUsed:false,serviceCredit:19});
  expect(optionSeasonResult(20)).toEqual({optionYearUsed:true,serviceCredit:0});
  expect(recallEligible('position',10,'none')).toBe(true);
  expect(recallEligible('pitcher',10,'none')).toBe(false);
  expect(recallEligible('pitcher',0,'injuryReplacement')).toBe(true);
  expect(recallEligible('twoWay',14,'none')).toBe(false);
  expect(fullProfessionalSeason(30,60)).toBe(true);expect(fullProfessionalSeason(29,100)).toBe(false);
 });
});
describe('2026 contract primitives',()=>{
 it('caps service each year and preserves integer day calculations',()=>{
  expect(serviceDays([187,180,60])).toBe(404);
  expect(()=>serviceDays([172,-1])).toThrow();
 });
 it('calculates Super Two from the actual cohort with cutoff ties and rounding',()=>{
  const cohort=Array.from({length:10},(_,i)=>({id:`p${i}`,totalDays:i<3?500:490-i,lastSeasonDays:100}));
  const eligible=superTwoClass(cohort);
  expect([...eligible]).toEqual(['p0','p1','p2']);
  expect(superTwoClass([{id:'bad',totalDays:500,lastSeasonDays:85}]).size).toBe(0);
  expect(contractStatus(cohort[0]!,eligible,false,true)).toBe('arbitration');
  expect(contractStatus({...cohort[0]!,totalDays:1032},eligible,false,true)).toBe('freeAgent');
  expect(contractStatus(cohort[5]!,eligible,false,false)).toBe('freeAgent');
  expect(contractStatus({...cohort[0]!,totalDays:1032},eligible,true,true)).toBe('signed');
 });
 it('chooses the actual arbitration submission and rejects under-minimum salaries',()=>{
  expect(arbitrationAward(1_000_000,2_000_000,'player')).toBe(2_000_000);
  expect(()=>arbitrationAward(779_999,2_000_000,'club')).toThrow();
 });
 it('uses marginal CBT tiers, escalating base tax, and a reset after a tax-free year',()=>{
  expect(competitiveBalanceTax(244_000_000,2,1).total).toBe(0);
  expect(competitiveBalanceTax(244_000_000,2,1).nextConsecutiveTaxYears).toBe(0);
  expect(competitiveBalanceTax(254_000_000,0,0).total).toBe(2_000_000);
  expect(competitiveBalanceTax(314_000_000,0,0).total).toBe(30_900_000);
  expect(competitiveBalanceTax(314_000_000,2,1).total).toBe(52_400_000);
 });
});
describe('fixed 12-club major postseason bracket',()=>{
 it('keeps the fixed bracket after wild-card upsets and uses the proper host sequences',()=>{
  const seeds=['c0','c6','c11','c1','c2','c3'];
  const wc=wildCardSeries(seeds,'A');expect(wc.map(s=>[s.high,s.low])).toEqual([['c11','c3'],['c1','c2']]);
  const ds=divisionSeries(seeds,'c3','c2','A');expect(ds.map(s=>[s.high,s.low])).toEqual([['c0','c2'],['c6','c3']]);
  expect(wc[0]!.homeOrder).toEqual(['high','high','high']);
  expect(series('lcs','x','y',4).homeOrder).toEqual(['high','high','low','low','low','high','high']);
 });
});
