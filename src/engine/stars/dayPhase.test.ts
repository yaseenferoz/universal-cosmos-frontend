import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { dayPhaseDurations, dayPhasePlan, dayPhaseProgress, hourAngle, starAltitude } from "./dayPhase";

const DEG = Math.PI / 180;
/** Site direction at latitude/longitude (radians), the navigation's convention (east is −Z). */
const site = (lat: number, lon: number) => new Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
/** The star seen at hour angle h from longitude 0: on the equator, west of the meridian for h > 0. */
const starAt = (h: number) => site(0, -h);

describe("local time on an exoplanet", () => {
  it("measures the star's hour angle: east in the morning, west in the evening", () => {
    expect(hourAngle(site(0, 0), starAt(0))).toBeCloseTo(0);
    expect(hourAngle(site(0, 0), starAt(-Math.PI / 2))).toBeCloseTo(-Math.PI / 2);
    expect(hourAngle(site(0, 0), starAt(Math.PI / 2))).toBeCloseTo(Math.PI / 2);
    expect(hourAngle(site(40 * DEG, 0), starAt(30 * DEG))).toBeCloseTo(30 * DEG);
    // The explorer's longitude only shifts the reference meridian.
    expect(hourAngle(site(0, 1), starAt(30 * DEG - 1))).toBeCloseTo(30 * DEG);
  });

  it("puts sunrise and sunset where the star crosses the horizon", () => {
    expect(starAltitude(0, -Math.PI / 2)).toBeCloseTo(0);
    expect(starAltitude(60 * DEG, 0)).toBeCloseTo(30 * DEG);
  });

  it("turns forward from midnight to just before sunrise, then shows the star rising", () => {
    const plan = dayPhasePlan(Math.PI, "sunrise", 0);
    expect(plan.fast).toBeCloseTo(85 * DEG);
    expect(plan.slow).toBeCloseTo(15 * DEG);
    const end = Math.PI + plan.fast + plan.slow;
    expect(starAltitude(0, end) / DEG).toBeCloseTo(10);
  });

  it("finishes a sunset already under way instead of waiting a day", () => {
    const plan = dayPhasePlan(88 * DEG, "sunset", 0);
    expect(plan.fast).toBe(0);
    expect(plan.slow).toBeCloseTo(7 * DEG);
  });

  it("reaches noon from the afternoon by going on through the night", () => {
    const plan = dayPhasePlan(30 * DEG, "noon", 0);
    expect(plan.fast + plan.slow).toBeCloseTo(330 * DEG);
  });

  it("travels the shorter way on a tidally locked planet", () => {
    // From the dayside (star 25° up in the afternoon) to the morning twilight band, back across the day.
    const h = 65 * DEG;
    const plan = dayPhasePlan(h, "sunrise", 0, true);
    expect(plan.fast).toBeLessThan(0);
    expect(plan.slow).toBeCloseTo(-15 * DEG);
    expect(starAltitude(0, h + plan.fast + plan.slow) / DEG).toBeCloseTo(10);
    expect(Math.abs(plan.fast + plan.slow)).toBeLessThan(Math.PI);
  });

  it("eases through the plan and ends exactly on it", () => {
    const plan = dayPhasePlan(Math.PI, "sunrise", 0);
    const durations = dayPhaseDurations(plan, "sunrise");
    let last = -1;
    for (let t = 0; t <= durations.fast + durations.slow + 0.5; t += 0.05) {
      const { angle } = dayPhaseProgress(plan, durations, t);
      expect(angle).toBeGreaterThanOrEqual(last - 1e-12);
      last = angle;
    }
    const end = dayPhaseProgress(plan, durations, durations.fast + durations.slow);
    expect(end.done).toBe(true);
    expect(end.angle).toBeCloseTo(plan.fast + plan.slow);
  });
});
