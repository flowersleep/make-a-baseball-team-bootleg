import type { BootstrapSeasonObserver } from '../../league/history';
import type { Player } from '../../model/types';
import { captureBootstrapSeason,missingServiceSeasons,recordedCareerService,reconcileServiceHistory,serviceTotal,type USServiceSeason } from './service-history';
/** Collect original public-rank history while it is generated. Never derive US service from Korean FA credits. */
export function sourceCareerCollector() {
 const histories:Record<string,USServiceSeason[]>={};
 const observe:BootstrapSeasonObserver=(year,_club,ranked)=>captureBootstrapSeason(year,ranked,histories);
 const read=(player:Player,beforeYear:number)=>{
  const recorded=recordedCareerService(player.career.filter(c=>c.year<beforeYear));
  const history=reconcileServiceHistory(histories[player.id]??[],recorded);
  return {history,...serviceTotal(history),missing:missingServiceSeasons(history,player.proSince,beforeYear)};
 };
 return {histories,observe,read};
}
