import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { getDisplayLocale as getLocale, onLocale } from './i18n/index';
import { desktopBridge } from './desktop/bridge';
import { applyLocale, storedLocale } from './i18n/runtime';
import { GameRouter } from './ui/GameRouter';
import { applyDisplay, loadDisplay } from './ui/display';
import { Guard } from './ui/Recovery';
import './ui/styles.css';
import './ui/next.css';
import './presentation/fonts.css';
import './ui/bento.css';
import { loadFictionalNames, onFictionalNames } from './presentation/fictional-labels';

applyDisplay(loadDisplay());
loadFictionalNames();


onLocale(() => desktopBridge()?.setLocale?.(getLocale()));

/** A new display language redraws the page in place (the game and the screen stay where they are). */
function Root() {
  const [, redraw] = useState(0);
  useEffect(() => onLocale(() => redraw((n) => n + 1)), []);
  useEffect(() => onFictionalNames(() => redraw((n) => n + 1)), []);
  // 1.4.1: whatever breaks, the page offers a way back (backups, a save file, a new game) instead of staying blank.
  return (
    <Guard>
      <GameRouter />
    </Guard>
  );
}
async function start() {
  try { await applyLocale(storedLocale(), false); }
  catch (error) { console.error('Display catalog unavailable', error); await applyLocale('ko', false); }
  desktopBridge()?.setLocale?.(getLocale());
  render(<Root />, document.getElementById('app')!);
}
void start();
