import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePulsarFile, type Pulsar } from "./pulsars";
import {
  binaryModel, companionMassFor, companionRadiusKm, eccentricAnomaly, massFunction, orbitState, perifocalBasis, totalMassFromAdvance,
} from "./pulsarOrbit";

const catalog = parsePulsarFile(JSON.parse(readFileSync(new URL("../../../public/deep/pulsars.json", import.meta.url), "utf8")));
const find = (name: string): Pulsar => {
  const pulsar = catalog.pulsars.find((p) => p.names.includes(name));
  if (!pulsar) throw new Error(`${name} not found`);
  return pulsar;
};
const model = (name: string) => {
  const found = binaryModel(find(name));
  if (!found) throw new Error(`${name} has no orbit`);
  return found;
};

describe("binary pulsar orbits", () => {
  it("weigh the Hulse–Taylor pulsar's system by its periastron advance", () => {
    const hulseTaylor = model("Hulse–Taylor pulsar");
    expect(massFunction(2.341782, 0.322997448918)).toBeCloseTo(0.1322, 3);
    expect(totalMassFromAdvance(4.226585, 0.322997448918, 0.617134)).toBeCloseTo(2.8285, 3);
    expect(hulseTaylor.companion).toBe("neutron star");
    expect(hulseTaylor.companionMassFrom).toBe("periastron advance");
    expect(hulseTaylor.companionMassSolar).toBeCloseTo(1.43, 2);
    // sin i from the mass function: about 45° (47° with the measured masses, Weisberg & Huang 2016).
    expect(hulseTaylor.inclinationFrom).toBe("masses");
    expect(hulseTaylor.inclinationDeg).toBeGreaterThan(43);
    expect(hulseTaylor.inclinationDeg).toBeLessThan(48);
    // About 300 million years to merge (Weisberg & Taylor 2005).
    expect(hulseTaylor.mergerYears).toBeGreaterThan(2.6e8);
    expect(hulseTaylor.mergerYears).toBeLessThan(3.4e8);
  });

  it("use measured masses and inclinations: the Double Pulsar merges in about 85 million years", () => {
    const double = model("Double Pulsar A");
    expect(double.companionMassFrom).toBe("measured");
    expect(double.inclinationFrom).toBe("measured");
    expect(double.separationKm).toBeGreaterThan(8.5e5);
    expect(double.separationKm).toBeLessThan(9.5e5);
    expect(double.mergerYears).toBeGreaterThan(8e7);
    expect(double.mergerYears).toBeLessThan(9.5e7);
    const nearest = model("PSR J0437-4715");
    expect(nearest.companion).toBe("white dwarf");
    expect(nearest.inclinationDeg).toBeCloseTo(137.506, 3);
    expect(nearest.nodeDeg).toBeCloseTo(208.3, 1);
  });

  it("estimate a companion's mass from the mass function where nothing else is known", () => {
    const f = massFunction(11.29119755, 8.68661942256);
    const m2 = companionMassFor(f, 1.4, 1);
    expect((m2 * 1) ** 3 / (1.4 + m2) ** 2).toBeCloseTo(f, 9);
    const assumed = catalog.pulsars.map(binaryModel).filter((m) => m !== null && m.inclinationFrom === "assumed");
    expect(assumed.length).toBeGreaterThan(400);
    for (const m of assumed) expect(m?.companionMassFrom).toBe("mass function");
  });

  it("find PSR B1257+12's companion a planet, and size white dwarfs and black-widow companions", () => {
    expect(model("PSR B1257+12").companion).toBe("planet");
    expect(companionRadiusKm("white dwarf", 0.6, 1.4, 1e6)).toBeGreaterThan(8000);
    expect(companionRadiusKm("white dwarf", 0.6, 1.4, 1e6)).toBeLessThan(9500);
    expect(companionRadiusKm("white dwarf", 0.2, 1.4, 1e6)).toBeGreaterThan(companionRadiusKm("white dwarf", 0.6, 1.4, 1e6));
    // A 0.02 M☉ companion 1.5 R☉ from the pulsar fills a Roche lobe of about 0.17 R☉.
    expect(companionRadiusKm("ultra-light star", 0.02, 1.4, 1.5 * 695_700) / 695_700).toBeCloseTo(0.17, 1);
    expect(companionRadiusKm("neutron star", 1.3, 1.4, 1e6)).toBe(12);
  });
});

describe("orbital motion", () => {
  it("solves Kepler's equation", () => {
    for (const e of [0, 0.3, 0.617, 0.87, 0.97])
      for (const m of [0.1, 1, 2.5, 4, 6]) {
        const E = eccentricAnomaly(m, e);
        expect(E - e * Math.sin(E)).toBeCloseTo(m, 9);
      }
  });

  it("moves the pulsar between periastron and apastron, with the timing delay's line-of-sight distance", () => {
    const hulseTaylor = model("Hulse–Taylor pulsar");
    const e = hulseTaylor.elements.eccentricity, a = hulseTaylor.pulsarAxisKm;
    const t0 = hulseTaylor.elements.periastronMjd ?? 0;
    const at = (mjd: number) => Math.hypot(...orbitState(hulseTaylor, mjd).pulsar);
    expect(at(t0)).toBeCloseTo(a * (1 - e), 0);
    expect(at(t0 + hulseTaylor.elements.periodDays / 2)).toBeCloseTo(a * (1 + e), -1);
    // Along our line of sight: x c [(cos E − e) sin ω + √(1 − e²) sin E cos ω] (the Rømer delay times c).
    const mjd = t0 + 0.07;
    const state = orbitState(hulseTaylor, mjd);
    const E = eccentricAnomaly(2 * Math.PI * state.phase, e), w = (state.periastronDeg * Math.PI) / 180;
    const delay = hulseTaylor.elements.projectedAxisLightSeconds * 299_792.458 * ((Math.cos(E) - e) * Math.sin(w) + Math.sqrt(1 - e * e) * Math.sin(E) * Math.cos(w));
    expect(state.pulsar[2]).toBeCloseTo(delay, 0);
    // The periastron advances 4.23° a year.
    expect(orbitState(hulseTaylor, t0 + 365.25).periastronDeg - hulseTaylor.elements.periastronDeg).toBeCloseTo(4.226585, 5);
  });

  it("keeps the orbit's basis orthonormal", () => {
    const { p, q } = perifocalBasis(47, 292.5);
    const dot = (u: number[], v: number[]) => u.reduce((sum, x, i) => sum + x * v[i], 0);
    expect(dot(p, p)).toBeCloseTo(1, 12);
    expect(dot(q, q)).toBeCloseTo(1, 12);
    expect(dot(p, q)).toBeCloseTo(0, 12);
  });
});
