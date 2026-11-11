import type { ParkLayout } from '../../league/layout';
import data from './mlb-park-data.json';

export type MlbParkEvidenceKind = 'published-standard-point' | 'published-gap-at-model-angle';
export interface MlbParkEvidence {
  venueId: number;
  referenceSeason: number;
  sourceUrls: readonly string[];
  distanceEvidence: readonly MlbParkEvidenceKind[];
  wallEvidence: readonly MlbParkEvidenceKind[];
  roofType: 'Open' | 'Dome' | 'Retractable';
}

function fixed(dist: number[], wall: number[]): ParkLayout {
  Object.freeze(dist); Object.freeze(wall);
  return Object.freeze({ dist, wall });
}
const metres = (feet: number) => Math.round(feet * 0.3048 * 10) / 10;
/** Fictional expansion template, not a measurement of any proposed expansion venue. */
export const MLB_NEUTRAL: ParkLayout = fixed([100, 116, 122, 116, 100], [3, 3, 3, 3, 3]);

/** Savant's 2026 five standard samples, converted from feet to metres (nearest 0.1 m).
 * Named gaps are projected onto the engine's -22.5/+22.5 degree samples; their exact survey
 * angles are unverified. Linear interpolation is a game model, not every fence corner.
 * This fixed reference is also used in fictional history; no historic renovations are invented.
 * Real 3 ft walls round to 0.9 m and remain intact even though the editing UI's lower limit is 1 m. */
export const MLB_LAYOUTS: Record<string, ParkLayout> = Object.freeze(Object.fromEntries(data.parks.map((park) =>
  [park.id, fixed(park.distFeet.map(metres), park.wallFeet.map(metres))])));

const pointEvidence: readonly MlbParkEvidenceKind[] = Object.freeze([
  'published-standard-point', 'published-gap-at-model-angle', 'published-standard-point',
  'published-gap-at-model-angle', 'published-standard-point',
]);
/** Real reference IDs and source URLs are provenance only; rendered names and colors are fictional. */
export const MLB_PARK_EVIDENCE: Readonly<Record<string, MlbParkEvidence>> = Object.freeze(Object.fromEntries(data.parks.map((park) =>
  [park.id, Object.freeze({ venueId: park.venueId, referenceSeason: data.season,
    sourceUrls: Object.freeze([data.sources.dimensions, data.sources.roof]),
    distanceEvidence: pointEvidence, wallEvidence: pointEvidence, roofType: park.roofType as MlbParkEvidence['roofType'],
  })])));
/** A retractable roof is treated as available cover; its opening schedule is not simulated. */
export const MLB_DOME_CLUBS: readonly string[] = Object.freeze(data.parks.filter((park) => park.roofType !== 'Open').map((park) => park.id));
export const mlbParkHasRoof = (teamId: string): boolean => MLB_DOME_CLUBS.includes(teamId);
export const mlbParkLayouts = (): Record<string, ParkLayout> => MLB_LAYOUTS;
export const mlbNeutralParkLayout = (): ParkLayout => MLB_NEUTRAL;
