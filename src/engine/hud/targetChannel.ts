/**
 * Where the selected object is on screen, for the target reticle (components/hud). The engine that
 * owns the frame writes it straight to the element React registered, as CSS custom properties, the
 * way it moves the object labels: React state never changes per frame. A write is skipped unless
 * the target moved by a quarter pixel, so a still view costs nothing.
 *
 * Coordinates are CSS pixels from the viewport's top left; the radius is the object's disk on
 * screen (render radius over distance, times the focal length in pixels), with a floor for points.
 */

export interface TargetPlacement {
  x: number;
  y: number;
  radius: number;
}

/** Bracket radius around a point-like target (a star, a distant planet), CSS pixels. */
export const MIN_TARGET_RADIUS_PX = 14;
/** Past this share of the shorter screen side the disk fills the view and the reticle steps aside. */
export const MAX_TARGET_FRACTION = 0.62;
/** Smallest change written, CSS pixels. */
const MOVE_PX = 0.25;

/** The part of a target channel the engines use (tests pass a stand-in). */
export interface TargetSink {
  place(at: TargetPlacement | null): void;
}

/** Whether a target at (x, y) with this disk radius gets a reticle in a width × height view. */
export function placementShown(x: number, y: number, radius: number, width: number, height: number): boolean {
  if (!(width > 0 && height > 0) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius)) return false;
  if (radius > MAX_TARGET_FRACTION * Math.min(width, height)) return false;
  return x >= 0 && x <= width && y >= 0 && y <= height;
}

/**
 * The style surface the channel writes to: an HTMLElement in the app, a plain object in tests.
 * Only custom properties and one attribute are touched, never layout properties.
 */
export interface TargetElement {
  style: { setProperty(name: string, value: string): void };
  setAttribute(name: string, value: string): void;
}

export class TargetChannel implements TargetSink {
  private element: TargetElement | null = null;
  private x = Number.NaN;
  private y = Number.NaN;
  private radius = Number.NaN;
  private shown = false;

  /** React registers its reticle on mount (null on unmount); a new element starts hidden. */
  attach(element: TargetElement | null): void {
    this.element = element;
    this.x = this.y = this.radius = Number.NaN;
    this.shown = false;
    element?.setAttribute("data-placed", "false");
  }

  /** Each frame: the target's place on screen, or null when it is off screen or there is none. */
  place(at: TargetPlacement | null): void {
    const element = this.element;
    if (!element) return;
    if (!at) {
      if (this.shown) {
        this.shown = false;
        element.setAttribute("data-placed", "false");
      }
      return;
    }
    const radius = Math.max(at.radius, MIN_TARGET_RADIUS_PX);
    if (!(Math.abs(at.x - this.x) < MOVE_PX)) {
      this.x = at.x;
      element.style.setProperty("--tx", `${at.x.toFixed(1)}px`);
    }
    if (!(Math.abs(at.y - this.y) < MOVE_PX)) {
      this.y = at.y;
      element.style.setProperty("--ty", `${at.y.toFixed(1)}px`);
    }
    if (!(Math.abs(radius - this.radius) < MOVE_PX)) {
      this.radius = radius;
      element.style.setProperty("--tr", `${radius.toFixed(1)}px`);
    }
    if (!this.shown) {
      this.shown = true;
      element.setAttribute("data-placed", "true");
    }
  }
}

/** The Solar System view's reticle. */
export const solarTarget = new TargetChannel();
/** The star map's reticle. */
export const stellarTarget = new TargetChannel();
