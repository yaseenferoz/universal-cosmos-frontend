import type { ObjectId } from "./celestial";

export type LunarPhase =
  | "orbit"
  | "loading"
  | "approach"
  | "descending"
  | "surface"
  | "ascending"
  | "error";

/** The physics descent being shown (see engine/navigation/descent). */
export interface DescentTelemetry {
  /** "Sky-crane entry, descent and landing". */
  title: string;
  reference: string;
  /** A powered descent from orbit, with no atmosphere to fly through. */
  airless: boolean;
  stage: string;
  /** −1 while coasting to the start of the descent. */
  stageIndex: number;
  stageCount: number;
  /** Mission time since the entry interface (or the start of the powered descent), s. */
  missionTimeS: number;
  durationS: number;
  speedMs: number;
  /** Up positive. */
  verticalMs: number;
  /** Felt acceleration in standard gravities (9.80665 m/s²). */
  feltG: number;
  peakG: number;
  /** Null without an atmosphere. */
  mach: number | null;
  /** Mission seconds per displayed second (null while coasting). */
  timeScale: number | null;
}

export interface LunarTelemetry {
  bodyId?: ObjectId;
  reconstruction?: boolean;
  /** Measured site manifest id (the Moon's or a prepared site); absent for reconstructions. */
  siteId?: string;
  /** The site has a registered surface photograph, and whether it is currently shown. */
  photoAvailable?: boolean;
  photoVisible?: boolean;
  atmospheric?: boolean;
  phase: LunarPhase;
  latDeg: number;
  lonDeg: number;
  elevationM: number;
  altitudeM: number;
  resolutionM: number;
  sourceId: string;
  coverageNotice: string;
  visibleTiles: number;
  pendingTiles: number;
  residentBytes: number;
  solarAltitudeDeg: number;
  /** Present while a descent is being flown. */
  descent?: DescentTelemetry | null;
  error: string | null;
}

export const initialLunarTelemetry: LunarTelemetry = {
  phase: "orbit",
  latDeg: 20.1908,
  lonDeg: 30.7717,
  elevationM: 0,
  altitudeM: 0,
  resolutionM: 0,
  sourceId: "",
  coverageNotice: "",
  visibleTiles: 0,
  pendingTiles: 0,
  residentBytes: 0,
  solarAltitudeDeg: 0,
  error: null,
};
