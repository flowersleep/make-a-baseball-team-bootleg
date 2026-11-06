/** Read-only compensation provenance for actual assignments in the saved
 * season. Missing earlier evidence is reported, never synthesized or repaired. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USPlayingState} from '../src/leagues/us/state';
import type {USSeason,USScore} from '../src/leagues/us/season';
import {createUSPayrollClubCalendars} from '../src/leagues/us/payroll-calendars';
import {settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {observedUSAssignmentCompensation,usAssignedUPCKey,type USCBTObservedCompensationYear} from '../src/leagues/us/cbt-assignment-compensation';
import {addCalendarDays} from '../src/leagues/us/calendar';

const target=process.argv[2];if(!target)throw new Error('Pass a new separate report path');
const ref=JSON.parse(await fs.readFile('../audits/us-live-full-season.json','utf8')),source=path.join(ref.root,'season-latest.mbtsave');
const hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),sourceSHA256=await hash();
const s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
const ledger=s.season.liveAdministration!.payroll,clubs=s.clubs.filter(c=>!s.season.participatingClubs||s.season.participatingClubs.includes(c.id)),calendars={...createUSPayrollClubCalendars({...s.season,year:s.year,clubs},s.season.historicalMinorPostseason),...s.season.foundingTraining?.calendars},receipt=settleUSPayroll(ledger,calendars);
const history:USCBTObservedCompensationYear[]=[];
function archivedCalendars(year:number,scores:USScore[],minorPostseasons:USSeason['minorPostseasons'],historicalMinorPostseason?:{scores:USScore[]}){
 const major=scores.filter(g=>g.level==='MLB'),dates=major.map(g=>g.date).sort(),ids=new Set(major.flatMap(g=>[g.home,g.away]));
 // Only complete past regular schedules supply these season boundaries.
 const frame={year,clubs:s.clubs.filter(c=>ids.has(c.id)),schedule:scores,registration:{opening:dates[0]!,closing:dates.at(-1)!},minorPostseasons} as unknown as USSeason;
 return createUSPayrollClubCalendars(frame,historicalMinorPostseason);
}
for(const a of s.records!.archives)history.push({ledger:a.payroll,receipt:a.payrollReceipt,calendars:archivedCalendars(a.year,a.regular,undefined,a.minorPostseason),receiptId:`archive:${a.year}`});
for(const a of s.records!.completedSeasons??[])if(a.year<s.year)history.push({ledger:a.financialPayroll?.ledger??a.administration.payroll,receipt:a.payrollReceipt,calendars:archivedCalendars(a.year,a.scores,a.minorPostseasons,a.historicalMinorPostseason),receiptId:`completed:${a.year}`});
history.push({ledger,receipt,calendars,receiptId:`live:${s.year}:${ledger.through}`});
const observed=ledger.contractEvidence!,ownership=s.records!.budget!.ownership,verified=[],unproven=[],other=[];
for(const [id,owner] of Object.entries(ownership.players))for(const event of owner.events){
 if(!event.fromClub||!event.toClub||event.date<observed.from||event.date>observed.through)continue;
 const rows=observed.players[id]??[],before=addCalendarDays(event.date,-1),old=rows.find(r=>r.from<=before&&r.through>=before)?.contract,next=rows.find(r=>r.from<=event.date&&r.through>=event.date)?.contract;
 if(!old||!next||old.kind!=='major'||next.kind!=='major'||old.clubId!==event.fromClub||next.clubId!==event.toClub||usAssignedUPCKey(old)!==usAssignedUPCKey(next)){other.push({id,event:event.id,date:event.date,reason:'No identical observed Major UPC across this ownership change'});continue;}
 try{const proof=observedUSAssignmentCompensation({playerId:id,contract:old,assignmentReceiptId:event.id,ownership,history});verified.push({id,guaranteed:old.majorSalaryGuaranteed,proof});}
 catch(e){unproven.push({id,event:event.id,date:event.date,guaranteed:old.majorSalaryGuaranteed,signedOn:old.signedOn,message:String(e),stack:e instanceof Error?e.stack:undefined,evidenceYears:history.filter(h=>h.ledger.year>=Number(old.signedOn?.slice(0,4))&&h.ledger.year<=Number(event.date.slice(0,4))).map(h=>({year:h.ledger.year,ledgerThrough:h.ledger.through,contractEvidenceFrom:h.ledger.contractEvidence?.from,receiptThrough:h.receipt.through,receiptComplete:h.receipt.complete}))});}
}
const sourceUnchanged=sourceSHA256===await hash();if(!sourceUnchanged)throw new Error('Source changed during read-only audit');
const report={checkedAt:new Date().toISOString(),source,sourceSHA256,sourceUnchanged,date:s.date,through:ledger.through,verifiedCount:verified.length,guaranteedVerified:verified.filter(r=>r.guaranteed).length,verified,unprovenCount:unproven.length,unproven,otherCount:other.length,other,scope:'Observed compensation only. No assignment AAV, tax adjustment, cash payment or game progression is applied.',fullSeasonComplete:false};
await fs.writeFile(target,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({...report,verified:verified.map(r=>({id:r.id,guaranteed:r.guaranteed,totalUSD:r.proof.totalUSD})),unproven:unproven.slice(0,1),other:other.slice(0,3)}));
