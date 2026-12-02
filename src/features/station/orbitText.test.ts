import { describe, expect, it } from "vitest";
import { coordinate, elementAge, elementsNeedWarning, utcMinute, utcTime } from "./orbitText";

const HOUR = 3_600_000;

describe("station orbit text", () => {
  it("states times in UTC regardless of the viewer's time zone", () => {
    const ms = Date.parse("2026-12-02T04:05:12Z");
    expect(utcTime(ms)).toBe("2 Dec 2026, 04:05:12 UTC");
    expect(utcMinute(ms)).toBe("2 Dec 2026, 04:05 UTC");
  });

  it("gives the age of orbital elements in sensible units", () => {
    expect(elementAge(0, 20 * 60_000)).toBe("20 min old");
    expect(elementAge(0, 7.4 * HOUR)).toBe("7 h old");
    expect(elementAge(0, 60 * HOUR)).toBe("2.5 days old");
    expect(elementAge(10, 0)).toBe("1 min old");
  });

  it("warns when elements are old or could not be refreshed", () => {
    expect(elementsNeedWarning(0, 2 * 24 * HOUR, false)).toBe(false);
    expect(elementsNeedWarning(0, 4 * 24 * HOUR, false)).toBe(true);
    expect(elementsNeedWarning(0, HOUR, true)).toBe(true);
  });

  it("writes hemispheres instead of signs", () => {
    expect(coordinate(-11.52, "N", "S")).toBe("11.5° S");
    expect(coordinate(65.72, "E", "W")).toBe("65.7° E");
  });
});
