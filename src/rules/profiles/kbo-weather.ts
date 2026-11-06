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
