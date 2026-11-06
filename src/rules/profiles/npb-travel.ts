import type { LeagueTravelPolicy } from '../travel';

/** Approximate city-centre coordinates, explicit game geography assumptions.
 * These are not stadium coordinates, transport routes, travel times or added island fees.
 * Fixed IDs are independent of locale and fictional club/park naming. */
export const NPB_TRAVEL: LeagueTravelPolicy = {
  clubLocations: {
    'npb-c01': [35.68, 139.76], // Tokyo
    'npb-c02': [34.74, 135.34], // Nishinomiya
    'npb-c03': [35.18, 136.91], // Nagoya
    'npb-c04': [34.39, 132.46], // Hiroshima
    'npb-c05': [35.68, 139.76], // Tokyo
    'npb-c06': [35.44, 139.64], // Yokohama
    'npb-p01': [33.59, 130.40], // Fukuoka
    'npb-p02': [34.69, 135.50], // Osaka
    'npb-p03': [35.80, 139.47], // Tokorozawa
    'npb-p04': [38.27, 140.87], // Sendai
    'npb-p05': [35.61, 140.11], // Chiba
    'npb-p06': [42.99, 141.56], // Kitahiroshima
  },
  cityLocations: {
    shizuoka: [34.98, 138.38],
    niigata: [37.92, 139.04],
    kyoto: [35.01, 135.77],
    matsuyama: [33.84, 132.77],
  },
};
