import {beforeAll,expect,it} from 'vitest';
import {developmentClass,type USOrganization} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import type {USPersonnel} from '../src/leagues/us/personnel';
import {emptyUSRosterTransactionBook,applyUSRosterTransaction,recordUSAssignmentConsent,requestUSRosterWaivers,recordUSWaiverResponse,resolveUSRosterWaivers,usDesignationDeadline,type USRosterTransactionContext} from '../src/leagues/us/roster-transactions';
import {registrationLedger,registerDay,playerYearService} from '../src/leagues/us/service-ledger';
import {stageUSRosterBatch} from '../src/leagues/us/roster-batch';
import type {Player} from '../src/model/types';
import {fileUSRule5ReturnNotice,recordUSRule5ReturnPlayerResponse,recordUSRule5ReturnClubResponse} from '../src/leagues/us/rule5-return-book';
import {validateUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import type {USRule5SalaryShare} from '../src/leagues/us/rule5-return-salary';
let source:Player;
beforeAll(()=>{source=developmentClass('roster-transaction-tests',2020,0)[0]!;});
it('requires actual return acceptance, preserves the Major UPC and records the separate salary responsibility',()=>{
 const {personnel,organizations,context}=fixture();context.rule5Restricted=true;
 let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'outright',requestedAt:'2026-04-26T17:00:00Z',claimsCloseAt:'2026-04-28T17:00:00Z',validThrough:'2026-05-05',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 book=recordUSWaiverResponse(book,'w','other',{decision:'pass',at:'2026-04-27T17:00:00Z',receiptId:'pass'});book=resolveUSRosterWaivers(book,'w','2026-04-28','resolved');
 book=fileUSRule5ReturnNotice(book,{id:'return-p',pick:{id:'p',phase:'major',fromClub:'other',toClub:'club',round:1,feeUSD:100000,date:'2025-12-10'},currentClub:'club',waiverId:'w',trial:{completedOn:'2026-03-20',receiptId:'trial15'},openedAt:'2026-04-28T18:00:00Z',noticeReceiptId:'return-offer',playerRightsRequireResponse:false});
 const salaryShare:USRule5SalaryShare={version:1,policy:'R-pay',noticeId:'return-p',receiptId:'salary-p',playerId:'p',originalClub:'other',returningClub:'club',from:'2026-05-01',through:'2026-12-31',selectedOn:'2025-12-10',sourceYear:2025,evidenceReceiptId:'actual-2025-payroll',returnedLevel:'AAA',baseline:{kind:'minorUPC',originalWeeklyUSD:1000}};
 const command={kind:'rule5Return' as const,id:'p',requestId:'return-transfer',date:'2026-05-01',noticeId:'return-p',level:'AAA' as const,financialReceiptId:'return-cash',salaryShare};
 expect(()=>applyUSRosterTransaction(personnel,organizations,book,command,context)).toThrow();
 book=recordUSRule5ReturnClubResponse(book,'return-p',{decision:'accept',at:'2026-04-29T17:00:00Z',basis:'user',receiptId:'accepted'});
 const before=JSON.stringify({personnel,organizations,book}),out=applyUSRosterTransaction(personnel,organizations,book,command,context);
 expect(out.blocked).toEqual([]);expect(out.personnel.rights.other).toEqual(['p']);expect(out.personnel.reserve40.club).toEqual([]);expect(out.personnel.reserve40.other).toEqual([]);expect(out.organizations.other!.AAA).toEqual(['p']);
 expect(out.personnel.contracts.p).toEqual({...personnel.contracts.p,clubId:'other'});expect(out.transactions.rule5Transfers!['return-p']!.salaryShare).toEqual(salaryShare);
 expect(JSON.stringify({personnel,organizations,book})).toBe(before);validateUSRosterTransactionBook(JSON.parse(JSON.stringify(out.transactions)));
 expect(()=>applyUSRosterTransaction(out.personnel,out.organizations,out.transactions,command,context)).toThrow();
 const bad=structuredClone(out.transactions);bad.events[0]!.financialReceiptId='wrong';expect(()=>validateUSRosterTransactionBook(bad)).toThrow();
});
function fixture(){
 const player=structuredClone(source);player.id='p';player.teamId='club';player.status='active';player.contract=null;
 const identity=createUSIdentity('roster-test','p');applyUSIdentity(player,identity);
 const personnel:USPersonnel={players:{p:player},identities:{p:identity},careers:{p:{signedAge:20,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[2020],service:[],hasMajorExperience:false,continuousClubSince:2020}},contracts:{p:{clubId:'club',kind:'major',signedYear:2026,majorSalaryGuaranteed:false,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false}},rights:{club:['p'],other:[]},reserve40:{club:['p'],other:[]}};
 const organizations:Record<string,USOrganization>={club:{MLB:['p'],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]},other:{MLB:[],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]}};
 const context:USRosterTransactionContext={payrollObservedThrough:'2026-04-30',registrationObservedThrough:'2026-04-30',year:2026,regularOpening:'2026-03-26',regularClosing:'2026-09-27',offseason:false,trainingReserveClubIds:[],twoWayQualifiedIds:[],facts:{role:'position',injured:false,majorServiceDays:0,optionYearsUsed:0,optionYearChargedThisSeason:false,fullProfessionalSeasons:0,assignmentsThisSeason:0,daysSinceLastOption:null,previousOutrights:0,superTwoLastSeason:false}};
 return {personnel,organizations,context};
}
it('rolls back an entire same-day exchange when a later recall still has to wait',()=>{
 const {personnel,organizations,context}=fixture(),transactions=emptyUSRosterTransactionBook(),source={personnel,organizations,transactions},before=JSON.stringify(source);
 const commands=[{requestId:'atomic-option',date:'2026-05-01',kind:'option' as const,id:'p',level:'AAA' as const},{requestId:'atomic-recall',date:'2026-05-01',kind:'recall' as const,id:'p',exception:'none' as const}];
 const out=stageUSRosterBatch(source,commands,()=>({...context,facts:{...context.facts,daysSinceLastOption:0}}));
 expect(out.blocked).toEqual([{id:'p',requestId:'atomic-recall',reasons:['recallWait']}]);expect(out.organizations).toBe(organizations);expect(out.transactions).toBe(transactions);expect(JSON.stringify(source)).toBe(before);
 expect(out.organizations.club!.MLB).toEqual(['p']);expect(out.transactions.events).toEqual([]);
 const accepted=stageUSRosterBatch(source,commands.slice(0,1),()=>context);expect(accepted.blocked).toEqual([]);expect(accepted.organizations.club!.AAA).toEqual(['p']);expect(JSON.stringify(source)).toBe(before);
});
it('activates only a Major contract actually signed today and never treats a new signing as a recall',()=>{
 const {personnel,organizations,context}=fixture();organizations.club!.MLB=[];personnel.contracts.p!.signedOn='2026-05-01';
 const command={requestId:'new-p',date:'2026-05-01',kind:'activateNewContract' as const,id:'p'};
 const out=applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context);
 expect(out.blocked).toEqual([]);expect(out.organizations.club!.MLB).toEqual(['p']);expect(out.transactions.events[0]!.fromLevel).toBeNull();
 expect(out.personnel.careers.p).toEqual(personnel.careers.p);expect(organizations.club!.MLB).toEqual([]);
 personnel.contracts.p!.signedOn='2026-04-30';expect(()=>applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context)).toThrow();
});
it('blocks five-year options without consent and resumes the saved request with explicit written consent',()=>{
 const {personnel,organizations,context}=fixture();context.facts.majorServiceDays=5*172;
 const command={requestId:'option-p',date:'2026-05-01',kind:'option' as const,id:'p',level:'AAA' as const};
 const pending=applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context);
 expect(pending.blocked).toEqual(['consent']);expect(pending.personnel).toBe(personnel);expect(pending.organizations).toBe(organizations);expect(pending.transactions.pending['option-p']).toEqual(command);
 const consent={id:'consent-p',playerId:'p',clubId:'club',level:'AAA' as const,kind:'option' as const,noticeAt:'2026-04-29T12:00:00Z',respondedAt:'2026-04-30T12:00:00Z',decision:'accept' as const,forfeitsTerminationPay:false};
 expect(()=>recordUSAssignmentConsent(pending.transactions,{...consent,respondedAt:'2026-04-29T13:00:00Z'})).toThrow();
 const book=recordUSAssignmentConsent(pending.transactions,consent),out=applyUSRosterTransaction(personnel,organizations,book,{...command,consentId:consent.id},context);
 expect(out.blocked).toEqual([]);expect(out.organizations.club!.MLB).toEqual([]);expect(out.organizations.club!.AAA).toEqual(['p']);expect(out.personnel.reserve40.club).toEqual(['p']);expect(out.transactions.events[0]!.consentId).toBe(consent.id);
 expect(()=>applyUSRosterTransaction(out.personnel,out.organizations,out.transactions,command,context)).toThrow();
});
it('requires waivers after the fifth option but records the approved preparation exemption separately',()=>{
 const {personnel,organizations,context}=fixture();context.facts.assignmentsThisSeason=5;
 const command={requestId:'option-p',date:'2026-05-01',kind:'option' as const,id:'p',level:'AAA' as const};
 expect(applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context).blocked).toEqual(['waivers']);
 const out=applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,{...context,trainingReserveClubIds:['club']});
 expect(out.blocked).toEqual([]);expect(out.transactions.events[0]!.preparationException).toBe(true);
});
it('frees the 40-man place on DFA without releasing ownership, salary, or designated-service credit',()=>{
 const {personnel,organizations,context}=fixture(),out=applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),{requestId:'dfa-p',date:'2026-05-01',kind:'designate',id:'p'},context);
 expect(out.personnel.reserve40.club).toEqual([]);expect(out.personnel.rights.club).toEqual(['p']);expect(out.personnel.contracts.p).toEqual(personnel.contracts.p);expect(out.organizations.club!.MLB).toEqual([]);expect(out.transactions.designated.p!.deadline).toBe('2026-05-08');
 expect(usDesignationDeadline('2026-12-24')).toBe('2027-01-08');
 const ledger=registrationLedger('2026-05-01','2026-05-01');registerDay(ledger,'2026-05-01',{p:'designated'});expect(playerYearService(ledger,'p').service.days).toBe(1);
});
it('will not invent a cleared waiver, then applies an unclaimed outright with a persisted bulletin',()=>{
 const {personnel,organizations,context}=fixture();let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'outright',requestedAt:'2026-04-28T17:00:00Z',claimsCloseAt:'2026-04-30T17:00:00Z',validThrough:'2026-05-07',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 const command={requestId:'outright-p',date:'2026-05-01',kind:'outright' as const,id:'p',level:'AAA' as const,waiverId:'w'};
 expect(applyUSRosterTransaction(personnel,organizations,book,command,context).blocked).toEqual(['waiverPending']);expect(()=>resolveUSRosterWaivers(book,'w','2026-05-01','result')).toThrow();
 book=recordUSWaiverResponse(book,'w','other',{decision:'pass',at:'2026-04-29T17:00:00Z',receiptId:'other-pass'});book=resolveUSRosterWaivers(book,'w','2026-05-01','result');
 const out=applyUSRosterTransaction(personnel,organizations,book,command,context);
 expect(out.blocked).toEqual([]);expect(out.personnel.reserve40.club).toEqual([]);expect(out.organizations.club!.AAA).toEqual(['p']);expect(out.personnel.contracts.p).toEqual(personnel.contracts.p);expect(out.optionExit).toEqual({id:'p',date:'2026-05-01',kind:'outright'});
});
it('retains released contractual obligations and refuses a fabricated missing settlement',()=>{
 const {personnel,organizations,context}=fixture();let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'release',requestedAt:'2026-04-28T17:00:00Z',claimsCloseAt:'2026-04-30T17:00:00Z',validThrough:'2026-05-07',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 book=recordUSWaiverResponse(book,'w','other',{decision:'pass',at:'2026-04-29T17:00:00Z',receiptId:'other-pass'});book=resolveUSRosterWaivers(book,'w','2026-05-01','result');
 const command={requestId:'release-p',date:'2026-05-01',kind:'release' as const,id:'p',waiverId:'w',settlementReceiptId:'',amountUSD:100000};
 expect(applyUSRosterTransaction(personnel,organizations,book,command,context).blocked).toEqual(['releaseSettlement']);
 const out=applyUSRosterTransaction(personnel,organizations,book,{...command,settlementReceiptId:'audited-termination-pay'},context);
 expect(out.personnel.players.p!.status).toBe('freeAgent');expect(out.personnel.contracts.p).toBeUndefined();expect(out.transactions.releasedObligations[0]).toMatchObject({amountUSD:100000,contract:personnel.contracts.p});
});
it('blocks premature pitcher recalls and transactions after the day was observed',()=>{
 const {personnel,organizations,context}=fixture();organizations.club!.MLB=[];organizations.club!.AAA=['p'];context.facts.role='pitcher';context.facts.daysSinceLastOption=14;
 const command={requestId:'recall-p',date:'2026-05-01',kind:'recall' as const,id:'p',exception:'none' as const};
 expect(applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context).blocked).toEqual(['recallWait']);
 context.facts.daysSinceLastOption=15;expect(applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context).blocked).toEqual([]);
 context.payrollObservedThrough='2026-05-01';expect(applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,context).blocked).toEqual(['registrationClock']);
});
it('moves a non40 minor player without altering his contract or granting a reserve-list place',()=>{
 const {personnel,organizations,context}=fixture();personnel.reserve40.club=[];personnel.contracts.p!.kind='minor';organizations.club!.MLB=[];organizations.club!.AAA=['p'];
 const before=JSON.stringify({personnel,organizations}),book=emptyUSRosterTransactionBook();
 const out=applyUSRosterTransaction(personnel,organizations,book,{requestId:'minor-p',date:'2026-05-01',kind:'minorAssignment',id:'p',level:'AA'},context);
 expect(out.blocked).toEqual([]);expect(out.personnel).toBe(personnel);expect(out.organizations.club!.AA).toEqual(['p']);expect(out.organizations.club!.AAA).toEqual([]);expect(out.transactions.events[0]).toMatchObject({kind:'minorAssignment',fromLevel:'AAA',toLevel:'AA'});
 expect(JSON.stringify({personnel,organizations})).toBe(before);expect(book.events).toEqual([]);
});
it('recalls an unassigned winter signing through a dated transaction without fabricating an option',()=>{
 const {personnel,organizations,context}=fixture();organizations.club!.MLB=[];
 const winter={...context,offseason:true,payrollObservedThrough:'2026-02-20',registrationObservedThrough:null};
 const command={requestId:'winter-recall',date:'2026-02-21',kind:'recall' as const,id:'p',exception:'none' as const};
 const out=applyUSRosterTransaction(personnel,organizations,emptyUSRosterTransactionBook(),command,winter);
 expect(out.organizations.club!.MLB).toEqual(['p']);expect(out.transactions.events).toHaveLength(1);expect(out.transactions.events[0]).toMatchObject({kind:'recall',fromLevel:null,toLevel:'MLB'});expect(personnel.careers.p!.service).toEqual([]);
});
it('honors the actual Rule5 player FA election without permitting a forced option or release',()=>{
 const {personnel,organizations,context}=fixture();context.facts.majorServiceDays=3*172;context.rule5Restricted=true;context.rule5ReturnNoticeId='return-p';
 let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'outright',requestedAt:'2026-04-26T17:00:00Z',claimsCloseAt:'2026-04-28T17:00:00Z',validThrough:'2026-05-05',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 book=recordUSWaiverResponse(book,'w','other',{decision:'pass',at:'2026-04-27T17:00:00Z',receiptId:'pass'});book=resolveUSRosterWaivers(book,'w','2026-04-28','resolved');
 book=fileUSRule5ReturnNotice(book,{id:'return-p',pick:{id:'p',phase:'major',fromClub:'other',toClub:'club',round:1,feeUSD:100000,date:'2025-12-10'},currentClub:'club',waiverId:'w',trial:{completedOn:'2026-03-20',receiptId:'trial15'},openedAt:'2026-04-28T18:00:00Z',noticeReceiptId:'return-offer',playerRightsRequireResponse:true});
 book=recordUSAssignmentConsent(book,{id:'election',playerId:'p',clubId:'club',kind:'outright',level:'AAA',noticeAt:'2026-04-28T18:00:00Z',respondedAt:'2026-04-29T18:00:00Z',decision:'electFreeAgency',forfeitsTerminationPay:true,associationConfirmation:'confirmation'});
 const command={requestId:'elect-p',date:'2026-05-01',kind:'electFreeAgency' as const,id:'p',consentId:'election',settlementReceiptId:'audited-forfeiture',amountUSD:0};
 expect(applyUSRosterTransaction(personnel,organizations,book,command,context).blocked).toEqual(['rule5Return']);
 book=recordUSRule5ReturnPlayerResponse(book,'return-p','election','2026-04-29T19:00:00Z','original-club-notified');
 expect(applyUSRosterTransaction(personnel,organizations,book,{requestId:'option-p',date:command.date,kind:'option',id:'p',level:'AAA'},context).blocked).toEqual(['rule5Return']);
 expect(applyUSRosterTransaction(personnel,organizations,book,command,{...context,rule5ReturnNoticeId:'wrong'}).blocked).toEqual(['rule5Return']);
 const out=applyUSRosterTransaction(personnel,organizations,book,command,context);
 expect(out.blocked).toEqual([]);expect(out.personnel.contracts.p).toBeUndefined();expect(out.personnel.players.p!.status).toBe('freeAgent');expect(out.transactions.releasedObligations[0]!.amountUSD).toBe(0);
 expect(personnel.contracts.p).toBeDefined();expect(book.events).toEqual([]);
});
it('commits a claimed player and his continuing contract without changing the source snapshot',()=>{
 const {personnel,organizations,context}=fixture(),before=JSON.stringify({personnel,organizations});
 let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'outright',requestedAt:'2026-04-27T17:00:00Z',claimsCloseAt:'2026-04-29T17:00:00Z',validThrough:'2026-05-06',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 book=recordUSWaiverResponse(book,'w','other',{decision:'claim',at:'2026-04-28T17:00:00Z',receiptId:'claim'});book=resolveUSRosterWaivers(book,'w','2026-04-29','winner');
 const out=applyUSRosterTransaction(personnel,organizations,book,{requestId:'claim-p',date:'2026-05-01',kind:'claim',id:'p',waiverId:'w',clubId:'other',activate:false,financialReceiptId:'fee',claimFeeUSD:50000},context);
 expect(out.blocked).toEqual([]);expect(out.personnel.rights.club).toEqual([]);expect(out.personnel.rights.other).toEqual(['p']);expect(out.personnel.reserve40.other).toEqual(['p']);
 expect(out.personnel.players.p!.teamId).toBe('other');expect(out.personnel.contracts.p).toEqual({...personnel.contracts.p,clubId:'other'});expect(out.personnel.careers.p!.continuousClubSince).toBe(2026);
 expect(out.personnel.players.p!.hidden).toEqual(personnel.players.p!.hidden);expect(out.personnel.players.p!.career).toEqual(personnel.players.p!.career);
 expect(JSON.stringify({personnel,organizations})).toBe(before);expect(book.events).toEqual([]);
});
it('checks the receiving active limit even when a claimed player was active for his former club',()=>{
 const {personnel,organizations,context}=fixture();
 for(let i=0;i<26;i++){
  const id=`other-${i}`;personnel.players[id]={...structuredClone(personnel.players.p!),id,teamId:'other'};personnel.identities[id]=createUSIdentity('claim-cap',id);personnel.careers[id]=structuredClone(personnel.careers.p!);personnel.contracts[id]={...structuredClone(personnel.contracts.p!),clubId:'other'};personnel.rights.other!.push(id);personnel.reserve40.other!.push(id);organizations.other!.MLB.push(id);
 }
 let book=requestUSRosterWaivers(personnel,emptyUSRosterTransactionBook(),{id:'w',playerId:'p',clubId:'club',kind:'outright',requestedAt:'2026-04-27T17:00:00Z',claimsCloseAt:'2026-04-29T17:00:00Z',validThrough:'2026-05-06',noticeReceiptId:'bulletin',priority:['other'],priorityReceiptId:'standings'});
 book=recordUSWaiverResponse(book,'w','other',{decision:'claim',at:'2026-04-28T17:00:00Z',receiptId:'claim'});book=resolveUSRosterWaivers(book,'w','2026-04-29','winner');
 const before=JSON.stringify({personnel,organizations,book}),out=applyUSRosterTransaction(personnel,organizations,book,{requestId:'claim-full',date:'2026-05-01',kind:'claim',id:'p',waiverId:'w',clubId:'other',activate:true,financialReceiptId:'fee',claimFeeUSD:50000},context);
 expect(out.blocked).toEqual(['activeLimit']);expect(out.personnel).toBe(personnel);expect(out.organizations).toBe(organizations);expect(JSON.stringify({personnel,organizations,book})).toBe(before);
});
