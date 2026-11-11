import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import type { Alert } from '../league/alerts';
import type { LeagueState } from '../league/state';
import { projectWeatherRepairNote } from '../league/weather-messages';
import { profileOf } from '../rules/profile';

/** A view projection of exact weather-alert facts; no writes to the saved notice or ledger. */
export function profileWeatherAlertView(s: Pick<LeagueState, 'league'>, alert: Alert, locale: Locale = getLocale()): Alert {
  if (profileOf(s.league ?? 'kbo').weather?.repairNotice !== 'native-currency'
    || alert.id !== `typhoon-${alert.date}` || alert.kind !== 'season') return alert;
  const lines = alert.lines.map((line) => projectWeatherRepairNote(line, locale));
  return lines.every((line, i) => line === alert.lines[i]) ? alert : { ...alert, lines };
}
