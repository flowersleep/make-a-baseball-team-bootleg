import { SaveError } from './format';
import { setAsideDamaged, type SaveStore } from './store';

/** An unavailable profile/version says nothing about file integrity. Leave that autosave in place so a
 * compatible build can open it. Other errors retain the existing browser/native recovery behavior. */
export async function quarantineFailedAutosave(store: SaveStore, error: unknown): Promise<void> {
  if (error instanceof SaveError && (error.problem === 'leagueUnavailable' || error.problem === 'leagueVersion')) return;
  if (store.kind !== 'native' || error instanceof SaveError) await setAsideDamaged(store);
}
