/**
 * Which position model is actually in use for an object at the displayed time, so labels
 * never call a fallback or an extrapolation a JPL position. The engine always draws the
 * analytic models (also outside their validity windows) and gives bodies without one an
 * illustrative circular orbit; this reports which case applies.
 */
import type { CelestialObject } from "../../types/celestial";
import { GENERATED_EPOCH_TDB_MS } from "../../data/generatedBodies";
import { analyticParentOf, ephemerisCoverage } from "./analyticEphemeris";
import { hasSampledPositions, isSampled, SAMPLES_START_TDB_MS, SAMPLES_STOP_TDB_MS } from "./generatedEphemeris";
import { STANDISH_VALID_FROM_MS, STANDISH_VALID_UNTIL_MS } from "./planets";
import { liveElementsAt } from "../coordinates/liveSatellites";
import { isSpacecraft } from "../../data/spacecraft";
import { deepSpacecraftProfileFor } from "../../data/deepSpacecraft";
import { utcToTdbMs } from "./time";
import {
  hasTrajectory, trajectoriesLoaded, trajectoryPhaseAt, trajectoryRecord, TRAJECTORIES_RETRIEVED,
  segmentWeight,
} from "./spacecraftTrajectories";

/** "unavailable": a spacecraft outside its trajectory's dates (or before it loads); it is not drawn. */
export type PositionModelKind = "reference" | "ephemeris" | "fallback" | "extrapolated" | "modeled" | "unavailable";

export interface PositionModelStatus {
  kind: PositionModelKind;
  /** Short caption, e.g. "JPL Horizons positions" or "Modeled circular orbit". */
  caption: string;
  /** One-sentence explanation for the information panel. */
  detail: string;
}

const YEAR_MS = 365.25 * 86_400_000;
const year = (ms: number) => new Date(ms).getUTCFullYear();

/** Displayed UTC dates covered by the planetary mean elements (JPL Standish, 1800–2050). */
export function withinPlanetaryEphemeris(utcMs: number): boolean {
  return utcMs >= STANDISH_VALID_FROM_MS && utcMs <= STANDISH_VALID_UNTIL_MS;
}

