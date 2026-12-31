import { describe, expect, it } from "vitest";
import { ECLIPSE_2027_ELEMENTS } from "../../data/eclipses/eclipse2027";
import { ECLIPSE_DELTA_T_SECONDS } from "../../engine/eclipse/eclipseShadow";
import { observerReport, phaseAt } from "../../engine/eclipse/observerReport";
import { compassPoint, contactText, countdownText, durationText, phaseText, utcClock } from "./eclipseText";

describe("eclipse wording", () => {
  it("formats clock times, durations and bearings", () => {
    expect(utcClock(Date.parse("2027-08-02T10:02:07Z"))).toBe("10:02:07");
    expect(utcClock(Date.parse("2027-08-02T09:05:59Z"), false)).toBe("09:05");
    expect(durationText(380.4)).toBe("6 min 20 s");
    expect(durationText(48)).toBe("48 s");
    expect(durationText(4320)).toBe("1 h 12 min");
    expect(durationText(-5)).toBe("0 s");
    expect(compassPoint(196)).toBe("SSW");
    expect(compassPoint(359)).toBe("N");
    expect(contactText({ utcMs: Date.parse("2027-08-02T06:00:00Z"), sunAltitudeDeg: -2 })).toBe("06:00 (Sun down)");
    expect(contactText(null)).toBe("—");
  });

  it("describes each phase for Luxor", () => {
    const report = observerReport(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, 25.6872, 32.6396);
    const say = (iso: string, covered: number) => phaseText(report, phaseAt(report, Date.parse(iso)), Date.parse(iso), covered);
    expect(say("2027-08-02T08:00:00Z", 0)).toMatch(/^Partial eclipse begins in /);
    expect(say("2027-08-02T09:50:00Z", 0.9)).toMatch(/^Partial: 90% of the Sun covered; totality in 12 min/);
    expect(say("2027-08-02T10:07:00Z", 1)).toMatch(/^Totality: 1 min 2\d s left\.$/);
    expect(say("2027-08-02T12:30:00Z", 0)).toBe("The eclipse here has ended.");
  });

  it("counts real days to the eclipse", () => {
    const eclipse = Date.parse("2027-08-02T10:05:00Z");
    expect(countdownText(Date.parse("2026-12-29T12:00:00Z"), eclipse)).toBe("216 days from today");
    expect(countdownText(eclipse - 3_600_000, eclipse)).toBe("Today");
    expect(countdownText(eclipse + 2 * 86_400_000, eclipse)).toBe("2 days ago");
  });
});
