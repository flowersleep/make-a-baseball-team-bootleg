/** Resumable integration audit: use existing generated history, never regenerate it per UI change. */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {registerProfileForTest} from '../src/rules/profile';
import {NPB_PROFILE} from '../src/rules/profiles/npb';
import {MLB_PROFILE} from '../src/rules/profiles/mlb';
import {apply,regularOver} from '../src/league/actions';
import {autoDecision} from '../src/league/expansion';
import {takeOver} from '../src/league/takeover';
import {setEra} from '../src/league/era';
import {makeSave,serializeSave,parseSave} from '../src/save/format';
import {stateProblem} from '../src/save/check';
import type {LeagueState,ExpansionSettings} from '../src/league/state';
import {createLeague} from '../src/league/history';
import {loadSave} from '../tests/helpers';

const dir=resolve('../audits/career-ui-20261112');mkdirSync(dir,{recursive:true});
registerProfileForTest(NPB_PROFILE);registerProfileForTest(MLB_PROFILE);
const settings:ExpansionSettings={name:'테스트 구단',short:'테스트',parentName:'구단주',parentType:'midsize',color:'#0f6e8c',cityId:'sendai',stadium:'existing',promotion:'immediate',difficulty:'normal',scenario:null,financePlan:'standard'};
const cases=(process.env.CAREER_CASES??'npb-merger,mlb-34,mlb-gm').split(',');
for(const name of cases){
 const result=resolve(dir,`${name}-progress.json`);if(existsSync(result)&&!process.env.CAREER_RESUME){console.log('Already verified',name);continue;}
 let s:LeagueState;
 if(process.env.CAREER_RESUME)s=JSON.parse(gunzipSync(readFileSync(resolve(dir,process.env.CAREER_RESUME))).toString());
 else {
  s=name==='kbo-gm'?createLeague('golden-league'):name==='npb-gm'?createLeague('npb-shared-play',undefined,-2,false,undefined,{league:'npb'}):name.startsWith('npb')?JSON.parse(gunzipSync(readFileSync(resolve(dir,'npb-initial.json.gz'))).toString()):loadSave('mlb-mlb-2026-v5');setEra(s);
  if(name==='npb-merger')apply(s,{kind:'found',settings:{...settings,leagueScenario:'npbRealignment'}});
  else if(name==='mlb-34'){apply(s,{kind:'toFounding'});apply(s,{kind:'found',settings:{...settings,name:'몬트리올 보야저스',short:'보야저스',cityId:'montreal',leagueScenario:'mlbMontreal'}});}
  else {s.user=null;s.pending=null;takeOver(s,{...settings,start:'takeover',leagueScenario:'takeoverFree',takeoverClub:s.teams[0]!.id});}
 }
 setEra(s);
 const target=Number(process.env.CAREER_TARGET??(name==='npb-merger'?2005:name==='mlb-34'?2028:s.year+1));
 const start=Date.now(),counts:Record<string,number>={},annual:unknown[]=[];
 let guard=0,last='',stuck=0;
 const save=(suffix:string)=>writeFileSync(resolve(dir,`${name}-${suffix}.json.gz`),gzipSync(JSON.stringify(s),{level:1}));
 try{
  while(!(s.year>=target&&s.phase==='regular')&&guard++<6000){
   const key=`${s.year}/${s.phase}/${s.profileCalendar?.date}/${s.next}/${s.pending?.kind}`;
   stuck=key===last?stuck+1:0;if(stuck>150)throw Error('Progress stalled: '+key);last=key;
   if(s.pending){const kind=s.pending.kind,input=autoDecision(s);if(!input)throw Error('No decision: '+kind);apply(s,{kind:'decide',input});counts[kind]=(counts[kind]??0)+1;}
   else if(s.phase==='regular'&&!regularOver(s)){
    console.log(name,key);save('checkpoint');apply(s,{kind:'regularEnd'});
   }else if(s.phase==='regular'){annual.push({year:s.year,clubs:s.teams.length,major:s.scores.length,farm:s.futures?.scores.length});apply(s,{kind:'postseason'});}
   else apply(s,{kind:'nextSeason'});
  }
  if(guard>=6000)throw Error('Progress limit');
  const problem=stateProblem(s);if(problem)throw Error(problem);
  parseSave(serializeSave(makeSave(s.seed,[],{at:{year:s.year,phase:s.phase==='regular'?'regularSeason':s.phase},state:s})));
  save('complete');const evidence={name,target,seconds:(Date.now()-start)/1000,annual,decisions:counts,saveRoundTrip:true};
  writeFileSync(result,JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
 }catch(error){save('failed');writeFileSync(resolve(dir,`${name}-error.txt`),String(last)+'\n'+(error instanceof Error?error.stack:String(error)));throw error;}
}
