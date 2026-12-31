import { create } from "zustand";
import type { SpaceHandoff } from "../engine/navigation/SpaceHandoff";
import type { CelestialObject, ObjectId, Quality } from "../types/celestial";
import { SIMULATION_EPOCH } from "../data/catalog";
import { daysSinceModelEpoch, REAL_TIME_DAYS_PER_SECOND } from "../utils/simulationTime";

/** One minute of model time per second: an eclipse's totality lasts a few seconds. */
export const MINUTE_PER_SECOND = 1 / 1440;
export const TIME_SPEEDS = [REAL_TIME_DAYS_PER_SECOND, MINUTE_PER_SECOND, 0.01, 0.1, 1, 10, 100] as const;
export type CameraMode = "orbit" | "free";
/** "stars" swaps in the interstellar engine (parsec scale), like the ISS visit. */
export type ViewMode = "exploration" | "overview" | "stars";
export type DialogName = "search" | "settings" | "help" | "tours" | null;
/** A hand-over from the star map: where its camera was, and the body to fly on to. */
export interface SolarArrival {
  handoff: SpaceHandoff;
  target: ObjectId;
}

interface ExplorationState {
  objects: CelestialObject[];
  selectedId: ObjectId | null;
  lastTargetId: ObjectId;
  informationOpen: boolean;
  playing: boolean;
  speed: number;
  simulationDays: number;
  simulationEpoch: string;
  quality: Quality;
  starDensity: number;
  showOrbits: boolean;
  showLabels: boolean;
  cameraMode: CameraMode;
  viewMode: ViewMode;
  imageryStatus: {
    objectId: ObjectId;
    state: string;
    messages: string[];
  } | null;
  dialog: DialogName;
  collection: string;
  mobileNavigationOpen: boolean;
  status: "loading" | "ready" | "error";
  error: string | null;
  fps: number;
  effectiveQuality: string;
  cameraDistance: number;
  /** Camera to the selected body's centre, km (Exploration view only; engine telemetry, 400 ms). */
  targetRangeKm: number | null;
  /** The selected body's modeled distance from the Sun, km (engine telemetry, 400 ms). */
  targetSunKm: number | null;
  focusRequest: number;
  resetViewRequest: number;
  resetTimeRequest: number;
  /** The camera is at the outer limit (zooming further out leaves for the star map). */
  atOuterEdge: boolean;
  /** The star map may be built ahead, hidden, so going there is instant (desktop). */
  starsWarm: boolean;
  /** Arrival from the star map, not yet handed to the engine (it may not be mounted yet). */
  solarArrival: SolarArrival | null;
  selectObject: (id: ObjectId) => void;
  clearSelection: () => void;
  setInformationOpen: (open: boolean) => void;
  togglePlayback: () => void;
  setSpeed: (speed: number) => void;
  setQuality: (quality: Quality) => void;
  setStarDensity: (density: number) => void;
  setShowOrbits: (show: boolean) => void;
  setShowLabels: (show: boolean) => void;
  setCameraMode: (mode: CameraMode) => void;
  setViewMode: (mode: ViewMode) => void;
  openDialog: (dialog: DialogName) => void;
  openCollection: (collection: string) => void;
  resetView: () => void;
  resetTime: () => void;
  /** Return from the star map: the Sun in focus, the camera where the star map's was. */
  /** Continue from the star map in the Solar System view, then fly to `target` (default: stay at the Sun). */
  arriveFromStars: (handoff: SpaceHandoff, target?: ObjectId) => void;
}

export const useExplorationStore = create<ExplorationState>((set) => ({
  objects: [],
  selectedId: "earth",
  lastTargetId: "earth",
  informationOpen: false,
  playing: true,
  speed: REAL_TIME_DAYS_PER_SECOND,
  simulationDays: daysSinceModelEpoch(Date.now()),
  simulationEpoch: SIMULATION_EPOCH,
  quality: "auto",
  starDensity: 1,
  showOrbits: true,
  showLabels: true,
  cameraMode: "orbit",
  viewMode: "exploration",
  imageryStatus: null,
  dialog: null,
  collection: "Stars",
  mobileNavigationOpen: false,
  status: "loading",
  error: null,
  fps: 0,
  effectiveQuality: "auto",
  cameraDistance: 0,
  targetRangeKm: null,
  targetSunKm: null,
  focusRequest: 0,
  resetViewRequest: 0,
  resetTimeRequest: 0,
  atOuterEdge: false,
  starsWarm: false,
  solarArrival: null,
  selectObject: (id) =>
    set((state) => ({
      selectedId: id,
      lastTargetId: id,
      informationOpen: state.informationOpen,
      viewMode: "exploration",
      imageryStatus: null,
      focusRequest: state.focusRequest + 1,
      dialog: null,
      mobileNavigationOpen: false,
      cameraMode: "orbit",
    })),
  clearSelection: () => set({ selectedId: null, informationOpen: false }),
  setInformationOpen: (open) => set({ informationOpen: open }),
  togglePlayback: () => set((state) => ({ playing: !state.playing })),
  setSpeed: (speed) =>
    set({
      speed: Number.isFinite(speed)
        ? Math.max(REAL_TIME_DAYS_PER_SECOND, Math.min(100, speed))
        : REAL_TIME_DAYS_PER_SECOND,
    }),
  setQuality: (quality) => set({ quality }),
  setStarDensity: (density) =>
    set({
      starDensity: Number.isFinite(density)
        ? Math.max(0.25, Math.min(2, density))
        : 1,
    }),
  setShowOrbits: (showOrbits) => set({ showOrbits }),
  setShowLabels: (showLabels) => set({ showLabels }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setViewMode: (viewMode) =>
    set((state) => ({
      viewMode,
      starsWarm: state.starsWarm || viewMode === "stars",
      atOuterEdge: false,
      selectedId:
        viewMode === "overview"
          ? null
          : (state.selectedId ?? state.lastTargetId),
      informationOpen: false,
      mobileNavigationOpen: false,
      dialog: null,
      cameraMode: "orbit",
      imageryStatus: null,
      resetViewRequest:
        state.viewMode === viewMode
          ? state.resetViewRequest + 1
          : state.resetViewRequest,
    })),
  openDialog: (dialog) => set({ dialog, mobileNavigationOpen: false }),
  // Collections (galaxies, nebulae) open the star map's search on that collection.
  openCollection: (collection) =>
    set({ collection, viewMode: "stars", starsWarm: true, atOuterEdge: false, dialog: "search", informationOpen: false, mobileNavigationOpen: false, cameraMode: "orbit" }),
  resetView: () =>
    set((state) => ({
      resetViewRequest: state.resetViewRequest + 1,
      selectedId:
        state.viewMode === "overview"
          ? null
          : (state.selectedId ?? state.lastTargetId),
      informationOpen: false,
      cameraMode: "orbit",
      dialog: null,
      mobileNavigationOpen: false,
    })),
  resetTime: () =>
    set((state) => ({
      simulationDays: daysSinceModelEpoch(Date.now(), state.simulationEpoch),
      resetTimeRequest: state.resetTimeRequest + 1,
    })),
  arriveFromStars: (handoff, target = "sun") =>
    set({
      viewMode: "exploration",
      selectedId: target,
      lastTargetId: target,
      solarArrival: { handoff, target },
      informationOpen: false,
      mobileNavigationOpen: false,
      dialog: null,
      cameraMode: "orbit",
      imageryStatus: null,
      atOuterEdge: false,
    }),
}));
