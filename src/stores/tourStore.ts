import { create } from "zustand";
import { tourById } from "../data/tours";

/**
 * Which guided tour is running and at which stop (data/tours.ts). Moving the camera is
 * features/tours/useTours.ts's job; this store only holds the place in the tour.
 */
interface TourState {
  tourId: string | null;
  stop: number;
  start: (id: string) => void;
  next: () => void;
  previous: () => void;
  /** Go to a stop (clamped to the tour). */
  go: (stop: number) => void;
  end: () => void;
}

export const useTourStore = create<TourState>((set, get) => ({
  tourId: null,
  stop: 0,
  start: (id) => {
    if (tourById(id)) set({ tourId: id, stop: 0 });
  },
  next: () => get().go(get().stop + 1),
  previous: () => get().go(get().stop - 1),
  go: (stop) => {
    const tour = tourById(get().tourId);
    if (!tour) return;
    const clamped = Math.min(Math.max(Math.round(stop), 0), tour.stops.length - 1);
    if (clamped !== get().stop) set({ stop: clamped });
  },
  end: () => set({ tourId: null, stop: 0 }),
}));
