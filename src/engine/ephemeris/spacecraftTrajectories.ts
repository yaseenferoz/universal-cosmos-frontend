/**
 * Deep-space spacecraft trajectories from JPL Horizons (scripts/prepare-spacecraft-trajectories.py).
 *
 * Each trajectory is a base segment relative to the craft's parent (the Sun, Earth or Jupiter)
 * plus encounter segments relative to a body it passes close to (launch from Earth, planetary
 * flybys). Samples are J2000 ecliptic positions (km) and velocities (km/s) at TDB instants,
 * interpolated with cubic Hermite splines. Near an encounter the craft is placed relative to the
 * body as the app displays it, blended in and out over the encounter's ramps, so a flyby is drawn
 * at its true distance from the drawn planet even though the planet's own position is approximate.
 */
import index from "../../data/generated/spacecraftTrajectories.json";
import type { ObjectId } from "../../types/celestial";
import type { Cartesian } from "../coordinates/CoordinateSystem";

export type TrajectoryCenter = "sun" | "earth" | "venus" | "jupiter" | "saturn" | "uranus" | "neptune" | "pluto" | "arrokoth";
/**
 * mission-design: a rough pre-flight design trajectory (the Voyagers' early years);
 * reconstructed: fitted to tracking; predicted: a navigation or planning prediction;
 * bridged: a gap in Horizons' coverage filled with two-body orbits (not from Horizons).
 */
export type TrajectoryPhaseKind = "mission-design" | "reconstructed" | "predicted" | "bridged";

export interface TrajectorySegment {
  center: TrajectoryCenter;
  /** TDB milliseconds on the Unix axis. */
  startTdb: number;
  stopTdb: number;
  /** Blend durations at each end, ms (0 where the segment starts or ends the coverage). */
  rampIn: number;
  rampOut: number;
  /** First sample (in samples, not values) and number of samples in the asset. */
  offset: number;
  count: number;
  closestApproach?: { tdbMs: number; distanceKm: number };
}

export interface TrajectoryPhase {
  /** End of this phase (TDB ms); null for the last phase, which runs to the end of coverage. */
  until: number | null;
  kind: TrajectoryPhaseKind;
  note: string;
}

export interface TrajectoryRecord {
  horizonsId: string;
  /** The craft's catalog parent; the base segment is relative to it. */
  parentFrame: TrajectoryCenter;
  startTdb: number;
  stopTdb: number;
  phases: TrajectoryPhase[];
  /** Days of path drawn around the displayed moment; null draws the whole trajectory. */
  trail: { pastDays: number; futureDays: number } | null;
  segments: TrajectorySegment[];
  /** Compared with Horizons at times off every fetched grid (bridged stretches excluded). */
  validation: { points: number; maxErrorKm: number; maxErrorToTolerance: number };
  /** Gaps in Horizons' coverage, filled with two-body orbits; endpointMissKm measures their drift. */
  bridges?: { startTdb: number; stopTdb: number; method: string; endpointMissKm: number }[];
}

const data = index as unknown as {
  generated: string;
  tolerance: string;
  asset: string;
  bytes: number;
  craft: Record<string, TrajectoryRecord>;
};

/** Date the trajectories were retrieved from Horizons (ISO date). */
export const TRAJECTORIES_RETRIEVED = data.generated;
export const TRAJECTORY_TOLERANCE = data.tolerance;
/** Values per sample: t, x, y, z, vx, vy, vz. */
const STRIDE = 7;

