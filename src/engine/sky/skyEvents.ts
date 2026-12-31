import { solarSystemSky, sunDirection, type SkyBody, type SkyBodyId } from "./skyBodies";
import { applyMat3, skyFrame, type Vec3 } from "./skyFrame";

/**
 * Rise, set and twilight times, found by sampling an altitude curve and refining each crossing
 * by bisection (to well under a second). Thresholds are the usual almanac ones for the centre of
 * the body with standard refraction: the Sun rises and sets at −0.833° (refraction 34′ and its
 * radius 16′), the Moon at −0.567° minus its radius (its parallax is already in the topocentric
 * position), stars and planets at −0.567°. Twilight ends at −6°, −12° and −18°.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const SUN_HORIZON_DEG = -0.833;
export const STAR_HORIZON_DEG = -0.567;

export interface Crossing {
  utcMs: number;
  rising: boolean;
}

/** Every crossing of `thresholdDeg` by `altitude` between the two instants, in time order. */
export function crossings(altitude: (utcMs: number) => number, startMs: number, endMs: number, thresholdDeg: number, stepMs = 10 * MINUTE): Crossing[] {
  const found: Crossing[] = [];
  let t0 = startMs, a0 = altitude(t0) - thresholdDeg;
  while (t0 < endMs) {
    const t1 = Math.min(endMs, t0 + stepMs), a1 = altitude(t1) - thresholdDeg;
    if ((a0 < 0) !== (a1 < 0)) {
      let lo = t0, hi = t1, aLo = a0;
      while (hi - lo > 500) {
        const mid = (lo + hi) / 2, aMid = altitude(mid) - thresholdDeg;
        if ((aMid < 0) === (aLo < 0)) { lo = mid; aLo = aMid; } else hi = mid;
      }
      found.push({ utcMs: Math.round((lo + hi) / 2), rising: a1 > a0 });
    }
    t0 = t1; a0 = a1;
  }
  return found;
}

/** The highest point of `altitude` in the window (sampled, then golden-section refined). */
export function highest(altitude: (utcMs: number) => number, startMs: number, endMs: number, stepMs = 10 * MINUTE): { utcMs: number; altitudeDeg: number } {
  let best = startMs, bestAlt = altitude(startMs);
  for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
    const a = altitude(t);
    if (a > bestAlt) { best = t; bestAlt = a; }
  }
  let lo = Math.max(startMs, best - stepMs), hi = Math.min(endMs, best + stepMs);
  const ratio = (Math.sqrt(5) - 1) / 2;
  while (hi - lo > 1000) {
    const m1 = hi - ratio * (hi - lo), m2 = lo + ratio * (hi - lo);
    if (altitude(m1) < altitude(m2)) lo = m1; else hi = m2;
  }
  const utcMs = Math.round((lo + hi) / 2);
  return { utcMs, altitudeDeg: altitude(utcMs) };
}

export function sunAltitude(latDeg: number, lonDeg: number): (utcMs: number) => number {
  return (utcMs) => {
    const frame = skyFrame(utcMs, latDeg, lonDeg);
    const sun = sunDirection(frame);
    return sun ? Math.asin(applyMat3(frame.toHorizon, sun)[2]) * 180 / Math.PI : -90;
  };
}

export function bodyAltitude(id: SkyBodyId, latDeg: number, lonDeg: number): (utcMs: number) => number {
  return (utcMs) => {
    const frame = skyFrame(utcMs, latDeg, lonDeg);
    const body = solarSystemSky(frame).find((item) => item.id === id);
    return body ? Math.asin(applyMat3(frame.toHorizon, body.direction)[2]) * 180 / Math.PI : -90;
  };
}

/** A fixed J2000 direction (a star). */
export function directionAltitude(direction: Readonly<Vec3>, latDeg: number, lonDeg: number): (utcMs: number) => number {
  return (utcMs) => Math.asin(applyMat3(skyFrame(utcMs, latDeg, lonDeg).toHorizon, direction)[2]) * 180 / Math.PI;
}

/** Local mean solar noon (UTC) on or before `utcMs` at this longitude. */
export function solarNoonBefore(utcMs: number, lonDeg: number): number {
  const offset = (lonDeg / 360) * DAY;
  const local = utcMs + offset;
  const noon = Math.floor((local - 12 * HOUR) / DAY) * DAY + 12 * HOUR;
  return noon - offset;
}

export interface NightTimes {
  /** The window searched: local mean solar noon to the next. */
  startMs: number;
  endMs: number;
  sunset: number | null;
  civilDusk: number | null;
  nauticalDusk: number | null;
  astronomicalDusk: number | null;
  astronomicalDawn: number | null;
  nauticalDawn: number | null;
  civilDawn: number | null;
  sunrise: number | null;
  /** The Sun's lowest point (local solar midnight) and its altitude. */
  midnightMs: number;
  lowestSunDeg: number;
  /** "dark": the Sun gets 18° down; "twilight": it sets but the sky never gets fully dark; "midnight-sun"; "polar-night". */
  kind: "dark" | "twilight" | "midnight-sun" | "polar-night";
}

const first = (list: Crossing[], rising: boolean) => list.find((item) => item.rising === rising)?.utcMs ?? null;
const last = (list: Crossing[], rising: boolean) => [...list].reverse().find((item) => item.rising === rising)?.utcMs ?? null;

