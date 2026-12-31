/**
 * Names in the sky, as plain DOM text over the canvas: a pool reused frame to frame (no React).
 * Each frame the engine offers candidates in priority order; a label is shown only where it
 * fits without touching one already placed or leaving the screen, so names never overlap.
 */
export type LabelKind = "compass" | "body" | "star" | "constellation";

export interface LabelCandidate {
  key: string;
  text: string;
  kind: LabelKind;
  /** Screen position of the object, CSS pixels from the top left. */
  x: number;
  y: number;
  /** Gap to leave beside the object, CSS pixels. */
  offset: number;
  /** Compass and constellation names sit centred on their point. */
  centred?: boolean;
}

/** A screen rectangle in CSS pixels from the viewport's top left. */
export interface ScreenRect { x0: number; y0: number; x1: number; y1: number }

const LINE_HEIGHT = 15;

export class SkyLabels {
  private readonly elements = new Map<string, HTMLSpanElement>();
  private readonly widths = new Map<string, number>();
  private readonly shown = new Set<string>();

  constructor(private readonly layer: HTMLElement) {}

  private element(candidate: LabelCandidate): HTMLSpanElement {
    let element = this.elements.get(candidate.key);
    if (!element) {
      element = document.createElement("span");
      element.className = `sky-label is-${candidate.kind}`;
      element.textContent = candidate.text;
      element.setAttribute("aria-hidden", "true");
      this.layer.append(element);
      this.elements.set(candidate.key, element);
    } else if (element.textContent !== candidate.text) {
      element.textContent = candidate.text;
      this.widths.delete(candidate.key);
    }
    return element;
  }

  private width(candidate: LabelCandidate, element: HTMLSpanElement): number {
    let width = this.widths.get(candidate.key);
    if (width === undefined) {
      element.style.transform = "translate3d(-9999px, 0, 0)";
      element.hidden = false;
      width = element.offsetWidth;
      this.widths.set(candidate.key, width);
    }
    return width;
  }

  /** Show the candidates that fit, in the order given; hide the rest. */
  update(candidates: readonly LabelCandidate[], width: number, height: number, keepClear: readonly ScreenRect[] = []): void {
    const placed: ScreenRect[] = [...keepClear];
    const next = new Set<string>();
    for (const candidate of candidates) {
      if (next.has(candidate.key)) continue;
      const element = this.element(candidate);
      const w = this.width(candidate, element);
      const x0 = candidate.centred ? candidate.x - w / 2 : candidate.x + candidate.offset;
      const y0 = candidate.centred ? candidate.y - LINE_HEIGHT / 2 : candidate.y - LINE_HEIGHT / 2;
      const rect = { x0, y0, x1: x0 + w, y1: y0 + LINE_HEIGHT };
      const inside = rect.x0 >= 2 && rect.y0 >= 2 && rect.x1 <= width - 2 && rect.y1 <= height - 2;
      if (!inside || placed.some((other) => rect.x0 < other.x1 + 3 && rect.x1 > other.x0 - 3 && rect.y0 < other.y1 + 1 && rect.y1 > other.y0 - 1)) continue;
      placed.push(rect);
      next.add(candidate.key);
      element.hidden = false;
      element.style.transform = `translate3d(${Math.round(rect.x0)}px, ${Math.round(rect.y0)}px, 0)`;
    }
    for (const key of this.shown) if (!next.has(key)) {
      const element = this.elements.get(key);
      if (element) element.hidden = true;
    }
    // Elements measured this frame but not placed stay hidden too.
    for (const [key, element] of this.elements) if (!next.has(key) && !element.hidden) element.hidden = true;
    this.shown.clear();
    for (const key of next) this.shown.add(key);
  }

  dispose(): void {
    for (const element of this.elements.values()) element.remove();
    this.elements.clear();
  }
}
