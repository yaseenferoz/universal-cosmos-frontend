import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Line, LineBasicMaterial } from "three";
import type { ObjectId } from "../../types/celestial";
import type { Cartesian, ViewMode } from "../coordinates/CoordinateSystem";
import { KM_PER_EXPLORATION_UNIT } from "../coordinates/CoordinateSystem";
import { trajectoryPathTimes, trajectoryRecord } from "../ephemeris/spacecraftTrajectories";
import { MS_PER_DAY } from "../ephemeris/time";

/** Most vertices a trail draws; the buffers are allocated once at this size. */
export const TRAIL_MAX_POINTS = 6000;
const PAST_ALPHA = 0.55;
const FUTURE_ALPHA = 0.16;
/** Overview shows every craft's path, the focused one brighter. */
const OVERVIEW_EMPHASIS = [0.45, 1] as const;

export interface TrailFrame {
  /** Position relative to the craft's parent (engine axes, km) at a TDB instant. */
  positionAt: (tdbMs: number) => Cartesian | null;
  /** Overview display offset from the parent for a parent-relative position (km). */
  overviewOffset: (km: Cartesian) => Cartesian;
}

/**
 * The path of a spacecraft on a JPL trajectory: past (brighter) and predicted future (dimmer),
 * the whole trajectory or a window around the displayed moment. Exploration writes vertices
 * relative to the craft every frame, so the path stays precise where the camera is (float32
 * buffers cannot hold positions 160 AU out to the metre); Overview vertices are static display
 * offsets from the parent.
 */
