import {expect,it} from 'vitest';
import {usWaiverFixture as fixture} from './fixtures/us-waiver';
import {recordUSWaiverResponse,resolveUSRosterWaivers} from '../src/leagues/us/roster-transactions';
import {previewUSWaiverClaimPlacement,stageUSWaiverClaimPlacement} from '../src/leagues/us/waiver-claim-placement';
import {validateUSClaimReviews} from '../src/leagues/us/waiver-claim-check';
it('previews without fabricating saved responses, then stages the real winning claim with its entire receiving roster',()=>{
 const {s,id}=fixture(),before=JSON.stringify(s),preview=previewUSWaiverClaimPlacement(s,'claim-test','club');
 expect(preview.blocked).toEqual([]);expect(Object.values(preview.plan.organizations).flat()).toHaveLength(175);expect(JSON.stringify(s)).toBe(before);
 expect(()=>stageUSWaiverClaimPlacement(s,'claim-test',preview.plan,'claim:claim-test')).toThrow();
 const w=s.winter!;w.transactions=recordUSWaiverResponse(w.transactions,'claim-test','club',{decision:'claim',at:'2027-05-01T12:00:00Z',receiptId:'user',receivingMajor:preview.plan.organizations.MLB});w.transactions=resolveUSRosterWaivers(w.transactions,'claim-test',s.date,'real-resolution');
 const original=JSON.stringify(s),result=stageUSWaiverClaimPlacement(s,'claim-test',preview.plan,'claim:claim-test');
 expect(result.blocked).toEqual([]);expect(result.personnel.contracts[id]!.clubId).toBe('club');for(const [level,ids] of Object.entries(preview.plan.organizations))expect([...result.organizations.club![level as keyof typeof preview.plan.organizations]].sort()).toEqual([...ids].sort());expect(result.organizations.former!.MLB).toEqual([]);expect(JSON.stringify(s)).toBe(original);
 expect(JSON.stringify(result.transactions)).not.toContain('preview-only');
 const jobs=structuredClone(w.rosterJobs!),j=jobs.claim!;j.stage='complete';j.completedOn=s.date;j.claimPlacementReview={date:s.date,clubId:'club',major:[...preview.plan.organizations.MLB]};
 const players=new Set(Object.keys(s.personnel.players));
 validateUSClaimReviews(JSON.parse(JSON.stringify(result.transactions)),JSON.parse(JSON.stringify(jobs)),players,s.date);
 const forged=structuredClone(jobs);forged.claim!.claimPlacementReview!.major[0]='unknown-player';expect(()=>validateUSClaimReviews(result.transactions,forged,players,s.date)).toThrow();
 const missingReceipt=structuredClone(result.transactions);missingReceipt.events=missingReceipt.events.filter(e=>e.kind!=='claim');expect(()=>validateUSClaimReviews(missingReceipt,jobs,players,s.date)).toThrow();
 const future=structuredClone(jobs);future.claim!.claimPlacementReview!.date='2027-05-02';expect(()=>validateUSClaimReviews(result.transactions,future,players,s.date)).toThrow();
});
it('does not turn a full contract no-trade right into an inferred assignment consent',()=>{
 const {s,id}=fixture();s.personnel.contracts[id]!.noTrade=true;
 const before=JSON.stringify(s),preview=previewUSWaiverClaimPlacement(s,'claim-test','club');
 expect(preview.blocked).toEqual([expect.objectContaining({id,reasons:['assignmentConsent']})]);expect(JSON.stringify(s)).toBe(before);
});
it('rejects a minor-bound incoming player with exhausted options without claiming or moving current players',()=>{
 const {s,id}=fixture();
 s.personnel.careers[id]!.professionalSeasons=[2021,2022,2023,2024,2025,2026];
 for(const year of [2024,2025,2026])s.records.administration[year]={[id]:{year,optionYearUsed:true}} as (typeof s.records.administration)[number];
 const active=s.winter!.organizations.club!.MLB,replacement=s.personnel.reserve40.club!.find(pid=>!active.includes(pid)&&['SP','RP'].includes(s.personnel.players[pid]!.role))!;
 const before=JSON.stringify(s),preview=previewUSWaiverClaimPlacement(s,'claim-test','club',[...active,replacement]);
 expect(preview.plan.organizations.MLB).not.toContain(id);expect(preview.blocked).toEqual([expect.objectContaining({id,reasons:['waivers']})]);expect(JSON.stringify(s)).toBe(before);
});
it('keeps explicit receiving-roster choices through JSON and rejects malformed claim selections',()=>{
 const {s}=fixture(),preview=previewUSWaiverClaimPlacement(s,'claim-test','club'),w=s.winter!,response={decision:'claim' as const,at:'2027-05-01T12:00:00Z',receiptId:'choice',receivingMajor:preview.plan.organizations.MLB};
 expect(recordUSWaiverResponse(w.transactions,'claim-test','club',JSON.parse(JSON.stringify(response))).waivers['claim-test']!.responses.club).toEqual(response);
 expect(()=>recordUSWaiverResponse(w.transactions,'claim-test','club',{...response,receivingMajor:['missing']})).toThrow();
 expect(()=>recordUSWaiverResponse(w.transactions,'claim-test','club',{...response,decision:'pass'})).toThrow();
});
