import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';

export type RelayQuality = 'low' | 'medium' | 'high';
export type RelayQualityChoice = RelayQuality | 'auto';
export type RelayCamera = 'lineup' | 'centerfield' | 'infield';
const KEY = 'baseball.relay.quality';
const EVENT = 'baseball-relay-quality';
let memoryChoice: RelayQualityChoice | undefined;
const choices: RelayQualityChoice[] = ['auto', 'low', 'medium', 'high'];
export function qualityChoice(): RelayQualityChoice {
  if (memoryChoice) return memoryChoice;
  try { const value = localStorage.getItem(KEY); return choices.includes(value as RelayQualityChoice) ? value as RelayQualityChoice : 'auto'; }
  catch { return 'auto'; }
}
export function resolveQuality(choice: RelayQualityChoice, width = typeof innerWidth === 'number' ? innerWidth : 1280,
  cores = typeof navigator === 'object' ? navigator.hardwareConcurrency : 8): RelayQuality {
  return choice !== 'auto' ? choice : width < 600 || cores <= 4 ? 'low' : cores <= 8 ? 'medium' : 'high';
}
export function relaySize(width: number, quality: RelayQuality, dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) {
  const w = Math.max(320, Math.min(1600, Math.round(width * Math.min(dpr, quality === 'high' ? 2 : 1.5) / 32) * 32));
  return { w, h: Math.round(w * 747 / 1200) };
}
export function useRelayQuality() {
  const [choice, setChoice] = useState(qualityChoice);
  useEffect(() => {
    const update = () => setChoice(qualityChoice());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return resolveQuality(choice);
}
export function RelayQualityOptions() {
  const [choice, setChoice] = useState(qualityChoice);
  return <label><span class="sr-only">{t('port.content.relay.quality')}</span><select value={choice} onChange={event => {
    const next = event.currentTarget.value as RelayQualityChoice;
    setChoice(next); memoryChoice = next;
    try { localStorage.setItem(KEY, next); } catch { /* The current control still works in private mode. */ }
    window.dispatchEvent(new Event(EVENT));
  }}>
    {choices.map(value => <option value={value}>{t(`port.content.relay.quality.${value}`)}</option>)}
  </select></label>;
}
