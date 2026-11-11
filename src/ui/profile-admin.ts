import messages from '../i18n/profiles/npb-decisions.json';
import { getDisplayLocale as getLocale } from '../i18n';
import { currency } from '../rules/profile';
import type { Decision } from '../league/state';
import type { DevelopmentRightsInput } from '../league/profile-development-decision';

/** New administrative views share the existing profile currency and explicit review semantics. */
export function profileAdminText(key: keyof typeof messages, values: Record<string, string | number> = {}): string {
  let text: string = messages[key][getLocale()];
  for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

export function developmentReviewInput(d: Extract<Decision, { kind: 'developmentRights' }>, choices: Record<string, string>): DevelopmentRightsInput {
  const offers: DevelopmentRightsInput['offers'] = {};
  for (const id of d.ids) {
    const kind = choices[id];
    if (kind === 'none') offers[id] = null;
    else if (kind === 'registered' || kind === 'development') {
      const value = currency().offerInput.parse(choices[`annual:${id}`] ?? '');
      offers[id] = { kind, annual: value === null ? NaN : currency().offerInput.fromInput(value) };
    }
  }
  return { kind: 'developmentRights', offers };
}

export function developmentReviewChoices(input: DevelopmentRightsInput): Record<string, string> {
  return Object.fromEntries(Object.entries(input.offers).flatMap(([id, offer]) => offer
    ? [[id, offer.kind], [`annual:${id}`, String(currency().offerInput.toInput(offer.annual))]]
    : [[id, 'none']]));
}

export function profileMoneyLabel(key: 'faBonus' | 'faAnnual' | 'faOptions' | 'faCeiling'): string {
  const unit = profileAdminText(currency().code === 'JPY' ? 'unitJPY' : currency().code === 'USD' ? 'unitUSD' : 'unitKRW');
  return profileAdminText(key, { unit });
}
