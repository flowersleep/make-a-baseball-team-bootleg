import type { Player } from '../model/types';
export type DomesticNamePool = 'ko' | 'ja' | 'en-us';
export interface LeagueNames {
  pool: DomesticNamePool;
  makeName: (r: () => number, used: Set<string>) => { name: string };
  eraName: (name: string, birthYear: number, key: string, used: Set<string>) => string;
  draftClass: (players: Player[], key: string) => Player[];
}
