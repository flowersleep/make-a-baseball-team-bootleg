import {expect,it} from 'vitest';
import {generateUSProspectSupply} from '../src/leagues/us/prospect-supply';
import {prepareUSRecruitmentProspects,createUSRecruitmentYear} from '../src/leagues/us/recruitment-factory';
import {usAmateurSlotUSD} from '../src/leagues/us/amateur-slots';
import {buildUSAmateurDraftOrder} from '../src/leagues/us/draft-order';
import {validateUSRecruitmentCalendar} from '../src/leagues/us/recruitment-calendar';
it('uses adopted DB1 money and Q-rem graduate deadlines without changing candidates or creating contracts',()=>{
 const supply=generateUSProspectSupply('db1-adopted',2026,32,655),before=JSON.stringify(supply),p=prepareUSRecruitmentProspects(supply);
 expect(p.domestic).toHaveLength(supply.domestic.length);expect(p.international).toHaveLength(supply.international.length);expect(p.demandPolicy).toBe('DB1');
 for(const [i,row] of p.international.entries())expect(row.askUSD).toBe(Math.min(3000000,Math.max(10000,usAmateurSlotUSD(i+1,1))));
 for(const row of p.domestic){expect(row.askUSD).toBe('assignedSlot');expect(row.lateRoundAskUSD).toBe(150000);expect(row.signingDeadline).toBe(p.academics[row.player.id]!.initialYearsRemaining===0?'2027-07-03':'2026-07-27');expect(row.player.contract).toBeNull();}
 expect(JSON.stringify(supply)).toBe(before);expect(prepareUSRecruitmentProspects(JSON.parse(before))).toEqual(p);
});
it('retains eligibility, medical and academic evidence with both markets through save/load',()=>{
 const clubs=Array.from({length:32},(_,i)=>`c${i}`),order=buildUSAmateurDraftOrder({seed:'recruitment-save',year:2026,clubs:clubs.map((clubId,i)=>({clubId,payee:false,cbtPayor:false,postseason:i<18||i>=30?0:i<22?1:i<26?2:i<28?3:i===28?4:5,records:i>=30?[]:[{year:2025,wins:40+i,losses:122-i}],lottery:{previousPayee:false,previousLottery:false,twoYearsAgoLottery:false},cbRound:null})),priorityClubs:['c30','c31'],unrankedSupplementalPlacement:'first',ppiClubs:[],qoAwards:[],unsignedAwards:[],bonusPenaltyForfeitures:[],qoSignings:[],cbtDropClubs:[],cbTrades:[],forfeitureAwards:[]});
 const result=createUSRecruitmentYear({seed:'recruitment-save',order,internationalOpenedOn:'2026-01-27',activeFrom:Object.fromEntries(clubs.map(c=>[c,'2026-01-27'])),pools:Object.fromEntries(clubs.map(c=>[c,{initialUSD:6679200,acquiredUSD:0,tradedAwayUSD:0,chargedUSD:0}]))});
 const restored=JSON.parse(JSON.stringify({version:1,years:{2026:result.year}}));
 expect(()=>validateUSRecruitmentCalendar(restored)).not.toThrow();
 expect(Object.keys(restored.years[2026].evidence.academics)).toHaveLength(result.supply.domestic.length);
 const id=result.supply.domestic[0]!;delete restored.years[2026].evidence.supply.domesticMetadata[id];
 expect(()=>validateUSRecruitmentCalendar(restored)).toThrow();
});
