/* Job offers for the general manager (club-content foundation; the user narrowed the GM's life to this). It rests on
   what the game already has and repeats none of it:

   - 이사회 신뢰 is the owner's trust the game keeps (user.trust, parent.ts; PARENT.startTrust for a new owner). An
     independent club (spending.ts `independence`) has no owner: the meter is not shown and nothing moves it.
   - 팬 지지 is read from the fans the game keeps (fans.ts clubState: interest and popularity), not a new number.
   - 업계 인맥 is the one new standing (0–100): trades made and kept, promises kept (extensions.ts / fa.ts promises),
     agents dealt with fairly. It may tilt an AI club's answer to a trade a little (C5: within ±5%).
   - Taking an offer moves the general manager the way the game already does when he takes over the twelfth club
     (clubmove.ts): the same things go with him (settings, achievements, timeline, news and log) and the same stay
     behind (the old club's books, owner, works, plans; the AI runs it). As there, a scenario with a goal is the old
     club's to finish: no offers come while one is being played, nor in the winter the twelfth club is founded.

   Pure: the caller gives the numbers and a draw from a stream of its own (`club-content:offers:<year>`). */

export interface Standing {
  /** The owner's trust (user.trust), or null for an independent club. */
  board: number | null;
  /** From fans.ts clubState (C5 fixes the mapping to 0–100). */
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
  /** Other clubs of the same league with how badly each is doing (0 good – 1 a disaster). */
  clubs: { id: string; need: number }[];
  /** A scenario with a goal is being played, or the twelfth club is being founded this winter (clubmove.ts). */
  blocked?: boolean;
}

export interface Offer {
  club: string;
  years: number;
  /** Salary as a multiple of the current GM salary (display; the GM's pay is not simulated). */
  raise: number;
  /** Why they want this GM (the letter's wording). */
  why: 'results' | 'network' | 'fans';
}

/** How sought-after the GM is (0–1). */
export function demand(i: Pick<OfferInputs, 'standing' | 'titles' | 'postseasons' | 'tenure'>): number {
  const s = i.standing;
  const record = Math.min(1, i.titles * 0.35 + i.postseasons * 0.1);
  const name = (s.industry / 100) * 0.45 + (s.fans / 100) * 0.15 + record * 0.4;
  return Math.max(0, Math.min(1, name * (i.tenure >= 2 ? 1 : 0.4)));
}

/** This winter's offers (0–2). One draw per candidate club in order, so the stream moves the same way every time;
    none (and no draw) when blocked. */
export function winterOffers(i: OfferInputs, draw: () => number): Offer[] {
  if (i.blocked) return [];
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

/** How the standings move when the user answers. Declining pleases the owner (if there is one); letting it be known
    helps the network and annoys the owner; accepting starts at the new club with its owner's starting trust. */
export function answer(s: Standing, choice: 'accept' | 'decline' | 'leak', startTrust = 50): Standing {
  const c = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const board = s.board;
  if (choice === 'decline') return { board: board == null ? null : c(board + 4), fans: c(s.fans + 2), industry: s.industry };
  if (choice === 'leak') return { board: board == null ? null : c(board - 6), fans: c(s.fans - 3), industry: c(s.industry + 3) };
  return { board: startTrust, fans: 50, industry: s.industry };
}
