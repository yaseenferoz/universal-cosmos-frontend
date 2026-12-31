import { describe, expect, it } from "vitest";
import { dateText } from "./format";

const J2000 = 2451545.0;

describe("dates on the star map's clock", () => {
  it("shows a calendar date, or the year alone when asked", () => {
    expect(dateText(J2000)).toBe("1 Jan 2000");
    expect(dateText(J2000, true)).toBe("2000");
  });

  it("names far-off years AD and BC (year 0 is 1 BC)", () => {
    expect(dateText(J2000 + 50_000 * 365.2425)).toBe("AD 52,000");
    expect(dateText(J2000 - 50_000 * 365.2425)).toBe("48,001 BC");
    expect(dateText(J2000 - 1600 * 365.2425)).toBe("AD 400");
    expect(dateText(Number.NaN)).toBe("—");
  });
});
