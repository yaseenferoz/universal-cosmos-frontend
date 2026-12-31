import { describe, expect, it } from "vitest";
import type { PlanetarySystem } from "../../data/stars/exoplanets";
import type { StarCatalog, StarNames } from "../../data/stars/starCatalog";
import {
  companionSeparationAu, hillSeparated, MAX_HOST_MASS, imaginedHost, imaginedSystem, imaginePlanets, mainSequenceMass, orbitLimits,
  smallPlanetRadius, systemFor, type ImaginedHost,
} from "./imaginedSystems";
import { describePlanet } from "./planetAppearance";

const AU_PER_PC = 206_264.806;

/** A small catalogue: [x, y, z (pc), absolute V, B−V] per star; index 0 is the Sun. */
function catalogOf(stars: [number, number, number, number, number][], names: [number, StarNames][] = [], systems: [number, PlanetarySystem][] = []): StarCatalog {
  const count = stars.length;
  return {
    count, hygCount: count, attribution: "test", license: "test", exoplanets: null, proceduralStart: count, procedural: new Map(), gaia: new Map(),
    positions: Float64Array.from(stars.flatMap(([x, y, z]) => [x, y, z])),
    absMag: Float32Array.from(stars.map((s) => s[3])),
    colorIndex: Float32Array.from(stars.map((s) => s[4])),
    hip: new Int32Array(count), temperatureK: new Float32Array(count).fill(Number.NaN), radiusSolar: new Float32Array(count).fill(Number.NaN),
    names: new Map(names), systems: new Map(systems),
  };
}

const SUN_LIKE: ImaginedHost = imaginedHost(4.83, 0.65);

describe("imagined planetary systems: the host", () => {
  it("follows the main-sequence mass–luminosity relation, its pieces meeting within 1%", () => {
    expect(mainSequenceMass(1)).toBeCloseTo(1, 6);
    for (const edge of [0.033, 16]) {
      const below = mainSequenceMass(edge * 0.9999), above = mainSequenceMass(edge * 1.0001);
      expect(Math.abs(above / below - 1)).toBeLessThan(0.01);
    }
    expect(mainSequenceMass(25)).toBeGreaterThan(2);
    expect(mainSequenceMass(0.005)).toBeLessThan(0.3);
  });

  it("tells dwarfs, giants and white dwarfs apart from magnitude and colour", () => {
    expect(SUN_LIKE.stage).toBe("main-sequence");
    expect(SUN_LIKE.massSolar).toBeGreaterThan(0.85);
    expect(SUN_LIKE.massSolar).toBeLessThan(1.2);
    expect(imaginedHost(-0.3, 1.23).stage).toBe("giant"); // Arcturus-like
    expect(imaginedHost(11.2, 0).stage).toBe("white-dwarf");
    expect(imaginedHost(1.4, 0).stage).toBe("main-sequence"); // Sirius-like
    const betelgeuse = imaginedHost(-5.47, 1.85);
    expect(betelgeuse.stage).toBe("supergiant");
    expect(betelgeuse.massSolar).toBeGreaterThan(MAX_HOST_MASS);
    expect(imaginedHost(-8.4, 0.09).massSolar).toBeGreaterThan(MAX_HOST_MASS); // Deneb-like
  });

  it("puts the snow line near 2.7 AU for the Sun and keeps orbits clear of a companion", () => {
    const limits = orbitLimits(SUN_LIKE);
    expect(limits.snowLineAu).toBeGreaterThan(2.3);
    expect(limits.snowLineAu).toBeLessThan(3.2);
    expect(limits.innerAu).toBeLessThan(0.05);
    expect(orbitLimits(SUN_LIKE, 20).outerAu).toBeCloseTo(5, 6);
    // Giants and white dwarfs have lost their inner planets.
    expect(orbitLimits(imaginedHost(-0.3, 1.23)).innerAu).toBeGreaterThanOrEqual(0.5);
    expect(orbitLimits(imaginedHost(11.2, 0)).innerAu).toBeGreaterThanOrEqual(3);
  });
});

