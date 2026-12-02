import { Matrix4, Quaternion, Vector3 } from "three";
import { eciToGeodetic, gstime, jday, json2satrec, propagate, sunPos, type OMMJsonObject, type SatRec } from "./sgp4";
import type { SpacecraftElements } from "../../types/celestial";
import type { StationOrbit, StationOrbitSnapshot } from "./StationOrbit";

/**
 * The real ISS orbit, propagated with SGP4 from the public mean elements (CelesTrak OMM).
 *
 * Frames: SGP4 gives positions in TEME (true equator, mean equinox of date). The engine's
 * inertial axes are TEME with (x, y, z) → (x, z, −y), so +Y is Earth's rotation axis, like
 * the illustrative model. Earth turns by Greenwich mean sidereal time, and the Sun comes from
 * Vallado's low-precision solar position (apparent, of date; ±0.01°). Polar motion, UT1−UTC and
 * the small TEME/true-of-date offsets are ignored: well under the scene's visible scale.
 *
 * Accuracy: SGP4 with fresh elements is good to about a kilometre near the element epoch;
 * errors grow by roughly a few kilometres per day, and reboosts make old elements obsolete.
 */
const EARTH_RADIUS_KM = 6378.137;
const TWO_PI = 2 * Math.PI;
/** Elements older than this are not used: their predictions can be hundreds of kilometres off. */
export const MAX_LIVE_ELEMENT_AGE_DAYS = 14;
/** Past this age the interface warns that the live position is approximate. */
export const ELEMENT_AGE_WARNING_DAYS = 3;
const DAY_MS = 86_400_000;

/** Days between the element epoch and a moment (negative before the epoch). */
export function elementAgeDays(elements: SpacecraftElements, utcMs: number): number {
  return (utcMs - elements.epochMs) / DAY_MS;
}

/** Whether these elements are recent enough to stand for the live position at `utcMs`. */
export function liveElementsUsable(elements: SpacecraftElements, utcMs: number): boolean {
  return Math.abs(elementAgeDays(elements, utcMs)) <= MAX_LIVE_ELEMENT_AGE_DAYS;
}

/** TEME → engine inertial axes: (x, y, z) → (x, z, −y). */
function toEngine(target: Vector3, x: number, y: number, z: number): Vector3 {
  return target.set(x, z, -y);
}

export class LiveIssOrbit implements StationOrbit {
  readonly kind = "live";
  readonly periodSeconds: number;
  readonly snapshot: StationOrbitSnapshot = {
    earthOrientation: new Quaternion(), sunDirection: new Vector3(0, 1, 0),
    latitudeDeg: 0, longitudeDeg: 0, progress: 0, elapsedSeconds: 0,
    radiusKm: EARTH_RADIUS_KM + 400, altitudeKm: 400, utcMs: null,
  };
  private readonly satrec: SatRec;
  private readonly radial = new Vector3();
  private readonly velocity = new Vector3();
  private readonly normal = new Vector3();
  private readonly node = new Vector3();
  private readonly sun = new Vector3();
  private readonly scratch = new Vector3();
  private readonly basis = new Matrix4();
  private readonly earthSpin = new Quaternion();
  private static readonly axis = new Vector3(0, 1, 0);

  /**
   * @param elements Public SGP4 mean elements.
   * @param startUtcMs The moment that elapsed time 0 represents (normally "now").
   */
  constructor(readonly elements: SpacecraftElements, readonly startUtcMs: number) {
    this.satrec = json2satrec(elements.omm as unknown as OMMJsonObject);
    this.periodSeconds = DAY_MS / 1000 / elements.omm.MEAN_MOTION;
    // utcMs stays null until SGP4 has produced one valid state.
    if (this.sample(0).utcMs === null) throw new Error("SGP4 could not propagate these elements.");
  }

  /** Elapsed seconds that put the sample at a given UTC moment. */
  secondsAt(utcMs: number): number {
    return (utcMs - this.startUtcMs) / 1000;
  }

  sample(elapsedSeconds: number): StationOrbitSnapshot {
    const utcMs = this.startUtcMs + elapsedSeconds * 1000;
    const date = new Date(utcMs);
    const state = propagate(this.satrec, date);
    // SGP4 reports failure (for example decayed elements) as null; keep the last valid state.
    if (!state) return this.snapshot;
    const { position, velocity } = state;
    const gmst = gstime(date);

    // Station-local frame: +Y radial (up), +Z along track, +X orbit normal (= radial × along-track).
    toEngine(this.radial, position.x, position.y, position.z);
    const radiusKm = this.radial.length();
    this.radial.divideScalar(radiusKm);
    toEngine(this.velocity, velocity.x, velocity.y, velocity.z);
    this.velocity.addScaledVector(this.radial, -this.velocity.dot(this.radial)).normalize();
    this.normal.crossVectors(this.radial, this.velocity).normalize();
    this.basis.makeBasis(this.normal, this.radial, this.velocity);
    // Earth-fixed → inertial is a turn of GMST about the pole; inertial → station-local is the basis inverse.
    this.earthSpin.setFromAxisAngle(LiveIssOrbit.axis, gmst);

    const snapshot = this.snapshot;
    snapshot.earthOrientation.setFromRotationMatrix(this.basis).invert().multiply(this.earthSpin);
    const { rsun } = sunPos(jday(date));
    toEngine(this.sun, rsun.x, rsun.y, rsun.z).normalize();
    snapshot.sunDirection.set(this.sun.dot(this.normal), this.sun.dot(this.radial), this.sun.dot(this.velocity)).normalize();

    const geodetic = eciToGeodetic(position, gmst);
    snapshot.latitudeDeg = geodetic.latitude * 180 / Math.PI;
    snapshot.longitudeDeg = ((geodetic.longitude * 180 / Math.PI + 540) % 360) - 180;
    snapshot.altitudeKm = geodetic.height;
    snapshot.radiusKm = radiusKm;

    // Argument of latitude: angle from the ascending node (pole × orbit normal) to the station.
    this.node.crossVectors(LiveIssOrbit.axis, this.normal).normalize();
    const u = Math.atan2(this.scratch.crossVectors(this.node, this.radial).dot(this.normal), this.node.dot(this.radial));
    snapshot.progress = ((u / TWO_PI) % 1 + 1) % 1;
    snapshot.elapsedSeconds = elapsedSeconds;
    snapshot.utcMs = utcMs;
    return snapshot;
  }
}