/** Sunset to sunrise for the night of the solar day holding `utcMs` (noon to noon, local mean solar time). */
export function nightTimes(utcMs: number, latDeg: number, lonDeg: number): NightTimes {
  const startMs = solarNoonBefore(utcMs, lonDeg), endMs = startMs + DAY;
  const altitude = sunAltitude(latDeg, lonDeg);
  const lowest = highest((t) => -altitude(t), startMs, endMs, 15 * MINUTE);
  const at = (threshold: number) => crossings(altitude, startMs, endMs, threshold);
  const horizon = at(SUN_HORIZON_DEG), civil = at(-6), nautical = at(-12), astronomical = at(-18);
  const lowestSunDeg = -lowest.altitudeDeg;
  const peak = highest(altitude, startMs, endMs, 30 * MINUTE).altitudeDeg;
  const kind: NightTimes["kind"] = peak < SUN_HORIZON_DEG ? "polar-night"
    : lowestSunDeg >= SUN_HORIZON_DEG ? "midnight-sun" : lowestSunDeg < -18 ? "dark" : "twilight";
  return {
    startMs, endMs, midnightMs: lowest.utcMs, lowestSunDeg, kind,
    sunset: first(horizon, false), civilDusk: first(civil, false), nauticalDusk: first(nautical, false), astronomicalDusk: first(astronomical, false),
    astronomicalDawn: last(astronomical, true), nauticalDawn: last(nautical, true), civilDawn: last(civil, true), sunrise: last(horizon, true),
  };
}

/** The night's darkest stretch: from the end of the deepest twilight reached to its return. */
export function darkInterval(night: NightTimes): { startMs: number; endMs: number } {
  if (night.kind === "midnight-sun") return { startMs: night.midnightMs, endMs: night.midnightMs };
  const levels: readonly [number, number | null, number | null][] = [
    [-18, night.astronomicalDusk, night.astronomicalDawn], [-12, night.nauticalDusk, night.nauticalDawn],
    [-6, night.civilDusk, night.civilDawn], [SUN_HORIZON_DEG, night.sunset, night.sunrise],
  ];
  for (const [depth, start, end] of levels) {
    if (night.lowestSunDeg >= depth) continue;
    // Below this depth all window long (deep polar night): the whole window is equally dark.
    if (start === null && end === null) return { startMs: night.startMs, endMs: night.endMs };
    return { startMs: start ?? night.startMs, endMs: end ?? night.endMs };
  }
  return { startMs: night.midnightMs, endMs: night.midnightMs };
}

/**
 * "Tonight": now, if it is already as dark as tonight gets; otherwise when it gets dark this
 * evening (or the next, once the morning has come). Where the Sun never sets, local solar midnight.
 */
export function tonightMs(nowMs: number, latDeg: number, lonDeg: number): number {
  const night = nightTimes(nowMs, latDeg, lonDeg);
  const dark = darkInterval(night);
  if (nowMs < dark.startMs) return dark.startMs;
  if (nowMs <= dark.endMs) return nowMs;
  return darkInterval(nightTimes(night.endMs + MINUTE, latDeg, lonDeg)).startMs;
}

export interface ObjectNight {
  rise: number | null;
  set: number | null;
  /** Highest point within the window. */
  highestMs: number;
  highestDeg: number;
  /** Above the horizon throughout the window, or never above it. */
  alwaysUp: boolean;
  neverUp: boolean;
  /** Within the night's darker part (the Sun below −6°) and at least 5° up: first and last moments, if any. */
  visibleFrom: number | null;
  visibleUntil: number | null;
}

/** An object's rise, set, highest point and viewing window over the night's noon-to-noon window. */
export function objectNight(altitude: (utcMs: number) => number, night: NightTimes, horizonDeg = STAR_HORIZON_DEG): ObjectNight {
  const list = crossings(altitude, night.startMs, night.endMs, horizonDeg);
  const top = highest(altitude, night.startMs, night.endMs);
  const startUp = altitude(night.startMs) > horizonDeg;
  const darkFrom = night.civilDusk ?? (night.kind === "polar-night" ? night.startMs : null);
  const darkUntil = night.civilDawn ?? (night.kind === "polar-night" ? night.endMs : null);
  let visibleFrom: number | null = null, visibleUntil: number | null = null;
  if (darkFrom !== null && darkUntil !== null && darkUntil > darkFrom) {
    // On the same 10-minute grid as the crossing search, so a cached altitude is reused.
    const step = 10 * MINUTE;
    for (let t = night.startMs; t <= night.endMs; t += step)
      if (t >= darkFrom && t <= darkUntil && altitude(t) >= 5) {
        visibleFrom ??= t;
        visibleUntil = t;
      }
  }
  return {
    rise: first(list, true), set: first(list, false), highestMs: top.utcMs, highestDeg: top.altitudeDeg,
    alwaysUp: list.length === 0 && startUp, neverUp: list.length === 0 && !startUp,
    visibleFrom, visibleUntil,
  };
}

/** The Moon rises and sets with its upper edge on the horizon: −0.567° less its mean radius (0.26°). */
export const MOON_HORIZON_DEG = STAR_HORIZON_DEG - 0.26;

/**
 * Altitude curves for the Sun, Moon and planets that share one computation of the whole sky per
 * instant (memoised), so a night's timetable for all of them costs a few hundred sky positions.
 */
export function sharedBodyAltitudes(latDeg: number, lonDeg: number): (id: SkyBodyId) => (utcMs: number) => number {
  const cache = new Map<number, Map<SkyBodyId, number>>();
  const at = (utcMs: number) => {
    let entry = cache.get(utcMs);
    if (!entry) {
      const frame = skyFrame(utcMs, latDeg, lonDeg);
      entry = new Map(solarSystemSky(frame).map((body: SkyBody) => [body.id, Math.asin(applyMat3(frame.toHorizon, body.direction)[2]) * 180 / Math.PI]));
      cache.set(utcMs, entry);
    }
    return entry;
  };
  return (id) => (utcMs) => at(utcMs).get(id) ?? -90;
}
