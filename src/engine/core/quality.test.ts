import { describe, expect, it } from "vitest";
import {
  ADAPTIVE_MIN_RATIO, ADAPTIVE_STARTUP_GRACE_MS, adaptiveStartRatio, initialAdaptiveResolution, MOBILE_AUTO_MAX_RATIO, MOBILE_AUTO_SHARP_FROM,
  MOBILE_AUTO_START_RATIO, nextAdaptiveResolution, qualityConfig, sharpFromRatio, type AdaptiveResolutionState,
} from "./quality";

describe("rendering quality budget", () => {
  it("caps retina displays to the preset budget", () => {
    expect(qualityConfig("low", 4).pixelRatio).toBe(1);
    expect(qualityConfig("medium", 4).pixelRatio).toBe(1.5);
    expect(qualityConfig("high", 4).pixelRatio).toBe(2);
  });
  it("draws touch devices' automatic quality with Low's content but sharper than Low's 1×", () => {
    expect(qualityConfig("auto", 3, true)).toEqual({ ...qualityConfig("low", 3, true), pixelRatio: MOBILE_AUTO_MAX_RATIO });
    expect(qualityConfig("auto", 1.25, true).pixelRatio).toBe(1.25); // never above the screen's own
    expect(qualityConfig("low", 3, true).pixelRatio).toBe(1); // choosing Low still means 1×
    expect(qualityConfig("auto", 3, false)).toEqual(
      qualityConfig("medium", 3, false),
    );
    expect(adaptiveStartRatio("auto", true)).toBe(MOBILE_AUTO_START_RATIO);
    expect(adaptiveStartRatio("auto", false)).toBe(Infinity);
    expect(adaptiveStartRatio("high", true)).toBe(Infinity);
    expect(sharpFromRatio("auto", true)).toBe(MOBILE_AUTO_SHARP_FROM);
    expect(sharpFromRatio("medium", true)).toBe(Infinity);
  });
  it("never supersamples a device below its native ratio and grows geometry-independent density by preset", () => {
    expect(qualityConfig("high", 1).pixelRatio).toBe(1);
    expect(qualityConfig("high").stars).toBeGreaterThan(
      qualityConfig("medium").stars,
    );
    expect(qualityConfig("medium").stars).toBeGreaterThan(
      qualityConfig("low").stars,
    );
  });
});

describe("adaptive resolution", () => {
  const start = 0;
  const step = (state: AdaptiveResolutionState, fps: number, ratio: number, now: number) =>
    nextAdaptiveResolution(state, fps, ratio, 1.5, now, start);
  /** Two slow intervals in a row, 300 ms apart (the star map's adaptation interval). */
  const slow = (state: AdaptiveResolutionState, ratio: number, now: number) => step(step(state, 20, ratio, now - 300), 20, ratio, now);

  it("ignores start-up hitches from texture uploads and shader compiles", () => {
    const state = step(initialAdaptiveResolution(), 5, 1.5, ADAPTIVE_STARTUP_GRACE_MS - 1);
    expect(state.limit).toBe(Infinity);
  });
  it("drops under sustained slow frames and stops at the minimum ratio", () => {
    let state = slow(initialAdaptiveResolution(), 1.5, 10_000);
    expect(state.limit).toBeCloseTo(1.35, 10);
    state = slow(state, ADAPTIVE_MIN_RATIO, 15_000);
    expect(state.limit).toBeCloseTo(1.35, 10);
  });
  it("ignores one long frame after start-up (a catalogue parsed, a shader linked)", () => {
    let state = step(initialAdaptiveResolution(), 3, 1.5, 20_000);
    expect(state.limit).toBe(Infinity);
    state = step(state, 60, 1.5, 20_300);
    state = step(state, 3, 1.5, 25_000);
    expect(state.limit).toBe(Infinity); // hitches apart never add up
    state = step(state, 60, 1.5, 25_300);
    expect(slow(state, 1.5, 30_000).limit).toBeCloseTo(1.35, 10);
  });
  it("recovers after two fast intervals instead of staying blurry for the session", () => {
    let state = slow(initialAdaptiveResolution(), 1.5, 10_000); // drop to 1.35
    state = slow(state, 1.35, 15_000); // drop to 1.2
    state = step(state, 58, 1.2, 80_000);
    expect(state.limit).toBeCloseTo(1.2, 10); // one fast interval is not enough
    state = step(state, 58, 1.2, 85_000);
    expect(state.limit).toBeCloseTo(1.35, 10);
    state = step(step(state, 58, 1.35, 90_000), 58, 1.35, 95_000);
    expect(state.limit).toBe(Infinity); // back at the preset maximum
  });
  describe("on a touch device at Auto (starts at 1.5×, preset 2×, sharp above 1×)", () => {
    const phone = (state: AdaptiveResolutionState, fps: number, ratio: number, now: number) =>
      nextAdaptiveResolution(state, fps, ratio, MOBILE_AUTO_MAX_RATIO, now, start, MOBILE_AUTO_SHARP_FROM);
    const twice = (state: AdaptiveResolutionState, fps: number, ratio: number, now: number) => phone(phone(state, fps, ratio, now - 300), fps, ratio, now);

    it("starts at 1.5× and climbs to 2× while frames stay fast", () => {
      let state = initialAdaptiveResolution(MOBILE_AUTO_START_RATIO);
      expect(state.limit).toBe(1.5);
      state = phone(state, 60, 1.5, ADAPTIVE_STARTUP_GRACE_MS - 1);
      expect(state.limit).toBe(1.5); // not during the start-up grace
      let ratio = 1.5;
      for (let now = 10_000; state.limit !== Infinity && now < 20_000; now += 600) {
        state = twice(state, 60, ratio, now);
        if (state.limit !== Infinity) ratio = state.limit;
      }
      expect(state.limit).toBe(Infinity); // at the preset: 2×
      expect(ratio).toBeCloseTo(1.95, 10);
    });
    it("gives back the extra sharpness, down to Low's 1×, when frames fall below 45 a second", () => {
      let state = twice(initialAdaptiveResolution(MOBILE_AUTO_START_RATIO), 40, 1.5, 10_000);
      expect(state.limit).toBeCloseTo(1.35, 10);
      state = twice(state, 40, 1.1, 15_000);
      expect(state.limit).toBe(1); // not below 1× for 40 frames a second
      state = twice(state, 40, 1, 20_000);
      expect(state.limit).toBe(1); // at 1×, 40 is fine, as before
      state = twice(state, 20, 1, 25_000);
      expect(state.limit).toBeCloseTo(0.85, 10); // genuinely slow: as on any device
    });
  });
  it("does not oscillate by immediately retrying a ratio that just failed", () => {
    let state = slow(initialAdaptiveResolution(), 1.5, 10_000); // 1.5 failed
    state = step(step(state, 58, 1.35, 15_000), 58, 1.35, 20_000);
    expect(state.limit).toBeCloseTo(1.35, 10);
    state = step(step(state, 58, 1.35, 75_000), 58, 1.35, 80_000);
    expect(state.limit).toBe(Infinity); // retried only after a minute
  });
});
