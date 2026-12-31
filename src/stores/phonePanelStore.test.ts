import { describe, expect, it, vi } from "vitest";
import { openPhonePanel, usePhonePanelStore } from "./phonePanelStore";

describe("one panel at a time on phones", () => {
  it("folds the open panel when another opens", () => {
    const foldCard = vi.fn(), foldSheet = vi.fn();
    const releaseCard = openPhonePanel("card", foldCard);
    expect(usePhonePanelStore.getState().open).toBe("card");
    const releaseSheet = openPhonePanel("information", foldSheet);
    expect(foldCard).toHaveBeenCalledTimes(1);
    expect(foldSheet).not.toHaveBeenCalled();
    expect(usePhonePanelStore.getState().open).toBe("information");
    // The folded card releases late, as its component re-renders: the sheet stays the open one.
    releaseCard();
    expect(usePhonePanelStore.getState().open).toBe("information");
    releaseSheet();
    expect(usePhonePanelStore.getState().open).toBeNull();
  });

  it("does not fold a panel that is opened again, and folds each panel once", () => {
    const foldCard = vi.fn(), foldRing = vi.fn();
    const first = openPhonePanel("card", foldCard);
    const again = openPhonePanel("card", foldCard);
    expect(foldCard).not.toHaveBeenCalled();
    const ring = openPhonePanel("ring", foldRing);
    openPhonePanel("information", () => undefined)();
    expect(foldCard).toHaveBeenCalledTimes(1);
    expect(foldRing).toHaveBeenCalledTimes(1);
    first(); again(); ring();
    expect(usePhonePanelStore.getState().open).toBeNull();
  });

  it("clears the open panel when it folds by itself", () => {
    const release = openPhonePanel("sun", () => undefined);
    release();
    expect(usePhonePanelStore.getState().open).toBeNull();
    // A second release (React may run cleanups twice in development) changes nothing.
    const card = openPhonePanel("card", () => undefined);
    release();
    expect(usePhonePanelStore.getState().open).toBe("card");
    card();
  });
});
