/** Synthetic refusal branch on a dedicated native checkpoint's roster. Read only:
 * no player decision or dated assignment is written back to that native save. */
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {prepareUSOpeningSession,approveUSOpeningRoster,reviseUSOpeningRoster,validateUSOpeningSession,nextUSOpeningActionDate} from '../src/leagues/us/opening-roster-session';
const reference=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),store=createSaveFiles(reference.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('winter-complete') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
// A hypothetical processing date for this in-memory branch only. No policy or
// roster action is applied to the native checkpoint.
s.setup.openingRosterLeadDays=33;
prepareUSOpeningSession(s);approveUSOpeningRoster(s);
const w=s.winter!,o=w.opening!,id=s.personnel.reserve40[s.userClub]![0]!;
o.blocked=[{id,clubId:s.userClub,reason:'refused'}];
const prior=structuredClone(o),fingerprint=()=>createHash('sha256').update(JSON.stringify({personnel:s.personnel,transactions:w.transactions,organizations:w.organizations,payroll:w.payroll})).digest('hex'),before=fingerprint();
reviseUSOpeningRoster(s);assert.equal(w.opening!.stage,'review');assert.deepEqual(w.opening!.revisions![0]!.prior,prior);assert.equal(w.opening!.approved.includes(s.userClub),false);assert.equal(fingerprint(),before);validateUSOpeningSession(s);
approveUSOpeningRoster(s);assert.equal(w.opening!.stage,'resolving');
// A refusal cannot hide another player's outstanding response date.
w.opening!.blocked=[{id,clubId:s.userClub,reason:'refused'}];
s.date='2027-02-21';w.opening!.notices[id]={id,clubId:s.userClub,level:'AAA',noticeAt:'2027-02-21T12:00:00Z',respondsOn:'2027-02-22'};
assert.equal(nextUSOpeningActionDate(s),'2027-02-22');assert.throws(()=>reviseUSOpeningRoster(s));
const receipt={checkedAt:new Date().toISOString(),readOnly:true,syntheticRefusalBranch:true,hypotheticalCalendarOnly:true,nativeSaveUnchanged:true,recordedRosterAndPayrollUnchanged:true,previousReviewRetained:true,unansweredNoticePreventsRevision:true,passed:true};
await fs.writeFile('../audits/us-opening-revision.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
