import type { LeagueState } from '../league/state';
import type { PitchFrame } from '../league/pitchfeed';
import { fictionalTeamView } from '../presentation/fictional-labels';
import { recordedPlacement, relayDomesticBox, relayText, type RelayLocale } from './relay-context';
import type { PitchSequenceLabels } from './PitchSequence';

/** Explicit units keep the pitch counter out of generic Korean personal-name transliteration. */
export function relayPitchLabels(locale: RelayLocale): PitchSequenceLabels {
  return {
    count: (count) => relayText(count === 1 ? 'pitchCountOne' : 'pitchCountOther', locale, { count }),
    numberHeader: relayText('pitchNumberHeader', locale),
  };
}

/** Project the observed event for display only; the original pitchFeed text and frame stay intact. */
export function relayFrameText(s: LeagueState, id: string, frame: PitchFrame, locale: RelayLocale, nameOf: (id: string) => string): string {
  if (frame.kind !== 'event' || !relayDomesticBox(s, id)) return frame.text;
  const placed = recordedPlacement(frame);
  return placed ? placed.map((runner) => relayText('placedEvent', locale, { name: nameOf(runner.id), base: runner.base })).join(' · ') : frame.text;
}

/** Translate only known canonical club defaults; preserve user-edited names exactly. */
export function relayTeamLabel(s: Pick<LeagueState, 'league' | 'teams'>, teamId: string, locale: RelayLocale): string {
  const team = s.teams.find((item) => item.id === teamId);
  if (!team) return teamId;
  return s.league === 'npb' ? fictionalTeamView(team, locale).short : team.short;
}
