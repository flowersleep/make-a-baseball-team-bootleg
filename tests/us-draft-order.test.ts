import {expect,it} from 'vitest';
import {buildUSAmateurDraftOrder,type USAmateurOrderInput,type USDraftClubHistory} from '../src/leagues/us/draft-order';
function fixture(priority=true):USAmateurOrderInput {
 const total=32,nonplayoff=priority?18:20;
 const clubs:USDraftClubHistory[]=Array.from({length:total},(_,i)=>{
  const expansion=priority&&i>=30,post=i<nonplayoff||expansion?0:i<nonplayoff+4?1:i<nonplayoff+8?2:i<nonplayoff+10?3:i<nonplayoff+11?4:5;
  return {clubId:`c${i}`,payee:false,cbtPayor:false,postseason:post,records:expansion?[]:[{year:2025,wins:40+i,losses:122-i},{year:2024,wins:70,losses:92}],lottery:{previousPayee:false,previousLottery:false,twoYearsAgoLottery:false},cbRound:null};
 });
 return {seed:'draft-order',year:2026,clubs,priorityClubs:priority?['c30','c31']:[],unrankedSupplementalPlacement:'first',ppiClubs:[],qoAwards:[],unsignedAwards:[],bonusPenaltyForfeitures:[],qoSignings:[],cbtDropClubs:[],cbTrades:[],forfeitureAwards:[]};
}
it('gives the approved first two standard picks in every round without adding extra Korean picks',()=>{
 const input=fixture(),before=JSON.stringify(input),s=buildUSAmateurDraftOrder(input);
 expect(JSON.stringify(input)).toBe(before);expect(s.slots).toHaveLength(640);expect(s.lottery.entries).toHaveLength(18);
 for(let round=1;round<=20;round++){const slots=s.slots.filter(p=>p.round===round);expect(slots).toHaveLength(32);expect(slots.slice(0,2).map(p=>p.clubId)).toEqual(['c30','c31'])}
 expect(s.slots.filter(p=>p.date==='2026-07-11')).toHaveLength(128);expect(s.slots.at(-1)!.date).toBe('2026-07-12');
 expect(buildUSAmateurDraftOrder(JSON.parse(before))).toEqual(s);
});
it('uses 20-entry DL1 once major records exist and enforces the ineligible first-round floor',()=>{
 const input=fixture(false);input.clubs[0]!.lottery.previousLottery=true;
 const s=buildUSAmateurDraftOrder(input);expect(s.lottery.entries).toHaveLength(20);expect(s.lottery.entries.slice(-2).map(c=>c.weight)).toEqual([1,1]);
 expect(s.lottery.picks).not.toContain('c0');expect(s.firstRound.indexOf('c0')).toBeGreaterThanOrEqual(9);
 expect(s.laterRounds[0]).toBe('c0');expect(s.laterRounds.at(-1)).toBe('c31');
});
it('orders CB by higher record, applies explicit new-club supplemental placement and protects original CB picks',()=>{
 const input=fixture();for(const i of [2,3,30,31])input.clubs[i]!.payee=true;
 input.clubs[2]!.cbRound='A';input.clubs[3]!.cbRound='A';input.clubs[30]!.cbRound='B';input.clubs[31]!.cbRound='B';
 input.qoSignings=[{id:'free-agent',clubId:'c2',payee:false,cbtPayor:false}];
 const s=buildUSAmateurDraftOrder(input);expect(s.slots.filter(p=>p.kind==='cbA').map(p=>p.clubId)).toEqual(['c3','c2']);
 expect(s.slots.filter(p=>p.kind==='cbB').map(p=>p.clubId)).toEqual(['c30','c31']);
 expect(s.forfeited).toEqual([{slotId:'standard:2026:2:c2',clubId:'c2',reason:'qualifyingOffer',sourceId:'free-agent'}]);
 const traded=fixture();traded.clubs[1]!.payee=true;traded.clubs[1]!.cbRound='A';traded.cbTrades=[{from:'c1',to:'c0'}];traded.qoSignings=[{id:'fa',clubId:'c0',payee:false,cbtPayor:false}];
 expect(buildUSAmateurDraftOrder(traded).forfeited[0]!.slotId).toBe('cbA:2026:c1');
});
it('takes the correct next available slots for multiple CBT QO signings',()=>{
 const input=fixture();input.qoSignings=[{id:'fa1',clubId:'c0',payee:false,cbtPayor:true},{id:'fa2',clubId:'c0',payee:false,cbtPayor:true}];
 const s=buildUSAmateurDraftOrder(input);
 expect(s.forfeited.map(p=>p.slotId)).toEqual(['standard:2026:2:c0','standard:2026:5:c0','standard:2026:3:c0','standard:2026:6:c0']);
 expect(s.slots).toHaveLength(636);
});
it('places earned supplemental rights and applies simultaneous ten-place CBT movement after forfeitures',()=>{
 const input=fixture();input.ppiClubs=['c5'];input.qoAwards=[{id:'q1',clubId:'c6',band:'afterRound1'},{id:'q2',clubId:'c7',band:'afterCBB'},{id:'q3',clubId:'c8',band:'afterRound4'}];
 input.unsignedAwards=[{id:'u1',clubId:'c9',sourceDraftYear:2025,sourceSlotId:'old-5',sourceOverall:5,placement:{kind:'overall',overall:6,repeat:false}},{id:'u3',clubId:'c10',sourceDraftYear:2025,sourceSlotId:'old-99',sourceOverall:99,placement:{kind:'afterRound3',repeat:false}}];
 input.cbtDropClubs=['c30','c31'];
 const s=buildUSAmateurDraftOrder(input);expect(s.slots).toHaveLength(646);expect(s.slots[5]!.kind).toBe('unsignedComp');
 const afterRound1=s.slots.filter(p=>p.kind==='ppi'||p.kind==='qo'&&p.round===1);expect(afterRound1.map(p=>p.kind)).toEqual(['ppi','qo']);
 for(const move of s.cbtMoves){expect(move.toOverall-move.fromOverall).toBe(10);expect(s.slots[move.toOverall-1]!.id).toBe(move.slotId)}
 expect(s.slots[0]!.clubId).toBe('c30');expect(s.slots[1]!.clubId).toBe('c31');
 expect(s.slots.every((p,i)=>p.overall===i+1)).toBe(true);
});
it('uses previous-season records then a saved draw, and refuses missing explicit configuration',()=>{
 const input=fixture(false);input.clubs[0]!.records=[{year:2025,wins:40,losses:122},{year:2024,wins:69,losses:93}];input.clubs[1]!.records=[{year:2025,wins:40,losses:122},{year:2024,wins:68,losses:94}];
 expect(buildUSAmateurDraftOrder(input).laterRounds.slice(0,2)).toEqual(['c1','c0']);
 input.clubs[0]!.records[1]!.wins=68;input.clubs[0]!.records[1]!.losses=94;
 const tied=buildUSAmateurDraftOrder(input);expect(tied.tieDraws.map(x=>x.clubId)).toEqual(expect.arrayContaining(['c0','c1']));
 expect(buildUSAmateurDraftOrder(JSON.parse(JSON.stringify(input)))).toEqual(tied);
 delete (input as Partial<USAmateurOrderInput>).unrankedSupplementalPlacement;expect(()=>buildUSAmateurDraftOrder(input)).toThrow();
});
it('replaces the forfeited slot in place and resolves QO losses after bonus-pool losses',()=>{
 const input=fixture();input.bonusPenaltyForfeitures=[{clubId:'c0',round:1,award:{id:'pool-award',clubId:'c2'}}];
 const baseline=buildUSAmateurDraftOrder(input),award=baseline.slots.find(s=>s.id==='pool-award')!;
 expect(award.overall).toBe(baseline.firstRound.indexOf('c0')+1);expect(award.kind).toBe('forfeitureAward');expect(award.clubId).toBe('c2');expect(baseline.slots).toHaveLength(640);
 expect(baseline.lottery.picks).not.toContain('c0');expect(baseline.slots.some(s=>s.id==='standard:2026:1:c0')).toBe(false);
 input.qoSignings=[{id:'signed',clubId:'c0',payee:true,cbtPayor:false}];
 const final=buildUSAmateurDraftOrder(input);expect(final.forfeited.map(f=>f.slotId)).toEqual(['standard:2026:1:c0','standard:2026:4:c0']);
 expect(final.slots.find(s=>s.id==='pool-award')).toEqual(award);expect(buildUSAmateurDraftOrder(JSON.parse(JSON.stringify(input)))).toEqual(final);
});
