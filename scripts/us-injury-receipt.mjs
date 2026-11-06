/** Narrow current proof for membership checks; no injury-generation claim. */
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
export async function applyUSInjuryEvidence(d){
 const load=async file=>{const value=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(value.passed,true,file);return value;};
 const uiFile='../audits/us-injury-proposal-20261030-0955.json';await load(uiFile);
 const indexFile='../audits/us-pending-index-20261030-1000.json';await load(indexFile);
 const mainFile='../audits/native-us-main-surface-1793321755634/receipt.json',main=await load(mainFile);
 const nativeFile='../audits/native-us-winter-1793321800198/receipt.json',native=await load(nativeFile);
 assert.equal(native.originalStateSHA256,native.restoredStateSHA256);assert.equal(native.players,14474);assert.equal(native.fileChoosers,0);
 for(const key of ['errors','crashes','external'])assert.deepEqual(native[key],[]);
 const testFile='../audits/us-regression-20261030-0958.log',tests=await fs.readFile(testFile,'utf8');
 assert.match(tests,/Test Files\s+114 passed/);assert.match(tests,/Tests\s+484 passed/);
 assert.equal((await fs.readFile('../audits/us-typecheck-20261030-0958.log','utf8')).trim(),'');
 const buildFile='../audits/us-steam-build-20261030-0958.log',build=await fs.readFile(buildFile,'utf8');
 assert.match(build,/580 modules transformed/);assert.match(build,/10542 keys/);assert.match(build,/Validated 633 port messages/);
 const pkg='../integration-build-20261030-0958-roster',manifest=JSON.parse(await fs.readFile(`${pkg}/resources/app/renderer/distribution-manifest.json`,'utf8'));
 assert.equal(manifest.distribution,'steam');assert.equal(manifest.generativeStory,false);assert.equal((await fs.stat(`${pkg}/resources/app/renderer/index.html`)).size,9324254);
 assert.equal(main.sourceUnchanged,true);
 const septemberFile='../audits/us-september-current-20261030-0958.json',september=JSON.parse(await fs.readFile(septemberFile,'utf8'));
 assert.equal(september.ready,false);assert.equal(september.stateUnchanged,true);assert.equal(september.sourceUnchanged,true);assert.equal(september.policyChanged,false);
 const i=d.currentIntegration,c=i.latestChecks;
 i.remaining=i.remaining.replace('Resolve preExpansionRosterCapacity','Resolve minorInjurySourceMapping, injuryReplacementSelection, preExpansionRosterCapacity');
 i.implemented+=' Major injured-list membership now distinguishes diagnosed concussion7-day, position10-day, pitcher/two-way15-day and60-day reserve exemptions. Runtime validation rejects unsupported durations and malformed membership booleans. A separate minimum-absence helper retains short-list time on transfer and starts preseason60-day counting at championship opening; it is not medical clearance or placement approval. Actual injury generation and CPU placement remain inactive.';
 c.usTests=`114 files /484 passed: ${testFile}. Current typecheck passed: ../audits/us-typecheck-20261030-0958.log. Four new tests cover IL roles,concussion evidence,malformed JSON,active/reserve limits and minimum-absence date boundaries. Existing annual/roster/CBT regressions remain included.`;
 c.steamRendererBuild=`Steam build580 modules,9324254bytes; integration-build-20261030-0958-roster; ${buildFile}. Distribution manifest and runtime-AI exclusion verified by packaging. Strict translation guard remains critical0/major0,633 port messages and10542 catalog keys per language. No Steam upload or Valve approval.`;
 c.nativeUI=`Latest roster-check EXE opened the actual14474-player winter checkpoint in all3languages,then passed manual save/load,close flush,restart and capacity-boundary preservation. Restored full-state hash${native.restoredStateSHA256}. Zero external requests,file choosers,crashes or page errors. ${nativeFile}; main-screen captures ${mainFile}. English native capture visually inspected. These are existing winter-save checks,not a completed subsequent season.`;
 c.pastNativeSave=c.pastNativeSave.replace('Latest EXE','Prior scenario EXE (integration-build-20261030-0936-scenarios)');
 c.nativeScreenshot=`Latest roster-check EXE main-screen images in ko/en/ja passed at1424x921: ${mainFile}. English main screen visually inspected; source hash unchanged. Latest native slot/capacity/restart images are in ${nativeFile}.`;
 c.injuryLists=`MLR2(c)(1) membership and minimum-absence helpers only. No injuries,IL transactions,rehabilitation games,CPU choices or retrospective history were generated. The suspected language-dependent recurrence issue was not reproduced: k() already stores canonical source text independently of display language; original injury code is unchanged. Three-language comparison at1280/390 passed with Pretendard only; Korean desktop visually inspected: ${uiFile}. minorInjurySourceMapping and injuryReplacementSelection await the human; neither option is adopted.`;
 c.september=`S-current rechecked against actual2027-09-01 checkpoint: ${september.elapsedMs}ms,ready=false; entire state and source file unchanged. ${septemberFile}. Required selection still awaits septemberMandatoryPayroll; current-ability order does not authorize a payroll exception.`;
 c.rosterSourceBoundary='The full history and fresh founding/winter chain were completed before this small membership-validation change. Latest484 tests,native existing-save checks and read-only September checks cover the current revision; no additional full-history or full-season run is claimed.';
 c.pendingDecisionIndex=`All8 current pending decisions are indexed in outputs/미국형-설정제안-20261028/미확정-결정목록.html. Source comparison targets exist; KO/EN/JA1280/390 overflow/font checks passed,with the separate fresh-expansion and earlier-September provenance identified. No answer is assumed or adopted by opening the index. ${indexFile}.`;
}
