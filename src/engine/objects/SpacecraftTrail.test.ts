import { readFileSync } from "node:fs";
import type { BufferAttribute } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eclipticRelativeKm } from "../ephemeris/analyticEphemeris";
import { eclipticToEngine } from "../ephemeris/kepler";
import { setSpacecraftTrajectories, trajectoryRecord } from "../ephemeris/spacecraftTrajectories";
import { KM_PER_EXPLORATION_UNIT, trajectoryOverviewOffset } from "../coordinates/CoordinateSystem";
import { SpacecraftTrail, TRAIL_MAX_POINTS, type TrailFrame } from "./SpacecraftTrail";

const frameFor = (id: string, parentId: string): TrailFrame => ({
  positionAt: (tdbMs) => {
    const position = eclipticRelativeKm(id, tdbMs);
    return position ? eclipticToEngine(position) : null;
  },
  overviewOffset: (km) => trajectoryOverviewOffset(parentId, km),
});

function loadAsset() {
  const bytes = readFileSync(new URL("../../../public/ephemeris/spacecraft-trajectories.bin", import.meta.url));
  setSpacecraftTrajectories(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

const vertex = (trail: SpacecraftTrail, i: number) => {
  const array = trail.line.geometry.getAttribute("position").array;
  return [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
};
const alpha = (trail: SpacecraftTrail, i: number) => trail.line.geometry.getAttribute("color").array[i * 4 + 3];

describe("spacecraft trail", () => {
  beforeEach(loadAsset);
  afterEach(() => setSpacecraftTrajectories(null));

  it("draws Voyager 1's whole path relative to the craft, the past brighter than the predicted future", () => {
    const frame = frameFor("voyager-1", "sun");
    const trail = new SpacecraftTrail("voyager-1");
    const now = Date.parse("2026-12-11T00:00:00Z");
    const craft = frame.positionAt(now)!;
    trail.update(now, "exploration", craft, true, frame);
    expect(trail.count).toBeGreaterThan(100);
    expect(trail.count).toBeLessThanOrEqual(TRAIL_MAX_POINTS);
    expect(trail.line.geometry.drawRange.count).toBe(trail.count);
    // The first vertex is the launch, near Earth: about the craft's own distance back towards the Sun.
    const [x, y, z] = vertex(trail, 0);
    const launch = frame.positionAt(trajectoryRecord("voyager-1")!.startTdb)!;
    expect(x).toBeCloseTo((launch.x - craft.x) / KM_PER_EXPLORATION_UNIT, 0);
    expect(y).toBeCloseTo((launch.y - craft.y) / KM_PER_EXPLORATION_UNIT, 0);
    expect(z).toBeCloseTo((launch.z - craft.z) / KM_PER_EXPLORATION_UNIT, 0);
    expect(alpha(trail, 0)).toBeGreaterThan(alpha(trail, trail.count - 1));
    // The line passes through the craft: one vertex is the craft itself, the last bright one.
    const present = Array.from({ length: trail.count }, (_, i) => i).filter((i) => vertex(trail, i).every((v) => v === 0));
    expect(present).toHaveLength(1);
    expect(alpha(trail, present[0])).toBeGreaterThan(alpha(trail, present[0] + 1));
    trail.dispose();
  });

  it("draws Overview offsets from the parent, and resamples a windowed path only after it moves on", () => {
    const frame = frameFor("juno-spacecraft", "jupiter");
    const trail = new SpacecraftTrail("juno-spacecraft");
    const now = Date.parse("2025-01-01T00:00:00Z");
    trail.update(now, "overview", frame.positionAt(now)!, false, frame);
    const first = vertex(trail, 0);
    const count = trail.count;
    // Every vertex lies outside Jupiter's Overview sphere (radius 2.5).
    for (let i = 0; i < count; i += 25) expect(Math.hypot(...vertex(trail, i))).toBeGreaterThan(2.5);
    // The craft's own Overview position is on the line, and is refreshed every frame.
    const presentAt = (t: number) => {
      const offset = frame.overviewOffset(frame.positionAt(t)!);
      return Array.from({ length: trail.count }, (_, i) => vertex(trail, i))
        .some(([x, y, z]) => Math.hypot(x - offset.x, y - offset.y, z - offset.z) < 1e-5);
    };
    expect(presentAt(now)).toBe(true);
    trail.update(now + 3_600_000, "overview", frame.positionAt(now + 3_600_000)!, false, frame);
    expect(presentAt(now + 3_600_000)).toBe(true);
    // A day later (well under a tenth of the 50-day window) the same samples are kept.
    const later = now + 86_400_000;
    trail.update(later, "overview", frame.positionAt(later)!, false, frame);
    expect(vertex(trail, 0)).toEqual(first);
    // Twenty days later the window is resampled around the new moment.
    const after = now + 20 * 86_400_000;
    trail.update(after, "overview", frame.positionAt(after)!, false, frame);
    expect(vertex(trail, 0)).not.toEqual(first);
    trail.dispose();
  });

  it("re-uploads every vertex after switching from Exploration to Overview", () => {
    const frame = frameFor("juno-spacecraft", "jupiter");
    const trail = new SpacecraftTrail("juno-spacecraft");
    const now = Date.parse("2025-01-01T00:00:00Z");
    trail.update(now, "overview", frame.positionAt(now)!, false, frame);
    trail.update(now, "exploration", frame.positionAt(now)!, true, frame);
    trail.update(now, "overview", frame.positionAt(now)!, false, frame);
    const ranges = (trail.line.geometry.getAttribute("position") as BufferAttribute).updateRanges;
    expect(ranges).toEqual([{ start: 0, count: trail.count * 3 }]);
    trail.dispose();
  });

  it("draws nothing until the trajectory has loaded, then fills in", () => {
    setSpacecraftTrajectories(null);
    const frame = frameFor("jwst", "earth");
    const trail = new SpacecraftTrail("jwst");
    const now = Date.parse("2026-06-01T00:00:00Z");
    trail.update(now, "exploration", { x: 0, y: 0, z: 0 }, true, frame);
    expect(trail.count).toBe(0);
    loadAsset();
    trail.update(now, "exploration", frame.positionAt(now)!, true, frame);
    expect(trail.count).toBeGreaterThan(50);
    trail.dispose();
  });
});
