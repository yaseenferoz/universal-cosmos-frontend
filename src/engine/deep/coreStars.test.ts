import { describe, expect, it } from "vitest";
import { dehnenEnclosed, dehnenRadius, M87_CORE, NUCLEAR_CLUSTER, sampleCoreStars, YOUNG_NUCLEAR_STARS } from "./coreStars";

describe("illustrative stars around central black holes", () => {
  it("inverts the Dehnen enclosed-mass profile", () => {
    for (const u of [0.01, 0.3, 0.5, 0.9]) {
      const r = dehnenRadius(3, 1.2, u);
      expect(dehnenEnclosed(3, 1.2, r)).toBeCloseTo(u, 10);
    }
    // A cusp (γ = 1.2) holds more of its mass near the centre than a core (γ = 0.1).
    expect(dehnenEnclosed(1, 1.2, 0.1)).toBeGreaterThan(dehnenEnclosed(1, 0.1, 0.1));
  });

  it("matches the nuclear star cluster's measured mass within a parsec (~10⁶ M☉)", () => {
    const within = NUCLEAR_CLUSTER.massSolar * dehnenEnclosed(NUCLEAR_CLUSTER.scalePc, NUCLEAR_CLUSTER.innerSlope, 1);
    expect(within).toBeGreaterThan(5e5);
    expect(within).toBeLessThan(3e6);
  });

  it("draws the brightest stars inside the truncation radius, reproducibly", () => {
    const sample = sampleCoreStars(NUCLEAR_CLUSTER, 3000, 7, YOUNG_NUCLEAR_STARS);
    const again = sampleCoreStars(NUCLEAR_CLUSTER, 3000, 7, YOUNG_NUCLEAR_STARS);
    expect(Array.from(again.absMag)).toEqual(Array.from(sample.absMag));
    expect(sample.count).toBeGreaterThan(2500);
    let young = 0;
    for (let i = 0; i < sample.count; i++) {
      const r = Math.hypot(sample.positions[i * 3], sample.positions[i * 3 + 1], sample.positions[i * 3 + 2]);
      expect(r).toBeLessThanOrEqual(NUCLEAR_CLUSTER.truncationPc * 1.0001);
      // Only giants and hot young stars are bright enough to be among the brightest.
      expect(sample.absMag[i]).toBeLessThan(4);
      if (sample.temperatureK[i] > 20_000) young++;
    }
    expect(young).toBeGreaterThan(YOUNG_NUCLEAR_STARS.count * 0.5);
    const m87 = sampleCoreStars(M87_CORE, 1000, 3);
    expect(m87.count).toBeGreaterThan(900);
  });
});

describe("M87's illustrative nucleus", () => {
  it("holds about the black hole's mass (6.5 × 10⁹ M☉) in stars within its sphere of influence", () => {
    const within = M87_CORE.massSolar * dehnenEnclosed(M87_CORE.scalePc, M87_CORE.innerSlope, 250);
    expect(within).toBeGreaterThan(3e9);
    expect(within).toBeLessThan(2e10);
  });
});
