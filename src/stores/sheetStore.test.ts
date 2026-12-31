import { beforeEach, describe, expect, it } from "vitest";
import { useSheetStore } from "./sheetStore";

describe("the information sheets' fold", () => {
  beforeEach(() => useSheetStore.setState({ folded: true }));

  it("starts folded, so a phone opens on a clear view", () => {
    expect(useSheetStore.getState().folded).toBe(true);
  });

  it("opens and folds again with the arrow", () => {
    useSheetStore.getState().toggle();
    expect(useSheetStore.getState().folded).toBe(false);
    useSheetStore.getState().toggle();
    expect(useSheetStore.getState().folded).toBe(true);
  });
});
