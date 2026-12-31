import { describe, expect, it } from "vitest";
import type { Exoplanet } from "../../data/stars/exoplanets";
import {
  blackbodyRadianceRgb, describePlanet, equilibriumTemperature, hasSurface, localTemperature, planetLook, planetSeed, planetSize,
  groundThermalModel, radiusFromMass, rockDensityRatio, thermalEmission, thermalModel,
} from "./planetAppearance";
import { blackbodyLinearRgb } from "./stellarPhysics";

const base: Exoplanet = {
  name: "Test b", semiMajorAxisCalculated: false, radiusCalculated: false, massKind: "mass", equilibriumCalculated: false,
  method: "Radial Velocity", transiting: false, controversial: false,
};

describe("exoplanet size and illustrative class", () => {
  it("uses the Chen & Kipping mass–radius relation, continuous across regimes", () => {
    expect(radiusFromMass(1)).toBeCloseTo(1, 6);
    expect(radiusFromMass(2.039)).toBeCloseTo(radiusFromMass(2.041), 1);
    expect(radiusFromMass(131.9)).toBeCloseTo(radiusFromMass(132.1), 0);
    // Jupiter (318 M⊕) comes out near its 11.2 R⊕.
    expect(radiusFromMass(318)).toBeGreaterThan(10);
    expect(radiusFromMass(318)).toBeLessThan(14);
    expect(planetSize({ ...base, massEarth: 5 }).from).toBe("mass-relation");
    expect(planetSize({ ...base, radiusEarth: 2, radiusCalculated: true })).toEqual({ radiusEarth: 2, from: "archive-calculated" });
    expect(planetSize(base).from).toBe("unknown");
  });

  it("recovers Earth's equilibrium temperature from a Sun-like host at 1 AU", () => {
    expect(equilibriumTemperature(base, { temperatureK: 5772, radiusSolar: 1 }, 1)).toBeCloseTo(278.6, -0.5);
    expect(equilibriumTemperature({ ...base, insolationEarth: 1 }, {})).toBeCloseTo(278.6, 6);
    expect(equilibriumTemperature({ ...base, equilibriumK: 400 }, {})).toBe(400);
  });

  it("classes planets by the radius valley, Neptune and giant sizes, and giant temperature", () => {
    expect(planetLook(1, 250).kind).toBe("rocky");
    expect(planetLook(1, 120).kind).toBe("cold-rocky");
    expect(planetLook(1.3, 700).kind).toBe("hot-rocky");
    // √2 × 1000 K at the substellar point is above basalt's melting range.
    expect(planetLook(1.3, 999).kind).toBe("hot-rocky");
    expect(planetLook(1.3, 1000).kind).toBe("lava");
    expect(planetLook(2.5, 400).kind).toBe("sub-neptune");
    expect(planetLook(5, 300).kind).toBe("neptune");
    expect(planetLook(11, 120).label).toMatch(/ammonia/);
    expect(planetLook(14, 1300).label).toMatch(/alkali/);
    expect(planetLook(12, 1000, 5000).label).toMatch(/brown-dwarf/);
    expect((["lava", "hot-rocky", "rocky", "cold-rocky"] as const).every(hasSurface)).toBe(true);
    expect(hasSurface(planetLook(11, 120).kind)).toBe(false);
    // Airless rock keeps no heat on its night side; giants spread it, less so when hotter.
    expect(planetLook(1, 250).redistribution).toBe(0);
    expect(planetLook(14, 2400).redistribution).toBeLessThan(planetLook(14, 900).redistribution);
    expect(planetLook(1, 250).haze).toBe(0);
    expect(planetLook(14, 900).haze).toBeGreaterThan(0);
  });

  it("counts dense planets above the radius valley as rocky only with a measured mass and radius", () => {
    expect(rockDensityRatio({ ...base, massEarth: 1, radiusEarth: 1 })).toBeCloseTo(1, 6);
    // 55 Cnc e: 8 M⊕ in 1.88 R⊕ is ~80% of Earth-like rock density at that mass.
    const dense = { ...base, massEarth: 8, radiusEarth: 1.88, equilibriumK: 2000 };
    expect(describePlanet(dense, {}).look.kind).toBe("lava");
    // The same radius with a minimum mass, a calculated radius or a low density stays a sub-Neptune.
    expect(describePlanet({ ...dense, massKind: "minimum" }, {}).look.kind).toBe("sub-neptune");
    expect(describePlanet({ ...dense, radiusCalculated: true }, {}).look.kind).toBe("sub-neptune");
    expect(describePlanet({ ...dense, massEarth: 4 }, {}).look.kind).toBe("sub-neptune");
  });
});

