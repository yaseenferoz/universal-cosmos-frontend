import type { SpacecraftElements } from "../../types/celestial";

/**
 * How long public SGP4 elements stay usable. SGP4 with fresh elements is good to about a
 * kilometre near the epoch; errors grow by a few kilometres a day and reboosts make old
 * elements obsolete. (No SGP4 code here, so the main bundle can import it cheaply.)
 */
/** Elements older than this are not used: their predictions can be hundreds of kilometres off. */
export const MAX_LIVE_ELEMENT_AGE_DAYS = 14;
/** Past this age the interface warns that the live position is approximate. */
export const ELEMENT_AGE_WARNING_DAYS = 3;
const DAY_MS = 86_400_000;

/** Days between the element epoch and a moment (negative before the epoch). */
export function elementAgeDays(elements: SpacecraftElements, utcMs: number): number {
  return (utcMs - elements.epochMs) / DAY_MS;
}

/** Whether these elements are recent enough to stand for the real position at `utcMs`. */
export function liveElementsUsable(elements: SpacecraftElements, utcMs: number): boolean {
  return Math.abs(elementAgeDays(elements, utcMs)) <= MAX_LIVE_ELEMENT_AGE_DAYS;
}
