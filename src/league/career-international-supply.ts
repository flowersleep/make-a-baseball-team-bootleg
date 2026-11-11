/** Extend the original DG1 stream to 34 organizations without changing the frozen US engine. */
import {generateUSProspectSupply} from '../leagues/us/prospect-supply';
import {prepareUSRecruitmentProspects} from '../leagues/us/recruitment-factory';
import {developmentClass} from '../leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../leagues/us/identity';
import {createUSEntryEligibility,entryQualificationsMet} from '../leagues/us/entry-eligibility';

export function profileInternationalSupply(seed:string,year:number,clubs:number) {
  const supply=generateUSProspectSupply(seed,year,clubs===34?32:clubs,0,'international');
  // Batch indices and the identity/eligibility streams match the original generator exactly.
  while(supply.international.length<clubs*20){
    if(supply.batches>=1000)throw Error('International candidate supply exhausted');
    for(const raw of developmentClass(`${seed}|live-amateurs|international`,year,supply.batches++)){
      const player=structuredClone(raw);player.id=`us-amateur:${year}:international:${raw.id}`;
      player.status='amateur';player.teamId=null;player.contract=null;
      const identity=createUSIdentity(seed,player.id),preliminary=createUSEntryEligibility(seed,player,identity,`${year}-01-15`),domestic=preliminary.residency==='draftRegion';
      const eligibility=domestic?createUSEntryEligibility(seed,player,identity,`${year}-07-11`):preliminary;
      supply.prospects[player.id]={player,identity,eligibility,negotiationIntent:player.amateur.intent??null,sourcePathway:player.origin.entryCategory??'',medical:{status:'normal',basis:'fictional-DG1'},...(!domestic?{registration:{periodYear:year,registeredOn:`${year-1}-11-01`}}:{})};
      applyUSIdentity(player,identity);
      if(!entryQualificationsMet(eligibility,player.birthday))supply.unavailable.push(player.id);
      else if(domestic)supply.held!.push(player.id);else supply.international.push(player.id);
    }
  }
  // Its validation accepts the original 32-club minimum; all generated candidates are retained.
  return prepareUSRecruitmentProspects(supply);
}
