import type { RingRegionId } from "../engine/rings/ringScience";

export type RingVisitPhase = "outside" | "arriving" | "inside";

/** What the ring visit reports to the interface, a few times a second (never per frame). */
export interface RingTelemetry {
  phase: RingVisitPhase;
  region: RingRegionId;
  /** Distance from Saturn's centre, km. */
  radiusKm: number;
  /** Height above the mid-plane, m: positive on the face the visit started on. */
  heightM: number;
  opticalDepth: number;
  particles: number;
  smallestDrawnCm: number;
  /** The Sun's elevation above the ring plane, degrees, on the face the camera is on (negative: lit from the other face). */
  sunElevationDeg: number;
  inSaturnShadow: boolean;
  /** Fraction of Saturn's visible disk that is sunlit, seen from here. */
  saturnLitFraction: number;
  orbitalSpeedKmS: number;
  periodHours: number;
  /** Spacing of the self-gravity wakes, m (null where they are not modelled). */
  wakeSpacingM: number | null;
}

export const initialRingTelemetry: RingTelemetry = {
  phase: "outside",
  region: "a",
  radiusKm: 0,
  heightM: 0,
  opticalDepth: 0,
  particles: 0,
  smallestDrawnCm: 0,
  sunElevationDeg: 0,
  inSaturnShadow: false,
  saturnLitFraction: 0,
  orbitalSpeedKmS: 0,
  periodHours: 0,
  wakeSpacingM: null,
};
