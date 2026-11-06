import {expect,it} from 'vitest';
import {usWaiverFixture} from './fixtures/us-waiver';
import {previewUSWaiverClaimPlacement,stageUSWaiverClaimPlacement} from '../src/leagues/us/waiver-claim-placement';
import {recordUSWaiverResponse,resolveUSRosterWaivers} from '../src/leagues/us/roster-transactions';
import {invalidateUSOpeningForClaims} from '../src/leagues/us/opening-invalidation';
import {usOpeningRostersReady,usRevisableOpeningClubs,reviseUSOpeningRoster,type USOpeningSession} from '../src/leagues/us/opening-roster-session';
import {canAdvanceUSMarketWhileOpeningWaivers} from '../src/leagues/us/live-market-waivers';
it('keeps unrelated daily negotiations running during opening waivers but not accepted-contract or player decisions',()=>{
 const {s}=usWaiverFixture(),w=s.winter!,job=w.rosterJobs!.claim!;
 job.origin='opening';w.marketBlocks=[];expect(canAdvanceUSMarketWhileOpeningWaivers(s)).toBe(true);
 job.origin='arrival';expect(canAdvanceUSMarketWhileOpeningWaivers(s)).toBe(false);
 job.origin='opening';job.stage='assignmentConsent';expect(canAdvanceUSMarketWhileOpeningWaivers(s)).toBe(false);
 job.stage='waivers';w.marketBlocks=[{id:job.incomingId,clubId:job.clubId,reason:'roster40'}];expect(canAdvanceUSMarketWhileOpeningWaivers(s)).toBe(false);
});
function completed(){
 const {s,id}=usWaiverFixture(),w=s.winter!,preview=previewUSWaiverClaimPlacement(s,'claim-test','club');
 w.transactions=recordUSWaiverResponse(w.transactions,'claim-test','club',{decision:'claim',at:'2027-05-01T12:00:00Z',receiptId:'user',receivingMajor:preview.plan.organizations.MLB});w.transactions=resolveUSRosterWaivers(w.transactions,'claim-test',s.date,'resolution');
 const staged=stageUSWaiverClaimPlacement(s,'claim-test',preview.plan,'claim:claim-test');expect(staged.blocked).toEqual([]);
 s.personnel=staged.personnel;w.organizations=staged.organizations;w.transactions=staged.transactions;w.rosterJobs={};return {s,id,plan:preview.plan};
}
it('invalidates both changed opening proposals once and retains superseded notices across reload',()=>{
 const {s,id,plan}=completed(),w=s.winter!,notice={id,clubId:'former',level:'AAA' as const,noticeAt:'2027-04-30T12:00:00Z',respondsOn:'2027-05-01'};
 w.opening={version:1,year:2027,createdOn:'2027-04-28',stage:'resolving',plans:{club:plan,former:{...plan,clubId:'former'}},approved:['club','former'],notices:{[id]:notice},blocked:[]};
 const actual=JSON.stringify({personnel:s.personnel,organizations:w.organizations,transactions:w.transactions});invalidateUSOpeningForClaims(s);
 expect(w.opening.invalidatedClubs).toEqual(['former','club']);expect(w.opening.observedClaims).toEqual(['claim:claim-test']);expect(w.opening.notices).toEqual({});expect(w.opening.supersededNotices?.[0]?.notice).toEqual(notice);
 expect(JSON.stringify({personnel:s.personnel,organizations:w.organizations,transactions:w.transactions})).toBe(actual);
 const once=JSON.stringify(w.opening);w.opening=JSON.parse(once);invalidateUSOpeningForClaims(s);expect(JSON.stringify(w.opening)).toBe(once);
});
it('does not open at174 merely because the active roster and engine minimums are valid',()=>{
 const {s,plan}=completed(),w=s.winter!;s.clubs=s.clubs.filter(c=>c.id==='club');
 w.opening={version:1,year:2027,createdOn:s.date,stage:'resolving',plans:{club:plan},approved:['club'],notices:{},blocked:[]} as USOpeningSession;
 expect(usOpeningRostersReady(s)).toBe(true);
 const removed=w.organizations.club!.Rookie.pop()!;s.personnel.rights.club=s.personnel.rights.club!.filter(id=>id!==removed);
 expect(s.personnel.rights.club).toHaveLength(174);expect(usOpeningRostersReady(s)).toBe(false);
});
it('revises a ready CPU club without waiting for another club vacancy or inventing user approval',()=>{
 const {s,id,plan}=completed(),w=s.winter!;s.userClub='former';
 const otherNotice={id,clubId:'former',level:'AAA' as const,noticeAt:'2027-04-30T12:00:00Z',respondsOn:'2027-05-01'};
 w.opening={version:1,year:2027,createdOn:'2027-04-28',stage:'resolving',plans:{club:plan,former:{...plan,clubId:'former'}},approved:['club','former'],notices:{[id]:otherNotice},blocked:[{id,clubId:'club',reason:'roster'},{id,clubId:'former',reason:'roster'}],invalidatedClubs:['club','former']};
 const oldOther=JSON.stringify(w.opening.plans.former);expect(usRevisableOpeningClubs(s)).toEqual(['club']);reviseUSOpeningRoster(s);
 expect(w.opening!.stage).toBe('resolving');expect(w.opening!.approved).toContain('former');expect(w.opening!.blocked).toEqual([{id,clubId:'former',reason:'roster'}]);expect(w.opening!.notices[id]).toEqual(otherNotice);expect(JSON.stringify(w.opening!.plans.former)).toBe(oldOther);expect(w.opening!.revisions).toHaveLength(1);
});