describe("per-planet variety", () => {
  it("gives the same planet the same look and different planets different ones", () => {
    expect(planetSeed("Kepler-21 b")).toBe(planetSeed("Kepler-21 b"));
    expect(planetSeed("Kepler-21 b")).not.toBe(planetSeed("Kepler-21 c"));
    const a = planetLook(11, 120, undefined, undefined, planetSeed("HD 1 b"));
    expect(planetLook(11, 120, undefined, undefined, planetSeed("HD 1 b"))).toEqual(a);
    const looks = ["b", "c", "d", "e", "f", "g"].map((letter) => planetLook(11, 120, undefined, undefined, planetSeed(`HD 1 ${letter}`)));
    expect(new Set(looks.map((look) => look.base.map((c) => c.toFixed(4)).join())).size).toBeGreaterThan(3);
    expect(new Set(looks.map((look) => look.bands)).size).toBeGreaterThan(1);
    // Variation stays within the class: every ammonia giant is banded, bright and has a cloud deck.
    for (const look of looks) {
      expect(look.clouds).toBe(true);
      expect(look.banded).toBeGreaterThanOrEqual(0.55);
    }
  });
});

describe("thermal glow", () => {
  it("matches the CIE blackbody colour with three Planck samples", () => {
    for (const t of [3000, 5772]) {
      const fit = blackbodyRadianceRgb(t);
      const peak = Math.max(...fit);
      const exact = blackbodyLinearRgb(t);
      // Within the documented fit error (14% at worst, in green).
      fit.forEach((c, i) => expect(Math.abs(c / peak / exact[i] - 1)).toBeLessThan(0.15));
    }
  });

  it("follows the local temperature profile", () => {
    expect(localTemperature(1000, 1, 0)).toBeCloseTo(1000, 6);
    expect(localTemperature(1000, -0.5, 0)).toBe(0);
    // Full redistribution: T_eq = T_ss / √2 everywhere.
    expect(localTemperature(1000 * Math.SQRT2, 1, 1)).toBeCloseTo(1000, 6);
    expect(localTemperature(1000 * Math.SQRT2, -1, 1)).toBeCloseTo(1000, 6);
  });

  it("makes a lava world's dayside outshine its reflected light, and leaves cool planets dark", () => {
    // Kepler-21 b: T_eq 2015 K around a 6305 K star; reflected red at the substellar point for albedo 0.1 is 0.1 × 1.6 × (star's red / peak).
    const lava = thermalModel(2015, 6305);
    expect(lava).not.toBeNull();
    const reflectedRed = 0.1 * 1.6 * blackbodyLinearRgb(6305)[0];
    const day = thermalEmission(lava!, localTemperature(lava!.substellarK, 1, 0));
    expect(day[0]).toBeGreaterThan(reflectedRed);
    expect(day[0]).toBeGreaterThan(day[1]);
    expect(day[1]).toBeGreaterThan(day[2]);
    expect(Math.max(...thermalEmission(lava!, localTemperature(lava!.substellarK, -1, 0)))).toBeLessThan(1e-20);
    // A 1000 K hot Jupiter glows at under 1% of its reflected light; a temperate planet not at all.
    const warm = thermalModel(1000, 5772)!;
    expect(thermalEmission(warm, localTemperature(warm.substellarK, 1, 0.5))[0]).toBeLessThan(0.01 * reflectedRed);
    const temperate = thermalModel(280, 5772)!;
    expect(thermalEmission(temperate, temperate.substellarK)[0]).toBeLessThan(1e-12);
    expect(thermalModel(undefined, 5772)).toBeNull();
  });

  it("scales a landing's ground glow against the descent's own starlight", () => {
    // Rock at the star's own temperature, with no dilution, would shine like a white ground lit
    // by the light: intensity × colour / π per channel.
    const light = [1.3, 0.95, 0.6];
    const model = groundThermalModel(1500, 4500, light)!;
    const dilution = 4 * (1500 / 4500) ** 4;
    thermalEmission(model, 4500).forEach((channel, i) => expect(channel * dilution).toBeCloseTo((3.1 / Math.PI) * light[i], 6));
    expect(model.substellarK).toBeCloseTo(Math.SQRT2 * 1500, 6);
    // The glow of molten rock is orange-red: red above green above blue.
    const [r, g, b] = thermalEmission(model, 1600);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(groundThermalModel(undefined, 4500, light)).toBeNull();
  });
});
