import { create } from "zustand";

/**
 * On phones, during a landing: the time console and the walking pad fold behind one arrow so the
 * view stays clear, and the arrow brings them back. One choice for every landing, kept while the
 * page is open; pages start folded. Wider screens ignore it (the arrow is not offered there).
 */
interface SurfaceChromeState {
  folded: boolean;
  toggle: () => void;
}

export const useSurfaceChromeStore = create<SurfaceChromeState>((set) => ({
  folded: true,
  toggle: () => set((state) => ({ folded: !state.folded })),
}));