let samples: Float64Array | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Be told when the samples are installed or removed (for React's useSyncExternalStore). */
export function subscribeSpacecraftTrajectories(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Install the trajectory samples (tests, or after a fetch). */
export function setSpacecraftTrajectories(buffer: ArrayBuffer | null): void {
  if (buffer && buffer.byteLength !== data.bytes)
    throw new Error(`Spacecraft trajectory asset has ${buffer.byteLength} bytes; expected ${data.bytes}.`);
  samples = buffer ? new Float64Array(buffer) : null;
  listeners.forEach((listener) => listener());
}

/** Fetch the same-origin trajectory asset once. Until it arrives the craft are not drawn. */
export function loadSpacecraftTrajectories(baseUrl = import.meta.env?.BASE_URL ?? "/"): Promise<void> {
  if (samples || loading) return loading ?? Promise.resolve();
  const url = `${baseUrl.replace(/\/$/, "")}${data.asset}`;
  loading = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((buffer) => setSpacecraftTrajectories(buffer))
    .catch((error: unknown) => {
      loading = null;
      console.warn("Spacecraft trajectories unavailable; deep-space craft are hidden.", error);
    });
  return loading;
}

export function trajectoriesLoaded(): boolean {
  return samples !== null;
}

export function trajectoryRecord(id: ObjectId): TrajectoryRecord | undefined {
  return Object.hasOwn(data.craft, id) ? data.craft[id] : undefined;
}

export function hasTrajectory(id: ObjectId): boolean {
  return Object.hasOwn(data.craft, id);
}

export function trajectoryCovers(id: ObjectId, tdbMs: number): boolean {
  const record = trajectoryRecord(id);
  return !!record && tdbMs >= record.startTdb && tdbMs <= record.stopTdb;
}

/** The provenance phase (mission design, reconstruction or prediction) at a moment in coverage. */
export function trajectoryPhaseAt(id: ObjectId, tdbMs: number): TrajectoryPhase | null {
  const record = trajectoryRecord(id);
  if (!record || tdbMs < record.startTdb || tdbMs > record.stopTdb) return null;
  return record.phases.find((phase) => phase.until === null || tdbMs < phase.until) ?? null;
}

/** Encounter segments with a recorded closest approach, in time order. */
export function trajectoryEncounters(id: ObjectId): { center: TrajectoryCenter; tdbMs: number; distanceKm: number }[] {
  const record = trajectoryRecord(id);
  if (!record) return [];
  return record.segments.flatMap((segment) => segment.closestApproach
    ? [{ center: segment.center, ...segment.closestApproach }]
    : []);
}

const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** How much an encounter segment governs the position at `tdbMs` (0 outside it, 1 in its core). */
export function segmentWeight(segment: TrajectorySegment, tdbMs: number): number {
  if (tdbMs < segment.startTdb || tdbMs > segment.stopTdb) return 0;
  let weight = 1;
  if (segment.rampIn > 0) weight = Math.min(weight, smoothstep((tdbMs - segment.startTdb) / segment.rampIn));
  if (segment.rampOut > 0) weight = Math.min(weight, smoothstep((segment.stopTdb - tdbMs) / segment.rampOut));
  return weight;
}

/**
 * Cubic Hermite interpolation of one segment's samples at `tdbMs` (clamped to the samples),
 * relative to the segment's center. Writes `position` (km) and, if given, `velocity` (km/s).
 */
export function segmentStateKm(segment: TrajectorySegment, tdbMs: number, position: Cartesian, velocity?: Cartesian): boolean {
  const values = samples;
  if (!values || segment.count < 2) return false;
  const first = segment.offset * STRIDE;
  const last = (segment.offset + segment.count - 1) * STRIDE;
  const t = Math.min(values[last], Math.max(values[first], tdbMs));
  // Last sample whose time is <= t, but never the final one.
  let lo = 0;
  let hi = segment.count - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (values[first + mid * STRIDE] <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = first + lo * STRIDE;
  const b = a + STRIDE;
  const spanMs = values[b] - values[a];
  const h = spanMs / 1000;
  const s = (t - values[a]) / spanMs;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  position.x = h00 * values[a + 1] + h10 * h * values[a + 4] + h01 * values[b + 1] + h11 * h * values[b + 4];
  position.y = h00 * values[a + 2] + h10 * h * values[a + 5] + h01 * values[b + 2] + h11 * h * values[b + 5];
  position.z = h00 * values[a + 3] + h10 * h * values[a + 6] + h01 * values[b + 3] + h11 * h * values[b + 6];
  if (velocity) {
    const d00 = (6 * s2 - 6 * s) / h;
    const d10 = 3 * s2 - 4 * s + 1;
    const d01 = (-6 * s2 + 6 * s) / h;
    const d11 = 3 * s2 - 2 * s;
    velocity.x = d00 * values[a + 1] + d10 * values[a + 4] + d01 * values[b + 1] + d11 * values[b + 4];
    velocity.y = d00 * values[a + 2] + d10 * values[a + 5] + d01 * values[b + 2] + d11 * values[b + 5];
    velocity.z = d00 * values[a + 3] + d10 * values[a + 6] + d01 * values[b + 3] + d11 * values[b + 6];
  }
  return true;
}

/** Heliocentric J2000 ecliptic km of a body as the app displays it at a TDB instant. */
export type HeliocentricResolver = (center: TrajectoryCenter, tdbMs: number) => Cartesian | null;

const scratch: Cartesian = { x: 0, y: 0, z: 0 };

/**
 * Position relative to the craft's parent (J2000 ecliptic km) at `tdbMs`, clamped to the
 * coverage (callers hide the craft outside it; see trajectoryCovers). Null until the samples load.
 */
export function trajectoryEclipticKm(id: ObjectId, tdbMs: number, heliocentric: HeliocentricResolver): Cartesian | null {
  const record = trajectoryRecord(id);
  if (!record || !samples || !Number.isFinite(tdbMs)) return null;
  const t = Math.min(record.stopTdb, Math.max(record.startTdb, tdbMs));
  const out: Cartesian = { x: 0, y: 0, z: 0 };
  if (!segmentStateKm(record.segments[0], t, out)) return null;
  for (let k = 1; k < record.segments.length; k++) {
    const segment = record.segments[k];
    const weight = segmentWeight(segment, t);
    if (weight <= 0 || !segmentStateKm(segment, t, scratch)) continue;
    const body = heliocentric(segment.center, t);
    const parent = record.parentFrame === "sun" ? { x: 0, y: 0, z: 0 } : heliocentric(record.parentFrame, t);
    if (!body || !parent) continue;
    out.x += (body.x + scratch.x - parent.x - out.x) * weight;
    out.y += (body.y + scratch.y - parent.y - out.y) * weight;
    out.z += (body.z + scratch.z - parent.z - out.z) * weight;
  }
  return out;
}

/** Speed relative to the craft's parent, km/s (central difference of the drawn positions). */
export function trajectorySpeedKmS(id: ObjectId, tdbMs: number, heliocentric: HeliocentricResolver): number | null {
  const record = trajectoryRecord(id);
  if (!record) return null;
  const halfMs = 30_000;
  const t = Math.min(record.stopTdb - halfMs, Math.max(record.startTdb + halfMs, tdbMs));
  const before = trajectoryEclipticKm(id, t - halfMs, heliocentric);
  const after = trajectoryEclipticKm(id, t + halfMs, heliocentric);
  if (!before || !after) return null;
  return Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z) / (2 * halfMs / 1000);
}

/**
 * Instants for drawing the path between two TDB times: every sample time in that range (the
 * samples are dense where the path bends) and `subdivisions` points per sample interval, capped.
 */
export function trajectoryPathTimes(id: ObjectId, fromTdb: number, toTdb: number, subdivisions = 4, maxPoints = 6000): number[] {
  const record = trajectoryRecord(id);
  const values = samples;
  if (!record || !values) return [];
  const from = Math.max(record.startTdb, fromTdb);
  const to = Math.min(record.stopTdb, toTdb);
  if (!(to > from)) return [];
  const knots = [from, to];
  for (const segment of record.segments) {
    if (segment.stopTdb < from || segment.startTdb > to) continue;
    for (let k = 0; k < segment.count; k++) {
      const t = values[(segment.offset + k) * STRIDE];
      if (t > from && t < to) knots.push(t);
    }
  }
  knots.sort((a, b) => a - b);
  const unique = knots.filter((t, k) => k === 0 || t - knots[k - 1] > 1);
  const steps = Math.max(1, Math.min(subdivisions, Math.floor((maxPoints - 1) / Math.max(1, unique.length - 1))));
  const times: number[] = [];
  for (let k = 0; k < unique.length - 1; k++)
    for (let j = 0; j < steps; j++) times.push(unique[k] + ((unique[k + 1] - unique[k]) * j) / steps);
  times.push(unique[unique.length - 1]);
  if (times.length <= maxPoints) return times;
  // Still too many: keep evenly spaced instants, always including both ends.
  const stride = (times.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, k) => times[Math.round(k * stride)]);
}
