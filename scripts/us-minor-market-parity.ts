/** Synthetic market benchmark; fixed saved results from before optimization. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {openUSMinorFreeAgency,advanceUSMinorFARound} from '../src/leagues/us/minor-free-agency';
import type {USPersonnel} from '../src/leagues/us/personnel';
const seed='minor-parity-20261029',clubs=Array.from({length:30},(_,i)=>`club${i}`),count=Number(process.argv.find(a=>a.startsWith('--count='))?.slice(8)??80);
let personnel:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:Object.fromEntries(clubs.map(c=>[c,[]])),reserve40:Object.fromEntries(clubs.map(c=>[c,[]]))},book=emptyUSAnnualContractBook();
const raw=developmentClass(seed,2020,0).slice(0,count),ids=raw.map(p=>p.id);
for(const p of raw){p.status='freeAgent';p.teamId=null;p.contract=null;const identity=createUSIdentity(seed,p.id);applyUSIdentity(p,identity);personnel.players[p.id]=p;personnel.identities[p.id]=identity;personnel.careers[p.id]={signedAge:20,professionalSeasons:[],majorContractStartYears:[],service:Array.from({length:7},(_,i)=>({year:2020+i,days:0,basis:'recorded'})),hasMajorExperience:false,continuousClubSince:2020};}
const calendar=(y:number)=>createT0MinorPayrollCalendar(y,`${y}-03-26`,{AAA:{opening:`${y}-04-01`,lastGame:`${y}-09-20`},AA:{opening:`${y}-04-01`,lastGame:`${y}-09-20`},'High-A':{opening:`${y}-04-01`,lastGame:`${y}-09-20`},A:{opening:`${y}-04-01`,lastGame:`${y}-09-20`},Rookie:{opening:`${y}-06-01`,lastGame:`${y}-08-31`}});
const start=Date.now();
let market=openUSMinorFreeAgency(personnel,book,{seed,year:2027,userClubId:clubs[0]!,openingDate:'2026-11-10',cpuOnly:true,formerClubs:Object.fromEntries(ids.map((id,i)=>[id,{clubId:clubs[i%30]!,continuousClubSince:2020}])),freeAgentContractKinds:Object.fromEntries(ids.map(id=>[id,'minor'])),targetLevels:Object.fromEntries(ids.map(id=>[id,Object.fromEntries(clubs.map((c,i)=>[c,i%2?'AAA':'AA']))])),budgets:Object.fromEntries(clubs.map(c=>[c,{annualLimitUSD:15000000,cashUSD:1000000,committedPayroll:{2027:14_500_000,2028:14_500_000}}])),calendars:Object.fromEntries(clubs.map(c=>[c,{2027:calendar(2027),2028:calendar(2028)}]))});
const rounds:string[]=[];
while(!market.closed){({personnel,book,market}=advanceUSMinorFARound(personnel,book,market));rounds.push(createHash('sha256').update(JSON.stringify({personnel,book,market})).digest('hex'));if(market.round===7)[personnel,book,market]=JSON.parse(JSON.stringify([personnel,book,market]));}
const result={seed,count,rounds,seconds:(Date.now()-start)/1000,signings:Object.keys(personnel.contracts).length};
const target=`../audits/us-minor-market-reference-${count}.json`;
if(process.argv.includes('--reference')){assert.equal(fs.existsSync(target),false,'Never overwrite the pre-optimization reference');fs.writeFileSync(target,JSON.stringify(result,null,2));}
else{const reference=JSON.parse(fs.readFileSync(target,'utf8'));assert.deepEqual(result.rounds,reference.rounds);fs.writeFileSync(`../audits/us-minor-market-parity-${count}.json`,JSON.stringify({...result,referenceSeconds:reference.seconds,identical:true},null,2));}
console.log(JSON.stringify(result));
