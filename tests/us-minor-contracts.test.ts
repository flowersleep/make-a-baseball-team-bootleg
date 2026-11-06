import {it,expect} from 'vitest';
import {firstMinorContractTerm,creditMinorContractSeason,fortyManMinorMinimum,minorSalaryAccrual,validReturningMinorTerm} from '../src/leagues/us/minor-contracts';
import {selectedMajorContract,type USDContract,type USProfessionalRecord} from '../src/leagues/us/personnel';
import {calculateUSPlainContractCBT} from '../src/leagues/us/cbt-accounting';
it('uses age on the preceding June 5, not age on signing day or birthplace',()=>{
  expect(firstMinorContractTerm('2007-06-05','2026-07-01')).toBe(6);
  expect(firstMinorContractTerm('2007-06-06','2026-07-01')).toBe(7);
  expect(firstMinorContractTerm('2007-01-01','2026-05-30')).toBe(7);
  expect(firstMinorContractTerm('2007-01-01','2026-06-05')).toBe(6);
  expect(()=>firstMinorContractTerm('2007-02-29','2026-07-01')).toThrow();
  expect(validReturningMinorTerm(2)).toBe(true);expect(validReturningMinorTerm(3)).toBe(false);
});
it('preserves a weekly guarantee on reserve selection and does not mistake a multi-year deal for a second contract',()=>{
 const career:USProfessionalRecord={signedAge:18,professionalSeasons:[2025],majorContractStartYears:[],service:[],hasMajorExperience:false,continuousClubSince:2025};
 const contract:USDContract={clubId:'test',kind:'minor',signedYear:2025,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:7500}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};
 const selected=selectedMajorContract(contract,career,2026);
 const multi=selectedMajorContract({...contract,salaries:[...contract.salaries,{...contract.salaries[0]!,year:2027}]},career,2026);
 expect(multi.career.ppiPreDebutMultiYearMajor).toBe(true);expect(selected.career.ppiPreDebutMultiYearMajor).toBeUndefined();
 expect(selected.contract.salaries[0]).toMatchObject({minorWeeklyUSD:7500,minorAnnualUSD:63600});expect(selected.career.majorContractStartYears).toEqual([2026]);expect(contract.kind).toBe('minor');
 const ongoing=selectedMajorContract({...selected.contract,signedYear:2025},{...career,majorContractStartYears:[2025]},2026);
 expect(ongoing.contract.salaries[0]!.minorAnnualUSD).toBe(63600);expect(ongoing.career.majorContractStartYears).toEqual([2025]);
 const second=selectedMajorContract(contract,{...career,majorContractStartYears:[2025]},2026);expect(second.contract.salaries[0]!.minorAnnualUSD).toBe(127100);
 const recorded=selectedMajorContract(contract,{...career,service:[{year:2025,days:1,basis:'recorded'}]},2026);expect(recorded.contract.salaries[0]!.minorAnnualUSD).toBe(127100);
});
it('preserves an earlier minor signing bonus without charging it again on reserve selection',()=>{
 const career:USProfessionalRecord={signedAge:18,professionalSeasons:[2025],majorContractStartYears:[],service:[],hasMajorExperience:false,continuousClubSince:2025};
 const contract:USDContract={clubId:'test',kind:'minor',signedYear:2025,signedOn:'2025-07-15',majorSalaryGuaranteed:false,salaries:[2025,2026,2027].map(year=>({year,majorUSD:780000,minorWeeklyUSD:710})),signingBonusUSD:3000000,noTrade:false,waivedExpansionProtection:false};
 const before=structuredClone(contract),selected=selectedMajorContract(contract,career,2026,'2026-03-01');
 expect(selected.contract.signingBonusUSD).toBe(0);expect(selected.contract.previousTerms).toEqual([before]);expect(contract).toEqual(before);
 expect(calculateUSPlainContractCBT(selected.contract,2026,{scope:'unchangedPlainContract',signedBeforeOpeningDay:true,actualBaseballSalaryUSD:63600,earnedBonusesUSD:0,salaryLostToInactiveListUSD:0})).toBe(63600);
 const legacy={...selected.contract,signingBonusUSD:3000000},saved=JSON.stringify(legacy);
 expect(calculateUSPlainContractCBT(legacy,2026,{scope:'unchangedPlainContract',signedBeforeOpeningDay:true,actualBaseballSalaryUSD:63600,earnedBonusesUSD:0,salaryLostToInactiveListUSD:0})).toBe(63600);expect(JSON.stringify(legacy)).toBe(saved);
 const resumed=JSON.parse(JSON.stringify(selected));expect(selectedMajorContract(resumed.contract,resumed.career,2027).contract.signingBonusUSD).toBe(0);
});
it('credits an actual minor season, with the refusal and full-major-season exclusions',()=>{
  const baseline={minorActiveDays:1,minorInjuredDays:0,minorDevelopmentDays:0,restrictedForRefusalDays:0,entireSeasonMajorList:false};
  expect(creditMinorContractSeason(baseline)).toBe(true);
  expect(creditMinorContractSeason({...baseline,restrictedForRefusalDays:14})).toBe(false);
  expect(creditMinorContractSeason({...baseline,minorActiveDays:0})).toBe(false);
  expect(creditMinorContractSeason({...baseline,minorActiveDays:0,minorInjuredDays:7})).toBe(true);
  expect(creditMinorContractSeason({...baseline,entireSeasonMajorList:true})).toBe(false);
});
it('keeps minor UPC weekly pay separate from 40-man split-contract annual minimums',()=>{
  expect(fortyManMinorMinimum(false,false)).toBe(63600);expect(fortyManMinorMinimum(true,false)).toBe(127100);expect(fortyManMinorMinimum(false,true)).toBe(127100);
  expect(minorSalaryAccrual([{kind:'championship',level:'AAA',days:7},{kind:'championship',level:'AA',days:7},{kind:'championship',level:'High-A',days:7},{kind:'championship',level:'A',days:7},{kind:'championship',level:'Rookie',days:7},{kind:'spring',days:28},{kind:'offSite',days:7},{kind:'deadPeriod',days:42}])).toEqual({usd:7720,days:112});
  expect(minorSalaryAccrual([{kind:'championship',level:'A',days:1},{kind:'championship',level:'A',days:6}]).usd).toBe(885);
});
