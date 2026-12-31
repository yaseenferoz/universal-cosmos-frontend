import { useMemo } from "react";
import type { SkyPlace } from "../../data/sky/skyPlaces";
import { moonWaxing, solarSystemSky, type SkyBody, type SkyBodyId } from "../../engine/sky/skyBodies";
import {
  MOON_HORIZON_DEG, STAR_HORIZON_DEG, directionAltitude, nightTimes, objectNight, sharedBodyAltitudes, solarNoonBefore,
  type NightTimes, type ObjectNight,
} from "../../engine/sky/skyEvents";
import { skyFrame, type Vec3 } from "../../engine/sky/skyFrame";

const TIMETABLE_BODIES: readonly SkyBodyId[] = ["moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"];

export interface NightTimetable {
  night: NightTimes;
  /** Rise, set and viewing window for the Moon and the planets over the night. */
  bodies: Map<SkyBodyId, ObjectNight>;
}

/**
 * Tonight's timetable for a place: the night holding `utcMs` (local solar noon to noon) and when
 * the Moon and each planet rise, set and are best seen. Recomputed only when the place or the
 * night changes, not as the clock runs.
 */
export function useNightTimetable(place: SkyPlace, utcMs: number): NightTimetable {
  const nightStart = solarNoonBefore(utcMs, place.lonDeg);
  return useMemo(() => {
    const night = nightTimes(nightStart + 60_000, place.latDeg, place.lonDeg);
    const altitudes = sharedBodyAltitudes(place.latDeg, place.lonDeg);
    const bodies = new Map<SkyBodyId, ObjectNight>();
    for (const id of TIMETABLE_BODIES)
      bodies.set(id, objectNight(altitudes(id), night, id === "moon" ? MOON_HORIZON_DEG : STAR_HORIZON_DEG));
    return { night, bodies };
  }, [nightStart, place.latDeg, place.lonDeg]);
}

/** A star's night (its direction is fixed), for the selected star's card. */
export function useStarNight(direction: Vec3 | null, place: SkyPlace, night: NightTimes): ObjectNight | null {
  const known = direction !== null;
  const [x, y, z] = direction ?? [0, 0, 0];
  return useMemo(
    () => (known ? objectNight(directionAltitude([x, y, z], place.latDeg, place.lonDeg), night) : null),
    [known, x, y, z, place.latDeg, place.lonDeg, night],
  );
}

/** The Solar System as seen now, for the panels' magnitudes and the Moon's phase (cheap: once per summary). */
export function useSkyNow(place: SkyPlace, utcMs: number): { bodies: SkyBody[]; moonWaxing: boolean } {
  const minute = Math.floor(utcMs / 60_000);
  return useMemo(() => {
    const bodies = solarSystemSky(skyFrame(minute * 60_000, place.latDeg, place.lonDeg));
    return { bodies, moonWaxing: bodies.length > 1 ? moonWaxing(bodies[1].direction, bodies[0].direction) : true };
  }, [minute, place.latDeg, place.lonDeg]);
}
