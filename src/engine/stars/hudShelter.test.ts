import { describe, expect, it } from "vitest";
import { labelBox, labelCovered, overlaps } from "./hudShelter";

describe("labels avoid interface panels", () => {
  const caption = { left: 20, top: 500, right: 360, bottom: 640 };
  const header = { left: 0, top: 0, right: 220, bottom: 80 };

  it("hides a label whose text runs into a panel", () => {
    expect(labelCovered([caption], 100, 560, 8)).toBe(true);
    // Anchored left of the panel, but a long name reaches into it.
    expect(labelCovered([caption], -150, 560, 30)).toBe(true);
  });

  it("keeps labels clear of every panel", () => {
    expect(labelCovered([caption, header], 400, 300, 12)).toBe(false);
    expect(labelCovered([caption], 100, 660, 8)).toBe(false);
    expect(labelCovered([], 100, 560, 8)).toBe(false);
  });

  it("grows the label box with the text", () => {
    const short = labelBox(0, 0, 4), long = labelBox(0, 0, 20);
    expect(long.right - short.right).toBeCloseTo(16 * 6);
    expect(overlaps(short, { left: short.right, top: 0, right: short.right + 10, bottom: 10 })).toBe(false);
  });
});
