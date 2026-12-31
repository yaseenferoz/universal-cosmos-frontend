import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { celestialObjects, objectById } from "./catalog";
import { deepSpacecraftObjects, deepSpacecraftProfiles, OVERVIEW_PARENTS, overviewParentDistance } from "./deepSpacecraft";
import { explorationProfile } from "./explorationProfiles";
import { environmentFor } from "./planetaryEnvironments";
import { hasCuratedImagery, imageryFor } from "./imagery";
import { compressedSolarDistance, generatedOrbits } from "./generatedBodies";
import { isAnySpacecraft } from "./spacecraft";
import { createSpacecraftMarker } from "../engine/station/StationMarker";

const KM_PER_AU = 149_597_870.7;

describe("deep-space spacecraft catalog", () => {
  it("lists each craft once, as a curated spacecraft that cannot be landed on or entered", () => {
    for (const craft of deepSpacecraftObjects) {
      expect(objectById[craft.id], craft.id).toBe(craft);
      expect(isAnySpacecraft(craft.id)).toBe(true);
      expect(hasCuratedImagery(craft.id), craft.id).toBe(true);
      expect(imageryFor(craft.id).missing.join(" "), craft.id).toMatch(/illustrative/);
      const profile = explorationProfile(craft.id);
      expect(profile.classification, craft.id).toBe("SPACECRAFT");
      expect(profile.modes, craft.id).toEqual({ orbital: "available", surface: "not-supported", atmospheric: "not-supported" });
      expect(environmentFor(craft.id), craft.id).toBeUndefined();
      expect(deepSpacecraftProfiles[craft.id as keyof typeof deepSpacecraftProfiles].relativeTo).toBe(craft.parentId);
    }
  });

  it("never reuses a generated body's id (the catalog would silently drop that body)", () => {
    for (const craft of deepSpacecraftObjects) expect(generatedOrbits.has(craft.id), craft.id).toBe(false);
    // The asteroid 3 Juno keeps its id; the spacecraft is "juno-spacecraft".
    expect(objectById.juno?.category).toBe("Main-belt asteroid");
    expect(objectById["juno-spacecraft"].parentId).toBe("jupiter");
    expect(celestialObjects).toHaveLength(515);
  });

  it("builds each marker to the craft's half-span, so a loaded NASA model is at true scale", () => {
    for (const craft of deepSpacecraftObjects) {
      const marker = createSpacecraftMarker(craft.id, 1);
      // Catalog radius (km) = marker half-span (m) / 1000: one marker metre is one real metre.
      expect(marker.userData.halfSpanM / 1000, craft.id).toBeCloseTo(craft.radiusKm, 6);
      const half = new Box3().setFromObject(marker).getSize(new Vector3()).multiplyScalar(0.5);
      expect(Math.max(half.x, half.y, half.z), craft.id).toBeGreaterThan(0.85);
      expect(Math.max(half.x, half.y, half.z), craft.id).toBeLessThan(1.1);
    }
  });

  it("uses the catalog's Earth and Jupiter radii for the Overview layout", () => {
    for (const parent of ["earth", "jupiter"] as const) {
      expect(OVERVIEW_PARENTS[parent].displayRadius).toBe(objectById[parent].display.radius);
      expect(OVERVIEW_PARENTS[parent].radiusKm).toBe(objectById[parent].radiusKm);
    }
    // JWST lies outside the Moon's Overview ring; Juno's perijoves stay outside Jupiter's sphere.
    expect(overviewParentDistance("earth", 1.5e6)).toBeGreaterThan(objectById.moon.display.orbitRadius);
    expect(overviewParentDistance("jupiter", 75_000)).toBeGreaterThan(objectById.jupiter.display.radius);
  });
});

describe("Overview solar distances", () => {
  it("rise monotonically from the Sun's surface through the planets' rings", () => {
    let previous = 0;
    for (const au of [0, 0.01, 0.046, 0.2, 0.387, 0.723, 1, 5.2, 30.07, 170]) {
      const display = compressedSolarDistance(au * KM_PER_AU);
      expect(display, `${au} AU`).toBeGreaterThanOrEqual(previous);
      previous = display;
    }
    expect(compressedSolarDistance(0)).toBe(objectById.sun.display.radius);
    expect(compressedSolarDistance(0.387 * KM_PER_AU)).toBeCloseTo(objectById.mercury.display.orbitRadius, 1);
    // Parker at perihelion sits between the Sun's surface and Mercury's ring.
    const parker = compressedSolarDistance(0.046 * KM_PER_AU);
    expect(parker).toBeGreaterThan(objectById.sun.display.radius);
    expect(parker).toBeLessThan(objectById.mercury.display.orbitRadius);
  });
});
