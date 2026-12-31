import { describe, expect, it } from "vitest";
import { BAND_COUNT, bandOf, evolveStar, kroupaImf, populationPool, PopulationPool, stellarKind } from "./stellarPopulation";
import { bvToTemperature, temperatureToBv } from "../stellarPhysics";

describe("simple stellar evolution", () => {
  it("puts the Sun on the main sequence at its age, with about its temperature and brightness", () => {
    const sun = evolveStar(1, 4.6, 0.5, 0.5)!;
    expect(sun.stage).toBe("main-sequence");
    expect(sun.temperatureK).toBeGreaterThan(5200);
    expect(sun.temperatureK).toBeLessThan(6400);
    expect(sun.absMagV).toBeGreaterThan(4);
    expect(sun.absMagV).toBeLessThan(5.6);
  });

  it("turns a Sun-like star into a giant, then a faint white dwarf of about 0.5 solar masses", () => {
    // Low on the red-giant branch, then in the red clump (core helium burning, M_V ≈ +0.8).
    expect(evolveStar(1, 10.3, 0.5, 0.5)?.stage).toBe("giant");
    const clump = evolveStar(1, 10.9, 0.5, 0.5)!;
    expect(clump.stage).toBe("giant");
    expect(clump.temperatureK).toBeLessThan(5200);
    expect(clump.absMagV).toBeLessThan(1.5);
    const dwarf = evolveStar(1, 12, 0.5, 0.5)!;
    expect(dwarf.stage).toBe("white-dwarf");
    expect(dwarf.massSolar).toBeCloseTo(0.503, 2);
    expect(dwarf.absMagV).toBeGreaterThan(10);
  });

  it("leaves no star behind a dead massive star (a neutron star or black hole is not drawn)", () => {
    expect(evolveStar(20, 1, 0.5, 0.5)).toBeNull();
    expect(evolveStar(20, 0.005, 0.5, 0.5)?.stage).toBe("main-sequence");
  });

  it("follows the Kroupa initial mass function: many more small stars than large", () => {
    expect(kroupaImf(0.2) / kroupaImf(2)).toBeGreaterThan(30);
    expect(kroupaImf(0.05)).toBe(0);
  });
});

describe("population pools", () => {
  it("puts most stars in the faint bands and the brightest only in the young population", () => {
    const disk = populationPool("disk"), young = populationPool("young");
    const total = disk.fraction.reduce((sum, f) => sum + f, 0);
    // The rest are the faintest red dwarfs and cool white dwarfs (fainter than M_V = 16) and remnants not drawn.
    expect(total).toBeGreaterThan(0.4);
    expect(total).toBeLessThanOrEqual(1 + 1e-9);
    expect(disk.fraction[13]).toBeGreaterThan(disk.fraction[6] * 5);
    expect(young.fraction[0]).toBeGreaterThan(0);
    expect(disk.fraction[0]).toBe(0);
    expect(young.meanVLuminosity).toBeGreaterThan(disk.meanVLuminosity);
  });

  it("draws the same star for the same number, inside the band asked for", () => {
    const a = new PopulationPool("thick", 4000, 3), b = new PopulationPool("thick", 4000, 3);
    for (const band of [5, 9, 12]) {
      const star = a.draw(band, 0.37)!;
      expect(star).toEqual(b.draw(band, 0.37));
      expect(bandOf(star.absMagV)).toBe(band);
    }
    expect(a.draw(BAND_COUNT - 1, 0.5)).not.toBeNull();
  });

  it("names kinds of star", () => {
    expect(stellarKind(5800, "main-sequence")).toBe("G main-sequence star");
    expect(stellarKind(4500, "giant")).toBe("K giant");
    expect(stellarKind(3300, "main-sequence")).toBe("M dwarf");
    expect(stellarKind(9000, "white-dwarf")).toBe("white dwarf");
  });
});

describe("colour index from temperature", () => {
  it("inverts the temperature-from-colour relation", () => {
    for (const bv of [-0.3, 0, 0.65, 1.2, 1.9]) expect(temperatureToBv(bvToTemperature(bv))).toBeCloseTo(bv, 5);
    expect(temperatureToBv(40_000)).toBe(-0.4);
  });
});
