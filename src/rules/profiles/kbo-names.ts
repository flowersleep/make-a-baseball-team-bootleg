import DraftNames from '../../draftroom/names.js';
import { eraName } from '../../league/eranames';
import type { LeagueNames } from '../names';
const names = DraftNames as unknown as Pick<LeagueNames, 'makeName'>;

export const KBO_NAMES: LeagueNames = {
  pool: 'ko',
  makeName: (r, used) => names.makeName(r, used),
  eraName: (name, born, key, used) => eraName(name, born, key, used),
  // Draft Room already generated these names in the original RNG stream. Keep the objects untouched.
  draftClass: (players) => players,
};
