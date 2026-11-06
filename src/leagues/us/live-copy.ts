import type {USGameState} from './state';
/** Completed historical evidence is immutable during live play. Clone the mutable
 * simulation once without duplicating decades of archived receipts for every bid.
 * Callers replacing archival arrays must append into a new array, not mutate them. */
export function copyUSLiveState<T extends Exclude<USGameState,{phase:'history'|'setup'}>>(s:T):T {
 if(!s.records)return structuredClone(s);
 const r=s.records,b=r.budget;
 const copy=structuredClone({...s,records:{...r,archives:[],...(r.completedSeasons?{completedSeasons:[]}:{}),...(b?{budget:{...b,forecasts:[],winters:[],actuals:[]}}:{})}}) as T;
 copy.records!.archives=r.archives;
 // Season close appends to this list; financial close replaces an entry.
 // Give each transaction its own list while sharing the immutable receipts.
 if(r.completedSeasons)copy.records!.completedSeasons=[...r.completedSeasons];
 if(b){copy.records!.budget!.forecasts=b.forecasts;copy.records!.budget!.winters=b.winters;if(b.actuals)copy.records!.budget!.actuals=b.actuals;else delete copy.records!.budget!.actuals;}
 return copy;
}
