/** Steam entry: never reads, writes, or removes the browser's legacy API-key settings. */
import type { StorySettings } from '../settings';
export type { StorySettings } from '../settings';

export const defaultSettings = (): StorySettings => ({ provider: 'anthropic', keys: {}, models: {}, remember: false, auto: false, budget: 0 });
export const loadSettings = defaultSettings;
export function saveSettings(_settings: StorySettings): void { /* This distribution has no external story settings. */ }
export const hasKey = (_settings: StorySettings): boolean => false;
