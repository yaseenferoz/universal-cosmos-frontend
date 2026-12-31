import { useEffect } from "react";
import { loadDeepSky, type DeepSkyCatalog } from "../../data/deep/deepSky";
import { binaryModel, orbitViewKm } from "../../data/deep/pulsarOrbit";
import { KM_PER_PC } from "../../data/deep/pulsars";
import type { LinkTarget } from "../../data/links";
import { loadStarCatalog } from "../../data/stars/starCatalog";
import { isDeepLink, resolveStarMapLink, starMapLink, type StarMapPlace } from "../../data/stars/starLinks";
import { useExplorationStore } from "../../stores/explorationStore";
import { useStellarStore } from "../../stores/stellarStore";
import { writeLink, type OpenOptions } from "../links/shareLinks";

/** The star map's part of shareable links (features/links/shareLinks.ts). */

/** Resolves once `ready` holds for the star map's store. */
function whenStarMap(ready: (state: ReturnType<typeof useStellarStore.getState>) => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (ready(useStellarStore.getState())) return resolve();
    const unsubscribe = useStellarStore.subscribe((state) => {
      if (!ready(state)) return;
      unsubscribe();
      resolve();
    });
  });
}

/** How far out to arrive at a binary pulsar to see its whole orbit (pc); undefined for the usual close-up. */
function orbitDistancePc(deep: DeepSkyCatalog | null, index: number): number | undefined {
  const pulsar = deep?.pulsars.pulsars[index];
  const model = pulsar ? binaryModel(pulsar) : null;
  return model ? orbitViewKm(model) / KM_PER_PC : undefined;
}

/** Flies to the place a link names, once the star map (and, for deep-sky places, its catalogue) is ready. */
export async function arriveOnStarMap(target: LinkTarget, options: OpenOptions = {}): Promise<void> {
  const current = options.current ?? (() => true);
  const deepWanted = isDeepLink(target);
  const [stars, deep] = await Promise.all([loadStarCatalog(), deepWanted ? loadDeepSky() : Promise.resolve(null)]);
  const place = resolveStarMapLink(target, stars, deep);
  if (place === null) return;
  await whenStarMap((state) => state.status === "ready" && (!deepWanted || state.deepStatus === "ready" || state.deepStatus === "error"));
  if (!current() || useExplorationStore.getState().viewMode !== "stars") return;
  if ("ref" in place) {
    const { ref } = place;
    const distancePc = ref.kind === "milky-way" ? 60_000 : ref.kind === "pulsar" && options.orbit ? orbitDistancePc(deep, ref.index) : undefined;
    useStellarStore.getState().flyToDeep(ref, distancePc);
  } else useStellarStore.getState().flyTo(place.star, place.planet);
}

/**
 * Opens the star map and flies to a place the Solar System's search found there, once the map
 * (and, for deep-sky places, its catalogue) is ready. Nothing moves if the view changed meanwhile.
 */
export async function travelOnStarMap(place: StarMapPlace): Promise<void> {
  useExplorationStore.getState().setViewMode("stars");
  const deepWanted = "ref" in place && place.ref.kind !== "milky-way";
  await whenStarMap((state) => state.status === "ready" && (!deepWanted || state.deepStatus === "ready" || state.deepStatus === "error"));
  if (useExplorationStore.getState().viewMode !== "stars") return;
  if ("ref" in place) useStellarStore.getState().flyToDeep(place.ref, place.ref.kind === "milky-way" ? 60_000 : undefined);
  else useStellarStore.getState().flyTo(place.star, place.planet);
}

let latest = 0;
/** Shows the star map's selection in the address bar (the star map itself when nothing is selected). */
export async function writeStarMapLink(): Promise<void> {
  if (useExplorationStore.getState().viewMode !== "stars") return;
  const ticket = ++latest;
  const state = useStellarStore.getState();
  const place: StarMapPlace | null = state.selectedDeep ? { ref: state.selectedDeep }
    : state.selected !== null ? { star: state.selected, planet: state.selectedPlanet } : null;
  const wantsDeep = place !== null && "ref" in place && place.ref.kind !== "milky-way";
  const [stars, deep] = await Promise.all([loadStarCatalog(), wantsDeep ? loadDeepSky() : Promise.resolve(null)]);
  if (ticket !== latest || useExplorationStore.getState().viewMode !== "stars") return;
  const { target, name } = starMapLink(stars, deep, place);
  writeLink(target, name);
}

/** Keeps the address up to date while the star map is on screen. */
export function useStarMapLinks(): void {
  useEffect(() => {
    const write = () => void writeStarMapLink().catch(() => undefined);
    write();
    const stopStars = useStellarStore.subscribe((next, previous) => {
      if (next.selected !== previous.selected || next.selectedPlanet !== previous.selectedPlanet || next.selectedDeep !== previous.selectedDeep) write();
    });
    const stopViews = useExplorationStore.subscribe((next, previous) => {
      if (next.viewMode !== previous.viewMode) write();
    });
    return () => {
      stopStars();
      stopViews();
    };
  }, []);
}
