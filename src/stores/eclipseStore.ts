import { create } from "zustand";
import { ECLIPSE_2027_ELEMENTS, ECLIPSE_2027_PLACES } from "../data/eclipses/eclipse2027";
import type { GeographicPoint } from "../engine/eclipse/besselian";
import { ECLIPSE_DELTA_T_SECONDS } from "../engine/eclipse/eclipseShadow";
import { observerReport } from "../engine/eclipse/observerReport";
import type { EclipseSkyView } from "../engine/eclipse/EclipseSkyRenderer";
import { daysSinceModelEpoch, simulationUtcMs } from "../utils/simulationTime";
import { MINUTE_PER_SECOND, useExplorationStore } from "./explorationStore";

/** Where the eclipse is watched from: a listed place, or a point picked on the globe or located. */
export interface EclipseObserver extends GeographicPoint {
  name: string;
  /** A place from ECLIPSE_2027_PLACES, or null for a picked point. */
  placeId: string | null;
}

/**
 * Looking down on a place: the view fits this share of the globe's radius (the region around it).
 * Close enough that the globe overfills the target reticle's limit, so the reticle steps aside.
 */
export const PLACE_FRAMING = 0.5;
const DEFAULT_PLACE = ECLIPSE_2027_PLACES.find((place) => place.id === "luxor") ?? ECLIPSE_2027_PLACES[0];
const observerOf = (place: typeof DEFAULT_PLACE): EclipseObserver =>
  ({ latDeg: place.latDeg, lonDeg: place.lonDeg, name: place.name, placeId: place.id });

interface EclipseState {
  open: boolean;
  observer: EclipseObserver;
  /** A tap on the globe chooses the observer's point (instead of selecting Earth). */
  picking: boolean;
  skyView: EclipseSkyView;
  /** Each increment asks the engine to look down on viewTarget; framing is the share of the globe's radius to fit (1: whole disc). */
  viewRequest: number;
  viewTarget: GeographicPoint;
  viewFraming: number;
  /** Open the panel on Earth, at a place's eclipse if the clock is not already in it. */
  openEclipse: (placeId?: string) => void;
  close: () => void;
  choosePlace: (id: string) => void;
  choosePoint: (latDeg: number, lonDeg: number, name?: string) => void;
  setPicking: (picking: boolean) => void;
  setSkyView: (view: EclipseSkyView) => void;
  lookAt: (point: GeographicPoint, framing?: number) => void;
}

/** Set the model clock to a UTC instant, with the given playback. */
export function setModelTime(utcMs: number, playing: boolean, speed = MINUTE_PER_SECOND): void {
  useExplorationStore.setState((state) => ({
    simulationDays: daysSinceModelEpoch(utcMs, state.simulationEpoch),
    resetTimeRequest: state.resetTimeRequest + 1,
    playing,
    speed,
  }));
}

/** The eclipse's whole span on Earth (first to last penumbral contact) in UTC ms, from the elements. */
export function eclipseWindowUtc(): [number, number] {
  const { dateUtcMs, validFromTdtHours, validToTdtHours } = ECLIPSE_2027_ELEMENTS;
  const offset = ECLIPSE_DELTA_T_SECONDS * 1000;
  return [dateUtcMs + validFromTdtHours * 3_600_000 - offset, dateUtcMs + validToTdtHours * 3_600_000 - offset];
}

/** A few minutes before the observer's totality (or maximum): where a visit starts. */
export function arrivalTimeFor(observer: GeographicPoint): number | null {
  const report = observerReport(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, observer.latDeg, observer.lonDeg);
  const c = report.circumstances;
  if (!c || report.kind === "none" || report.kind === "set") return null;
  return (c.totalStartMs ?? c.maximumMs) - 4 * 60_000;
}

export const useEclipseStore = create<EclipseState>((set, get) => ({
  open: false,
  observer: observerOf(DEFAULT_PLACE),
  picking: false,
  skyView: "sun",
  viewRequest: 0,
  viewTarget: { latDeg: DEFAULT_PLACE.latDeg, lonDeg: DEFAULT_PLACE.lonDeg },
  viewFraming: PLACE_FRAMING,
  openEclipse: (placeId) => {
    const place = ECLIPSE_2027_PLACES.find((item) => item.id === placeId);
    const observer = place ? observerOf(place) : get().observer;
    const exploration = useExplorationStore.getState();
    if (exploration.viewMode !== "exploration" || exploration.selectedId !== "earth") exploration.selectObject("earth");
    useExplorationStore.setState({ informationOpen: false });
    const [start, end] = eclipseWindowUtc();
    const now = simulationUtcMs(useExplorationStore.getState().simulationDays, useExplorationStore.getState().simulationEpoch);
    if (now < start || now > end) {
      const arrival = arrivalTimeFor(observer);
      if (arrival !== null) setModelTime(arrival, true);
    }
    set((state) => ({
      open: true, observer, picking: false,
      viewRequest: state.viewRequest + 1, viewTarget: { latDeg: observer.latDeg, lonDeg: observer.lonDeg }, viewFraming: PLACE_FRAMING,
    }));
  },
  close: () => set({ open: false, picking: false }),
  choosePlace: (id) => {
    const place = ECLIPSE_2027_PLACES.find((item) => item.id === id);
    if (!place) return;
    set((state) => ({
      observer: observerOf(place), picking: false,
      viewRequest: state.viewRequest + 1, viewTarget: { latDeg: place.latDeg, lonDeg: place.lonDeg }, viewFraming: PLACE_FRAMING,
    }));
  },
  choosePoint: (latDeg, lonDeg, name) => {
    if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg) || Math.abs(latDeg) > 90) return;
    const lon = ((((lonDeg + 180) % 360) + 360) % 360) - 180;
    set({ observer: { latDeg, lonDeg: lon, name: name ?? "Picked point", placeId: null }, picking: false });
  },
  setPicking: (picking) => set({ picking }),
  setSkyView: (skyView) => set({ skyView }),
  lookAt: (point, framing = PLACE_FRAMING) =>
    set((state) => ({ viewRequest: state.viewRequest + 1, viewTarget: { latDeg: point.latDeg, lonDeg: point.lonDeg }, viewFraming: framing })),
}));
