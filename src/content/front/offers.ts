/* Job offers for the general manager (club-content foundation; the user narrowed the GM's life to this). Three
   standings, all 0–100: the board's trust (the parent's verdicts, parent.ts), the fans' support (fans.ts mood and
   the club's popularity), and the industry network (trades made and kept, agents dealt with fairly). Once a winter
   other clubs may want the GM; the user may accept (the save carries on at the other club, same league), decline
   (a little more trust at home) or let it be known (the board hears of it).

   Pure: the caller gives the numbers and a draw. C5 connects the inputs and gives the draw its own stream. */

export interface Standing {
  board: number;
  fans: number;
  industry: number;
}

export interface OfferInputs {
  standing: Standing;
  /** Seasons in charge here. */
  tenure: number;
  /** Titles and postseason trips in the last five seasons. */
  titles: number;
  postseasons: number;
  /** Other clubs' ids with how badly each is doing (0 good – 1 a disaster): the ones that look for a new GM. */
  clubs: { id: string; need: number }[];
}

export interface Offer {
  club: string;
  years: number;
  /** Salary as a multiple of the current GM salary. */
  raise: number;
  /** Why they want this GM (the letter's wording). */
  why: 'results' | 'network' | 'fans';
}

/** How sought-after the GM is (0–1). */
export function demand(i: Pick<OfferInputs, 'standing' | 'titles' | 'postseasons' | 'tenure'>): number {
  const s = i.standing;
  const record = Math.min(1, i.titles * 0.35 + i.postseasons * 0.1);
  const name = s.industry / 100 * 0.45 + s.fans / 100 * 0.15 + record * 0.4;
  return Math.max(0, Math.min(1, name * (i.tenure >= 2 ? 1 : 0.4)));
}

/** This winter's offers (0–2). One draw per candidate club in order, so the stream moves the same way every time. */
export function winterOffers(i: OfferInputs, draw: () => number): Offer[] {
  const d = demand(i);
  const out: Offer[] = [];
  for (const c of i.clubs) {
    const chance = d * c.need * 0.6;
    const roll = draw();
    if (out.length < 2 && roll < chance) {
      const why: Offer['why'] = i.titles ? 'results' : i.standing.industry >= i.standing.fans ? 'network' : 'fans';
      out.push({ club: c.id, years: c.need > 0.7 ? 4 : 3, raise: Math.round((1.15 + d * 0.5) * 100) / 100, why });
    }
  }
  return out;
}

/** How the standings move when the user answers. */
export function answer(s: Standing, choice: 'accept' | 'decline' | 'leak'): Standing {
  const c = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  if (choice === 'decline') return { board: c(s.board + 4), fans: c(s.fans + 2), industry: s.industry };
  if (choice === 'leak') return { board: c(s.board - 6), fans: c(s.fans - 3), industry: c(s.industry + 3) };
  return { board: 50, fans: 50, industry: s.industry };
}
