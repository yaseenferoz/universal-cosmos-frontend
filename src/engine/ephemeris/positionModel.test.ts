import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { objectById } from "../../data/catalog";
import { setBodySamples } from "./generatedEphemeris";
import { positionModelAt, withinPlanetaryEphemeris } from "./positionModel";
import { setSpacecraftTrajectories } from "./spacecraftTrajectories";

const at = (year: number) => Date.UTC(year, 5, 1);

describe("position model labels", () => {
  it("names the model in use and never calls a fallback a JPL position", () => {
    expect(positionModelAt(objectById.mars, at(2026))).toMatchObject({ kind: "ephemeris", caption: "JPL mean orbital elements" });
    expect(positionModelAt(objectById.mars, at(2300))).toMatchObject({ kind: "extrapolated" });
    // The Moon uses a lunar theory, not JPL.
    const moon = positionModelAt(objectById.moon, at(2026));
    expect(moon.caption).toMatch(/Meeus/);
    expect(moon.caption).not.toMatch(/JPL/);
    expect(positionModelAt(objectById.sun, at(2026)).kind).toBe("reference");
  });

  it("reports the fitted-element fallback while sampled Horizons positions are not loaded", () => {
    setBodySamples(null);
    // Io's model is its fitted elements; Himalia's is sampled Horizons positions.
    expect(positionModelAt(objectById.io, at(2026))).toMatchObject({ kind: "ephemeris", caption: "JPL-fitted orbital elements" });
    const status = positionModelAt(objectById.himalia!, at(2026));
    expect(status.kind).toBe("fallback");
    expect(status.caption).toMatch(/fallback/);
    expect(status.detail).toMatch(/not loaded/);
  });

  it("labels bodies without an ephemeris as modeled", () => {
    expect(positionModelAt(objectById.iss, at(2026))).toMatchObject({ kind: "modeled", caption: "Modeled circular orbit" });
  });

  it("says which part of a spacecraft's Horizons trajectory is shown, and when it is not drawn", () => {
    setSpacecraftTrajectories(null);
    expect(positionModelAt(objectById["voyager-1"], at(2026))).toMatchObject({ kind: "unavailable", caption: "Trajectory loading" });
    const bytes = readFileSync(new URL("../../../public/ephemeris/spacecraft-trajectories.bin", import.meta.url));
    setSpacecraftTrajectories(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    try {
      expect(positionModelAt(objectById["voyager-1"], at(1970))).toMatchObject({ kind: "unavailable", caption: "Before its trajectory begins" });
      const flyby = positionModelAt(objectById["voyager-1"], Date.UTC(1979, 2, 5));
      expect(flyby).toMatchObject({ kind: "modeled", caption: "JPL Horizons trajectory (approximate)" });
      expect(flyby.detail).toMatch(/Near Jupiter/);
      expect(positionModelAt(objectById["voyager-1"], at(2026)).caption).toBe("JPL Horizons trajectory (predicted)");
      expect(positionModelAt(objectById.jwst, at(2024))).toMatchObject({ kind: "ephemeris", caption: "JPL Horizons trajectory (as flown)" });
      expect(positionModelAt(objectById["juno-spacecraft"], at(2014)).detail).toMatch(/cruise from Earth is not included/);
      // Horizons has no Parker states from 16 Nov 2026 to 5 Apr 2027: never captioned as Horizons.
      const bridged = positionModelAt(objectById["parker-solar-probe"], Date.UTC(2026, 11, 11));
      expect(bridged).toMatchObject({ kind: "modeled", caption: "Approximate orbit (gap in Horizons)" });
      expect(bridged.detail).toMatch(/two-body orbit/);
      expect(positionModelAt(objectById["juno-spacecraft"], at(2030))).toMatchObject({ kind: "unavailable", caption: "After its trajectory ends" });
    } finally {
      setSpacecraftTrajectories(null);
    }
  });

  it("knows the planetary elements' validity window", () => {
    expect(withinPlanetaryEphemeris(at(2026))).toBe(true);
    expect(withinPlanetaryEphemeris(at(2100))).toBe(false);
  });
});
