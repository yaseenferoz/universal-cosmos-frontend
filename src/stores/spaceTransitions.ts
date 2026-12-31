import type { SpaceHandoff } from "../engine/navigation/SpaceHandoff";
import type { ObjectId } from "../types/celestial";
import { useExplorationStore } from "./explorationStore";
import { useStellarStore } from "./stellarStore";

/**
 * Moves between the Solar System view and the star map as one continuous space: each hands
 * the other its camera (direction from the Sun and distance) along with the switch.
 */

/** Zoomed out past the Solar System's edge: carry on outward among the stars. */
export function leaveSolarSystem(handoff: SpaceHandoff): void {
  useStellarStore.setState({ entry: { handoff, star: null } });
  useExplorationStore.getState().setViewMode("stars");
}

/** A star picked in the Solar System sky: leave from where the camera is and fly to it. */
export function travelToStar(star: number, handoff: SpaceHandoff): void {
  useStellarStore.setState({ entry: { handoff, star }, selected: star, selectedPlanet: null, selectedDeep: null });
  useExplorationStore.getState().setViewMode("stars");
}

/** Zoomed in on the Sun in the star map: continue in the Solar System view. */
export function returnToSolarSystem(handoff: SpaceHandoff): void {
  useExplorationStore.getState().arriveFromStars(handoff);
}

/** One of our planets chosen in the star map, now home at the Sun: continue in the Solar System view and fly to it. */
export function visitSolarBody(id: ObjectId, handoff: SpaceHandoff): void {
  useExplorationStore.getState().arriveFromStars(handoff, id);
}
