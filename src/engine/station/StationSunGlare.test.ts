import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { probeDiskTexels, sunAngleOutsideFrame } from "./StationSunGlare";

const fromAxis = (deg: number) => new Vector3(Math.sin((deg * Math.PI) / 180), 0, -Math.cos((deg * Math.PI) / 180));

describe("camera glare from the Sun at the ISS", () => {
  it("probes the 0.53° disk at a radius of ~5 texels in a 16-texel, 0.8° view", () => {
    expect(probeDiskTexels()).toBeCloseTo(5.33, 2);
    expect(probeDiskTexels(1.6, 16)).toBeCloseTo(2.67, 2);
  });

  it("measures how far the Sun is outside the view (0 when inside)", () => {
    expect(sunAngleOutsideFrame(fromAxis(0), 55, 16 / 9)).toBe(0);
    expect(sunAngleOutsideFrame(fromAxis(30), 55, 16 / 9)).toBe(0);
    // 55° tall, 16:9 view: the half-diagonal is atan(tan 27.5° x 2.04) = 46.7°.
    expect(sunAngleOutsideFrame(fromAxis(90), 55, 16 / 9)).toBeCloseTo(43.3, 1);
    expect(sunAngleOutsideFrame(new Vector3(0, 0, 1), 55, 16 / 9)).toBeCloseTo(133.3, 1);
  });
});
