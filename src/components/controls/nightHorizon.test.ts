import { describe, expect, it } from "vitest";
import { horizonOffset, horizonReading, NIGHT_ALTITUDE_DEG } from "./nightHorizon";

describe("night horizon instrument", () => {
  it("puts the star on the line at the horizon, below it at night and at the rim at the nadir and zenith", () => {
    expect(horizonOffset(0, 26)).toBe(0);
    expect(horizonOffset(-45, 26)).toBeCloseTo(13);
    expect(horizonOffset(30, 26)).toBeCloseTo(-26 / 3);
    expect(horizonOffset(-120, 26)).toBe(26);
    expect(horizonOffset(95, 26)).toBe(-26);
  });

  it("reads night only once the star's centre is a degree below the horizon", () => {
    expect(horizonReading("Sun", -19.46)).toBe("Sun 19.5° below the horizon");
    expect(horizonReading("Sun", NIGHT_ALTITUDE_DEG + 0.2)).toBe("Sun on the horizon");
    expect(horizonReading("Kepler-452", 20)).toBe("Kepler-452 20.0° up");
  });
});
