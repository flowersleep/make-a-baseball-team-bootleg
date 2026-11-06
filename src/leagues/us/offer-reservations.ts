/** Ephemeral negotiation-round index. It is rebuilt after load and never enters
 * a save or a random decision. Integer cents avoid repeated rounding drift. */
export interface USOfferCost {cashUSD:number;annualUSD:Record<string,number>}
interface ClubReservation {cashCents:number;annualCents:Record<string,number>;counts:Record<string,number>;players:Map<string,USOfferCost>}
export class USOfferReservations {
 private clubs=new Map<string,ClubReservation>();
 set(club:string,id:string,cost:USOfferCost|null):void {
  let row=this.clubs.get(club);if(!row){row={cashCents:0,annualCents:{},counts:{},players:new Map()};this.clubs.set(club,row)}
  const apply=(c:USOfferCost,sign:number)=>{row!.cashCents+=sign*Math.round(c.cashUSD*100);for(const [y,n] of Object.entries(c.annualUSD)){row!.annualCents[y]=(row!.annualCents[y]??0)+sign*Math.round(n*100);row!.counts[y]=(row!.counts[y]??0)+sign;}};
  const old=row.players.get(id);if(old)apply(old,-1);
  if(cost){row.players.set(id,cost);apply(cost,1)}else row.players.delete(id);
 }
 excluding(club:string,id:string):{cashUSD:number;annualUSD:Record<string,number>;counts:Record<string,number>} {
  const r=this.clubs.get(club);if(!r)return {cashUSD:0,annualUSD:{},counts:{}};
  const self=r.players.get(id),annualUSD:Record<string,number>={},counts:Record<string,number>={};
  for(const [y,n] of Object.entries(r.annualCents)){annualUSD[y]=(n-Math.round((self?.annualUSD[y]??0)*100))/100;counts[y]=(r.counts[y]??0)-(self&&Object.hasOwn(self.annualUSD,y)?1:0);}
  return {cashUSD:(r.cashCents-Math.round((self?.cashUSD??0)*100))/100,annualUSD,counts};
 }
}
