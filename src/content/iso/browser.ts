/* The map renderer as one browser script (club-content foundation), for the design mockup and quick checks outside the
   app: `npx esbuild src/content/iso/browser.ts --bundle --format=iife --global-name=ClubMaps`. The game imports the
   modules themselves. */
export { createSceneCanvas, drawScene } from './scene';
export { campusWorld, campusCell, cityWorld, CAMPUS_MARGIN, CITY_MARGIN, ZONE_COLOR } from './worlds';
export { pick } from './iso';
export { BUILDINGS, SYNERGIES } from '../campus/catalog';
export { CITY_PROJECTS, cityLayout } from '../city/districts';
