import { describe, expect, it } from "vitest";
import { placeLabels, segmentCrosses, type LabelRect } from "./skyLabels";

const BOUNDS: LabelRect = { x: 0, y: 0, width: 300, height: 200 };
const overlaps = (a: LabelRect, b: LabelRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("eclipse sky labels", () => {
  it("puts a label right of its dot when there is room", () => {
    const [spot] = placeLabels([{ x: 100, y: 100, radius: 2, width: 40, height: 10 }], BOUNDS, []);
    expect(spot?.rect.x).toBe(106);
    expect(spot?.rect.y).toBe(95);
  });

  it("flips a label to the left at the frame's right edge instead of clipping it", () => {
    const [spot] = placeLabels([{ x: 290, y: 100, radius: 2, width: 40, height: 10 }], BOUNDS, []);
    expect(spot).not.toBeNull();
    expect(spot!.rect.x + spot!.rect.width).toBeLessThanOrEqual(290);
  });

  it("never lets two labels, or a label and an obstacle, overlap", () => {
    const obstacles: LabelRect[] = [{ x: 210, y: 0, width: 90, height: 16 }];
    const requests = Array.from({ length: 12 }, (_, i) => ({ x: 120 + (i % 4) * 9, y: 14 + Math.floor(i / 4) * 7, radius: 2, width: 52, height: 10 }));
    const placed = placeLabels(requests, BOUNDS, obstacles).filter((spot) => spot !== null);
    expect(placed.length).toBeGreaterThan(3);
    for (const [i, a] of placed.entries()) {
      expect(obstacles.some((o) => overlaps(a.rect, o))).toBe(false);
      for (const b of placed.slice(i + 1)) expect(overlaps(a.rect, b.rect)).toBe(false);
    }
  });

  it("moves a label out to the wider ring, with a leader, when the near spots are blocked", () => {
    const sun: LabelRect = { x: 85, y: 85, width: 30, height: 30 };
    const [spot] = placeLabels([{ x: 107, y: 100, radius: 3, width: 30, height: 10 }], BOUNDS, [sun]);
    expect(spot?.leader).not.toBeNull();
    expect(overlaps(spot!.rect, sun)).toBe(false);
  });

  it("keeps leader lines off captions and other labels", () => {
    const sun: LabelRect = { x: 85, y: 85, width: 30, height: 30 };
    const caption: LabelRect = { x: 112, y: 60, width: 120, height: 28 };
    const [spot] = placeLabels([{ x: 107, y: 100, radius: 3, width: 30, height: 10 }], BOUNDS, [sun], [caption]);
    expect(spot?.leader).not.toBeNull();
    expect(segmentCrosses(spot!.leader!, caption)).toBe(false);
    expect(overlaps(spot!.rect, caption)).toBe(false);
  });

  it("tells when a segment passes through a box", () => {
    const box: LabelRect = { x: 10, y: 10, width: 10, height: 10 };
    expect(segmentCrosses({ x0: 0, y0: 0, x1: 30, y1: 30 }, box)).toBe(true);
    expect(segmentCrosses({ x0: 0, y0: 0, x1: 30, y1: 0 }, box)).toBe(false);
    expect(segmentCrosses({ x0: 0, y0: 25, x1: 25, y1: 0 }, box)).toBe(true);
    expect(segmentCrosses({ x0: 0, y0: 5, x1: 5, y1: 0 }, box)).toBe(false);
  });

  it("drops a label that has nowhere to go", () => {
    const wall: LabelRect = { x: 0, y: 0, width: 300, height: 200 };
    expect(placeLabels([{ x: 150, y: 100, radius: 2, width: 30, height: 10 }], BOUNDS, [wall])).toEqual([null]);
  });
});
