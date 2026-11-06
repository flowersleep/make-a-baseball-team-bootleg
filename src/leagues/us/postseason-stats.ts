import {emptyBat,emptyPit,addInto,type SeasonLine} from '../../league/state';
import {addBatted,emptyBatted} from '../../league/battedball';
import {addField,emptyField} from '../../league/fielding';
import {addSplits} from '../../league/season';
import type {TeamBox} from '../../league/engine/types';
/** Postseason-only lines: never add registered service days. */
export function addUSPostseasonBox(lines:Record<string,SeasonLine>,box:TeamBox):void {
 const get=(id:string)=>lines[id]??={teamId:box.teamId,days:0,lost:0,bat:null,pit:null};
 for(const b of box.batting){
  const bat=get(b.id).bat??=emptyBat(),{id:_id,pos,split,sub,bip,fld,spray:_spray,hrSeq:_hrSeq,...counts}=b;
  addInto(bat,counts);if(b.pa>0||sub)bat.g++;if(split)addSplits(bat,split);
  if(!sub)(bat.posG??={})[pos]=(bat.posG?.[pos]??0)+1;
  if(bip)addBatted(bat.bip??=emptyBatted(),bip);if(fld)addField(bat.fld??=emptyField(),fld);
 }
 for(const b of box.pitching){const pit=get(b.id).pit??=emptyPit(),{id:_id,split,bip,...counts}=b;addInto(pit,counts);pit.g++;if(bip)addBatted(pit.bip??=emptyBatted(),bip);if(split)addSplits(pit,split);}
}
