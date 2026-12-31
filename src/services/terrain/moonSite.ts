import type { TerrainManifest } from "../../types/terrain";
import { APOLLO17_LM_AZIMUTH_DEG, apollo17Panorama } from "./apollo17Panorama";
import { moonTerrainManifest } from "./moonManifest";

/**
 * The Moon's measured site as the explorer uses it: the LROC/LOLA terrain of Taurus–Littrow
 * (moonManifest.ts) with the Apollo 17 crew's panorama beside the Lunar Module Challenger
 * (apollo17Panorama.ts). Descents arrive where the photograph was taken, about 11 m from the LM,
 * facing it; the terrain region and its loading radius are unchanged.
 */
export const moonSiteManifest: TerrainManifest = {
  ...moonTerrainManifest,
  landingRegion: {
    ...moonTerrainManifest.landingRegion,
    latDeg: apollo17Panorama.latDeg,
    lonDeg: apollo17Panorama.lonDeg,
    headingDeg: APOLLO17_LM_AZIMUTH_DEG,
  },
  panoramas: [apollo17Panorama],
  // Rocks here have always been illustrative (and say so); the photograph covers them where it shows.
  illustrativeRocks: true,
};
