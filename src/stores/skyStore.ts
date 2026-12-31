import { create } from "zustand";
import { placeForTimeZone, type SkyPlace } from "../data/sky/skyPlaces";
import type { LightPollution } from "../engine/sky/skyBrightness";
import type { SkyLayers } from "../engine/sky/NightSkyEngine";

/**
 * The night-sky view's settings: whether it is open, where the observer stands, the sky's light
 * pollution and the drawn layers. The clock and the view direction live in the engine.
 */
export interface SkyStore {
  active: boolean;
  place: SkyPlace | null;
  light: LightPollution;
  layers: SkyLayers;
  /** Open the view, at `place` or else at the last place (first time: a city in the device's time zone). */
  open: (place?: SkyPlace) => void;
  close: () => void;
  /** Stand somewhere else; the light-pollution class follows the place's typical one. */
  setPlace: (place: SkyPlace) => void;
  setLight: (light: LightPollution) => void;
  toggleLayer: (layer: keyof SkyLayers) => void;
}

export const DEFAULT_LAYERS: SkyLayers = { constellations: true, labels: true, guides: false, ground: true, binoculars: false };

/** A city near the viewer from the device's time zone and clock (nothing is asked for or sent). */
export function devicePlace(now = Date.now()): SkyPlace {
  const zone = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
  return placeForTimeZone(zone, now, -new Date(now).getTimezoneOffset());
}

export const useSkyStore = create<SkyStore>((set, get) => ({
  active: false,
  place: null,
  light: "city",
  layers: DEFAULT_LAYERS,
  open: (place) => {
    const next = place ?? get().place ?? devicePlace();
    set({ active: true, place: next, light: place || !get().place ? next.light : get().light });
  },
  close: () => set({ active: false }),
  setPlace: (place) => set({ place, light: place.light }),
  setLight: (light) => set({ light }),
  toggleLayer: (layer) => set((state) => ({ layers: { ...state.layers, [layer]: !state.layers[layer] } })),
}));
