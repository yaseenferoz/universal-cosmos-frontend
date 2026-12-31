import { describe, expect, it } from "vitest";
import { EdgePush, KM_PER_PC, OVERVIEW_DEPARTURE_KM, pinchNotches, SOLAR_RETURN_KM, wheelNotches } from "./SpaceHandoff";
import { KM_PER_AU } from "../coordinates/CoordinateSystem";

describe("pushing past the Solar System's outer limit", () => {
  it("leaves only after a deliberate outward push at the edge", () => {
    const push = new EdgePush(3);
    expect(push.add(1, true, 0)).toBe(false);
    expect(push.add(1, true, 100)).toBe(false);
    expect(push.progress).toBeCloseTo(2 / 3);
    expect(push.add(1, true, 200)).toBe(true);
    // Completing starts a fresh push.
    expect(push.progress).toBe(0);
  });

  it("does not count input away from the edge, inward input, or a paused gesture", () => {
    const push = new EdgePush(3);
    push.add(2, true, 0);
    expect(push.add(2, false, 100)).toBe(false);
    expect(push.progress).toBe(0);
    push.add(2, true, 200);
    push.add(-1, true, 300);
    expect(push.progress).toBe(0);
    push.add(2, true, 400);
    // More than 1.2 s later the earlier notches no longer count.
    expect(push.add(2, true, 2000)).toBe(false);
    expect(push.add(1, true, 2100)).toBe(true);
    expect(push.add(Number.NaN, true, 2200)).toBe(false);
  });

  it("measures wheel and pinch input in notches", () => {
    expect(wheelNotches(100, 0)).toBe(1);
    expect(wheelNotches(3, 1)).toBeCloseTo(0.99);
    expect(wheelNotches(10_000, 0)).toBe(2.4);
    expect(wheelNotches(-100, 0)).toBe(-1);
    // Fingers closing by 1.5× is one outward notch; opening is inward.
    expect(pinchNotches(300, 200)).toBeCloseTo(1);
    expect(pinchNotches(200, 300)).toBeCloseTo(-1);
    expect(pinchNotches(0, 200)).toBe(0);
  });

  it("uses the IAU parsec and returns inside the Solar System view's ~67 au limit", () => {
    expect(KM_PER_PC / KM_PER_AU).toBeCloseTo(206_264.806, 3);
    expect(SOLAR_RETURN_KM / KM_PER_AU).toBeLessThan(1_000_000 * 10_000 / KM_PER_AU);
    expect(OVERVIEW_DEPARTURE_KM).toBeGreaterThan(SOLAR_RETURN_KM);
  });
});
