import { describe, expect, it } from "vitest";
import {
  buildLensTable, CAPTURED, carlsonRF, CRITICAL_IMPACT, deflection, impactParameter, lensReach, shadowAngle, sweptAngle,
} from "./lensing";

/** Brute-force swept angle: midpoint rule on u = u_end (1 − s²), many steps (for checking only). */
function bruteForce(D: number, theta: number): number {
  const uD = 1 / D;
  const q = (uD * uD * (1 - uD)) / Math.sin(theta) ** 2;
  const g = (u: number) => q - u * u + u * u * u;
  const integrate = (from: number, to: number) => {
    // ∫_from^to du/√G with the square-root endpoint at `to` (a turning point or u_D).
    const steps = 400_000;
    let total = 0;
    for (let i = 0; i < steps; i++) {
      const s = (i + 0.5) / steps;
      const u = to - (to - from) * s * s;
      total += (2 * (to - from) * s) / Math.sqrt(Math.max(g(u), 1e-300)) / steps;
    }
    return total;
  };
  if (theta >= Math.PI / 2) return integrate(0, uD);
  let lo = uD, hi = 2 / 3;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (g(mid) > 0) lo = mid;
    else hi = mid;
  }
  return integrate(uD, lo) + integrate(0, lo);
}

describe("Carlson's elliptic integral", () => {
  it("matches published values", () => {
    // Carlson 1995, Numer. Algorithms 10, 13: test values.
    expect(carlsonRF(1, 2, 0)).toBeCloseTo(1.3110287771461, 12);
    expect(carlsonRF(2, 3, 4)).toBeCloseTo(0.58408284167715, 12);
    expect(carlsonRF(1, 1, 1)).toBeCloseTo(1, 14);
  });
});

describe("Schwarzschild light bending", () => {
  it("has a shadow of 45° at 3 Rs and b_c / D far away", () => {
    expect(shadowAngle(3)).toBeCloseTo(Math.PI / 4, 12);
    expect(shadowAngle(1e6) / (CRITICAL_IMPACT / 1e6)).toBeCloseTo(1, 6);
    expect(shadowAngle(1.5)).toBeCloseTo(Math.PI / 2, 9);
  });

  it("captures rays inside the shadow and lets the rest escape", () => {
    for (const D of [2, 10, 400, 1e6]) {
      const edge = shadowAngle(D);
      expect(sweptAngle(D, edge * (1 - 1e-6))).toBe(CAPTURED);
      expect(sweptAngle(D, edge * (1 + 1e-6))).toBeGreaterThan(Math.PI);
    }
    // Straight at the black hole: captured; straight away from it: no bending.
    expect(sweptAngle(10, 0)).toBe(CAPTURED);
    expect(sweptAngle(10, Math.PI)).toBe(0);
  });

  it("agrees with brute-force integration, inward and outward", () => {
    for (const [D, theta] of [[10, 0.4], [10, 1.2], [10, 2.0], [3, 0.9], [2, 2.6], [50, 0.06], [50, 1.5707]]) {
      expect(sweptAngle(D, theta)).toBeCloseTo(bruteForce(D, theta), 4);
    }
  });

  it("bends light by 2/b + 15π/(16 b²) in the weak field", () => {
    const D = 1e7;
    for (const b of [200, 1000, 5000]) {
      const theta = Math.asin((b * Math.sqrt(1 - 1 / D)) / D);
      expect(impactParameter(D, theta)).toBeCloseTo(b, 6);
      const expected = 2 / b + (15 * Math.PI) / (16 * b * b);
      expect(deflection(D, theta) / expected).toBeCloseTo(1, 3);
    }
  });

  it("diverges logarithmically at the photon sphere (Bozza 2002)", () => {
    const D = 1e9;
    for (const excess of [1e-3, 1e-4]) {
      const b = CRITICAL_IMPACT * (1 + excess);
      const theta = Math.asin((b * Math.sqrt(1 - 1 / D)) / D);
      const strongField = -Math.log(excess) + Math.log(216 * (7 - 4 * Math.sqrt(3))) - Math.PI;
      expect(deflection(D, theta)).toBeCloseTo(strongField, 2);
    }
  });

  it("is continuous across the sideways ray", () => {
    for (const D of [2.5, 20]) {
      const below = sweptAngle(D, Math.PI / 2 - 1e-7), above = sweptAngle(D, Math.PI / 2 + 1e-7);
      expect(Math.abs(below - above)).toBeLessThan(1e-4);
    }
  });
});

describe("lens table", () => {
  it("decreases away from the shadow and reaches the whole sky close in", () => {
    const table = buildLensTable(40, 900, 512);
    expect(table.shadow).toBeCloseTo(shadowAngle(40), 12);
    expect(table.reach).toBe(Math.PI);
    for (let i = 1; i < table.values.length; i++) expect(table.values[i]).toBeLessThanOrEqual(table.values[i - 1] + 1e-6);
    expect(table.values[table.values.length - 1]).toBeCloseTo(0, 6);
  });

  it("covers only the visibly bent part of the sky from far away", () => {
    const D = 1e7, focal = 1000;
    const reach = lensReach(D, focal);
    expect(reach).toBeLessThan(0.05);
    // At the reach the bending is below a tenth of a pixel.
    expect(deflection(D, reach) * focal).toBeLessThan(0.1);
    const table = buildLensTable(D, focal, 256);
    expect(table.values.every((v) => v > 0 && Number.isFinite(v))).toBe(true);
  });
});
