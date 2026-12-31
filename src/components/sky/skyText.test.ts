import { describe, expect, it } from "vitest";
import type { NightTimes, ObjectNight } from "../../engine/sky/skyEvents";
import {
  bodyDistance, calendarDay, clockTime, compassPoint, lightYears, nightRows, nightSummary, objectTimes, rateLabel, signed,
  viewingWindow, whereInSky, zoneName,
} from "./skyText";

const night: NightTimes = {
  startMs: Date.UTC(2026, 11, 29, 3), endMs: Date.UTC(2026, 11, 30, 3),
  sunset: Date.UTC(2026, 11, 29, 7, 40), civilDusk: Date.UTC(2026, 11, 29, 8, 8), nauticalDusk: Date.UTC(2026, 11, 29, 8, 38),
  astronomicalDusk: Date.UTC(2026, 11, 29, 9, 8), astronomicalDawn: Date.UTC(2026, 11, 29, 19, 20), nauticalDawn: null,
  civilDawn: Date.UTC(2026, 11, 29, 20, 20), sunrise: Date.UTC(2026, 11, 29, 20, 50),
  midnightMs: Date.UTC(2026, 11, 29, 14, 20), lowestSunDeg: -42, kind: "dark",
};

describe("night-sky words", () => {
  it("shows times on the place's own clock", () => {
    expect(clockTime(Date.UTC(2026, 11, 29, 12, 41), "Asia/Tokyo")).toBe("21:41");
    expect(clockTime(Date.UTC(2026, 11, 29, 12, 41), "UTC")).toBe("12:41");
    expect(calendarDay(Date.UTC(2026, 11, 29, 20), "Asia/Tokyo")).toBe("Wed 30 Dec");
    expect(zoneName(Date.UTC(2026, 11, 29), "Asia/Kolkata")).toBe("GMT+5:30");
    expect(zoneName(Date.UTC(2026, 11, 29), "UTC")).toBe("UTC");
  });

  it("names directions and writes signed magnitudes with a true minus", () => {
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(226)).toBe("SW");
    expect(compassPoint(359)).toBe("N");
    expect(whereInSky(34.4, 226)).toBe("34° up in the SW");
    expect(whereInSky(-12, 45)).toBe("12° below the horizon (NE)");
    expect(signed(-1.46, 2)).toBe("−1.46");
    expect(signed(-0.01, 1)).toBe("0.0");
  });

  it("gives distances in kilometres, astronomical units and light years", () => {
    expect(bodyDistance("moon", 384_400.4)).toBe("384,400 km");
    expect(bodyDistance("jupiter", 4.2 * 149_597_870.7)).toBe("4.200 au · light takes 34.9 min");
    expect(bodyDistance("neptune", 30 * 149_597_870.7)).toMatch(/^30\.00 au · light takes 4\.2 h$/);
    expect(lightYears(8.611)).toBe("8.6 light years");
    expect(lightYears(642.5)).toBe("643 light years");
    expect(lightYears(null)).toBe("distance not measured");
  });

  it("lists the night's turning points that happen, and says how dark it gets", () => {
    expect(nightRows(night, "Asia/Tokyo")).toEqual([
      { label: "Sunset", time: "16:40" }, { label: "Dark", time: "18:08" }, { label: "Dark ends", time: "04:20" }, { label: "Sunrise", time: "05:50" },
    ]);
    expect(nightSummary(night)).toMatch(/fully dark/);
    expect(nightSummary({ ...night, kind: "twilight", lowestSunDeg: -15.1 })).toMatch(/only 15°/);
  });

  it("describes an object's night", () => {
    const timing: ObjectNight = {
      rise: Date.UTC(2026, 11, 29, 10, 42), set: Date.UTC(2026, 11, 29, 21, 38), highestMs: Date.UTC(2026, 11, 29, 16, 10), highestDeg: 54.2,
      alwaysUp: false, neverUp: false, visibleFrom: Date.UTC(2026, 11, 29, 11, 30), visibleUntil: Date.UTC(2026, 11, 29, 20, 10),
    };
    expect(objectTimes(timing, "Asia/Tokyo")).toBe("Rises 19:42 · highest 01:10 (54°) · sets 06:38");
    expect(viewingWindow(timing, "Asia/Tokyo")).toBe("Best seen 20:30–05:10");
    expect(objectTimes({ ...timing, neverUp: true }, "UTC")).toBe("Does not rise tonight");
    expect(objectTimes({ ...timing, alwaysUp: true, rise: null, set: null }, "UTC")).toMatch(/^Up all day and night/);
    expect(viewingWindow({ ...timing, visibleFrom: null }, "UTC")).toMatch(/Not well placed/);
  });

  it("labels clock speeds", () => {
    expect(rateLabel(0)).toBe("Paused");
    expect(rateLabel(1)).toBe("Real time");
    expect(rateLabel(600)).toBe("10 min/s");
    expect(rateLabel(3600)).toBe("1 h/s");
  });
});
