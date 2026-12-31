import { describe, expect, it } from "vitest";
import {
  bodyAltitude, crossings, darkInterval, directionAltitude, highest, nightTimes, objectNight, solarNoonBefore, tonightMs,
} from "./skyEvents";
import { equatorialUnit } from "./skyFrame";

const MINUTE = 60_000;
const LONDON = { lat: 51.5074, lon: -0.1278 };
const TROMSO = { lat: 69.6496, lon: 18.956 };
const near = (actual: number | null, expected: number, minutes: number) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual ?? 0) - expected) / MINUTE).toBeLessThan(minutes);
};

describe("rise, set and twilight times", () => {
  it("finds every crossing of a curve, rising or setting, to within a second", () => {
    const start = Date.UTC(2026, 0, 1);
    const curve = (t: number) => 10 * Math.sin(((t - start) / (6 * 3_600_000)) * Math.PI);
    const found = crossings(curve, start + 1, start + 24 * 3_600_000, 0);
    expect(found.map((item) => item.rising)).toEqual([false, true, false]);
    expect(Math.abs(found[0].utcMs - (start + 6 * 3_600_000))).toBeLessThan(1000);
    const top = highest(curve, start, start + 12 * 3_600_000);
    expect(Math.abs(top.utcMs - (start + 3 * 3_600_000))).toBeLessThan(2000);
    expect(top.altitudeDeg).toBeCloseTo(10, 6);
  });

  it("puts local solar noon before the instant, by longitude", () => {
    const noon = solarNoonBefore(Date.UTC(2026, 5, 1, 15), 90);
    expect(new Date(noon).toISOString()).toBe("2026-06-01T06:00:00.000Z");
    expect(solarNoonBefore(Date.UTC(2026, 5, 1, 11), 0)).toBe(Date.UTC(2026, 4, 31, 12));
  });

  it("matches London's published midsummer and midwinter sunset and sunrise", () => {
    const summer = nightTimes(Date.UTC(2025, 5, 21, 13), LONDON.lat, LONDON.lon);
    near(summer.sunset, Date.UTC(2025, 5, 21, 20, 21), 3);
    near(summer.sunrise, Date.UTC(2025, 5, 22, 3, 43), 3);
    // The Sun gets only about 15° down: astronomical twilight all night.
    expect(summer.kind).toBe("twilight");
    expect(summer.astronomicalDusk).toBeNull();
    expect(summer.lowestSunDeg).toBeCloseTo(-15, 0);
    const winter = nightTimes(Date.UTC(2025, 11, 21, 13), LONDON.lat, LONDON.lon);
    near(winter.sunset, Date.UTC(2025, 11, 21, 15, 54), 3);
    near(winter.sunrise, Date.UTC(2025, 11, 22, 8, 4), 3);
    expect(winter.kind).toBe("dark");
    expect(winter.astronomicalDusk).toBeGreaterThan(winter.nauticalDusk ?? Infinity);
  });

  it("knows the midnight Sun and the polar night at Tromsø, and the South Pole's winter dark", () => {
    expect(nightTimes(Date.UTC(2025, 5, 21, 13), TROMSO.lat, TROMSO.lon).kind).toBe("midnight-sun");
    expect(nightTimes(Date.UTC(2025, 11, 21, 13), TROMSO.lat, TROMSO.lon).kind).toBe("polar-night");
    const pole = nightTimes(Date.UTC(2025, 5, 21, 13), -90, 0);
    expect(pole.kind).toBe("polar-night");
    expect(darkInterval(pole)).toEqual({ startMs: pole.startMs, endMs: pole.endMs });
  });

  it("chooses tonight: this evening's dark, now if already dark, or tomorrow's after dawn", () => {
    const afternoon = Date.UTC(2025, 11, 21, 13);
    const night = nightTimes(afternoon, LONDON.lat, LONDON.lon);
    expect(tonightMs(afternoon, LONDON.lat, LONDON.lon)).toBe(night.astronomicalDusk);
    near(night.astronomicalDusk, Date.UTC(2025, 11, 21, 17, 58), 6);
    const late = Date.UTC(2025, 11, 21, 23);
    expect(tonightMs(late, LONDON.lat, LONDON.lon)).toBe(late);
    const morning = Date.UTC(2025, 11, 22, 9, 30);
    near(tonightMs(morning, LONDON.lat, LONDON.lon), Date.UTC(2025, 11, 22, 17, 58), 8);
    // No darkness at midsummer in Tromsø: local solar midnight instead.
    const summer = nightTimes(Date.UTC(2025, 5, 21, 13), TROMSO.lat, TROMSO.lon);
    expect(tonightMs(Date.UTC(2025, 5, 21, 13), TROMSO.lat, TROMSO.lon)).toBe(summer.midnightMs);
  });

  it("finds when a star and a planet are up, highest and well placed", () => {
    const night = nightTimes(Date.UTC(2025, 11, 21, 13), LONDON.lat, LONDON.lon);
    // Betelgeuse in December: rises in the evening, highest near midnight.
    const betelgeuse = objectNight(directionAltitude(equatorialUnit(88.793, 7.407), LONDON.lat, LONDON.lon), night);
    expect(betelgeuse.rise).not.toBeNull();
    expect(betelgeuse.highestDeg).toBeCloseTo(90 - LONDON.lat + 7.4, 0);
    expect(betelgeuse.visibleFrom).not.toBeNull();
    // Polaris never sets from London.
    const polaris = objectNight(directionAltitude(equatorialUnit(37.955, 89.264), LONDON.lat, LONDON.lon), night);
    expect(polaris.alwaysUp).toBe(true);
    // Canopus never rises there.
    expect(objectNight(directionAltitude(equatorialUnit(95.988, -52.696), LONDON.lat, LONDON.lon), night).neverUp).toBe(true);
    const moon = objectNight(bodyAltitude("moon", LONDON.lat, LONDON.lon), night);
    expect(moon.highestDeg).toBeGreaterThan(-90);
  });
});
