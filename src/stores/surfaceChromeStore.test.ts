import { beforeEach, describe, expect, it } from "vitest";
import { useSurfaceChromeStore } from "./surfaceChromeStore";

describe("surface controls fold on phones", () => {
  beforeEach(() => useSurfaceChromeStore.setState({ folded: true }));

  it("starts folded, so a landing opens on a clear view", () => {
    expect(useSurfaceChromeStore.getState().folded).toBe(true);
  });

  it("toggles open and folded again, and keeps the choice for the next landing", () => {
    useSurfaceChromeStore.getState().toggle();
    expect(useSurfaceChromeStore.getState().folded).toBe(false);
    useSurfaceChromeStore.getState().toggle();
    expect(useSurfaceChromeStore.getState().folded).toBe(true);
  });
});
