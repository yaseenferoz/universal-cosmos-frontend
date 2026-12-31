import { describe, expect, it } from "vitest";
import { imageryById } from "./imagery";
import { closeRangeSurface, closeRangeWanted, hasCloseRangeSurface, neededTextureHeight } from "./closeRangeImagery";

describe("close-range surface maps", () => {
  it("use Earth's own Blue Marble source at its native 8192 x 4096 pixels", () => {
    const standard = imageryById.earth.surface!;
    const close = closeRangeSurface("earth")!;
    expect(close.variants.high).toBe("/textures/iss-earth-day-8192.webp");
    expect(close.resolutions.high).toEqual([8192, 4096]);
    // Same image, same provenance: only the resolution changes.
    expect(close.assetUrl).toBe(standard.assetUrl);
    expect(close.sourceResolution).toEqual([8192, 4096]);
    expect(close.variants.low).toBe(standard.variants.low);
    expect(hasCloseRangeSurface("mars")).toBe(false);
  });

  it("are needed from low orbit, not from a whole-globe view", () => {
    const pixelAngle = (2 * Math.tan((55 * Math.PI) / 360)) / 900; // 55° view, 900 px tall
    const earth = 6378;
    // From Hubble's ~540 km a pixel spans ~0.6 km of ground: far beyond any map's texels.
    expect(neededTextureHeight(earth, 540, pixelAngle)).toBeGreaterThan(30_000);
    expect(closeRangeWanted(neededTextureHeight(earth, 540, pixelAngle), false)).toBe(true);
    // From three Earth radii the 2048-pixel-high map already matches the screen.
    expect(closeRangeWanted(neededTextureHeight(earth, 3 * earth, pixelAngle), false)).toBe(false);
  });

  it("are kept until a 1024-pixel map would do (no switching back and forth)", () => {
    expect(closeRangeWanted(1500, false)).toBe(false);
    expect(closeRangeWanted(1500, true)).toBe(true);
    expect(closeRangeWanted(900, true)).toBe(false);
  });
});
