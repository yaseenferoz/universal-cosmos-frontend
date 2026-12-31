import { describe, expect, it } from "vitest";
import { atmosphereVerdict, escapeVelocityKms, habitableZone, shorelineInsolation, xuvInsolation } from "./atmosphereRetention";

/** Solar System bodies: mass and radius (Earth units), starlight (× Earth's). */
const sun = { starK: 5772, luminositySolar: 1, massFrom: "measured" as const };
const body = (massEarth: number, radiusEarth: number, insolation: number) => atmosphereVerdict({ ...sun, massEarth, radiusEarth, insolation });

describe("the cosmic shoreline (Zahnle & Catling 2017)", () => {
  it("computes escape velocities", () => {
    expect(escapeVelocityKms(1, 1)).toBeCloseTo(11.19, 2);
    // Mars: 0.107 M⊕, 0.532 R⊕ → 5.0 km/s.
    expect(escapeVelocityKms(0.107, 0.532)).toBeCloseTo(5.02, 1);
  });

  it("separates the Solar System's worlds with and without air", () => {
    expect(body(1, 1, 1).retention).toBe("kept"); // Earth
    expect(body(0.815, 0.949, 1.91).retention).toBe("kept"); // Venus
    expect(body(0.0225, 0.404, 0.011).retention).toBe("kept"); // Titan
    expect(body(0.107, 0.532, 0.431).retention).toBe("thin"); // Mars, on the line
    expect(body(0.0123, 0.273, 1).retention).toBe("lost"); // the Moon
    expect(body(0.0553, 0.383, 6.67).retention).toBe("lost"); // Mercury
    expect(body(0.008, 0.245, 0.037).retention).toBe("lost"); // Europa
  });

  it("scales as v⁴ and counts a dim star's X-rays and UV (L_XUV ∝ L^0.4)", () => {
    expect(shorelineInsolation(10) / shorelineInsolation(5)).toBeCloseTo(16, 6);
    expect(xuvInsolation(1, 1)).toBe(1);
    // TRAPPIST-1 (5.2 × 10⁻⁴ L☉): about 90 times the XUV at the same warmth.
    expect(xuvInsolation(1, 5.24e-4)).toBeGreaterThan(85);
    expect(xuvInsolation(1, 5.24e-4)).toBeLessThan(100);
    // TRAPPIST-1 b would keep air around the Sun but not around its own star (JWST: none thick).
    const b = { massEarth: 1.374, radiusEarth: 1.116, insolation: 4.153, massFrom: "measured" as const };
    expect(atmosphereVerdict({ ...b, starK: 5772, luminositySolar: 1 }).retention).toBe("kept");
    expect(atmosphereVerdict({ ...b, starK: 2566, luminositySolar: 5.24e-4 }).retention).toBe("lost");
  });
});

describe("habitable-zone limits (Kopparapu et al. 2014)", () => {
  it("reproduces the published solar values and the mass dependence of the inner edge", () => {
    const earth = habitableZone(5780, 1);
    expect(earth.inner).toBeCloseTo(1.107, 3);
    expect(earth.outer).toBeCloseTo(0.356, 3);
    expect(habitableZone(5780, 5).inner).toBeCloseTo(1.188, 3);
    expect(habitableZone(5780, 0.1).inner).toBeCloseTo(0.99, 3);
    // Larger planets can sit closer in; beyond the fitted masses the edge holds.
    expect(habitableZone(5780, 3).inner).toBeGreaterThan(1.107);
    expect(habitableZone(5780, 10).inner).toBeCloseTo(1.188, 3);
  });

  it("moves to lower starlight for cool stars and stays within the fitted range", () => {
    const red = habitableZone(3000, 1);
    expect(red.inner).toBeLessThan(0.95);
    expect(red.outer).toBeLessThan(0.3);
    expect(habitableZone(2000, 1)).toEqual(habitableZone(2600, 1));
  });

  it("places Earth inside, Venus past the runaway limit, and a cold world outside", () => {
    expect(body(1, 1, 1).climate).toBe("temperate");
    expect(body(0.815, 0.949, 1.91).climate).toBe("beyond-runaway");
    expect(body(1, 1, 0.2).climate).toBe("beyond-maximum-greenhouse");
  });
});
