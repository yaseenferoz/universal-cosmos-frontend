import { describe, expect, it } from "vitest";
import { dialArc, dialPoint, dialStops, dialTicks, type Dial } from "./dialGeometry";

const sagging: Dial = { width: 300, height: 52, centerY: -388, radius: 430, direction: 1 };
const bowing: Dial = { width: 300, height: 54, centerY: 54 + 388, radius: 430, direction: -1 };

describe("dial geometry", () => {
  it("sags in the middle with the centre above, and bows up with it below", () => {
    expect(dialPoint(sagging, 0)).toEqual({ x: 150, y: 42 });
    expect(dialPoint(sagging, 19).y).toBeLessThan(42);
    expect(dialPoint(bowing, 0)).toEqual({ x: 150, y: 12 });
    expect(dialPoint(bowing, 19).y).toBeGreaterThan(12);
    // Mirror images: the same shape, flipped top to bottom.
    expect(dialPoint(bowing, 15).y).toBeCloseTo(54 - dialPoint({ ...sagging, height: 54, centerY: -388 }, 15).y, 6);
    expect(dialPoint(bowing, -15).x).toBeCloseTo(300 - dialPoint(bowing, 15).x, 6);
  });

  it("stays inside the dial over the arc's span", () => {
    for (const dial of [sagging, bowing])
      for (let degrees = -19; degrees <= 19; degrees += 1) {
        const point = dialPoint(dial, degrees);
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(dial.width);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(dial.height);
      }
  });

  it("draws arcs with the sweep that follows the circle", () => {
    expect(dialArc(sagging, -19, 19)).toMatch(/ 0 0 0 /);
    expect(dialArc(bowing, -19, 19)).toMatch(/ 0 0 1 /);
    expect(dialTicks(bowing, -18, 18, 1.5, 432, 435).split("M").length - 1).toBe(25);
  });

  it("spaces stops evenly about the centre line", () => {
    expect(dialStops(6, 6)).toEqual([-15, -9, -3, 3, 9, 15]);
    expect(dialStops(3, 12)).toEqual([-12, 0, 12]);
    expect(dialStops(1, 6)).toEqual([0]);
  });
});