export function positionModelAt(object: CelestialObject, utcMs: number): PositionModelStatus {
  if (!object.parentId)
    return { kind: "reference", caption: "Solar System reference body", detail: "The Sun is the origin of the Solar System view." };
  if (hasTrajectory(object.id)) return trajectoryStatus(object, utcMs);
  if (isSpacecraft(object.id)) {
    const live = liveElementsAt(object.id, utcMs);
    return live
      ? { kind: "ephemeris", caption: "Live orbit (SGP4)", detail: `Propagated with SGP4 from public orbital elements (${live.source.provider}, epoch ${new Date(live.epochMs).toISOString().slice(0, 16).replace("T", " ")} UTC).` }
      : { kind: "modeled", caption: "Modeled circular orbit", detail: "No live orbital elements cover this moment: the circular path uses a nominal altitude and inclination with an illustrative phase, not the real position." };
  }
  const coverage = ephemerisCoverage(object.id);
  if (!coverage || object.parentId !== analyticParentOf(object.id))
    return {
      kind: "modeled", caption: "Modeled circular orbit",
      detail: "No ephemeris covers this object here: its circular path uses the measured mean distance and period with an illustrative phase, not a measured position.",
    };
  const inside = utcMs >= coverage.validFromMs && utcMs <= coverage.validUntilMs;
  const span = `${year(coverage.validFromMs)}–${year(coverage.validUntilMs)}`;
  switch (coverage.model) {
    case "jpl-fitted-elements": {
      const sampledWindow = utcMs >= SAMPLES_START_TDB_MS && utcMs <= SAMPLES_STOP_TDB_MS;
      if (isSampled(object.id) && sampledWindow && hasSampledPositions(object.id))
        return { kind: "ephemeris", caption: "JPL Horizons positions", detail: "Interpolated from positions sampled from JPL Horizons." };
      const fittedInside = Math.abs(utcMs - GENERATED_EPOCH_TDB_MS) <= 3 * YEAR_MS;
      // Bodies without Horizons samples use the fitted elements as their model (not a fallback).
      if (!isSampled(object.id))
        return fittedInside
          ? { kind: "ephemeris", caption: "JPL-fitted orbital elements", detail: `${coverage.label}.` }
          : { kind: "extrapolated", caption: "Fitted elements, extrapolated", detail: `${coverage.label}; far outside the years they were fitted to, the position is approximate.` };
      const reason = isSampled(object.id) && sampledWindow
        ? "the sampled Horizons positions have not loaded"
        : `the date is outside the sampled ${year(SAMPLES_START_TDB_MS)}–${year(SAMPLES_STOP_TDB_MS)} window`;
      return fittedInside
        ? { kind: "fallback", caption: "JPL-fitted elements (fallback)", detail: `Orbital elements fitted to JPL Horizons are used because ${reason}.` }
        : { kind: "extrapolated", caption: "Fitted elements, extrapolated", detail: `Elements fitted to JPL Horizons, far outside the years they were fitted to: the position is approximate.` };
    }
    case "jpl-keplerian-approx":
      return inside
        ? { kind: "ephemeris", caption: "JPL mean orbital elements", detail: `${coverage.label} (${coverage.source.label}), valid ${span}.` }
        : { kind: "extrapolated", caption: "JPL mean elements, extrapolated", detail: `${coverage.label} are only valid ${span}; outside that range the position is approximate.` };
    case "meeus-elp":
      return inside
        ? { kind: "ephemeris", caption: "Lunar theory (Meeus, ELP-2000/82)", detail: `${coverage.label}. Not a JPL ephemeris.` }
        : { kind: "extrapolated", caption: "Lunar theory, extrapolated", detail: `${coverage.label} is used outside ${span}; the position is approximate.` };
    case "sbdb-two-body":
      return inside
        ? { kind: "ephemeris", caption: "JPL osculating elements", detail: `${coverage.label}.` }
        : { kind: "extrapolated", caption: "JPL elements, extrapolated", detail: `${coverage.label}, propagated beyond ${span}: planetary perturbations are ignored and the position is approximate.` };
    default:
      return { kind: inside ? "ephemeris" : "extrapolated", caption: inside ? coverage.label : `${coverage.label}, extrapolated`, detail: coverage.label };
  }
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const BODY_NAMES: Record<string, string> = {
  earth: "Earth", venus: "Venus", jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus",
  neptune: "Neptune", pluto: "Pluto", arrokoth: "Arrokoth",
};

/** Deep-space craft: which part of the trajectory (mission design, reconstruction, prediction, bridged gap) applies. */
function trajectoryStatus(object: CelestialObject, utcMs: number): PositionModelStatus {
  const record = trajectoryRecord(object.id)!;
  const tdbMs = utcToTdbMs(utcMs);
  const coverage = deepSpacecraftProfileFor(object.id)?.coverageNote;
  if (tdbMs < record.startTdb)
    return { kind: "unavailable", caption: "Before its trajectory begins", detail: `The JPL Horizons trajectory starts on ${isoDate(record.startTdb)}; ${object.name} is not drawn before then.${coverage ? ` ${coverage}` : ""}` };
  if (tdbMs > record.stopTdb)
    return { kind: "unavailable", caption: "After its trajectory ends", detail: `The JPL Horizons trajectory ends on ${isoDate(record.stopTdb)}; ${object.name} is not drawn after then.` };
  if (!trajectoriesLoaded())
    return { kind: "unavailable", caption: "Trajectory loading", detail: "The JPL Horizons trajectory has not loaded yet (or could not load); the craft is not drawn until it does." };
  const phase = trajectoryPhaseAt(object.id, tdbMs)!;
  const encounter = record.segments.slice(1).find((segment) => segmentWeight(segment, tdbMs) > 0);
  const near = encounter
    ? ` Near ${BODY_NAMES[encounter.center] ?? encounter.center} the path is placed relative to the planet as drawn here, whose own position is approximate.`
    : "";
  const base = `Interpolated from JPL Horizons (retrieved ${TRAJECTORIES_RETRIEVED}): ${phase.note}.${near}`;
  switch (phase.kind) {
    case "reconstructed":
      return { kind: "ephemeris", caption: "JPL Horizons trajectory (as flown)", detail: base };
    case "predicted":
      return { kind: "ephemeris", caption: "JPL Horizons trajectory (predicted)", detail: `${base} Later maneuvers or new tracking can change it.` };
    case "bridged":
      return { kind: "modeled", caption: "Approximate orbit (gap in Horizons)", detail: `${phase.note}.` };
    default:
      return { kind: "modeled", caption: "JPL Horizons trajectory (approximate)", detail: `${base} Positions in this part are rough.` };
  }
}
