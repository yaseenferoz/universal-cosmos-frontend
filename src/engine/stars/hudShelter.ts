/**
 * Keeps sky labels out from under the interface. Panels that labels must avoid carry the
 * `data-hud` attribute (the UI marks them; the engine only measures them), and labels whose
 * text would fall inside one are not placed: names drifting behind the header, the caption or
 * a translucent panel read as overlapping text.
 */
export const HUD_ATTRIBUTE = "data-hud";

/** Container pixels (the label layer's coordinates). */
export interface HudRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Approximate text box of a label anchored at (x, y): LabelPool's offset, padding and dot. */
export function labelBox(x: number, y: number, textLength: number): HudRect {
  return { left: x, top: y - 4, right: x + 30 + textLength * 6, bottom: y + 16 };
}

export function overlaps(a: HudRect, b: HudRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Whether a label at (x, y) with `textLength` characters would be under any of `rects`. */
export function labelCovered(rects: readonly HudRect[], x: number, y: number, textLength: number): boolean {
  if (!rects.length) return false;
  const box = labelBox(x, y, textLength);
  return rects.some((rect) => overlaps(box, rect));
}

/** The marked panels' rectangles, re-measured a few times a second. */
export class HudShelter {
  private rects: HudRect[] = [];
  private measuredAt = -Infinity;

  constructor(private readonly container: HTMLElement, private readonly intervalMs = 250) {}

  /**
   * Re-measure (throttled). Call at the start of a frame, before its DOM writes: reading
   * layout after them would force an extra layout.
   */
  update(now: number): void {
    if (now - this.measuredAt < this.intervalMs) return;
    this.measuredAt = now;
    const origin = this.container.getBoundingClientRect();
    const rects: HudRect[] = [];
    for (const element of document.querySelectorAll<HTMLElement>(`[${HUD_ATTRIBUTE}]`)) {
      const r = element.getBoundingClientRect();
      // Hidden (display: none) panels measure 0 x 0.
      if (r.width === 0 || r.height === 0) continue;
      rects.push({ left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top });
    }
    this.rects = rects;
  }

  /** For LabelPool.place: whether a label at (x, y) would sit under a panel. */
  readonly covers = (x: number, y: number, textLength: number): boolean => labelCovered(this.rects, x, y, textLength);
}
