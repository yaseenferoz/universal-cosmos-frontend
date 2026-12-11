import { Vector3 } from "three";
import type { ObjectId, SpacecraftElements } from "../../types/celestial";
import { liveElementsUsable } from "./orbitElements";

/**
 * Live orbits for Earth-orbiting spacecraft in the Solar System view: public SGP4 elements
 * (CelesTrak, via the backend) propagated for the displayed moment.
 *
 * Positions are returned in Earth-fixed engine axes (+X longitude 0°, +Y north, −Z longitude
 * 90° E), so the caller can apply exactly the rotation used to draw the globe and the
 * spacecraft sits over its true ground point. The SGP4 code loads only when elements arrive.
 */
type Sgp4 = typeof import("../station/sgp4");
interface Track { elements: SpacecraftElements; satrec: ReturnType<Sgp4["json2satrec"]> }

let sgp4: Sgp4 | null = null;
const tracks = new Map<ObjectId, Track>();
const listeners = new Set<() => void>();

/** Start tracking `id` with these elements (replacing older ones). */
export async function registerLiveElements(id: ObjectId, elements: SpacecraftElements): Promise<void> {
  sgp4 ??= await import("../station/sgp4");
  const satrec = sgp4.json2satrec(elements.omm as unknown as Parameters<Sgp4["json2satrec"]>[0]);
  tracks.set(id, { elements, satrec });
  listeners.forEach((listener) => listener());
}

/** Stop tracking (tests and teardown). */
export function clearLiveElements(): void {
  tracks.clear();
  listeners.forEach((listener) => listener());
}

/** Notified when live elements are added or removed (the interface re-renders labels). */
export function onLiveElementsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The elements behind a live position at `utcMs`, or null when this object has none usable then. */
export function liveElementsAt(id: ObjectId, utcMs: number): SpacecraftElements | null {
  const track = tracks.get(id);
  return track && liveElementsUsable(track.elements, utcMs) ? track.elements : null;
}

/** Earth-fixed position in engine axes, km, or null without usable live elements. */
export function liveEarthFixedKm(id: ObjectId, utcMs: number, target = new Vector3()): Vector3 | null {
  const track = tracks.get(id);
  if (!track || !sgp4 || !liveElementsUsable(track.elements, utcMs)) return null;
  const date = new Date(utcMs);
  const state = propagateSafely(track, date);
  if (!state) return null;
  const fixed = sgp4.eciToEcf(state.position, sgp4.gstime(date));
  return target.set(fixed.x, fixed.z, -fixed.y);
}

/** Geodetic (WGS 84) latitude, longitude and height at `utcMs`, or null without usable live elements. */
export function liveGeodetic(id: ObjectId, utcMs: number): { latitudeDeg: number; longitudeDeg: number; altitudeKm: number } | null {
  const track = tracks.get(id);
  if (!track || !sgp4 || !liveElementsUsable(track.elements, utcMs)) return null;
  const date = new Date(utcMs);
  const state = propagateSafely(track, date);
  if (!state) return null;
  const geodetic = sgp4.eciToGeodetic(state.position, sgp4.gstime(date));
  return {
    latitudeDeg: geodetic.latitude * 180 / Math.PI,
    longitudeDeg: ((geodetic.longitude * 180 / Math.PI + 540) % 360) - 180,
    altitudeKm: geodetic.height,
  };
}

function propagateSafely(track: Track, date: Date) {
  try { return sgp4?.propagate(track.satrec, date) ?? null; } catch { return null; }
}
