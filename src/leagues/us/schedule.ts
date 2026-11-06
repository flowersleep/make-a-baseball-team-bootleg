import { US_RULES } from './rules';
import { rng } from '../../draftroom';
import { USRuleError, type MinorLevel, type USClub, type USRound } from './types';

type Pair = [string, string];
/** One complete round robin, with a bye for odd groups. */
export function roundRobin(ids: readonly string[]): Pair[][] {
  if (new Set(ids).size !== ids.length || ids.length < 2) throw new USRuleError('clubs');
  const ring: (string | null)[] = [...ids];
  if (ring.length % 2) ring.push(null);
  const out: Pair[][] = [];
  for (let day = 0; day < ring.length - 1; day++) {
    const pairs: Pair[] = [];
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i], b = ring[ring.length - 1 - i];
      if (a != null && b != null) pairs.push([a, b]);
    }
    out.push(pairs);
    ring.splice(1, 0, ring.pop()!);
  }
  return out;
}

export function validateClubs(clubs: readonly USClub[],format:'expansion32'|'historical30'='expansion32'): void {
  const expected=format==='historical30'?30:32;
  if (!['expansion32','historical30'].includes(format)||clubs.length !== expected || new Set(clubs.map(c => c.id)).size !== expected || clubs.some(c => !c.id || !['A', 'B'].includes(c.league) || !['east', 'central', 'west'].includes(c.division))) throw new USRuleError('clubs');
  for (const league of ['A', 'B']) {
    const sizes = ['east', 'central', 'west'].map(d => clubs.filter(c => c.league === league && c.division === d).length).sort();
    if (sizes.join(',') !== (format==='historical30'?'5,5,5':'5,5,6')) throw new USRuleError('clubs');
  }
}

const fixtureRounds = (pairs: Pair[][], prefix: string): USRound[] => pairs.map((round, day) => round.map(([home, away], n) => ({ id: `${prefix}:${day}:${n}`, round: day, home, away })));

/** User-approved S1 pair counts. Calendar/rest-day placement is a separate operation. */
export function majorSchedule(clubs: readonly USClub[], seasonIndex: number): USRound[] {
  validateClubs(clubs);
  if (!Number.isSafeInteger(seasonIndex) || seasonIndex < 0) throw new USRuleError('calendar');
  const ordered = [...clubs].sort((a,b) => a.id.localeCompare(b.id, 'en'));
  const sides = ['A','B'].map(l => ordered.filter(c => c.league === l));
  const byId = new Map(ordered.map(c => [c.id,c]));
  const rank = new Map(sides.flatMap(side => side.map((c,i) => [c.id,i] as const)));
  const firstHome = (a: string,b: string) => {
    const x = byId.get(a)!, y = byId.get(b)!;
    if (x.league === y.league) return (rank.get(a)! < rank.get(b)!) !== !!(seasonIndex % 2) ? a : b;
    const aHome = (rank.get(a)! + rank.get(b)! + seasonIndex) % 2 === 0;
    return x.league === (aHome ? 'A' : 'B') ? a : b;
  };
  const orient = ([a,b]: Pair, reverse = false): Pair => (firstHome(a,b) === a) !== reverse ? [a,b] : [b,a];
  const days: Pair[][] = [];
  // All 31 opponents, then return series against the other 15 same-league clubs.
  for (const pairs of roundRobin(ordered.map(c => c.id))) for (let g=0;g<3;g++) days.push(pairs.map(p => orient(p)));
  const leagueRounds = sides.map(s => roundRobin(s.map(c => c.id)));
  for (let r=0;r<15;r++) for (let g=0;g<3;g++) days.push(leagueRounds.flatMap(side => side[r]!.map(p => orient(p,true))));
  const divisional: Pair[][] = Array.from({length:30},()=>[]);
  for (const side of sides) for (const division of ['east','central','west']) {
    const ids=side.filter(c=>c.division===division).map(c=>c.id), rounds=roundRobin(ids);
    if (ids.length===5) {
      for (let cycle=0;cycle<2;cycle++) for(let r=0;r<5;r++) for(let g=0;g<3;g++) divisional[cycle*15+r*3+g]!.push(...rounds[r]!.map(p=>orient(p,!!cycle)));
    } else {
      // Four additional games per division rival; two in each park.
      for(let r=0;r<5;r++) for(let g=0;g<4;g++) divisional[r*4+g]!.push(...rounds[r]!.map(p=>orient(p,g>=2)));
      // An omitted matching rotates each year: four rivals receive an 11th game.
      const extras=rounds.filter((_,r)=>r!==seasonIndex%5);
      const oriented=balancedOrient(extras.flat());
      let at=0;
      for(let r=0;r<4;r++) for(const _ of extras[r]!) divisional[[21,23,26,28][r]!]!.push(oriented[at++]!);
    }
  }
  days.push(...divisional);
  const result=fixtureRounds(days,`us:${seasonIndex}`);
  auditSchedule(result,ordered.map(c=>c.id),162,81);
  return result;
}

