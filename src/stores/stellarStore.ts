import type { SpaceHandoff } from "../engine/navigation/SpaceHandoff";
import { create } from "zustand";
import type { DeepRef } from "../data/deep/deepSky";
import type { StellarTelemetry } from "../engine/stars/StellarEngine";
import type { DayPhaseTarget } from "../engine/stars/dayPhase";

/** Simulated days per real second; the first entry is real time. */
export const TIME_RATES = [
  { label: "Real time", daysPerSecond: 1 / 86400 },
  { label: "1 day / s", daysPerSecond: 1 },
  { label: "1 week / s", daysPerSecond: 7 },
  { label: "1 month / s", daysPerSecond: 30.44 },
  { label: "1 year / s", daysPerSecond: 365.25 },
  { label: "100 years / s", daysPerSecond: 36_525 },
  { label: "1,000 years / s", daysPerSecond: 365_250 },
  { label: "10,000 years / s", daysPerSecond: 3_652_500 },
] as const;

/** From this rate the stars visibly move, so their measured motions are loaded. */
export const STAR_MOTION_RATE = 36_525;

/** Signed days per second for a TIME_RATES index, run backwards or forwards. */
export function timeRateDays(rate: number, reverse: boolean): number {
  const days = TIME_RATES[rate]?.daysPerSecond ?? TIME_RATES[0].daysPerSecond;
  return reverse ? -days : days;
}

/** React-side state of the interstellar view. The engine owns per-frame state. */
interface StellarState {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** Galaxy and nebula catalogue (optional: the star map works without it). */
  deepStatus: "idle" | "loading" | "ready" | "error";
  selected: number | null;
  /** Planet index within the selected star's system. */
  selectedPlanet: number | null;
  /** Selected galaxy, nebula or the Milky Way (exclusive with a selected star). */
  selectedDeep: DeepRef | null;
  telemetry: StellarTelemetry | null;
  /** Faintest apparent magnitude drawn (naked eye ≈ 6.5). */
  magnitudeLimit: number;
  /** Rings around stars with known planets. */
  showPlanetHosts: boolean;
  /** Imagined (clearly labelled) planets around stars with none known. */
  imaginedPlanets: boolean;
  /** Illustrative glowing disks around the black holes that are being fed. */
  blackHoleDisks: boolean;
  /** Markers on every pulsar (a navigation overlay; otherwise only the selected or focused one). */
  pulsarsShown: boolean;
  /** The ΛCDM model of the cosmic web where no survey measured galaxies (an inference, clearly labelled). */
  inferredWeb: boolean;
  /** Index into TIME_RATES. */
  timeRate: number;
  /** The clock runs backwards. */
  timeReverse: boolean;
  /** The stars' measured motions (loaded from the first fast rate; until then stars stay at J2000). */
  starMotion: "idle" | "loading" | "ready" | "error";
  /** Increments to ask the engine to return planet and star positions to the present. */
  timeResetRequest: number;
  /** Increments to turn the surface explorer toward the host star. */
  faceStarRequest: number;
  /** Time-lapse to a time of day at the explorer's site (a new object each request). */
  dayPhaseRequest: { target: DayPhaseTarget } | null;
  flyRequest: number;
  flyTarget: { star: number; planet: number | null } | null;
  deepFlyRequest: number;
  /** A deep-sky flight not yet handed to the engine (it may not be mounted yet). */
  deepFlyTarget: { ref: DeepRef; distancePc?: number } | null;
  /**
   * Arrival from the Solar System view, not yet handed to the engine (it may not be mounted
   * yet): where its camera was, and a star to travel on to (null: carry on outward).
   */
  entry: { handoff: SpaceHandoff; star: number | null } | null;
  select: (index: number | null, planet?: number | null) => void;
  selectDeep: (ref: DeepRef | null) => void;
  flyTo: (index: number, planet?: number | null) => void;
  /** Fly to a galaxy, nebula or the Milky Way (optionally to a given distance, parsecs). */
  flyToDeep: (ref: DeepRef, distancePc?: number) => void;
  setMagnitudeLimit: (limit: number) => void;
  setShowPlanetHosts: (visible: boolean) => void;
  setImaginedPlanets: (shown: boolean) => void;
  setBlackHoleDisks: (shown: boolean) => void;
  setPulsarsShown: (shown: boolean) => void;
  setInferredWeb: (shown: boolean) => void;
  setTimeRate: (rate: number) => void;
  setTimeReverse: (reverse: boolean) => void;
  resetTime: () => void;
  faceStar: () => void;
  showDayPhase: (target: DayPhaseTarget) => void;
}

export const useStellarStore = create<StellarState>((set) => ({
  status: "idle",
  error: null,
  deepStatus: "idle",
  selected: null,
  selectedPlanet: null,
  selectedDeep: null,
  telemetry: null,
  magnitudeLimit: 6.5,
  showPlanetHosts: false,
  imaginedPlanets: true,
  blackHoleDisks: true,
  pulsarsShown: false,
  inferredWeb: true,
  timeRate: 0,
  timeReverse: false,
  starMotion: "idle",
  timeResetRequest: 0,
  faceStarRequest: 0,
  dayPhaseRequest: null,
  flyRequest: 0,
  flyTarget: null,
  entry: null,
  deepFlyRequest: 0,
  deepFlyTarget: null,
  select: (selected, planet = null) => set((state) => ({
    selected, selectedPlanet: selected === null ? null : planet, selectedDeep: selected === null ? state.selectedDeep : null,
  })),
  selectDeep: (selectedDeep) => set((state) => ({
    selectedDeep, selected: selectedDeep ? null : state.selected, selectedPlanet: selectedDeep ? null : state.selectedPlanet,
  })),
  flyTo: (index, planet = null) => set((state) => ({
    selected: index, selectedPlanet: planet, selectedDeep: null, flyTarget: { star: index, planet }, flyRequest: state.flyRequest + 1,
  })),
  flyToDeep: (ref, distancePc) => set((state) => ({
    selectedDeep: ref, selected: null, selectedPlanet: null, deepFlyTarget: { ref, distancePc }, deepFlyRequest: state.deepFlyRequest + 1,
  })),
  setMagnitudeLimit: (limit) => set({ magnitudeLimit: Number.isFinite(limit) ? Math.min(12, Math.max(2, limit)) : 6.5 }),
  setShowPlanetHosts: (showPlanetHosts) => set({ showPlanetHosts }),
  setImaginedPlanets: (imaginedPlanets) => set({ imaginedPlanets }),
  setBlackHoleDisks: (blackHoleDisks) => set({ blackHoleDisks }),
  setPulsarsShown: (pulsarsShown) => set({ pulsarsShown }),
  setInferredWeb: (inferredWeb) => set({ inferredWeb }),
  setTimeRate: (rate) => set({ timeRate: Number.isInteger(rate) && rate >= 0 && rate < TIME_RATES.length ? rate : 0 }),
  setTimeReverse: (timeReverse) => set({ timeReverse }),
  resetTime: () => set((state) => ({ timeRate: 0, timeReverse: false, timeResetRequest: state.timeResetRequest + 1 })),
  faceStar: () => set((state) => ({ faceStarRequest: state.faceStarRequest + 1 })),
  showDayPhase: (target) => set({ dayPhaseRequest: { target } }),
}));
