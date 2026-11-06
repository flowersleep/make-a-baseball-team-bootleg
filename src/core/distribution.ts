/** Compile-time distribution policy. Steam keeps the original simulation and local news templates. */
export const STEAM_DISTRIBUTION = typeof __STEAM_DISTRIBUTION__ !== 'undefined' ? __STEAM_DISTRIBUTION__ : false;
export const GENERATIVE_STORY_ENABLED = !STEAM_DISTRIBUTION;
