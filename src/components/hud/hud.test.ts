import { describe, expect, it } from "vitest";
import { nextRingIndex, ringSlots } from "./actionRing";
import { angularSizeText, lightTimeText, rangeKmText, rangePcText } from "./telemetry";
import { KM_PER_AU } from "../../engine/coordinates/CoordinateSystem";
import { KM_PER_PC } from "../../engine/navigation/SpaceHandoff";

describe("action ring", () => {
  it("spaces slots evenly clockwise from the top, with labels on the outside", () => {
    const four = ringSlots(4);
    expect(four.map(({ cos, sin }) => [cos, sin])).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]]);
    expect(four.map((slot) => slot.side)).toEqual(["top", "right", "bottom", "left"]);
    const six = ringSlots(6);
    expect(six.map((slot) => slot.side)).toEqual(["top", "right", "right", "bottom", "left", "left"]);
    for (const slot of ringSlots(7)) expect(Math.hypot(slot.cos, slot.sin)).toBeCloseTo(1, 3);
    expect(ringSlots(0)).toEqual([]);
  });

  it("moves focus round the ring and wraps", () => {
    expect(nextRingIndex(0, "ArrowRight", 5)).toBe(1);
    expect(nextRingIndex(4, "ArrowDown", 5)).toBe(0);
    expect(nextRingIndex(0, "ArrowLeft", 5)).toBe(4);
    expect(nextRingIndex(2, "ArrowUp", 5)).toBe(1);
    expect(nextRingIndex(3, "Home", 5)).toBe(0);
    expect(nextRingIndex(1, "End", 5)).toBe(4);
    expect(nextRingIndex(1, "Tab", 5)).toBeNull();
    expect(nextRingIndex(0, "ArrowRight", 0)).toBeNull();
  });
});

describe("reticle readouts", () => {
  it("reads ranges in km, then AU", () => {
    expect(rangeKmText(19_508.6)).toBe("19,509 km");
    expect(rangeKmText(384_400)).toBe("384,400 km");
    expect(rangeKmText(KM_PER_AU)).toBe("1.000 AU");
    expect(rangeKmText(30.07 * KM_PER_AU)).toBe("30.07 AU");
    expect(rangeKmText(-1)).toBe("—");
  });

  it("reads star-map ranges from km to billions of light-years", () => {
    expect(rangePcText(1e5 / KM_PER_PC)).toBe("100,000 km");
    expect(rangePcText((5.2 * KM_PER_AU) / KM_PER_PC)).toBe("5.200 AU");
    expect(rangePcText(1.3012)).toBe("4.24 ly");
    expect(rangePcText(2_000_000 / 3.26156)).toBe("2.00 Mly");
    expect(rangePcText(4.4e9 / 3.26156)).toBe("4.40 Gly");
  });

  it("gives light time from milliseconds to days", () => {
    expect(lightTimeText(19_509)).toBe("65 ms");
    expect(lightTimeText(384_400)).toBe("1.28 s");
    expect(lightTimeText(KM_PER_AU)).toBe("8.3 min");
    expect(lightTimeText(30 * KM_PER_AU)).toBe("4.2 h");
  });

  it("gives the apparent diameter, 2·asin(r/d), and nothing from inside the body", () => {
    // The Moon from Earth: 1,737.4 km at 384,400 km is 31.1 arcminutes.
    expect(angularSizeText(1737.4, 384_400)).toBe("31.1′");
    // Earth from 19,509 km from its centre: about 38.1 degrees.
    expect(angularSizeText(6371, 19_509)).toBe("38.1°");
    // Jupiter at 4.2 AU: about 46 arcseconds.
    expect(angularSizeText(69_911, 4.2 * KM_PER_AU)).toBe("45.9″");
    expect(angularSizeText(6371, 6000)).toBeNull();
  });
});
