/** Weather is an explicit league policy. Null disables cancellation/typhoon simulation;
 * missing data never selects another league's numbers. Probabilities describe game outcomes,
 * not observed weather or a live forecast. Amounts use the profile's saved currency. */
export interface LeagueWeatherPolicy {
  cancellations: {
    rain: Readonly<Record<number, number>>;
    heat: Readonly<Record<number, number>>;
    snow: Readonly<Record<number, number>>;
    maxPostponed: number;
  };
  rainDuring: { share: number; from: number; to: number };
  doubleheader: { offMonths: readonly number[]; withinDays: number };
  makeup: { freeWeekday: number; freeWeekdayFrom: string };
  typhoon: {
    months: readonly number[]; perDay: number;
    /** Object key insertion order is part of deterministic path sampling. */
    path: Readonly<Record<string, number>>;
    minimumDays: number; maximumDays: number;
    damage: number; repair: readonly [number, number]; repairStep: number;
  };
  dome: {
    detection: 'legacy-name-or-size' | 'explicit-size-or-profile';
    /** Legacy KBO creates the date stream first; the Japanese profile skips it under a roof. */
    beforeDamageDraw: boolean;
  };
  repairNotice: 'legacy-krw' | 'native-currency';
}
