import {expect,it} from 'vitest';
import {US_OFFICIAL_LOTTERY_WEIGHTS_18,US_EXPANDED_LOTTERY_WEIGHTS_20,usLotteryEligible,drawUSAmateurLottery,assessUSDraftPool,usInternationalWindow,internationalBonusCharge,chargeUSInternationalPool,transferUSInternationalPool,remainingUSInternationalPool,usQOSigningPenalty,usQOCompensationBand,nextUSCompetitiveBalanceRound,type USDraftPoolPick} from '../src/leagues/us/amateur-rules';
import {usAmateurSlotUSD} from '../src/leagues/us/amateur-slots';

it('draws six distinct clubs reproducibly and implements the payee transition exception',()=>{
 expect(US_OFFICIAL_LOTTERY_WEIGHTS_18.reduce((n,x)=>n+x,0)).toBe(1000);
 expect(US_EXPANDED_LOTTERY_WEIGHTS_20.reduce((n,x)=>n+x,0)).toBe(1002);
 const eligibility={payee:true,previousPayee:true,previousLottery:true,twoYearsAgoLottery:false,firstRoundForfeited:false};
 expect(usLotteryEligible(eligibility)).toBe(true);
 expect(usLotteryEligible({...eligibility,twoYearsAgoLottery:true})).toBe(false);
 expect(usLotteryEligible({...eligibility,payee:false})).toBe(true);
 expect(usLotteryEligible({...eligibility,payee:false,previousPayee:false})).toBe(false);
 expect(usLotteryEligible({...eligibility,firstRoundForfeited:true})).toBe(false);
 const entries=US_OFFICIAL_LOTTERY_WEIGHTS_18.map((weight,i)=>({club:`c${i}`,weight,eligible:i!==0}));
 const result=drawUSAmateurLottery('lottery',entries);
 expect(result).toEqual(drawUSAmateurLottery('lottery',JSON.parse(JSON.stringify(entries))));
 expect(result.picks).not.toContain('c0');expect(new Set(result.picks).size).toBe(6);
 expect(result.rolls).toHaveLength(6);expect(entries[0]!.weight).toBe(165);
 expect(()=>drawUSAmateurLottery('x',entries.slice(0,6))).toThrow();
});
it('uses approved DS1 official slots and the explicit published-value floor only inside rounds1-10',()=>{
 expect(usAmateurSlotUSD(1,1)).toBe(11_350_600);expect(usAmateurSlotUSD(2,1)).toBe(10_507_000);
 expect(usAmateurSlotUSD(313,10)).toBe(191_900);expect(usAmateurSlotUSD(340,10)).toBe(191_900);
 expect(usAmateurSlotUSD(341,11)).toBe(0);expect(usAmateurSlotUSD(640,20)).toBe(0);
 expect(()=>usAmateurSlotUSD(0,1)).toThrow();expect(()=>usAmateurSlotUSD(1,21)).toThrow();
});
it('counts actual bonuses, removes unsigned top-ten slots and charges only excess late/undrafted bonuses',()=>{
 const picks:USDraftPoolPick[]=[{id:'one',round:1,slotUSD:1_000_000,outcome:'signed',bonusUSD:800_000},{id:'two',round:2,slotUSD:500_000,outcome:'unsigned'},{id:'three',round:3,slotUSD:400_000,outcome:'pending'},{id:'eleven',round:11,slotUSD:0,outcome:'signed',bonusUSD:175_000}];
 const result=assessUSDraftPool(picks,[160_000,50_000]);
 expect(result).toMatchObject({allocatedUSD:1_900_000,removedUSD:500_000,poolUSD:1_400_000,chargedUSD:835_000,paidBonusUSD:1_185_000,remainingUSD:565_000,taxCents:0,forfeitures:[]});
 expect(assessUSDraftPool([{...picks[0]!,outcome:'passed',bonusUSD:undefined}]).poolUSD).toBe(0);
 expect(()=>assessUSDraftPool([{id:'x',round:11,slotUSD:1,outcome:'pending'}])).toThrow();
 expect(()=>assessUSDraftPool([{...picks[0]!,bonusUSD:NaN}])).toThrow();
});
it('uses exact 5/10/15 percent penalty boundaries and stores cents without rounding away taxes',()=>{
 const assess=(bonus:number)=>assessUSDraftPool([{id:'one',round:1,slotUSD:1_000_000,outcome:'signed',bonusUSD:bonus}]);
 expect(assess(1_050_000)).toMatchObject({taxCents:3_750_000,forfeitures:[]});
 expect(assess(1_050_001)).toMatchObject({taxCents:3_750_075,forfeitures:[{draftOffset:1,round:1}]});
 expect(assess(1_100_000).forfeitures).toEqual([{draftOffset:1,round:1}]);
 expect(assess(1_100_001)).toMatchObject({taxCents:10_000_100,forfeitures:[{draftOffset:1,round:1},{draftOffset:1,round:2}]});
 expect(assess(1_150_001).forfeitures).toEqual([{draftOffset:1,round:1},{draftOffset:2,round:1}]);
});
it('requires timely international registration and does not fabricate a late exception',()=>{
 const registered={periodYear:2026,registeredOn:'2025-11-01'};
 expect(usInternationalWindow('2026-01-15',registered)).toBe(true);
 expect(usInternationalWindow('2026-12-15',registered)).toBe(true);
 expect(usInternationalWindow('2026-01-14',registered)).toBe(false);
 expect(usInternationalWindow('2026-12-16',registered)).toBe(false);
 expect(usInternationalWindow('2026-01-15',{...registered,registeredOn:'2025-11-02'})).toBe(false);
 expect(usInternationalWindow('2026-01-15',{...registered,registeredOn:'2025-11-02',lateExceptionApprovedOn:'2025-12-01'})).toBe(true);
 expect(usInternationalWindow('2026-01-15',{...registered,registeredOn:'2025-11-02',lateExceptionApprovedOn:'2026-02-01'})).toBe(false);
});
it('enforces the international hard cap, full-bonus charge above 10000 and cumulative 60 percent trades',()=>{
 const initial={initialUSD:1_000_000,acquiredUSD:0,tradedAwayUSD:0,chargedUSD:0};
 expect(internationalBonusCharge(10_000,false)).toBe(0);expect(internationalBonusCharge(10_001,false)).toBe(10_001);
 expect(internationalBonusCharge(7_000_000,true)).toBe(0);
 const a=chargeUSInternationalPool(initial,1_000_000);
 expect(remainingUSInternationalPool(a)).toBe(0);expect(chargeUSInternationalPool(a,10_000).chargedUSD).toBe(1_000_000);
 expect(()=>chargeUSInternationalPool(a,10_001)).toThrow();
 const t=transferUSInternationalPool(initial,initial,500_000);
 expect(remainingUSInternationalPool(t.from)).toBe(500_000);expect(remainingUSInternationalPool(t.to)).toBe(1_500_000);
 expect(()=>transferUSInternationalPool(initial,t.to,250_000)).toThrow();
 expect(()=>transferUSInternationalPool(initial,initial,100_000)).toThrow();
 expect(transferUSInternationalPool({...initial,chargedUSD:900_001},initial,99_999).to.acquiredUSD).toBe(99_999);
 expect(initial.acquiredUSD).toBe(0);
});
it('gives CBT priority over payee QO penalties and alternates CB rounds',()=>{
 expect(usQOSigningPenalty({payee:true,cbtPayor:false})).toEqual({selectionRanks:[3],internationalUSD:0});
 expect(usQOSigningPenalty({payee:false,cbtPayor:false})).toEqual({selectionRanks:[2],internationalUSD:500_000});
 expect(usQOSigningPenalty({payee:true,cbtPayor:true})).toEqual({selectionRanks:[2,5],internationalUSD:1_000_000});
 expect(usQOCompensationBand({payee:true,cbtPayor:false},49_999_999)).toBe('afterCBB');
 expect(usQOCompensationBand({payee:true,cbtPayor:false},50_000_000)).toBe('afterRound1');
 expect(usQOCompensationBand({payee:true,cbtPayor:true},50_000_000)).toBe('afterRound4');
 expect(nextUSCompetitiveBalanceRound(true,null)).toBe('B');expect(nextUSCompetitiveBalanceRound(true,'B')).toBe('A');
 expect(nextUSCompetitiveBalanceRound(true,'A')).toBe('B');expect(nextUSCompetitiveBalanceRound(false,'B')).toBeNull();
});
