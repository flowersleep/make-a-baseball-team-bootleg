import {advanceUSProgression,type USProgressAction} from '../leagues/us/progression';
import type {USGameState} from '../leagues/us/state';
import {stepUSHistory} from '../leagues/us/history-session';
import type {USHistoryProgress} from '../leagues/us/historical-initializer';
import type {USLiveMarketProgress} from '../leagues/us/live-market-round';
import {packUSWorkerState,type USWorkerStatePacket} from '../leagues/us/worker-state-transfer';
export type USWorkerAction=USProgressAction|{type:'history';maxGames:number};
export type USWorkerRequest={id:number;state:USGameState;action:USWorkerAction};
export type USWorkerReply={id:number;type:'progress';done:number;total:number}|{id:number;type:'marketProgress';progress:USLiveMarketProgress}|{id:number;type:'historyProgress';progress:USHistoryProgress}|({id:number;type:'done'}&USWorkerStatePacket)|{id:number;type:'error';message:string};
const post=(reply:USWorkerReply)=>(self as unknown as Worker).postMessage(reply);
self.onmessage=async(e:MessageEvent<USWorkerRequest>)=>{
 const {id,state,action}=e.data;
 try{
  const next=action.type==='history'?await stepUSHistory(state,action.maxGames,progress=>post({id,type:'historyProgress',progress})):advanceUSProgression(state,action,(done,total)=>post({id,type:'progress',done,total}),progress=>post({id,type:'marketProgress',progress}));
  post({id,type:'done',...packUSWorkerState(state,next)});
 }
 catch(error){post({id,type:'error',message:error instanceof Error?error.message:String(error)});}
};
