import type { Locale } from '../i18n';
import type { Player } from '../model/types';
import type { HistoryEntry } from '../draftroom';
import type { Stage } from '../league/amateur';
export type DomesticNamePool = 'ko' | 'ja' | 'en-us';
export interface LeagueNames {
  pool: DomesticNamePool;
  /** Display-only adapters. Saved canonical identities and simulation RNG are never changed. */
  nameLabel?: (name: string, locale: Locale) => string;
  playerLabel?: (player: Pick<Player, 'name' | 'origin'>, locale: Locale) => string;
  biographyLabel?: (text: string, locale: Locale) => string;
  makeName: (r: () => number, used: Set<string>) => { name: string };
  eraName: (name: string, birthYear: number, key: string, used: Set<string>) => string;
  draftClass: (players: Player[], key: string, assessedOn?: string) => Player[];
  /** Optional display adapter for fictional domestic education records. No save mutation. */
  careerStage?: (entry: HistoryEntry, pathway: string) => Pick<Stage, 'kind' | 'label'> | undefined;
}
