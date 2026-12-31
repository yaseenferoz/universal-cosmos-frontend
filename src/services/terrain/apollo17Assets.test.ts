import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APOLLO17_LM_AZIMUTH_DEG, apollo17Panorama as panorama } from "./apollo17Panorama";
import { moonTerrainManifest } from "./moonManifest";
import { moonSiteManifest } from "./moonSite";

const file = (url: string) => new URL(`../../../public${url}`, import.meta.url);
const RADIUS_M = moonTerrainManifest.radiusM;

/** Great-circle distance (m) and initial bearing (degrees clockwise from north) between two sites. */
function bearing(from: { latDeg: number; lonDeg: number }, to: { latDeg: number; lonDeg: number }) {
  const p1 = from.latDeg * Math.PI / 180, p2 = to.latDeg * Math.PI / 180, dl = (to.lonDeg - from.lonDeg) * Math.PI / 180;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return { distanceM: 2 * RADIUS_M * Math.asin(Math.sqrt(a)), azimuthDeg: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 };
}

describe("Apollo 17 panorama at Taurus–Littrow", () => {
  it("packages every slice as an image with a transparent sky", () => {
    for (const level of panorama.levels) {
      expect(level.slices).toHaveLength(level.width / 2048);
      expect(level.height).toBe(Math.round(panorama.heightDeg / (360 / level.width)));
      for (const slice of level.slices) {
        const bytes = readFileSync(file(slice));
        expect(statSync(file(slice)).size).toBeGreaterThan(10_000);
        expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
        expect(bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");
        // Lossy WebP keeps its alpha plane in an ALPH chunk.
        expect(bytes.includes(Buffer.from("ALPH", "latin1"))).toBe(true);
      }
    }
    expect(panorama.skyMasked).toBe(true);
  });

  it("is registered to the measured horizon across the whole view", () => {
    expect(panorama.registrationRmsDeg).toBeLessThan(0.5);
    expect(panorama.topElevationDeg).toBeGreaterThan(15);            // above the massifs (about 14°)
    expect(panorama.topElevationDeg - panorama.heightDeg).toBeLessThan(-15);
    expect(panorama.credit).toContain("NASA");
  });

  it("stands where the photograph places the camera, facing the lunar module", () => {
    const lm = moonTerrainManifest.landingRegion;
    const { distanceM, azimuthDeg } = bearing(panorama, lm);
    expect(distanceM).toBeGreaterThan(8);
    expect(distanceM).toBeLessThan(15);
    expect(Math.abs(((azimuthDeg - APOLLO17_LM_AZIMUTH_DEG + 540) % 360) - 180)).toBeLessThan(0.5);
  });

  it("is the Moon site the explorer lands at", () => {
    expect(moonSiteManifest.panoramas).toEqual([panorama]);
    expect(moonSiteManifest.landingRegion).toMatchObject({ latDeg: panorama.latDeg, lonDeg: panorama.lonDeg, headingDeg: APOLLO17_LM_AZIMUTH_DEG });
    expect(moonSiteManifest.landingRegion.radiusM).toBe(moonTerrainManifest.landingRegion.radiusM);
    expect(moonSiteManifest.tiles).toBe(moonTerrainManifest.tiles);
    expect(moonSiteManifest.illustrativeRocks).toBe(true);
  });
});
