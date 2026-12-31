import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  blackHolePosition, parseBlackHoleFile, schwarzschildRadiusKm, schwarzschildRadiusPc, shadowDiameterUas,
} from "./blackHoles";
import { milkyWayFrame } from "./milkyWay";

const file = JSON.parse(readFileSync(new URL("../../../public/deep/black-holes.json", import.meta.url), "utf-8")) as unknown;

describe("black-hole catalogue", () => {
  const catalog = parseBlackHoleFile(file);
  const sgrA = catalog.blackHoles.find((hole) => hole.id === "sgr-a")!;
  const m87 = catalog.blackHoles.find((hole) => hole.id === "m87")!;

  it("holds Sagittarius A*, M87* and the bound S-star orbits", () => {
    expect(sgrA.names[0]).toBe("Sagittarius A*");
    expect(m87.host).toBe("M 87");
    expect(catalog.sStars.length).toBeGreaterThanOrEqual(35);
    expect(catalog.sStars.find((star) => star.name === "S2")?.periodYear).toBeCloseTo(16, 5);
    expect(catalog.sStars.every((star) => star.e < 1 && star.aArcsec > 0)).toBe(true);
    expect(catalog.sources.length).toBeGreaterThan(3);
  });

  it("predicts shadows the size of the Event Horizon Telescope rings", () => {
    // Sgr A*: Rs ≈ 12.7 million km; the ring is a little larger than the shadow for both.
    expect(schwarzschildRadiusKm(sgrA.massSolar) / 1e6).toBeCloseTo(12.69, 1);
    const sgrShadow = shadowDiameterUas(sgrA.massSolar, sgrA.distancePc);
    const m87Shadow = shadowDiameterUas(m87.massSolar, m87.distancePc);
    expect(Math.abs(sgrShadow - sgrA.image!.ringUas)).toBeLessThan(5);
    expect(Math.abs(m87Shadow - m87.image!.ringUas)).toBeLessThan(5);
    expect(schwarzschildRadiusPc(m87.massSolar)).toBeGreaterThan(1000 * schwarzschildRadiusPc(sgrA.massSolar));
  });

  it("places Sgr A* at its measured distance, near the Galaxy model's centre", () => {
    const p = blackHolePosition(sgrA);
    expect(Math.hypot(...p)).toBeCloseTo(8277, 6);
    const centre = milkyWayFrame().centre;
    // The model uses R0 = 8.15 kpc (Reid et al. 2019): the two lie within ~150 pc.
    expect(Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2])).toBeLessThan(150);
  });

  it("keeps M87* at its galaxy's catalogued distance when given one", () => {
    expect(Math.hypot(...blackHolePosition(m87))).toBeCloseTo(16.8e6, 0);
    expect(Math.hypot(...blackHolePosition(m87, 16.2e6))).toBeCloseTo(16.2e6, 0);
  });

  it("holds four stellar-mass black holes with their companions on Kepler-consistent orbits", () => {
    const stellar = catalog.blackHoles.filter((hole) => hole.kind === "stellar");
    expect(stellar.map((hole) => hole.id)).toEqual(["gaia-bh1", "gaia-bh2", "gaia-bh3", "cyg-x-1"]);
    for (const hole of stellar) {
      expect(hole.image).toBeNull();
      expect(hole.host).toBe("milky-way");
      const { companion, orbit } = hole;
      if (!companion || !orbit) throw new Error(`${hole.id} has no companion orbit`);
      // a³ = M P² (AU, solar masses, years).
      const years = orbit.periodDays / 365.25;
      expect(orbit.aAu ** 3 / ((hole.massSolar + companion.massSolar) * years * years)).toBeCloseTo(1, 3);
    }
    // The separations the papers quote: 1.40 AU (BH1), 4.96 AU (BH2), 0.244 AU (Cygnus X-1).
    expect(stellar[0].orbit!.aAu).toBeCloseTo(1.4, 2);
    expect(stellar[1].orbit!.aAu).toBeCloseTo(4.96, 1);
    expect(stellar[3].orbit!.aAu).toBeCloseTo(0.244, 3);
    // Gaia BH3 is the heaviest stellar black hole known in the Galaxy; BH1 the nearest.
    expect(stellar[2].massSolar).toBeGreaterThan(30);
    expect(Math.min(...stellar.map((hole) => hole.distancePc))).toBe(stellar[0].distancePc);
    // Cygnus X-1's companion is HIP 98298 in the star catalogue; its place along the orbit is not claimed.
    expect(stellar[3].companion!.replacesHip).toBe(98298);
    expect(stellar[3].orbit!.tPeriJd).toBeNull();
    expect(stellar[3].companion!.apparentV).toBeCloseTo(8.9, 0);
    expect(m87.jet?.positionAngleDeg).toBe(288);
    expect(stellar.filter((hole) => hole.accreting).map((hole) => hole.id)).toEqual(["cyg-x-1"]);
    expect(sgrA.accreting && m87.accreting).toBe(true);
    expect(sgrA.jet).toBeNull();
  });

  it("rejects files that are not black-hole catalogues and skips malformed entries", () => {
    expect(() => parseBlackHoleFile({ stars: [] })).toThrow();
    const parsed = parseBlackHoleFile({ meta: {}, blackHoles: [{ id: "x", names: ["X"] }], sStars: [{ name: "S0", aArcsec: -1 }] });
    expect(parsed.blackHoles).toHaveLength(0);
    expect(parsed.sStars).toHaveLength(0);
  });
});
