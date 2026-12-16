import { Vector3 } from "three";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { apparentMagnitude } from "./stellarPhysics";

/** Faintest apparent magnitude (from the Sun) that can be picked: about the naked-eye limit. */
export const SKY_PICK_MAGNITUDE = 6.5;

/** Score bonus per magnitude of brightness, in units of the pick tolerance. */
const BRIGHTNESS_PREFERENCE = 0.05;

/**
 * Catalogue stars as seen from the Sun, for picking in the Solar System view's sky. That sky
 * is a photograph taken from the inner Solar System, where stellar parallax is far below a
 * pixel, so a star's direction from the Sun is its direction from anywhere the camera can be.
 */
export class SkyStarIndex {
  readonly count: number;
  /** Catalogue index of each pickable star. */
  readonly indices: Int32Array;
  /** Apparent visual magnitude from the Sun. */
  readonly magnitudes: Float32Array;
  /** Unit direction from the Sun, engine axes (x, y, z per star). */
  private readonly directions: Float32Array;

  constructor(readonly catalog: StarCatalog, limit = SKY_PICK_MAGNITUDE) {
    const chosen: number[] = [];
    const chosenMagnitudes: number[] = [];
    const p = catalog.positions;
    // Index 0 is the Sun itself.
    for (let i = 1; i < catalog.count; i++) {
      const distance = Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      if (!(distance > 0)) continue;
      const magnitude = apparentMagnitude(catalog.absMag[i], distance);
      if (!(magnitude <= limit)) continue;
      chosen.push(i);
      chosenMagnitudes.push(magnitude);
    }
    this.count = chosen.length;
    this.indices = Int32Array.from(chosen);
    this.magnitudes = Float32Array.from(chosenMagnitudes);
    this.directions = new Float32Array(this.count * 3);
    chosen.forEach((index, k) => {
      const distance = Math.hypot(p[index * 3], p[index * 3 + 1], p[index * 3 + 2]);
      for (let axis = 0; axis < 3; axis++) this.directions[k * 3 + axis] = p[index * 3 + axis] / distance;
    });
  }

  /**
   * The star nearest `direction` (unit, engine axes) within `toleranceRad`, preferring the
   * brighter of close neighbours (the one a viewer sees there). Catalogue index, or null.
   */
  pick(direction: Vector3, toleranceRad: number): number | null {
    if (!(toleranceRad > 0)) return null;
    const minimumDot = Math.cos(toleranceRad);
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    const d = this.directions;
    for (let k = 0; k < this.count; k++) {
      const dot = d[k * 3] * direction.x + d[k * 3 + 1] * direction.y + d[k * 3 + 2] * direction.z;
      if (dot < minimumDot) continue;
      const angle = Math.acos(Math.min(1, dot));
      const score = angle / toleranceRad - BRIGHTNESS_PREFERENCE * (SKY_PICK_MAGNITUDE - this.magnitudes[k]);
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best < 0 ? null : this.indices[best];
  }

  /** Unit direction from the Sun to a catalogue star. */
  directionOf(index: number, target = new Vector3()): Vector3 {
    const p = this.catalog.positions;
    return target.set(p[index * 3], p[index * 3 + 1], p[index * 3 + 2]).normalize();
  }

  /** Distance from the Sun, parsecs. */
  distancePc(index: number): number {
    const p = this.catalog.positions;
    return Math.hypot(p[index * 3], p[index * 3 + 1], p[index * 3 + 2]);
  }
}
