import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lightCylinderKm, parsePulsarFile } from "./pulsars";
import {
  apparentRadiusKm, emissionRadiusKm, MAX_EMISSION_FRACTION, openFieldBeamRad, polarCapDeg, pulsarGeometry, RADIO_QUIET_MISS_DEG,
  rhoFromPulseWidthDeg, surfaceRedshift, visibleSurfaceFraction,
} from "./pulsarGeometry";

const catalog = parsePulsarFile(JSON.parse(readFileSync(new URL("../../../public/deep/pulsars.json", import.meta.url), "utf8")));
const named = (name: string) => catalog.pulsars.find((p) => p.names.includes(name))!;
const RAD = Math.PI / 180;

describe("pulsar beam geometry", () => {
  it("fans the open field lines out to 1.5 √(r/R_LC) for small angles, and inverts that", () => {
    expect(openFieldBeamRad(10, 1e6)).toBeCloseTo(1.5 * Math.sqrt(1e-5), 7);
    for (const rho of [0.05, 0.3, 1.0, 1.2]) expect(openFieldBeamRad(emissionRadiusKm(rho, 5000), 5000)).toBeCloseTo(rho, 9);
    // The last open line at half the light cylinder points 45° + atan(½) from the axis.
    expect(openFieldBeamRad(0.5, 1) / RAD).toBeCloseTo(45 + Math.atan(0.5) / RAD, 9);
  });

  it("puts Rankin's beams about 190 km from the centre, whatever the period", () => {
    for (const name of ["CP 1919", "Vela Pulsar", "PSR J0901-4046"]) {
      const g = pulsarGeometry(named(name));
      expect(g.rhoFrom === "Rankin" || g.rhoFrom === "pulse width").toBe(true);
      if (g.rhoFrom === "Rankin") expect(g.emissionRadiusKm).toBeGreaterThan(180);
      if (g.rhoFrom === "Rankin") expect(g.emissionRadiusKm).toBeLessThan(200);
    }
  });

  it("caps millisecond pulsars' beams where emission would reach half the light cylinder", () => {
    const fastest = pulsarGeometry(named("PSR J1748-2446ad"));
    expect(fastest.rhoFrom).toBe("light cylinder");
    expect(fastest.emissionRadiusKm).toBeCloseTo(lightCylinderKm(named("PSR J1748-2446ad")) * MAX_EMISSION_FRACTION, 6);
    expect(fastest.rhoDeg).toBeCloseTo(45 + Math.atan(0.5) / RAD, 6);
  });

  it("recovers the beam width from a pulse width (Gil et al. 1984)", () => {
    // An orthogonal rotator seen edge-on: the beam half-width is half the pulse width.
    expect(rhoFromPulseWidthDeg(90, 90, 20)).toBeCloseTo(10, 9);
    // A pulse whose edge just grazes the beam: W = 0 gives ρ = |β|.
    expect(rhoFromPulseWidthDeg(40, 47, 0)).toBeCloseTo(7, 9);
  });

  it("uses the measured pulse width where α and β are measured, and the beam reaches us", () => {
    const measured = catalog.pulsars.map(pulsarGeometry).filter((g) => g.rhoFrom === "pulse width");
    expect(measured.length).toBeGreaterThan(100);
    for (const g of measured) expect(g.rhoDeg).toBeGreaterThan(g.closestApproachDeg);
    for (const p of catalog.pulsars) {
      const g = pulsarGeometry(p);
      if (g.sweepsSun) expect(g.closestApproachDeg).toBeLessThan(g.rhoDeg);
      expect(g.zetaDeg).toBeGreaterThanOrEqual(0);
      expect(g.zetaDeg).toBeLessThanOrEqual(180);
    }
  });

  it("takes the Crab's and Vela's spin axes from their X-ray tori", () => {
    const crab = pulsarGeometry(named("Crab Pulsar")), vela = pulsarGeometry(named("Vela Pulsar"));
    expect(crab.zetaDeg).toBe(61.3);
    expect(crab.axisPositionAngleDeg).toBe(124);
    expect(vela.zetaDeg).toBe(63.6);
    // No measured inclination: the beam centre is drawn crossing our line of sight.
    expect(crab.betaDeg).toBe(0);
    expect(crab.sweepsSun).toBe(true);
  });

  it("draws radio-quiet pulsars' radio beams missing us, and none for thermal neutron stars", () => {
    const quiet = catalog.pulsars.filter((p) => p.radioQuiet && p.kind === "radio-quiet");
    expect(quiet.length).toBeGreaterThan(10);
    for (const p of quiet) {
      const g = pulsarGeometry(p);
      expect(g.sweepsSun).toBe(false);
      if (p.impactAngleDeg === null) expect(Math.abs(g.betaDeg)).toBeCloseTo(g.rhoDeg + RADIO_QUIET_MISS_DEG, 6);
    }
    expect(pulsarGeometry(named("RX J1856.5-3754")).radioBeam).toBe(false);
  });

  it("sizes the polar caps from the light cylinder: θ = asin √(R/R_LC)", () => {
    expect(polarCapDeg(named("Crab Pulsar"))).toBeCloseTo(Math.asin(Math.sqrt(12 / 1593.6)) / RAD, 1);
    expect(polarCapDeg({ spinHz: 1 })).toBeLessThan(1);
  });
});

describe("neutron-star light bending (1.4 solar masses, 12 km)", () => {
  it("looks 14.8 km in radius and shows about three-quarters of its surface at once", () => {
    expect(apparentRadiusKm()).toBeCloseTo(14.82, 2);
    expect(visibleSurfaceFraction()).toBeGreaterThan(0.75);
    expect(visibleSurfaceFraction()).toBeLessThan(0.77);
    expect(surfaceRedshift()).toBeCloseTo(0.235, 3);
  });
});
