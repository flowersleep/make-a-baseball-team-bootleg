import { leagueProfile } from '../../rules/profile';
import { ENGINE } from '../tuning';

/** Read once per game, after its league context is selected. No RNG, rounding or changed operation order. */
export function engineBaseRates() {
  const scale = leagueProfile().engine;
  return {
    advance: scale.advance ?? 1,
    bb: ENGINE.base.bb * scale.bb,
    hbp: ENGINE.base.hbp * scale.hbp,
    k: ENGINE.base.k * scale.k,
    hr: ENGINE.base.hr * scale.hr,
    babip: ENGINE.base.babip * scale.babip,
  };
}
