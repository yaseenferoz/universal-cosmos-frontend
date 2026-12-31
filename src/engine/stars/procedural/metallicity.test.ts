import { describe, expect, it } from "vitest";
import { imaginePlanets, orbitLimits, type ImaginedHost } from "../imaginedSystems";
import { planetSeed } from "../planetAppearance";
import { milkyWayStarDensity } from "./galaxyDensity";
import {
  drawMetallicity, FIELD_METALLICITY, galaxyMetallicity, GIANT_METALLICITY_EXPONENT, HOT_JUPITER_METALLICITY_EXPONENT, kirbyMetallicity,
  measuredMetallicity, metallicityFactor, populationMetallicity,
} from "./metallicity";

describe("stellar metallicity", () => {
  it("follows the Kirby et al. 2013 mass–metallicity relation (the SMC and LMC about −0.9 and −0.7)", () => {
    expect(kirbyMetallicity(1e6)).toBeCloseTo(-1.69, 6);
    expect(kirbyMetallicity(4.6e8)).toBeCloseTo(-0.89, 1);
    expect(kirbyMetallicity(1.5e9)).toBeCloseTo(-0.74, 1);
    expect(kirbyMetallicity(1e14)).toBe(0.2);
  });

  it("gives the Milky Way's populations their measured means near the Sun, and a falling thin-disk gradient", () => {
    const model = milkyWayStarDensity();
    const at = (population: "young" | "disk" | "thick" | "bulge", radiusPc: number) => populationMetallicity(model.metallicity, population, radiusPc);
    expect(at("disk", 8150).mean).toBeCloseTo(-0.05, 6);
    expect(at("thick", 8150).mean).toBeCloseTo(-0.5, 6);
    expect(at("bulge", 500).mean).toBeCloseTo(0, 6);
    expect(at("disk", 12150).mean).toBeCloseTo(-0.05 - 0.24, 6);
    // Held within its range toward the centre; the thick disk has no gradient.
    expect(at("disk", 0).mean).toBeLessThanOrEqual(0.35);
    expect(at("thick", 2000).mean).toBe(at("thick", 14000).mean);
    expect(at("young", 8150).sigma).toBeLessThan(at("disk", 8150).sigma);
  });

  it("makes small galaxies metal-poor and scales their gradient with size", () => {
    const dwarf = galaxyMetallicity(1e8, 3000), giant = galaxyMetallicity(1e11, 25000);
    expect(populationMetallicity(dwarf, "disk", 0.41 * 3000).mean).toBeLessThan(populationMetallicity(giant, "disk", 0.41 * 25000).mean - 0.5);
    expect(Math.abs(dwarf.gradientDexPerKpc)).toBeGreaterThan(Math.abs(giant.gradientDexPerKpc));
  });

  it("draws a normal spread, held within 3σ", () => {
    const spread = { mean: -0.2, sigma: 0.2 };
    let sum = 0, square = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const value = drawMetallicity(spread, ((i * 0.754877666) % 1), ((i * 0.569840291) % 1));
      expect(Math.abs(value - spread.mean)).toBeLessThanOrEqual(3 * spread.sigma + 1e-9);
      sum += value;
      square += value * value;
    }
    const mean = sum / n;
    expect(mean).toBeCloseTo(-0.2, 1);
    expect(Math.sqrt(square / n - mean * mean)).toBeCloseTo(0.2, 1);
  });

  it("normalises occurrence factors so the solar neighbourhood averages 1", () => {
    for (const exponent of [GIANT_METALLICITY_EXPONENT, HOT_JUPITER_METALLICITY_EXPONENT]) {
      // ∫ factor(z) N(z; μ, σ) dz by the trapezium rule.
      const { mean, sigma } = FIELD_METALLICITY;
      let total = 0;
      const step = 0.001;
      for (let z = mean - 6 * sigma; z <= mean + 6 * sigma; z += step)
        total += metallicityFactor(z, exponent) * Math.exp(-((z - mean) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI)) * step;
      expect(total).toBeCloseTo(1, 2);
    }
    // +0.3 dex: about 2.3× the giants (Johnson et al. 2010) and 4× the hot Jupiters (Fischer & Valenti 2005) of a solar-metallicity star.
    expect(metallicityFactor(0.3, GIANT_METALLICITY_EXPONENT) / metallicityFactor(0, GIANT_METALLICITY_EXPONENT)).toBeCloseTo(10 ** 0.36, 6);
    expect(metallicityFactor(0.3, HOT_JUPITER_METALLICITY_EXPONENT) / metallicityFactor(0, HOT_JUPITER_METALLICITY_EXPONENT)).toBeCloseTo(10 ** 0.6, 6);
  });

  it("pulls an uncertain Gaia metallicity toward the field mean", () => {
    expect(measuredMetallicity(FIELD_METALLICITY.mean)).toBeCloseTo(FIELD_METALLICITY.mean, 9);
    const pulled = measuredMetallicity(-1);
    expect(pulled).toBeGreaterThan(-1);
    expect(pulled).toBeLessThan(FIELD_METALLICITY.mean);
  });

  it("gives metal-rich stars more giant planets than metal-poor ones, and leaves small planets alone", () => {
    const sunLike = (metallicity?: number): ImaginedHost => ({ temperatureK: 5800, luminositySolar: 1, radiusSolar: 1, massSolar: 1, stage: "main-sequence", metallicity });
    const count = (host: ImaginedHost) => {
      let giants = 0, small = 0;
      for (let n = 0; n < 3000; n++) {
        const planets = imaginePlanets(host, orbitLimits(host), planetSeed(`metallicity test ${n}`));
        if (planets.some((p) => p.massEarth > 50)) giants++;
        small += planets.filter((p) => p.massEarth < 10 && p.semiMajorAxisAu < 1).length;
      }
      return { giants, small };
    };
    const rich = count(sunLike(0.3)), poor = count(sunLike(-0.7)), unknown = count(sunLike());
    expect(rich.giants).toBeGreaterThan(1.5 * unknown.giants);
    expect(poor.giants).toBeLessThan(0.5 * unknown.giants);
    // The inner small planets come before the giants in each draw, so their numbers barely move.
    expect(Math.abs(rich.small - poor.small)).toBeLessThan(0.15 * unknown.small);
  });
});
