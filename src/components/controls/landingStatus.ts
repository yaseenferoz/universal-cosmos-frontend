import type { DescentTelemetry, LunarTelemetry } from "../../types/lunar";

/** Height for a readout: metres near the ground, kilometres above. */
export function distanceText(m: number): string {
  if (m >= 1_000_000) return `${Math.round(m / 1000).toLocaleString("en-US")} km`;
  if (m >= 10_000) return `${(m / 1000).toFixed(1)} km`;
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return m >= 100 ? `${m.toFixed(0)} m` : `${Math.max(0, m).toFixed(1)} m`;
}

/** Share of the descent flown (mission time over its whole length), or null while coasting to its start. */
export function descentFraction(descent: DescentTelemetry): number | null {
  if (descent.stageIndex < 0 || !(descent.durationS > 0)) return null;
  return Math.min(1, Math.max(0, descent.missionTimeS / descent.durationS));
}

export interface LandingStatus {
  label: string;
  detail: string;
  /** Height above the ground (or the reference radius), while flying. */
  readout?: string;
  /** Share of the descent flown, 0–1; null while it cannot be known (the bar then sweeps). */
  fraction: number | null;
  /** The descent can be skipped to the surface. */
  skippable: boolean;
}

/**
 * What a landing is doing, for the phones' progress strip: loading the site's files, preparing
 * the environment, the descent's stage and how far it has come, or the climb back to orbit.
 * Null once on the surface (or in orbit).
 */
export function landingStatus(telemetry: LunarTelemetry, loadingPlace: string | null, atmospheric: boolean): LandingStatus | null {
  if (loadingPlace !== null)
    return { label: "Preparing", detail: `Loading measured terrain · ${loadingPlace}`, fraction: null, skippable: false };
  switch (telemetry.phase) {
    case "loading":
      return {
        label: "Preparing",
        detail: telemetry.pendingTiles > 0 ? `Loading terrain · ${telemetry.pendingTiles} patches to go` : "Building the landing site",
        fraction: null,
        skippable: false,
      };
    case "approach":
    case "descending": {
      const descent = telemetry.descent ?? null;
      const step = descent && descent.stageIndex >= 0 ? ` · ${descent.stageIndex + 1}/${descent.stageCount}` : "";
      return {
        label: atmospheric ? "Descending into the atmosphere" : "Descending",
        detail: descent ? `${descent.stage}${step}` : "On the way down",
        readout: distanceText(telemetry.altitudeM),
        fraction: descent ? descentFraction(descent) : null,
        skippable: descent !== null,
      };
    }
    case "ascending":
      return { label: "Returning to orbit", detail: "Climbing away from the surface", readout: distanceText(telemetry.altitudeM), fraction: null, skippable: false };
    default:
      return null;
  }
}
