import { t } from '../i18n';
import type { Action } from '../league/actions';
import type { LeagueState } from '../league/state';
import { profileRule5ReturnProblem } from '../league/profile-rule5-return';

export function ProfileRule5Returns({ league, onPlayer, onAct }: {
  league: LeagueState; onPlayer: (id: string) => void; onAct: (action: Action) => void;
}) {
  if (league.league !== 'mlb' || !league.user) return null;
  const rows = Object.entries(league.profileMlbRule5Holds ?? {}).filter(([id, hold]) =>
    hold.to === league.user!.teamId && league.players[id]?.teamId === hold.to && !hold.restrictionEndedOn);
  if (!rows.length) return null;
  return <section aria-labelledby="profile-rule5-returns">
    <h3 id="profile-rule5-returns">{t('port.mlb.return.title')}</h3>
    <ul class="club-log">{rows.map(([id]) => {
      const problem = profileRule5ReturnProblem(league, id);
      return <li key={id}>
        <button type="button" class="link" onClick={() => onPlayer(id)}>{league.players[id]?.name ?? id}</button>{' '}
        <button type="button" disabled={!!problem || !!league.pending} title={problem ?? ''}
          onClick={() => onAct({ kind: 'rule5ReturnRequest', id })}>{t('port.mlb.return.request')}</button>
        {problem && <p class="muted small">{problem}</p>}
      </li>;
    })}</ul>
  </section>;
}
