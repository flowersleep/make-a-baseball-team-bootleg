import type { LeagueWeatherPolicy } from '../weather';
import type { Climate } from '../clubs';

export const KBO_ZONES: Record<string, Climate> = {
  /** The south coast (부산·창원·울산…): the most rain, the summer milder by the sea. */
  south: { rain: 1.25, heat: 0.8, snow: 0 },
  /** 대구 and the basin round it: the heat. */
  basin: { rain: 0.85, heat: 2, snow: 0 },
  /** 광주 and 전북: wet and hot. */
  southwest: { rain: 1.15, heat: 1.35, snow: 0.05 },
  /** 서울, 인천, 경기, 충청 and 대전. */
  central: { rain: 1, heat: 1, snow: 0.15 },
  /** 강원. */
  gangwon: { rain: 1.05, heat: 0.7, snow: 0.6 },
  /** 제주 and 울릉: rain and wind off the sea, little heat. */
  island: { rain: 1.4, heat: 0.4, snow: 0.2 },
  /** The north, by how far north (unified Korea). */
  north1: { rain: 1.05, heat: 0.6, snow: 1 },
  north2: { rain: 1.1, heat: 0.45, snow: 1.6 },
  north3: { rain: 1, heat: 0.3, snow: 2.4 },
};

/** The climate of each home: the existing clubs by id, the other homes by city id. */
export const KBO_CLUB_ZONE: Record<string, keyof typeof KBO_ZONES> = { kia: 'southwest', samsung: 'basin', lg: 'central', doosan: 'central', kt: 'central', ssg: 'central', nc: 'south', kiwoom: 'central', hanwha: 'central', lotte: 'south' };
export const KBO_CITY_ZONE: Record<string, keyof typeof KBO_ZONES> = {
  ulsan: 'south', busan: 'south', changwon: 'south', gimhae: 'south', jinju: 'south', yeosu: 'south', pohang: 'basin', gyeongju: 'basin', daegu: 'basin',
  gwangju: 'southwest', jeonju: 'southwest', gunsan: 'southwest',
  goyang: 'central', seongnam: 'central', hwaseong: 'central', yongin: 'central', bucheon: 'central', pyeongtaek: 'central', incheon: 'central', seoul: 'central', suwon: 'central', cheongju: 'central', cheonan: 'central', sejong: 'central', daejeon: 'central',
  chuncheon: 'gangwon', wonju: 'gangwon',
  jeju: 'island', ulleung: 'island',
  kaesong: 'north1', sariwon: 'north1', nampo: 'north1', pyongyang: 'north2', wonsan: 'north2', sinuiju: 'north2', hamhung: 'north2', songjin: 'north3', chongjin: 'north3',
};

/** Original weather constants, moved without value or property-order changes. */
export const KBO_RAIN_IN_GAME = { share: 0.3, from: 2, to: 9 };
/** 더블헤더: a game called off is played the next day of its series as the first of two, but not in these months. */
export const KBO_DOUBLEHEADER = { offMonths: [7, 8], withinDays: 2 };

/** Chances a game is called off, by month (1–12), before the home city's weights. */
export const KBO_WEATHER_CHANCES = {
  rain: { 3: 0.02, 4: 0.035, 5: 0.04, 6: 0.055, 7: 0.1, 8: 0.065, 9: 0.045, 10: 0.025, 11: 0.02 } as Record<number, number>,
  heat: { 6: 0.002, 7: 0.01, 8: 0.013, 9: 0.002 } as Record<number, number>,
  snow: { 3: 0.035, 4: 0.01, 10: 0.008, 11: 0.035 } as Record<number, number>,
  /** A game called off this many times is played the next time whatever the weather. */
  maxPostponed: 2,
};

export const KBO_TYPHOON = {
  months: [8, 9],
  perDay: 0.018,
  /** Chance each zone is in a typhoon's path. */
  path: { island: 1, south: 1, southwest: 0.6, basin: 0.5, central: 0.25, gangwon: 0.2, north1: 0.1, north2: 0.05, north3: 0 } as Record<string, number>,
  /** Our ballpark in its path: the chance something is wrecked (a facility a level down, else a repair bill), 만 원. */
  damage: 0.35,
  repair: [50_000, 150_000] as [number, number],
};

export const KBO_WEATHER: LeagueWeatherPolicy = {
  cancellations: KBO_WEATHER_CHANCES, rainDuring: KBO_RAIN_IN_GAME, doubleheader: KBO_DOUBLEHEADER,
  makeup: { freeWeekday: 1, freeWeekdayFrom: '09-01' },
  typhoon: { ...KBO_TYPHOON, minimumDays: 1, maximumDays: 3, repairStep: 1000 },
  dome: { detection: 'legacy-name-or-size', beforeDamageDraw: false },
  repairNotice: 'legacy-krw',
};
