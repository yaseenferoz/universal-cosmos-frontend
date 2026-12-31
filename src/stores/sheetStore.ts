import { create } from "zustand";

/**
 * Information sheets on phones (stars, planets, galaxies, pulsars, black holes, the eclipse):
 * folded, a sheet is one bar with its name and an arrow, so the view stays clear; the arrow opens
 * the rest. One choice for every sheet, kept while the page is open, so opening a sheet to read it
 * keeps the next one open too. Pages start folded. Wider screens ignore it (hooks/useSheetFolded).
 */
interface SheetState {
  folded: boolean;
  toggle: () => void;
  setFolded: (folded: boolean) => void;
}

export const useSheetStore = create<SheetState>((set) => ({
  folded: true,
  toggle: () => set((state) => ({ folded: !state.folded })),
  setFolded: (folded) => set({ folded }),
}));
