import { describe, expect, it } from "vitest";
import { ladderPosition, LY_PER_AU, powerOfTenLabel, RUNGS } from "./distanceLadder";

describe("distance ladder", () => {
  it("orders its rungs outward from the Sun", () => {
    for (let i = 1; i < RUNGS.length; i++) expect(RUNGS[i].ly).toBeGreaterThan(RUNGS[i - 1].ly);
    // Neptune's 30 AU is about four light-hours.
    expect((RUNGS[0].ly / LY_PER_AU) * 499.005 / 3600).toBeCloseTo(4.17, 1);
  });

  it("labels powers of ten with superscripts", () => {
    expect(powerOfTenLabel(RUNGS[0].ly)).toBe("10⁻⁴");
    expect(powerOfTenLabel(4.25)).toBe("10⁰");
    expect(powerOfTenLabel(150)).toBe("10²");
    expect(powerOfTenLabel(2.5e6)).toBe("10⁶");
    expect(powerOfTenLabel(3e9)).toBe("10⁹");
  });

  it("places a distance between its rungs on a log scale, held at the ends", () => {
    expect(ladderPosition(0)).toBe(0);
    expect(ladderPosition(1e-6)).toBe(0);
    expect(ladderPosition(4.25)).toBeCloseTo(1, 6);
    expect(ladderPosition(1300)).toBeCloseTo(3, 6);
    expect(ladderPosition(1e12)).toBe(RUNGS.length - 1);
    // Halfway in log between Proxima (4.25) and the Hyades (150).
    expect(ladderPosition(Math.sqrt(4.25 * 150))).toBeCloseTo(1.5, 6);
    // Monotonic.
    let previous = -1;
    for (let log = -5; log <= 11; log += 0.25) {
      const position = ladderPosition(10 ** log);
      expect(position).toBeGreaterThanOrEqual(previous);
      previous = position;
    }
  });
});
