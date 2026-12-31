/**
 * Distances and speed of a deep-space craft at a moment, from its JPL Horizons trajectory and
 * the app's own Sun, Earth and Jupiter (the panel reports what the view shows).
 */
import type { ObjectId } from "../../types/celestial";
import { eclipticRelativeKm, heliocentricEclipticKm } from "./analyticEphemeris";
import { trajectoriesLoaded, trajectoryCovers, trajectorySpeedKmS } from "./spacecraftTrajectories";
import { utcToTdbMs } from "./time";

/** Speed of light, km/s. */
export const LIGHT_KM_S = 299_792.458;

export interface DeepSpacecraftState {
  fromSunKm: number;
  fromEarthKm: number;
  /** Distance from the craft's parent (the Sun, Earth's centre or Jupiter's centre), km. */
  fromParentKm: number;
  /** Speed relative to the parent, km/s. */
  speedKmS: number | null;
  /** One-way light time between Earth and the craft, s. */
  lightTimeS: number;
}

export function deepSpacecraftState(id: ObjectId, utcMs: number): DeepSpacecraftState | null {
  const tdbMs = utcToTdbMs(utcMs);
  if (!trajectoriesLoaded() || !trajectoryCovers(id, tdbMs)) return null;
  const craft = heliocentricEclipticKm(id, tdbMs);
  const earth = heliocentricEclipticKm("earth", tdbMs);
  const relative = eclipticRelativeKm(id, tdbMs);
  if (!craft || !earth || !relative) return null;
  const fromEarthKm = Math.hypot(craft.x - earth.x, craft.y - earth.y, craft.z - earth.z);
  return {
    fromSunKm: Math.hypot(craft.x, craft.y, craft.z),
    fromEarthKm,
    fromParentKm: Math.hypot(relative.x, relative.y, relative.z),
    speedKmS: trajectorySpeedKmS(id, tdbMs, heliocentricEclipticKm),
    lightTimeS: fromEarthKm / LIGHT_KM_S,
  };
}

/** "22 h 41 min", "8 min 19 s" or "5.0 s". */
export function formatLightTime(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
