import { k } from '../i18n';
import { facilitySpec } from '../league/facilities';
import type { FacilityKind } from '../league/state';
import { leagueProfile } from '../rules/profile';
import { leagueTerms } from '../rules/terms';

/** Profile wording only: canonical construction logs and all facility amounts are unchanged. */
export function campusFacilitySpec(kind: FacilityKind) {
  const spec = facilitySpec(kind);
  if (kind !== 'futuresPark' || leagueProfile().id === 'kbo') return spec;
  return { ...spec, label: k('port.content.campus.farmFacility', {farm: k(leagueTerms().farm)}),
    note: k('port.content.campus.farmFacilityNote') };
}
