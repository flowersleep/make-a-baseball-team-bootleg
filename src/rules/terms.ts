import type { MessageKey } from '../i18n';
import { leagueProfile } from './profile';

/** Keys, never translated strings: changing display language must not rewrite simulation data. */
export interface LeagueTerms {
  league: MessageKey;
  farm: MessageKey;
  finalSeries: MessageKey;
  currencyUnit: MessageKey;
}
export const leagueTerms = () => leagueProfile().terms;
