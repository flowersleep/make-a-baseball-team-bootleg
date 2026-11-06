/** A playing-day exchange is atomic. A refusal, recall wait or pending waiver
 * leaves the original playable roster intact; successful earlier commands in
 * the same proposal are not exposed to payroll, registration or a saved game. */
import type {USPersonnel} from './personnel';
import type {USOrganization} from './player-supply';
import {createUSRosterBatchExecutor,type USRosterCommand,type USRosterTransactionBook,type USRosterTransactionContext,type USRosterTransactionBlock} from './roster-transactions';
import {USRuleError} from './types';

export interface USRosterBatchState {
 personnel:USPersonnel;organizations:Record<string,USOrganization>;transactions:USRosterTransactionBook;
}
export interface USRosterBatchBlock {id:string;requestId:string;reasons:USRosterTransactionBlock[]}
export function stageUSRosterBatch(source:USRosterBatchState,commands:readonly USRosterCommand[],context:(id:string,current:USRosterBatchState)=>USRosterTransactionContext):USRosterBatchState&{blocked:USRosterBatchBlock[]} {
 if(new Set(commands.map(c=>c.requestId)).size!==commands.length||new Set(commands.map(c=>c.date)).size>1)throw new USRuleError('roster');
 let staged=source;const apply=createUSRosterBatchExecutor();
 for(const command of commands){
  const result=apply(staged.personnel,staged.organizations,staged.transactions,command,context(command.id,staged));
  if(result.blocked.length)return {...source,blocked:[{id:command.id,requestId:command.requestId,reasons:result.blocked}]};
  staged={personnel:result.personnel,organizations:result.organizations,transactions:result.transactions};
 }
 return {...staged,blocked:[]};
}
