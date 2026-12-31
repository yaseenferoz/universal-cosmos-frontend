import { MathUtils, Vector3 } from "three";

/**
 * Local time of day on an exoplanet, as the star's hour angle at the explorer's site. Body
 * frame as in planetRotation: spin axis +Y, longitude increasing towards -Z (east), so turning
 * the planet forward (prograde) moves the star westward and raises the hour angle. Zero
 * obliquity puts the star on the celestial equator: altitude = asin(cos(latitude) cos(H)).
 */
export type DayPhaseTarget = "sunrise" | "noon" | "sunset";

const Y = new Vector3(0, 1, 0);
const horizontal = new Vector3(), east = new Vector3(), starFlat = new Vector3();

/** Hour angle (radians, −π..π): 0 with the star on the meridian, negative in the morning (east). */
export function hourAngle(site: Vector3, star: Vector3): number {
  horizontal.set(site.x, 0, site.z);
  if (horizontal.lengthSq() < 1e-20) return 0;
  horizontal.normalize();
  east.crossVectors(Y, horizontal);
  starFlat.set(star.x, 0, star.z);
  return Math.atan2(-starFlat.dot(east), starFlat.dot(horizontal));
}

/** Star altitude (radians) at hour angle `h` from latitude `latitude` (radians). */
export function starAltitude(latitude: number, h: number): number {
  return Math.asin(MathUtils.clamp(Math.cos(latitude) * Math.cos(h), -1, 1));
}

/** Hour angle (≥ 0) at which the star stands `altitude` high; π when it never sinks that low, 0 when it never rises that high. */
function hourAngleAtAltitude(latitude: number, altitude: number): number {
  const c = Math.cos(latitude);
  if (c < 1e-6) return Math.PI / 2;
  return Math.acos(MathUtils.clamp(Math.sin(altitude) / c, -1, 1));
}

/** Positive remainder in [0, 2π). */
function forward(angle: number): number {
  const turn = 2 * Math.PI;
  return ((angle % turn) + turn) % turn;
}

export interface DayPhasePlan {
  /** Rotation (radians, signed; positive is forward in time) covered quickly to reach the interesting part. */
  fast: number;
  /** Rotation then shown slowly (same sign): the star crossing the horizon, or the last climb to noon. */
  slow: number;
}

const DEG = Math.PI / 180;

/**
 * How far to turn the planet from hour angle `h` to see `target` at latitude `latitude`: sunrise
 * from 5° below the horizon to 10° above, sunset from 10° above to 5° below, noon over its last
 * 20°. A time-lapse always turns forward in time. With `shortest` (a tidally locked planet,
 * where the turn is travel across the surface) it goes the shorter way to the end point, the
 * last 15° shown slowly.
 */
export function dayPhasePlan(h: number, target: DayPhaseTarget, latitude: number, shortest = false): DayPhasePlan {
  let from: number, to: number;
  if (target === "noon") {
    from = -20 * DEG;
    to = 0;
  } else if (target === "sunrise") {
    from = -hourAngleAtAltitude(latitude, -5 * DEG);
    to = -hourAngleAtAltitude(latitude, 10 * DEG);
  } else {
    from = hourAngleAtAltitude(latitude, 10 * DEG);
    to = hourAngleAtAltitude(latitude, -5 * DEG);
  }
  const span = forward(to - from);
  if (shortest) {
    const total = forward(to - h + Math.PI) - Math.PI;
    const slow = Math.sign(total) * Math.min(Math.abs(total), 15 * DEG);
    return { fast: total - slow, slow };
  }
  // Already inside the slow part: finish it rather than waiting a whole day.
  const into = forward(h - from);
  if (into < span) return { fast: 0, slow: span - into };
  return { fast: forward(from - h), slow: span };
}

/** Seconds for each part: the quick turn scales with its size; the slow part is watchable. */
export function dayPhaseDurations(plan: DayPhasePlan, target: DayPhaseTarget): { fast: number; slow: number } {
  return {
    fast: Math.abs(plan.fast) > 1e-6 ? MathUtils.clamp((Math.abs(plan.fast) / Math.PI) * 2.2, 0.6, 3.2) : 0,
    slow: target === "noon" ? 2.5 : 8,
  };
}

/** Rotation covered `elapsed` seconds into a plan: eased quick turn, then an eased-out slow part. */
export function dayPhaseProgress(plan: DayPhasePlan, durations: { fast: number; slow: number }, elapsed: number): { angle: number; done: boolean } {
  if (elapsed < durations.fast) {
    const t = elapsed / durations.fast;
    // Smootherstep in, but leave with the slow part's starting speed rather than at rest.
    return { angle: plan.fast * MathUtils.smootherstep(t, 0, 1), done: false };
  }
  const t = durations.slow > 0 ? Math.min(1, (elapsed - durations.fast) / durations.slow) : 1;
  const eased = 1 - (1 - t) * (1 - t);
  return { angle: plan.fast + plan.slow * eased, done: t >= 1 };
}