export class SpacecraftTrail {
  readonly line: Line<BufferGeometry, LineBasicMaterial>;
  private readonly positions = new Float32Array(TRAIL_MAX_POINTS * 3);
  private readonly colors = new Float32Array(TRAIL_MAX_POINTS * 4);
  private readonly positionAttribute = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
  private readonly colorAttribute = new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage);
  private readonly color: Color;
  private times: number[] = [];
  private km = new Float64Array(0);
  private builtAt = Number.NaN;
  private overviewBuilt = false;
  /** Vertex index of the present (the craft itself) in the drawn buffers. */
  private split = -1;
  private shownSplit = -1;
  private shownEmphasis = -1;

  constructor(readonly id: ObjectId, color = "#d6b779") {
    this.color = new Color(color);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", this.positionAttribute);
    geometry.setAttribute("color", this.colorAttribute);
    geometry.setDrawRange(0, 0);
    // A display overlay: not tone-mapped, so it keeps its brightness whatever the exposure
    // (which climbs far from the Sun).
    this.line = new Line(geometry, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
    this.line.name = `${id} trajectory`;
    // Vertices change every frame in Exploration; bounds would need recomputing each time.
    this.line.frustumCulled = false;
  }

  /** Number of vertices currently drawn: the sampled path plus the craft's present position. */
  get count(): number {
    return this.times.length ? this.times.length + 1 : 0;
  }

  /**
   * Bring the trail up to date for the displayed moment. `craftKm` is the craft's current
   * parent-relative position (engine axes, km); `focused` brightens the trail in Overview.
   * The present position is inserted between past and future samples, so the line passes
   * through the craft (a chord between samples can miss it by tens of km).
   */
  update(tdbMs: number, mode: ViewMode, craftKm: Cartesian, focused: boolean, frame: TrailFrame): void {
    const rebuilt = this.ensureWindow(tdbMs, frame);
    const n = this.times.length;
    if (!n) {
      this.line.geometry.setDrawRange(0, 0);
      return;
    }
    const split = this.presentIndex(tdbMs);
    const moved = split !== this.split;
    this.split = split;
    if (mode === "exploration") {
      // Relative to the craft: the present vertex is the origin.
      this.overviewBuilt = false;
      for (let i = 0; i < n; i++) {
        const w = i < split ? i : i + 1;
        this.positions[w * 3] = (this.km[i * 3] - craftKm.x) / KM_PER_EXPLORATION_UNIT;
        this.positions[w * 3 + 1] = (this.km[i * 3 + 1] - craftKm.y) / KM_PER_EXPLORATION_UNIT;
        this.positions[w * 3 + 2] = (this.km[i * 3 + 2] - craftKm.z) / KM_PER_EXPLORATION_UNIT;
      }
      this.positions.fill(0, split * 3, split * 3 + 3);
      this.markPositions(0, n + 1);
    } else {
      const full = rebuilt || moved || !this.overviewBuilt;
      if (full) {
        const point = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < n; i++) {
          const w = i < split ? i : i + 1;
          point.x = this.km[i * 3];
          point.y = this.km[i * 3 + 1];
          point.z = this.km[i * 3 + 2];
          const offset = frame.overviewOffset(point);
          this.positions[w * 3] = offset.x;
          this.positions[w * 3 + 1] = offset.y;
          this.positions[w * 3 + 2] = offset.z;
        }
        this.overviewBuilt = true;
      }
      const present = frame.overviewOffset(craftKm);
      this.positions[split * 3] = present.x;
      this.positions[split * 3 + 1] = present.y;
      this.positions[split * 3 + 2] = present.z;
      // Only the present vertex moves between resamples.
      if (full) this.markPositions(0, n + 1);
      else this.markPositions(split, 1);
    }
    const emphasis = mode === "overview" ? OVERVIEW_EMPHASIS[focused ? 1 : 0] : 1;
    this.updateColors(n + 1, emphasis, rebuilt);
    this.line.geometry.setDrawRange(0, n + 1);
  }

  /** Number of samples at or before the moment: where the present vertex goes. */
  private presentIndex(tdbMs: number): number {
    const times = this.times;
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= tdbMs) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Resample the path when the displayed moment leaves the built window. True if rebuilt. */
  private ensureWindow(tdbMs: number, frame: TrailFrame): boolean {
    const record = trajectoryRecord(this.id);
    if (!record) return false;
    let from = record.startTdb;
    let to = record.stopTdb;
    if (record.trail) {
      const span = (record.trail.pastDays + record.trail.futureDays) * MS_PER_DAY;
      // Rebuild after a tenth of the window; the margin keeps the full window drawn until then.
      if (Number.isFinite(this.builtAt) && Math.abs(tdbMs - this.builtAt) < span * 0.1) return false;
      from = tdbMs - record.trail.pastDays * MS_PER_DAY - span * 0.1;
      to = tdbMs + record.trail.futureDays * MS_PER_DAY + span * 0.1;
    } else if (Number.isFinite(this.builtAt)) return false;
    // One slot stays free for the present position.
    const times = trajectoryPathTimes(this.id, from, to, 4, TRAIL_MAX_POINTS - 1);
    const km = new Float64Array(times.length * 3);
    const kept: number[] = [];
    for (const t of times) {
      const position = frame.positionAt(t);
      if (!position) continue;
      km[kept.length * 3] = position.x;
      km[kept.length * 3 + 1] = position.y;
      km[kept.length * 3 + 2] = position.z;
      kept.push(t);
    }
    if (!kept.length) return false; // samples not loaded yet: try again next frame
    this.times = kept;
    this.km = km;
    this.builtAt = tdbMs;
    this.split = -1;
    return true;
  }

  private markPositions(first: number, count: number): void {
    this.positionAttribute.clearUpdateRanges();
    this.positionAttribute.addUpdateRange(first * 3, count * 3);
    this.positionAttribute.needsUpdate = true;
  }

  /** Past (up to and including the present vertex) bright, future dim; rewritten only when the present crosses a sample. */
  private updateColors(count: number, emphasis: number, force: boolean): void {
    const split = this.split;
    if (!force && split === this.shownSplit && emphasis === this.shownEmphasis) return;
    this.shownSplit = split;
    this.shownEmphasis = emphasis;
    const { r, g, b } = this.color;
    for (let i = 0; i < count; i++) {
      this.colors[i * 4] = r;
      this.colors[i * 4 + 1] = g;
      this.colors[i * 4 + 2] = b;
      this.colors[i * 4 + 3] = (i <= split ? PAST_ALPHA : FUTURE_ALPHA) * emphasis;
    }
    this.colorAttribute.clearUpdateRanges();
    this.colorAttribute.addUpdateRange(0, count * 4);
    this.colorAttribute.needsUpdate = true;
  }

  dispose(): void {
    this.line.removeFromParent();
    this.line.geometry.dispose();
    this.line.material.dispose();
  }
}
