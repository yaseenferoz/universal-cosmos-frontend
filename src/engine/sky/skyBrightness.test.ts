import { describe, expect, it } from "vitest";
import {
  LIGHT_POLLUTION_ORDER, magToNanolamberts, moonlightNanolamberts, nakedEyeLimit, nanolambertsToMag, skyConditions,
  twilightName, twilightZenithMag,
} from "./skyBrightness";

describe("sky brightness and the faintest visible star", () => {
  it("converts sky brightness to a naked-eye limit as the Unihedron calculator does", () => {
    expect(nakedEyeLimit(22.1)).toBeCloseTo(6.67, 2);
    expect(nakedEyeLimit(21)).toBeCloseTo(6.12, 2);
    expect(nakedEyeLimit(18)).toBeCloseTo(3.97, 1);
  });

  it("round-trips magnitudes per square arcsecond and nanolamberts (Garstang 1986)", () => {
    expect(magToNanolamberts(22)).toBeCloseTo(54, 0);
    expect(nanolambertsToMag(magToNanolamberts(19.3))).toBeCloseTo(19.3, 9);
  });

  it("reproduces specsim's Krisciunas & Schaefer example (19.855 mag/arcsec²)", () => {
    // Sky 20° from the zenith, Moon 70° from it and 50° from the sky point, phase 0.25 (45°), k = 0.15.
    expect(nanolambertsToMag(moonlightNanolamberts(45, 70, 20, 50, 0.15))).toBeCloseTo(19.855, 2);
    expect(moonlightNanolamberts(0, 95, 0, 95)).toBe(0);
  });

  it("darkens steadily through twilight and adds nothing once the Sun is 18° down", () => {
    let previous = -Infinity;
    for (let h = -17.5; h <= 60; h += 2.5) {
      const mag = twilightZenithMag(h);
      expect(mag).toBeLessThan(previous === -Infinity ? 99 : previous + 1e-9);
      previous = mag;
    }
    expect(twilightZenithMag(-20)).toBe(Infinity);
    expect(twilightName(-20)).toBe("Night");
    expect(twilightName(-8)).toBe("Nautical twilight");
    expect(twilightName(5)).toBe("Daylight");
  });

  it("shows about 6.5 magnitudes and a plain Milky Way from a dark site, far fewer from a city", () => {
    const dark = skyConditions("dark", -30, -30, 0);
    const city = skyConditions("city", -30, -30, 0);
    expect(dark.limitMag).toBeGreaterThan(6.4);
    expect(dark.milkyWay).toBeGreaterThan(0.9);
    expect(city.limitMag).toBeLessThan(4.2);
    expect(city.milkyWay).toBe(0);
    const limits = LIGHT_POLLUTION_ORDER.map((light) => skyConditions(light, -30, -30, 0).limitMag);
    for (let i = 1; i < limits.length; i++) expect(limits[i]).toBeLessThan(limits[i - 1]);
  });

  it("lets a high full Moon wash out a dark sky to around 18 mag/arcsec² and hide the Milky Way", () => {
    // Sky Quality Meter readings under a full Moon are typically about 18.
    const moonlit = skyConditions("dark", -30, 60, 0);
    expect(moonlit.zenithMag).toBeGreaterThan(17);
    expect(moonlit.zenithMag).toBeLessThan(18.8);
    expect(moonlit.milkyWay).toBeLessThan(0.2);
    expect(skyConditions("dark", -30, 60, 150).limitMag).toBeGreaterThan(moonlit.limitMag);
  });

  it("hides all but the brightest objects in daylight", () => {
    expect(skyConditions("dark", 40, -30, 0).limitMag).toBeLessThan(-6);
  });
});
