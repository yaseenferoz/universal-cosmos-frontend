import { describe, expect, it } from "vitest";
import {
  comovingDistanceMpc, growthFactor, growthTable, hubbleRatio, redshiftAtComovingMpc, stretchTable, tableAt,
} from "./cosmology";

describe("flat ΛCDM on the Cosmicflows-4 scale (H0 = 74.6, Ωm = 0.315)", () => {
  it("has H(z)/H0 of 1 today, rising as matter dominates", () => {
    expect(hubbleRatio(0)).toBeCloseTo(1, 12);
    expect(hubbleRatio(1)).toBeCloseTo(Math.sqrt(0.315 * 8 + 0.685), 12);
  });

  it("matches the comoving distances of the preparation script", () => {
    // scripts/prepare-cosmic-web.py: z = 1 at 3,073 Mpc (the model's outer edge).
    expect(comovingDistanceMpc(1)).toBeCloseTo(3073, -1);
    // Low redshift: d = cz / H0.
    expect(comovingDistanceMpc(0.001)).toBeCloseTo((299_792.458 * 0.001) / 74.6, 1);
    expect(comovingDistanceMpc(0)).toBe(0);
  });

  it("inverts the distance–redshift relation", () => {
    for (const z of [0.02, 0.2, 0.7, 1, 3]) expect(redshiftAtComovingMpc(comovingDistanceMpc(z))).toBeCloseTo(z, 6);
    expect(redshiftAtComovingMpc(0)).toBe(0);
  });

  it("gives the linear growth factor of Planck-like ΛCDM", () => {
    expect(growthFactor(0)).toBeCloseTo(1, 10);
    // Reference values (Heath 1977 integral, computed independently in Python).
    expect(growthFactor(0.5)).toBeCloseTo(0.7689, 3);
    expect(growthFactor(1)).toBeCloseTo(0.6068, 3);
    expect(growthFactor(2)).toBeCloseTo(0.4171, 3);
    // Deep in matter domination D ∝ a, so D(z) (1 + z) levels off.
    expect(growthFactor(50) * 51).toBeCloseTo(growthFactor(100) * 101, 2);
  });

  it("tabulates growth and (1 + z) against distance for the shaders", () => {
    const growth = growthTable(3073, 33);
    expect(growth).toHaveLength(33);
    expect(growth[0]).toBeCloseTo(1, 10);
    expect(growth[32]).toBeCloseTo(growthFactor(1), 3);
    for (let i = 1; i < growth.length; i++) expect(growth[i]).toBeLessThan(growth[i - 1]);
    const stretch = stretchTable(4000, 33);
    expect(stretch[0]).toBe(1);
    expect(tableAt(stretch, 4000, 3073)).toBeCloseTo(2, 1);
    for (let i = 1; i < stretch.length; i++) expect(stretch[i]).toBeGreaterThan(stretch[i - 1]);
  });

  it("interpolates tables linearly and clamps at the ends", () => {
    const table = [0, 10, 30];
    expect(tableAt(table, 100, 25)).toBeCloseTo(5, 12);
    expect(tableAt(table, 100, 75)).toBeCloseTo(20, 12);
    expect(tableAt(table, 100, -5)).toBe(0);
    expect(tableAt(table, 100, 500)).toBe(30);
  });
});