/** Orient an even-degree graph along Euler walks: every vertex has equal home/away extras. */
function balancedOrient(pairs: Pair[]): Pair[] {
  const out: Pair[] = Array(pairs.length);
  const incident=new Map<string,number[]>();
  pairs.forEach(([a,b],i)=>{for(const id of [a,b]) incident.set(id,[...(incident.get(id)??[]),i]);});
  if([...incident.values()].some(edges=>edges.length%2)) throw new USRuleError('calendar');
  for(let first=0;first<pairs.length;first++) {
    if(out[first])continue;
    let current=pairs[first]![0];
    for(;;) {
      const edge=incident.get(current)?.find(i=>!out[i]);
      if(edge===undefined)break;
      const [a,b]=pairs[edge]!,next=a===current?b:a;
      out[edge]=[current,next];current=next;
    }
  }
  return out;
}

/** Decompose the circular neighbours of 16 clubs into six full match days. */
function nearbyRounds(ids: string[]): Pair[][] {
  const out: Pair[][]=[];
  for(let step=1;step<=3;step++) {
    const seen=new Set<number>(),two: Pair[][]=[[],[]];
    for(let start=0;start<16;start++) {
      if(seen.has(start))continue;
      let at=start,n=0;
      do {seen.add(at);const next=(at+step)%16;two[n++%2]!.push([ids[at]!,ids[next]!]);at=next;} while(at!==start);
    }
    out.push(...two);
  }
  return out;
}

/** User-approved M1 groups, each of sixteen affiliates. Affiliates are independent teams. */
export function minorSchedule(groups: readonly (readonly string[])[], level: MinorLevel, seasonIndex: number): USRound[] {
  if(groups.length!==2 || groups.some(g=>g.length!==16) || new Set(groups.flat()).size!==32 || groups.flat().some(id=>!id) || !Number.isSafeInteger(seasonIndex) || seasonIndex<0) throw new USRuleError('clubs');
  const days: Pair[][]=[];
  const baseGames=level==='AAA'?10:level==='Rookie'?4:8;
  const rr=groups.map(g=>roundRobin(g));
  for(let cycle=0;cycle<2;cycle++) for(let r=0;r<15;r++) for(let g=0;g<baseGames/2;g++) days.push(rr.flatMap(side=>side[r]!.map(([a,b]):Pair=>(cycle+seasonIndex)%2?[b,a]:[a,b])));
  if(level!=='AAA'&&level!=='Rookie') {
    // Rotate membership order so extra opponents change across seasons.
    const extras=groups.map((group,index)=>{
      const order=[...group],r=rng(`us-minor-pairings:${level}:${seasonIndex}:${index}`);
      for(let i=order.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[order[i],order[j]]=[order[j]!,order[i]!];}
      return nearbyRounds(order);
    });
    const games=level==='AA'?3:2;
    for(let r=0;r<6;r++) for(let g=0;g<games;g++) days.push(extras.flatMap(side=>side[r]!.map(([a,b]):Pair=>level==='AA' ? seasonIndex%2 ? [b,a]:[a,b] : g%2 ? [b,a]:[a,b])));
  }
  const result=fixtureRounds(days,`us:${level}:${seasonIndex}`),count=US_RULES.minorGames[level];
  auditSchedule(result,groups.flat(),count,count/2);
  return result;
}

export function auditSchedule(rounds: readonly USRound[], ids: readonly string[], games: number, homeGames: number) {
  const total=new Map(ids.map(id=>[id,{all:0,home:0}])),keys=new Set<string>();
  for(const round of rounds) {
    const seen=new Set<string>();
    for(const g of round) {
      if(keys.has(g.id)||g.home===g.away)throw new USRuleError('calendar');
      keys.add(g.id);
      for(const id of [g.home,g.away]) {
        const n=total.get(id);
        if(!n||seen.has(id))throw new USRuleError('calendar');
        seen.add(id);n.all++;if(id===g.home)n.home++;
      }
    }
  }
  if([...total.values()].some(n=>n.all!==games||n.home!==homeGames))throw new USRuleError('calendar');
  return total;
}