describe("imagined planetary systems: the planets", () => {
  const limits = orbitLimits(SUN_LIKE);
  const systems = Array.from({ length: 400 }, (_, i) => imaginePlanets(SUN_LIKE, limits, (i + 0.5) / 400));

  it("is the same system for the same seed", () => {
    expect(imaginePlanets(SUN_LIKE, limits, 0.25)).toEqual(imaginePlanets(SUN_LIKE, limits, 0.25));
  });

  it("places every planet within the limits, innermost first, on Hill-stable orbits", () => {
    for (const planets of systems) {
      expect(planets.length).toBeGreaterThan(0);
      planets.forEach((planet, i) => {
        expect(planet.semiMajorAxisAu).toBeGreaterThan(limits.innerAu);
        expect(planet.semiMajorAxisAu * (1 + planet.eccentricity)).toBeLessThanOrEqual(limits.outerAu);
        expect(planet.eccentricity).toBeGreaterThanOrEqual(0);
        expect(planet.eccentricity).toBeLessThan(0.51);
        if (i > 0) expect(hillSeparated(planets[i - 1], planet, SUN_LIKE.massSolar)).toBe(true);
      });
    }
  });

  it("varies like known systems: compact inner systems, cold giants, a mean of a few planets", () => {
    const counts = systems.map((planets) => planets.length);
    const mean = counts.reduce((sum, n) => sum + n, 0) / counts.length;
    expect(mean).toBeGreaterThan(1.5);
    expect(mean).toBeLessThan(6);
    const withGiants = systems.filter((planets) => planets.some((p) => p.massEarth > 50 && p.semiMajorAxisAu > 1)).length / systems.length;
    expect(withGiants).toBeGreaterThan(0.04);
    expect(withGiants).toBeLessThan(0.3);
    const compact = systems.filter((planets) => planets.filter((p) => p.semiMajorAxisAu < 0.5).length >= 2).length / systems.length;
    expect(compact).toBeGreaterThan(0.25);
    const kinds = new Set(systems.flat().map((planet, i) => describePlanet({
      name: `p${i}`, semiMajorAxisAu: planet.semiMajorAxisAu, semiMajorAxisCalculated: false, radiusEarth: planet.radiusEarth,
      radiusCalculated: false, massEarth: planet.massEarth, massKind: "mass", equilibriumCalculated: true, method: "Imagined",
      transiting: false, controversial: false,
    }, { temperatureK: SUN_LIKE.temperatureK, radiusSolar: SUN_LIKE.radiusSolar }).look.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(5);
  });

  it("gives small, strongly irradiated planets bare rock (photoevaporation)", () => {
    for (const planet of systems.flat()) {
      const insolation = SUN_LIKE.luminositySolar / planet.semiMajorAxisAu ** 2;
      if (planet.massEarth < 10 && insolation > 100 * (planet.massEarth / 5) ** 2)
        expect(planet.radiusEarth).toBeCloseTo(planet.massEarth ** 0.27, 6);
    }
  });

  it("sizes planets with published mass–radius relations", () => {
    expect(smallPlanetRadius(1, 0, 1)).toBeCloseTo(1, 6);
    // A Neptune: 17 Earth masses with a 15% envelope, far out.
    const neptune = smallPlanetRadius(17, 0.15, 0.001);
    expect(neptune).toBeGreaterThan(3.3);
    expect(neptune).toBeLessThan(4.3);
    // A typical sub-Neptune: a few Earth masses with a 2% envelope.
    const subNeptune = smallPlanetRadius(6, 0.02, 30);
    expect(subNeptune).toBeGreaterThan(2);
    expect(subNeptune).toBeLessThan(3.2);
  });

  it("keeps neighbours at least 8 mutual Hill radii apart", () => {
    const earth = { semiMajorAxisAu: 1, eccentricity: 0, massEarth: 1 };
    expect(hillSeparated(earth, { ...earth, semiMajorAxisAu: 1.05 }, 1)).toBe(false);
    expect(hillSeparated(earth, { ...earth, semiMajorAxisAu: 1.2 }, 1)).toBe(true);
    // Crossing orbits never count as separated.
    expect(hillSeparated(earth, { semiMajorAxisAu: 2, eccentricity: 0.6, massEarth: 1 }, 1)).toBe(false);
  });
});

describe("imagined planetary systems in the catalogue", () => {
  const known: PlanetarySystem = { host: "Known", otherHostNames: [], star: 2, inHyg: true, temperatureEstimated: false, planets: [] };
  // The Sun, a Sun-like star at 10 pc, a known host, and a pair 20 AU apart on the sky at 10 pc.
  const pairOffset = (20 / AU_PER_PC / 10) * 10;
  const catalog = catalogOf([
    [0, 0, 0, 4.83, 0.65], [10, 0, 0, 4.83, 0.65], [0, 10, 0, 4.83, 0.65],
    [0, 0, 10, 4.83, 0.65], [pairOffset, 0, 10, 5.5, 0.8],
  ], [[4, { primary: 3 }]], [[2, known]]);

  it("never imagines planets for the Sun, a star with known planets or a future supernova", () => {
    expect(imaginedSystem(catalog, 0)).toBeNull();
    expect(imaginedSystem(catalog, 2)).toBeNull();
    expect(imaginedSystem(catalogOf([[0, 0, 0, 4.83, 0.65], [150, 0, 0, -5.47, 1.85]]), 1)).toBeNull();
    expect(systemFor(catalog, 2, true)).toBe(known);
  });

  it("labels imagined planets, keeps them out of the catalogue and returns the same system each time", () => {
    const system = imaginedSystem(catalog, 1);
    expect(system).not.toBeNull();
    expect(system!.imagined).toBe(true);
    expect(system!.planets.every((planet) => planet.name.endsWith("(imagined)") && planet.method === "Imagined")).toBe(true);
    expect(catalog.systems.has(1)).toBe(false);
    expect(imaginedSystem(catalog, 1)).toBe(system);
    expect(systemFor(catalog, 1, false)).toBeUndefined();
    expect(systemFor(catalog, 1, true)).toBe(system);
  });

  it("keeps orbits within a quarter of a catalogued companion's projected separation", () => {
    expect(companionSeparationAu(catalog, 3)).toBeCloseTo(20, 1);
    expect(companionSeparationAu(catalog, 4)).toBeCloseTo(20, 1);
    expect(companionSeparationAu(catalog, 1)).toBeUndefined();
    for (const star of [3, 4]) {
      const system = imaginedSystem(catalog, star);
      for (const planet of system?.planets ?? []) expect(planet.semiMajorAxisAu! * (1 + planet.eccentricity!)).toBeLessThanOrEqual(5.001);
    }
  });

  it("puts a system's planets in nearly one plane", () => {
    const planets = imaginedSystem(catalog, 1)!.planets;
    const inclinations = planets.map((planet) => planet.inclinationDeg!);
    expect(Math.max(...inclinations) - Math.min(...inclinations)).toBeLessThan(15);
  });
});
