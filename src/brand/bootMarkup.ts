import { MARK_VIEW, markCentre, markMarkup } from "./markGeometry.ts";

/**
 * The loading screen's content, shared by the static screen in index.html (injected at build by
 * scripts/site-brand.ts) and the app's LoadingScreen, so that the two match element for element
 * (see bootScreen.ts). Its styles are inline in index.html, so they apply at first paint.
 */

/** The points light in this order while loading, each with its label below the mark. */
export const BOOT_POINTS = ["L1", "L2", "L3", "L4", "L5"] as const;

/**
 * The large body's centre as a percentage of the mark's box: the frame turns about it. The turn
 * is on an HTML wrapper, not the SVG group, so the compositor runs it and it keeps turning while
 * the app's script is busy building the scene.
 */
export function turnOrigin(): string {
  const { x, y } = markCentre();
  const pct = (value: number) => `${Number((value / MARK_VIEW * 100).toFixed(3))}%`;
  return `${pct(x)} ${pct(y)}`;
}

export function bootContent(): string {
  return `<div class="boot-spin" style="--lm-origin:${turnOrigin()}" aria-hidden="true">`
    + `<svg class="boot-mark" viewBox="0 0 24 24" focusable="false">${markMarkup()}</svg></div>`
    + "<p class=\"boot-eyebrow\">Universal Cosmos</p>"
    + "<p class=\"boot-title\">A new perspective.</p>"
    + "<p class=\"boot-line\">Preparing your window to the universe</p>"
    + "<div class=\"boot-track\" aria-hidden=\"true\"><span></span></div>"
    + `<p class="boot-legend" aria-hidden="true">${BOOT_POINTS.map((point) => `<span>${point}</span>`).join("")}</p>`;
}

export function bootScreenHtml(): string {
  return `<div id="boot" class="boot" role="status">${bootContent()}</div>`;
}
