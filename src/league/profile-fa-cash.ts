import type { PlayerId, TeamId } from '../model/types';
import type { FaOffer } from './fa';
import { profileNativeToCashCents, type ProfileCashPayment } from './profile-cash-book';
import { createProfileMajorPayCalendar } from './profile-major-payroll';

/** Ordinary game signing bonuses use the accepted contract years. Prepaid bonuses are due at
 * signing. Annual installments fall on the first major paid day of the corresponding season. */
export function profileFaBonusPayments(
  playerId: PlayerId, teamId: TeamId, offer: FaOffer, signedOn: string, firstSeason: number,
): ProfileCashPayment[] {
  const total = profileNativeToCashCents(offer.bonus);
  if (total < 0 || !Number.isInteger(offer.years) || offer.years < 1 || offer.years > 6) throw new Error('Invalid FA bonus term');
  if (!total) return [];
  const termId = `fa-bonus:${teamId}:${playerId}:${signedOn}`;
  const years = offer.prepaid ? 1 : offer.years;
  const payments: ProfileCashPayment[] = [];
  for (let index = 0; index < years; index++) {
    const year = offer.prepaid ? Number(signedOn.slice(0, 4)) : firstSeason + index;
    const opening = offer.prepaid ? signedOn : createProfileMajorPayCalendar(year).majorOpening;
    const date = opening < signedOn ? signedOn : opening;
    const each = Math.floor(total / years);
    const remainder = total % years;
    const amountCents = each + Math.round(remainder * (index + 1) / years) - Math.round(remainder * index / years);
    if (!amountCents) continue;
    const id = `${termId}:${year}`;
    payments.push({
      id, basis: 'actual', kind: 'payment', category: 'fa-signing-bonus', evidenceRef: termId,
      fromClubId: teamId, accountingYear: year, date, amountCents,
      admission: date === signedOn ? 'elective' : 'obligation',
      ...(date > signedOn ? { consumeReservationIds: [id] } : {}),
    });
  }
  return payments;
}
