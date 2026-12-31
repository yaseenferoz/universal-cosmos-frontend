import { useEffect } from "react";
import { tourById } from "../../data/tours";
import { useExplorationStore } from "../../stores/explorationStore";
import { useTourStore } from "../../stores/tourStore";
import { openLink } from "../links/shareLinks";

/** Each move in a tour takes a ticket; an arrival still waiting when a newer one starts is dropped. */
let latest = 0;

function showStop(tourId: string, stop: number): void {
  const at = tourById(tourId)?.stops[stop];
  if (!at) return;
  const ticket = ++latest;
  const current = () => ticket === latest && useTourStore.getState().tourId === tourId;
  openLink(at.target, { orbit: at.view === "orbit", current }).catch((error: unknown) => console.warn("This tour stop could not be opened:", error));
}

/** Moves the camera to each stop as the tour advances (stores/tourStore.ts). */
export function useTours(): void {
  useEffect(() => useTourStore.subscribe((next, previous) => {
    if (next.tourId === null) {
      latest++;
      return;
    }
    if (next.tourId !== previous.tourId) useExplorationStore.setState({ mobileNavigationOpen: false, dialog: null });
    if (next.tourId !== previous.tourId || next.stop !== previous.stop) showStop(next.tourId, next.stop);
  }), []);
}
