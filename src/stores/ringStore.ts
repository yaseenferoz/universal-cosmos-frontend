import { create } from "zustand";
import type { RingRegionId } from "../engine/rings/ringScience";
import { initialRingTelemetry, type RingTelemetry } from "../types/rings";

/**
 * Saturn ring visit: requests from the interface to the engine (counters, so repeating a request
 * is noticed) and the engine's telemetry. The visit itself is engine/rings/RingVisit.ts.
 */
interface RingState {
  telemetry: RingTelemetry;
  visitRequest: number;
  leaveRequest: number;
  region: RingRegionId;
  movement: { forward: number; right: number; up: number };
  visit: (region?: RingRegionId) => void;
  leave: () => void;
  setRegion: (region: RingRegionId) => void;
  setMovement: (forward: number, right: number, up: number) => void;
}

export const useRingStore = create<RingState>((set) => ({
  telemetry: initialRingTelemetry,
  visitRequest: 0,
  leaveRequest: 0,
  region: "a",
  movement: { forward: 0, right: 0, up: 0 },
  visit: (region) => set((state) => ({ visitRequest: state.visitRequest + 1, region: region ?? state.region })),
  leave: () => set((state) => ({ leaveRequest: state.leaveRequest + 1, movement: { forward: 0, right: 0, up: 0 } })),
  setRegion: (region) => set({ region }),
  setMovement: (forward, right, up) => set({ movement: { forward, right, up } }),
}));
