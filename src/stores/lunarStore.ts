import { create } from "zustand";
import { initialLunarTelemetry, type LunarTelemetry } from "../types/lunar";

interface LunarState {
  telemetry: LunarTelemetry;
  descentRequest: number;
  /** Measured site chosen for the latest descent request (null: the body's default). */
  descentSite: string | null;
  returnRequest: number;
  skipRequest: number;
  eyeHeightM: number;
  /** Show registered surface photographs (rover panoramas) where a site has them. */
  photoEnabled: boolean;
  movement: { forward: number; right: number };
  beginDescent: (site?: string | null) => void;
  setPhotoEnabled: (enabled: boolean) => void;
  returnToOrbit: () => void;
  /** Finish the descent being flown and go straight to the surface. */
  skipDescent: () => void;
  setEyeHeight: (height: number) => void;
  setMovement: (forward: number, right: number) => void;
  resetSession: () => void;
}

export const useLunarStore = create<LunarState>((set) => ({
  telemetry: initialLunarTelemetry,
  descentRequest: 0,
  descentSite: null,
  returnRequest: 0,
  skipRequest: 0,
  eyeHeightM: 1.7,
  photoEnabled: true,
  movement: { forward: 0, right: 0 },
  beginDescent: (site = null) =>
    set((state) => ({ descentRequest: state.descentRequest + 1, descentSite: site })),
  setPhotoEnabled: (enabled) => set({ photoEnabled: enabled }),
  returnToOrbit: () =>
    set((state) => ({
      returnRequest: state.returnRequest + 1,
      movement: { forward: 0, right: 0 },
    })),
  skipDescent: () => set((state) => ({ skipRequest: state.skipRequest + 1 })),
  setEyeHeight: (height) =>
    set({
      eyeHeightM: Number.isFinite(height)
        ? Math.max(0.8, Math.min(2.5, height))
        : 1.7,
    }),
  setMovement: (forward, right) =>
    set({
      movement: {
        forward: Math.max(-1, Math.min(1, forward || 0)),
        right: Math.max(-1, Math.min(1, right || 0)),
      },
    }),
  resetSession: () =>
    set({
      telemetry: initialLunarTelemetry,
      movement: { forward: 0, right: 0 },
    }),
}));
