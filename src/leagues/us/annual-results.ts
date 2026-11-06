/** Archive real source-engine totals. MLB rows use the original career schema and WAR;
 * the five affiliates remain separately identified instead of masquerading as KBO futures. */
import {ageIn} from '../../league/players';
import {seasonMix} from '../../league/savant';
import {addInto,emptyBat,emptyPit,type SeasonLine} from '../../league/state';
import {batterWar,leagueContext,pitcherWar} from '../../league/stats';
import {addSituations} from '../../league/engine/situation';
import type {SeasonRecord} from '../../model/types';
import {validatePersonnel,type USPersonnel} from './personnel';
import {US_LEVELS,type USLevel} from './player-supply';
import type {USCareerYearRecords} from './annual-career';
import {USRuleError} from './types';

export interface USLevelCareerRecord extends Omit<SeasonRecord,'level'> {id:string;level:USLevel}
export interface USAnnualResults {year:number;players:USLevelCareerRecord[]}
/** Service must already have been finalized. Re-running the identical close is safe;
 * a conflicting record refuses the entire operation. No registration estimate becomes a game. */
export function archiveUSAnnualResults(personnel:USPersonnel,year:number,lines:Record<USLevel,Record<string,SeasonLine>>,service:USCareerYearRecords):{personnel:USPersonnel;archive:USAnnualResults} {
  validatePersonnel(personnel);
  if(!Number.isSafeInteger(year))throw new USRuleError('contract');
  const next=structuredClone(personnel),archive:USAnnualResults={year,players:[]};
  for(const level of US_LEVELS){
    const levelLines=lines[level];if(!levelLines)throw new USRuleError('roster');
    const bat=emptyBat(),pit=emptyPit();
    for(const line of Object.values(levelLines)){if(line.bat)addInto(bat,line.bat);if(line.pit)addInto(pit,line.pit);}
    const lg=leagueContext(bat,pit);
    const ids=new Set([...Object.keys(levelLines),...(level==='MLB'?Object.entries(service).filter(([,r])=>r.majorServiceDays>0).map(([id])=>id):[])]);
    for(const id of ids){
      const p=next.players[id],facts=service[id],raw=levelLines[id];
      if(!p||!facts||facts.year!==year||!next.careers[id]?.service.some(s=>s.year===year&&s.basis==='recorded'&&s.days===facts.majorServiceDays))throw new USRuleError('contract');
      const line=raw?structuredClone(raw):{teamId:p.teamId??'',days:0,lost:0,bat:null,pit:null};
      if(!line.teamId)throw new USRuleError('roster');
      const days=level==='MLB'?facts.majorServiceDays:0;
      if(!line.bat&&!line.pit&&!days)continue;
      if(level==='MLB'&&(line.bat?.g||line.pit?.g)&&!facts.majorAppearance)throw new USRuleError('contract');
      if(line.bat)delete line.bat.spray;
      const war=(line.bat?batterWar(line.bat,p.position??'DH',lg):0)+(line.pit?pitcherWar(line.pit,lg):0);
      const record:SeasonRecord={year,teamId:line.teamId,age:ageIn(p,year),days,bat:line.bat,pit:line.pit,war:Math.round(war*10)/10,...(line.pit?seasonMix(p,year):{})};
      if(level==='MLB'){
        const old=p.career.filter(r=>r.year===year&&!r.level);
        // Situation totals are kept once in the original cumulative field, as source closeSeason does.
        const situations={bat:record.bat?.split?.X,pit:record.pit?.split?.X};
        if(record.bat?.split)delete record.bat.split.X;
        if(record.pit?.split)delete record.pit.split.X;
        if(old.length>1||old.length===1&&JSON.stringify(old[0])!==JSON.stringify(record))throw new USRuleError('contract');
        if(!old.length){
          for(const side of ['bat','pit'] as const)if(situations[side])addSituations(((p.situ??={})[side]??={}),situations[side]!);
          p.career.push(record);
        }
      }
      archive.players.push({...record,id,level});
    }
  }
  validatePersonnel(next);return {personnel:next,archive};
}
