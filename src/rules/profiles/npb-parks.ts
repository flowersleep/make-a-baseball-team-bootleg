import type { ParkLayout } from '../../league/layout';

type Evidence = 'official-line-or-centre' | 'official-named-middle-at-model-angle' | 'official-representative-wall-at-model-angle' | 'derived-components-at-model-angle' | 'game-assumption';
export interface NpbParkEvidence {
  referenceId: string;
  sourceUrls: readonly string[];
  distanceEvidence: readonly Evidence[];
  wallEvidence: readonly Evidence[];
}
const O: Evidence = 'official-line-or-centre', M: Evidence = 'official-named-middle-at-model-angle',
  H: Evidence = 'official-representative-wall-at-model-angle', D: Evidence = 'derived-components-at-model-angle', G: Evidence = 'game-assumption';
function fixed(dist: number[], wall: number[]): ParkLayout {
  Object.freeze(dist); Object.freeze(wall);
  return Object.freeze({ dist, wall });
}
/** Fictional default for the two expansion parks, not a survey of a real venue. */
export const NPB_NEUTRAL: ParkLayout = fixed([100, 116, 122, 116, 100], [3, 3, 3, 3, 3]);
/** Current reference dimensions on the engine's five fixed angles. Unknown middles remain
 * fictional116m, unknown walls3m. Even known named middles are NOT surveyed -22.5/+22.5 degrees.
 * A fixed2026 reference template is used in fictional history; historic renovations are not reproduced. */
export const NPB_LAYOUTS: Record<string, ParkLayout> = Object.freeze({
  'npb-c01': fixed([100, 116, 122, 116, 100], [4, 4, 4, 4, 4]),
  'npb-c02': fixed([95, 116, 118, 116, 95], [3, 3, 3, 3, 3]),
  'npb-c03': fixed([100, 110, 122, 110, 100], [3.6, 3.6, 3.6, 3.6, 3.6]),
  'npb-c04': fixed([101, 116, 122, 116, 100], [3, 3, 3, 3, 3]),
  'npb-c05': fixed([97.5, 116, 120, 116, 97.5], [3.3, 3.3, 3.3, 3.3, 3.3]),
  'npb-c06': fixed([94, 116, 118, 116, 94], [5, 5, 5, 5, 5]),
  'npb-p01': fixed([100, 116, 122, 116, 100], [3, 3, 3, 3, 3]),
  'npb-p02': fixed([100, 116, 122, 116, 100], [4.2, 4.2, 4.2, 4.2, 4.2]),
  'npb-p03': fixed([100, 116, 122, 116, 100], [3, 3, 3, 3, 3]),
  'npb-p04': fixed([100.1, 110, 122, 112, 100.1], [2, 2, 3, 2, 2]),
  'npb-p05': fixed([99.5, 116, 122, 116, 99.5], [3, 3, 3, 3, 3]),
  'npb-p06': fixed([98, 116, 122, 116, 100], [3, 3, 3, 3, 3]),
});
const evidence = (referenceId: string, sources: string[] = [], distanceEvidence: Evidence[] = [O, G, O, G, O], wallEvidence: Evidence[] = [G, G, G, G, G]): NpbParkEvidence => ({
  referenceId, sourceUrls: [`https://npb.jp/stadium/json/${referenceId}.json`, ...sources], distanceEvidence, wallEvidence,
});
/** Reference identity is for provenance only. Names, logos and historical dimensions are not copied. */
export const NPB_PARK_EVIDENCE: Readonly<Record<string, NpbParkEvidence>> = {
  'npb-c01': evidence('081', ['https://www.tokyo-dome.co.jp/dome/about/'], undefined, [H, H, H, H, H]),
  'npb-c02': evidence('181'),
  'npb-c03': evidence('151', ['https://www.nagoya-dome.co.jp/newstopics/etc/2026/02/24-2055.php'], [O, M, O, M, O], [H, H, H, H, H]),
  'npb-c04': evidence('208', ['http://www.mazdastadium.jp/outline/index.html']),
  'npb-c05': evidence('082', ['https://www.jingu-stadium.com/about_kyujo/equipment/equipment.html'], undefined, [D, D, D, D, D]),
  'npb-c06': evidence('093', ['https://www.yokohama-stadium.co.jp/about/#equipment-outline'], undefined, [H, H, H, H, H]),
  'npb-p01': evidence('245'),
  'npb-p02': evidence('175', ['https://www.kyoceradome-osaka.jp/use_guide/arena/'], undefined, [H, H, H, H, H]),
  'npb-p03': evidence('068'),
  // The release specifies maximum named-middle distances;1.8m segment location and centre wall are unknown.
  'npb-p04': evidence('029', ['https://prtimes.jp/main/html/rd/p/000000662.000037175.html'], [O, M, O, M, O], [H, H, G, H, H]),
  'npb-p05': evidence('073'),
  'npb-p06': evidence('290'),
};
