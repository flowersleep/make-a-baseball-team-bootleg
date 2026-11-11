import { leagueSaveProblem } from './profile';
import { hasProfileMigrationRoute } from './profile-migrate';
import { MIGRATABLE } from './migrate';
import { isLeagueId, profileOf } from '../rules/profile';
import type { LeagueId } from '../rules/profile';
import {getLocale} from '../i18n';
import {US_SAVE_FORMAT,US_SAVE_SIM} from '../leagues/us/save-check';
import {SIM_VERSION} from '../core/version';
import type {USGameState} from '../leagues/us/state';
import type {SaveFile} from './format';
/** Small display projection, embedded in the same checksum-bound native envelope.
 * This is never a substitute for parseSave on the chosen slot. */
export interface SaveCatalogMetadata {
 version:1;format:string;saveVersion?:number;sim:string;seed:string;savedAt:string;
 league?:LeagueId;leagueVersion?:string;
 name:string|null;at:{year:number;phase:string}|null;
 identity:{mode:'american';teamNames:{ko:string;en:string;ja:string};spectator:false}|{mode:'korean'|'unknown';team:string;spectator:boolean};
}
export function currentSaveCatalog(value:unknown):value is SaveCatalogMetadata {
 const m=value as SaveCatalogMetadata|undefined;if(!m||m.version!==1||m.saveVersion!==1||typeof m.seed!=='string'||typeof m.savedAt!=='string'||m.name!==null&&typeof m.name!=='string'||m.at!==null&&(!Number.isSafeInteger(m.at?.year)||typeof m.at.phase!=='string'))return false;
 if(m.format===US_SAVE_FORMAT){const id=m.identity;return m.sim===US_SAVE_SIM&&id?.mode==='american'&&(['ko','en','ja'] as const).every(l=>typeof id.teamNames?.[l]==='string');}
 if(m.league===undefined||m.league==='kbo'){if(m.leagueVersion!==undefined)return false;}
 else {
  if(!isLeagueId(m.league))return false;
  try {if(m.leagueVersion!==profileOf(m.league).version)return false;}catch{return false;}
 }
 return m.format==='kbo-expansion-save'&&m.sim===SIM_VERSION&&m.identity?.mode==='korean'&&typeof m.identity.team==='string'&&typeof m.identity.spectator==='boolean';
}
/** Old backups remain cheap to list after an update. Only display metadata is accepted here;
 * loadNamedSave still validates the selected envelope and the complete migration source. */
export function displaySaveCatalog(value: unknown): value is SaveCatalogMetadata {
 if (currentSaveCatalog(value)) return true;
 const m = value as SaveCatalogMetadata | undefined;
 if (!m || m.format !== 'kbo-expansion-save' || !MIGRATABLE.includes(m.sim)) return false;
 if (m.league === undefined || m.league === 'kbo') return currentSaveCatalog({ ...m, sim: SIM_VERSION });
 if (!['2.0.77','2.0.84'].includes(m.sim) || !hasProfileMigrationRoute(m)) return false;
 return currentSaveCatalog({ ...m, sim: SIM_VERSION, leagueVersion: profileOf(m.league).version });
}
const spectator=()=>({ko:'관전',en:'Spectator',ja:'観戦'})[getLocale()];
export function catalogIdentity(catalog:SaveCatalogMetadata):{mode:'korean'|'american'|'unknown';team:string;league?:LeagueId} {
 const id=catalog.identity;return {mode:id.mode,team:id.mode==='american'?id.teamNames[getLocale()]:id.spectator?spectator():id.team,...(catalog.league&&catalog.league!=='kbo'?{league:catalog.league}:{})};
}
/** Display metadata only. The selected language never rewrites saved club names. */
export function saveIdentity(save:SaveFile):{mode:'korean'|'american';team:string;league?:LeagueId} {
 if(save.format===US_SAVE_FORMAT){const s=save.snapshot!.state as USGameState;return {mode:'american',team:s.clubs.find(c=>c.id===s.userClub)!.names[getLocale()]};}
 const state=save.snapshot?.state as {league?:LeagueId;user?:{teamId:string}|null;teams?:{id:string;name:string}[]}|undefined;
 return {mode:'korean',team:state?.user?state.teams?.find(t=>t.id===state.user!.teamId)?.name??'':spectator(),...(state?.league&&state.league!=='kbo'?{league:state.league}:{})};
}
