import { describe, expect, it } from "vitest";
import type { SStarOrbit } from "../../data/deep/blackHoles";
import { skyBasis } from "../../data/deep/blackHoles";
import { J2000_JD } from "../stars/keplerOrbit";
import { ARCSEC_PER_RADIAN, binaryElements, julianYear, orbitNormal, sStarAppearance, sStarLoop, sStarOffset, sStarPath } from "./sStarOrbits";

// Gillessen et al. 2017, Table 3.
const S2: SStarOrbit = {
  name: "S2", aArcsec: 0.1255, e: 0.8839, iDeg: 134.18, nodeDeg: 226.94, periDeg: 65.51,
  tPeriYear: 2002.33, periodYear: 16.0, type: "early", kMag: 13.95,
};
const SGR_A = { ra: 266.4168371, dec: -29.0078106, distancePc: 8277 };
const AU_PER_PC = 206_264.806;
const jdOf = (year: number) => J2000_JD + (year - 2000) * 365.25;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("S-star orbits", () => {
  const basis = skyBasis(SGR_A.ra, SGR_A.dec);
  const path = sStarPath(S2, basis, SGR_A.distancePc);
  const at = (year: number) => {
    const p = [0, 0, 0];
    sStarOffset(path, jdOf(year), p);
    return p;
  };

  it("uses an orthonormal sky basis pointing at the black hole", () => {
    for (const v of [basis.north, basis.east, basis.away]) expect(Math.hypot(...v)).toBeCloseTo(1, 12);
    expect(dot(basis.north, basis.east)).toBeCloseTo(0, 12);
    expect(dot(basis.north, basis.away)).toBeCloseTo(0, 12);
    expect(dot(basis.east, basis.away)).toBeCloseTo(0, 12);
  });

  it("puts S2 about 120 AU from Sagittarius A* at pericentre (GRAVITY 2018)", () => {
    expect(julianYear(jdOf(2002.33))).toBeCloseTo(2002.33, 9);
    const peri = Math.hypot(...at(2002.33)) * AU_PER_PC;
    expect(peri).toBeCloseTo(S2.aArcsec * SGR_A.distancePc * (1 - S2.e), 3);
    expect(peri).toBeGreaterThan(115);
    expect(peri).toBeLessThan(125);
    // One period later it is back.
    const again = at(2018.33), first = at(2002.33);
    expect(Math.hypot(again[0] - first[0], again[1] - first[1], again[2] - first[2]) * AU_PER_PC).toBeLessThan(0.01);
  });

  it("recedes before pericentre and approaches after, as S2's radial velocity did in 2018", () => {
    // Line-of-sight velocity (positive: receding) a few weeks before and after pericentre.
    const recession = (year: number) => dot(at(year + 0.001), basis.away) - dot(at(year - 0.001), basis.away);
    expect(recession(2018.33 - 0.05)).toBeGreaterThan(0);
    expect(recession(2018.33 + 0.15)).toBeLessThan(0);
  });

  it("moves clockwise on the sky (i > 90°)", () => {
    const sky = (p: number[]) => [dot(p, basis.east), dot(p, basis.north)];
    const [e1, n1] = sky(at(2010)), [e2, n2] = sky(at(2010.5));
    // Position angle (east of north) decreases for clockwise motion.
    const angle = (e: number, n: number) => Math.atan2(e, n);
    let change = angle(e2, n2) - angle(e1, n1);
    if (change > Math.PI) change -= 2 * Math.PI;
    if (change < -Math.PI) change += 2 * Math.PI;
    expect(change).toBeLessThan(0);
  });

  it("draws the orbit as a closed loop through pericentre and apocentre", () => {
    const loop = sStarLoop(path, 360);
    const radii = Array.from({ length: 360 }, (_, i) => Math.hypot(loop[i * 3], loop[i * 3 + 1], loop[i * 3 + 2]) * AU_PER_PC);
    const a = (S2.aArcsec / ARCSEC_PER_RADIAN) * SGR_A.distancePc * AU_PER_PC;
    expect(Math.min(...radii)).toBeCloseTo(a * (1 - S2.e), 1);
    expect(Math.max(...radii)).toBeCloseTo(a * (1 + S2.e), 0);
  });

  it("estimates S2 as a bright, hot star", () => {
    const look = sStarAppearance(S2, SGR_A.distancePc);
    expect(look.absMagV).toBeGreaterThan(-5);
    expect(look.absMagV).toBeLessThan(-3);
    expect(look.temperatureK).toBeGreaterThan(20_000);
  });

  it("has its angular momentum pointing away from us for a clockwise orbit", () => {
    // n · away = −cos i: away from us when i > 90°.
    expect(dot(orbitNormal(path), basis.away)).toBeCloseTo(-Math.cos((S2.iDeg * Math.PI) / 180), 6);
  });
});

describe("stellar-mass black-hole companions", () => {
  // Gaia BH1 (El-Badry et al. 2023, Table 1): its companion's orbit relative to the black hole.
  const orbit = { periodDays: 185.59, e: 0.451, iDeg: 126.6, nodeDeg: 97.8, periDeg: 12.8, tPeriJd: 2457389.0 - 1.1, aAu: 1.3966 };
  const distancePc = 477;
  const basis = skyBasis(262.1712073, -0.581092);
  const path = sStarPath(binaryElements(orbit, distancePc), basis, distancePc);
  const separationAu = (jd: number) => {
    const p = [0, 0, 0];
    sStarOffset(path, jd, p);
    return Math.hypot(p[0], p[1], p[2]) * AU_PER_PC;
  };

  it("closes in to a(1 − e) at periastron and repeats every 185.59 days", () => {
    expect(separationAu(orbit.tPeriJd!)).toBeCloseTo(orbit.aAu * (1 - orbit.e), 4);
    expect(separationAu(orbit.tPeriJd! + orbit.periodDays / 2)).toBeCloseTo(orbit.aAu * (1 + orbit.e), 4);
    expect(separationAu(orbit.tPeriJd! + 3 * orbit.periodDays)).toBeCloseTo(orbit.aAu * (1 - orbit.e), 4);
  });

  it("places an orbit without a periastron time at J2000", () => {
    expect(binaryElements({ ...orbit, tPeriJd: null }, distancePc).tPeriYear).toBe(2000);
    expect(binaryElements(orbit, distancePc).tPeriYear).toBeCloseTo(julianYear(orbit.tPeriJd!), 9);
  });
});
