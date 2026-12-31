import { useEffect } from "react";
import { formatLink, parseLink, type LinkTarget } from "../../data/links";
import { useExplorationStore } from "../../stores/explorationStore";
import { useEclipseStore } from "../../stores/eclipseStore";
import { useSkyStore } from "../../stores/skyStore";
import { placeFromKey } from "../../data/sky/skyPlaces";

/** The one eclipse with a panel, by date (its link key). */
export const ECLIPSE_LINK_KEY = "2027-08-02";

/**
 * Keeps the address in step with what is on screen (data/links.ts), and opens the place an
 * address names on arrival. The address is replaced, never pushed: moving around adds no history
 * entries, and Back leaves the site as before.
 */
const BASE_TITLE = typeof document === "undefined" ? "Universal Cosmos" : document.title;

/** While an arrival from a link is under way, the address keeps the link. */
let arriving = false;
/** The address is read once per page load (React may run the effect twice in development). */
let arrived = false;

/** Show `target` in the address bar and `name` in the tab title (null: the default view). */
export function writeLink(target: LinkTarget | null, name: string | null): void {
  if (arriving) return;
  const search = formatLink(target);
  if (window.location.search !== search)
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}${window.location.hash}`);
  document.title = name ? `${name} | Universal Cosmos` : BASE_TITLE;
}

/** Resolves once `ready` holds for the exploration store (or at once). */
function whenExploration(ready: (state: ReturnType<typeof useExplorationStore.getState>) => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (ready(useExplorationStore.getState())) return resolve();
    const unsubscribe = useExplorationStore.subscribe((state) => {
      if (!ready(state)) return;
      unsubscribe();
      resolve();
    });
  });
}

/** The night sky's address: a listed place or coordinates; your own location is never written. */
function writeSkyLink(): void {
  const place = useSkyStore.getState().place;
  const key = !place || place.kind === "device" ? "tonight" : place.id;
  writeLink({ kind: "sky", key }, place && place.kind !== "device" ? `The sky from ${place.name}` : "The sky tonight");
}

/** The Solar System's part of the address: the selected body, or the overview. */
function writeSolarLink(): void {
  if (useSkyStore.getState().active) return writeSkyLink();
  const state = useExplorationStore.getState();
  if (state.viewMode === "stars") return;
  if (state.viewMode === "overview") return writeLink({ kind: "view", view: "overview" }, "Solar System");
  if (useEclipseStore.getState().open) return writeLink({ kind: "eclipse", key: ECLIPSE_LINK_KEY }, "Total solar eclipse, 2 August 2027");
  const id = state.selectedId;
  if (id === null || id === "earth") return writeLink(null, null);
  writeLink({ kind: "object", key: id }, state.objects.find((object) => object.id === id)?.name ?? null);
}

export interface OpenOptions {
  /** For a binary pulsar: arrive far enough out to see its orbit. */
  orbit?: boolean;
  /** Checked before the camera moves; false once a later request has replaced this one. */
  current?: () => boolean;
}

/**
 * Shows the place a target names, as its address would open it. Star-map places are found
 * by the star map's own module, loaded on first use. Places that do not exist are ignored.
 */
export async function openLink(target: LinkTarget, options: OpenOptions = {}): Promise<void> {
  const current = options.current ?? (() => true);
  const exploration = useExplorationStore.getState();
  if (target.kind === "sky") {
    if (current()) useSkyStore.getState().open(placeFromKey(target.key) ?? undefined);
    return;
  }
  if (target.kind === "eclipse") {
    await whenExploration((state) => state.status !== "loading");
    if (current() && target.key === ECLIPSE_LINK_KEY && useExplorationStore.getState().objects.some((object) => object.id === "earth"))
      useEclipseStore.getState().openEclipse();
    return;
  }
  if (target.kind === "object") {
    await whenExploration((state) => state.status !== "loading");
    if (current() && useExplorationStore.getState().objects.some((object) => object.id === target.key)) exploration.selectObject(target.key);
    return;
  }
  if (target.kind === "view" && target.view === "overview") {
    exploration.setViewMode("overview");
    return;
  }
  exploration.setViewMode("stars");
  if (target.kind === "view" && target.view === "stars") return;
  const { arriveOnStarMap } = await import("../stars/starMapLinks");
  await arriveOnStarMap(target, { ...options, current });
}

/** Opens the place the address names, once per page load. */
export async function arriveFromLink(search: string): Promise<void> {
  const target = parseLink(search);
  if (arrived || target === null) return;
  arrived = arriving = true;
  try {
    await openLink(target);
  } catch (error) {
    console.warn("This link could not be opened:", error);
  } finally {
    arriving = false;
    // Show where the arrival ended (or the view, if the link named nothing that exists).
    writeSolarLink();
    if (useExplorationStore.getState().viewMode === "stars") void import("../stars/starMapLinks").then((module) => module.writeStarMapLink());
  }
}

/** Opens the address's place once, then keeps the address up to date in the Solar System views. */
export function useShareLinks(): void {
  useEffect(() => {
    void arriveFromLink(window.location.search);
    const unsubscribeEclipse = useEclipseStore.subscribe((next, previous) => {
      if (next.open !== previous.open) writeSolarLink();
    });
    const unsubscribeSky = useSkyStore.subscribe((next, previous) => {
      if (next.active !== previous.active || (next.active && next.place !== previous.place)) writeSolarLink();
    });
    const unsubscribe = useExplorationStore.subscribe((next, previous) => {
      if (next.viewMode !== previous.viewMode || next.selectedId !== previous.selectedId || next.objects !== previous.objects) writeSolarLink();
    });
    return () => {
      unsubscribe();
      unsubscribeEclipse();
      unsubscribeSky();
    };
  }, []);
}
