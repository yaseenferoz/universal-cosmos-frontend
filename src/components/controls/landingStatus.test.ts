import { describe, expect, it } from "vitest";
import { initialLunarTelemetry, type DescentTelemetry, type LunarTelemetry } from "../../types/lunar";
import { descentFraction, distanceText, landingStatus } from "./landingStatus";

const descent: DescentTelemetry = {
  title: "Capsule return", reference: "Soyuz", airless: false, stage: "Main parachute", stageIndex: 2, stageCount: 5,
  missionTimeS: 300, durationS: 1200, speedMs: 7, verticalMs: -7, feltG: 1, peakG: 4.2, mach: 0.02, timeScale: 4,
};
const at = (patch: Partial<LunarTelemetry>): LunarTelemetry => ({ ...initialLunarTelemetry, ...patch });

describe("landing progress outside the folded card", () => {
  it("shows the site's files loading before the descent starts", () => {
    const status = landingStatus(at({ phase: "orbit" }), "Mount Everest", false);
    expect(status).toMatchObject({ label: "Preparing", detail: "Loading measured terrain · Mount Everest", fraction: null, skippable: false });
  });

  it("counts the terrain still loading while the environment is prepared", () => {
    expect(landingStatus(at({ phase: "loading", pendingTiles: 12 }), null, false)?.detail).toBe("Loading terrain · 12 patches to go");
    expect(landingStatus(at({ phase: "loading", pendingTiles: 0 }), null, false)?.detail).toBe("Building the landing site");
  });

  it("follows the descent's stage, height and share of mission time, and offers the skip", () => {
    const status = landingStatus(at({ phase: "descending", altitudeM: 1850, descent }), null, false);
    expect(status).toEqual({ label: "Descending", detail: "Main parachute · 3/5", readout: "1.85 km", fraction: 0.25, skippable: true });
    expect(landingStatus(at({ phase: "approach", altitudeM: 120_000, descent: { ...descent, stageIndex: -1, stage: "Coasting to entry" } }), null, true))
      .toMatchObject({ label: "Descending into the atmosphere", detail: "Coasting to entry", readout: "120.0 km", fraction: null });
  });

  it("clears once on the surface or back in orbit", () => {
    expect(landingStatus(at({ phase: "surface" }), null, false)).toBeNull();
    expect(landingStatus(at({ phase: "orbit" }), null, false)).toBeNull();
    expect(landingStatus(at({ phase: "ascending", altitudeM: 40 }), null, false)?.label).toBe("Returning to orbit");
  });

  it("bounds the fraction and formats heights by range", () => {
    expect(descentFraction({ ...descent, missionTimeS: 1500 })).toBe(1);
    expect(descentFraction({ ...descent, durationS: 0 })).toBeNull();
    expect(distanceText(42.25)).toBe("42.3 m");
    expect(distanceText(-3)).toBe("0.0 m");
    expect(distanceText(640)).toBe("640 m");
    expect(distanceText(46_589_040)).toBe("46,589 km");
  });
});
