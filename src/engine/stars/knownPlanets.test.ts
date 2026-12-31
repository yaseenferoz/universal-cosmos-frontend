import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseExoplanetFile, type PlanetarySystem } from "../../data/stars/exoplanets";
import { OBSERVED_EXOPLANETS } from "../../data/stars/observedExoplanets";
import { solarPlanetarySystem } from "../../data/stars/solarSystemPlanets";
import { describePlanet, glowExposure, hasSurface, thermalEmission, thermalModel } from "./planetAppearance";
import { exoplanetLanding } from "./exoplanetLanding";

const data = parseExoplanetFile(JSON.parse(readFileSync(new URL("../../../public/stars/exoplanets.json", import.meta.url), "utf8")), 200_000);
const systems: PlanetarySystem[] = [
  ...[...data.matched.entries()].map(([star, s]) => ({ ...s, star, inHyg: true })),
  ...data.appended.map((h) => ({ ...h.system, star: -1, inHyg: false })),
];
function find(name: string): { system: PlanetarySystem; index: number } {
  for (const system of systems) {
    const index = system.planets.findIndex((p) => p.name === name);
    if (index >= 0) return { system, index };
  }
  throw new Error(`${name} not in the bundle`);
}
const describe_ = (name: string) => {
  const { system, index } = find(name);
  return describePlanet(system.planets[index], system);
};

describe("known planets drawn from what is measured", () => {
  it("lists only planets that are in the archive bundle, each with a citation", () => {
    for (const [name, observation] of Object.entries(OBSERVED_EXOPLANETS)) {
      expect(() => find(name), name).not.toThrow();
      expect(observation.reference).toMatch(/\d{4}/);
    }
  });

  it("gives Kepler-452 b an atmosphere: a temperate world at the habitable zone's inner edge", () => {
    const planet = describe_("Kepler-452 b");
    expect(planet.atmosphere?.retention).toBe("kept");
    expect(planet.atmosphere?.climate).toBe("temperate");
    expect(planet.look.kind).toBe("temperate");
    expect(planet.look.cloudCover).toBeGreaterThan(0.3);
    expect(planet.look.haze).toBeGreaterThan(0.1);
    expect(planet.look.craters).toBeLessThan(0.2);
    expect(planet.observation?.reference).toMatch(/Jenkins et al\. 2015/);
    const { system, index } = find("Kepler-452 b");
    const landing = exoplanetLanding(system, index);
    expect(landing.descriptor.environment.skyColor).not.toBe("#000000");
    expect(landing.descriptor.descentAtmosphere?.surfacePressurePa).toBeCloseTo(101_325);
  });

  it("keeps the rocky planets JWST and Spitzer measured as airless bare", () => {
    for (const name of ["LHS 3844 b", "TRAPPIST-1 b", "TRAPPIST-1 c", "GJ 1132 b", "GJ 486 b", "TOI-1685 b", "LTT 1445 A b"]) {
      const planet = describe_(name);
      expect(planet.look.atmosphere, name).toBe("none");
      expect(planet.look.cloudCover, name).toBe(0);
      expect(planet.look.label, name).toMatch(/measured/);
    }
    // The shoreline agrees for the M-dwarf planets: their stars' X-rays and UV strip the air.
    expect(describe_("LHS 3844 b").atmosphere?.retention).toBe("lost");
    expect(describe_("TRAPPIST-1 b").atmosphere?.retention).toBe("lost");
  });

  it("draws 55 Cnc e's lava under the atmosphere JWST suggests", () => {
    const planet = describe_("55 Cnc e");
    expect(planet.look.kind).toBe("lava");
    expect(planet.look.atmosphere).toBe("thick");
    expect(planet.look.haze).toBeGreaterThan(0.2);
  });

  it("uses measured albedos: HD 189733 b deep blue, TrES-2 b near black, LTT 9779 b bright", () => {
    const blue = describe_("HD 189733 b").look.base;
    expect(blue[2]).toBeGreaterThan(3 * blue[0]);
    expect(blue[2]).toBeGreaterThan(3 * blue[1]);
    expect(Math.max(...describe_("TrES-2 b").look.base)).toBeLessThan(0.05);
    expect(Math.min(...describe_("LTT 9779 b").look.base)).toBeGreaterThan(0.9);
    expect(describe_("HD 189733 b").look.label).toMatch(/blue/);
  });

  it("lets young imaged giants glow with their measured heat, not their star's", () => {
    const hr = describe_("HR 8799 b");
    expect(hr.effectiveK).toBe(1200);
    expect(hr.equilibriumK).toBeLessThan(60);
    expect(hr.look.internalK).toBeGreaterThan(1150);
    expect(hr.look.label).toMatch(/own heat/);
    // Exposed for its glow, it keeps the deep orange-red of 1200 K instead of clipping to white.
    const thermal = thermalModel(hr.equilibriumK, find("HR 8799 b").system.temperatureK ?? 7200);
    if (!thermal) throw new Error("no thermal model");
    const exposure = glowExposure(hr.look, thermal);
    expect(exposure).toBeLessThan(0.2);
    const [r, g, b] = thermalEmission(thermal, hr.look.internalK).map((c) => c * exposure);
    expect(r).toBeCloseTo(0.8, 1);
    expect(g).toBeLessThan(0.2 * r);
    expect(b).toBeLessThan(0.01);
    // Planets lit by their star keep the reflected-light exposure.
    expect(glowExposure(describe_("HD 189733 b").look, thermal)).toBe(1);
    // 51 Eri b has no published radius or mass in the composite table: drawn as a giant.
    const eri = describe_("51 Eri b");
    expect(eri.size.from).toBe("assumed-giant");
    expect(eri.look.kind).toBe("giant");
    // Transiting planets' temperatures are equilibrium ones, even when the archive's values disagree.
    expect(describe_("Kepler-1492 b").look.internalK).toBe(0);
    expect(describe_("HD 189733 b").look.internalK).toBe(0);
  });

  it("matches the Solar System: Venus past the runaway limit, Earth temperate, Mars on the shoreline", () => {
    const solar = solarPlanetarySystem();
    const look = (name: string) => describePlanet(solar.planets.find((p) => p.name === name)!, solar);
    expect(look("Venus").look.kind).toBe("greenhouse");
    expect(look("Earth").look.kind).toBe("temperate");
    expect(look("Earth").look.cloudCover).toBe(0); // its measured colour already includes clouds
    expect(look("Mars").atmosphere?.retention).toBe("thin");
    expect(look("Mercury").atmosphere?.retention).toBe("lost");
    expect(hasSurface(look("Venus").look.kind)).toBe(true);
  });

  it("does not draw every small planet the same way", () => {
    const counts = new Map<string, number>();
    for (const system of systems)
      for (const planet of system.planets) {
        const d = describePlanet(planet, system);
        if (d.look.atmosphere === "envelope") continue;
        const key = `${d.look.kind}/${d.look.atmosphere}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    expect(counts.get("temperate/thick") ?? 0).toBeGreaterThan(10);
    expect(counts.get("greenhouse/thick") ?? 0).toBeGreaterThan(10);
    expect(counts.get("hot-rocky/none") ?? 0).toBeGreaterThan(50);
    expect(counts.size).toBeGreaterThanOrEqual(7);
  });
});
