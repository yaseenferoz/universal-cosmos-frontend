import type { StationOrbitTelemetry } from "./StationEngine";

/** Orbit playback speeds offered (1× = real time: one orbit in about 92 minutes). */
export const STATION_ORBIT_SPEEDS = [1, 60, 300, 1200] as const;
export const DEFAULT_STATION_ORBIT_SPEED = 1;

/** Orbit telemetry before the engine reports (shared by the engine and the interface). */
export const INITIAL_STATION_ORBIT: StationOrbitTelemetry = {
  playing: true, speed: DEFAULT_STATION_ORBIT_SPEED, elapsedSeconds: 0, progress: 0, latitudeDeg: 0, longitudeDeg: 20,
  sunAltitudeDeg: 45, source: "illustrative", live: false, utcMs: null, altitudeKm: 400, elements: null,
};
